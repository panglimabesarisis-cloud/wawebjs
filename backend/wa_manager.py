import asyncio
from pathlib import Path

from neonize.aioze.client import NewAClient
from neonize.aioze.events import (
    ConnectedEv, ConnectFailureEv, DisconnectedEv, KeepAliveRestoredEv, KeepAliveTimeoutEv,
    LoggedOutEv, MessageEv, PairStatusEv, StreamReplacedEv, TemporaryBanEv,
)
from neonize.proto.Neonize_pb2 import JID
from neonize.utils.jid import build_jid

import net_guard
from config import COUNTRY_CODE
from core import db, log, log_event, now_iso, new_id

SESS_DIR = Path(__file__).parent / "wa_sessions"
SESS_DIR.mkdir(exist_ok=True)
ACTIVE_STATES = ["connected", "reconnecting", "pairing", "qr_ready"]
# Only these may be restarted automatically. "disconnected" (manual/logout) and "error" (ban, connect failure) stay put.
HEAL_STATES = ["connected", "reconnecting"]
CONNECT_WAIT_SEC = 20
SEND_FAIL_RESTART_SEC = 300


class DeviceNotConnected(Exception):
    pass


def to_jid(to: str) -> JID:
    to = to.strip()
    if "@" in to:
        user, server = to.split("@", 1)
        return JID(User=user, Server=server, RawAgent=0, Device=0, Integrator=0, IsEmpty=False)
    digits = "".join(ch for ch in to if ch.isdigit())
    if digits.startswith("00"):
        digits = digits[2:]
    elif digits.startswith("0"):
        digits = COUNTRY_CODE + digits[1:]
    if len(digits) < 8:
        raise ValueError("Nomor tujuan tidak valid")
    return build_jid(digits)


async def _maybe(v):
    return await v if asyncio.iscoroutine(v) else v


class DeviceManager:
    def __init__(self):
        self.clients: dict[str, NewAClient] = {}
        self.qr: dict[str, str] = {}
        self.on_message = None
        self.on_status = None
        self._hb_task = None
        self._locks: dict[str, asyncio.Lock] = {}
        self._start_locks: dict[str, asyncio.Lock] = {}
        self._started: dict[str, float] = {}
        self._misses: dict[str, int] = {}
        self._fail_restart: dict[str, float] = {}
        self._tasks: set[asyncio.Task] = set()

    def _spawn(self, coro):
        task = asyncio.create_task(coro)
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)

    def session_path(self, device_id: str) -> Path:
        return SESS_DIR / f"{device_id}.db"

    async def set_status(self, device_id: str, status: str, error: str | None = None, **extra):
        dev = await db.devices.find_one({"id": device_id}, {"_id": 0, "status": 1})
        if not dev:
            return
        upd = {"status": status, "updated_at": now_iso(), **extra}
        if error is not None:
            upd["last_error"] = error
        if status == "connected":
            upd["last_seen"] = now_iso()
            upd["last_error"] = None
        await db.devices.update_one({"id": device_id}, {"$set": upd})
        if dev.get("status") != status:
            level = "error" if status == "error" else ("warn" if status in ("disconnected", "reconnecting") else "info")
            await log_event("device", f"Status {dev.get('status')} -> {status}" + (f": {error}" if error else ""),
                            level, device_id, {"status": status, "previous": dev.get("status")})
            if status == "error":
                await log_event("error", f"Device error: {error}", "error", device_id)
            if self.on_status:
                try:
                    await self.on_status(device_id, status, dev.get("status"), error)
                except Exception as exc:
                    log.error("on_status failed: %s", exc)

    def _register(self, device_id: str, c: NewAClient):
        async def on_qr(_, data: bytes):
            self.qr[device_id] = data.decode()
            await self.set_status(device_id, "qr_ready", qr_updated_at=now_iso())

        c.qr(on_qr)

        @c.event(PairStatusEv)
        async def _pair(_, ev):
            await self.set_status(device_id, "pairing", phone=ev.ID.User or None)

        @c.event(ConnectedEv)
        async def _connected(cl, __):
            self.qr.pop(device_id, None)
            extra = {}
            try:
                me = await cl.get_me()
                if me.JID.User:
                    extra = {"phone": me.JID.User, "push_name": me.PushName or None}
            except Exception:
                pass
            await self.set_status(device_id, "connected", **extra)
            await db.device_sessions.insert_one({"id": new_id(), "device_id": device_id, "started_at": now_iso(), "ended_at": None, "end_reason": None})

        @c.event(DisconnectedEv)
        async def _disc(_, __):
            dev = await db.devices.find_one({"id": device_id}, {"_id": 0, "status": 1})
            if self.clients.get(device_id) is c and dev and dev.get("status") == "connected":
                await self.set_status(device_id, "reconnecting", "Koneksi terputus, mencoba ulang")
                await self._end_session(device_id, "disconnected")

        @c.event(KeepAliveTimeoutEv)
        async def _ka_to(_, __):
            await self.set_status(device_id, "reconnecting", "Keepalive timeout")

        @c.event(KeepAliveRestoredEv)
        async def _ka_ok(_, __):
            await self.set_status(device_id, "connected")

        @c.event(LoggedOutEv)
        async def _logged_out(_, __):
            await self._end_session(device_id, "logged_out")
            await self.set_status(device_id, "disconnected", "Logout dari HP, perlu scan QR ulang")
            asyncio.create_task(self.stop(device_id, wipe=True))

        @c.event(StreamReplacedEv)
        async def _replaced(_, __):
            await self._end_session(device_id, "stream_replaced")
            await self.set_status(device_id, "disconnected", "Session dipakai di tempat lain")
            asyncio.create_task(self.stop(device_id))

        @c.event(ConnectFailureEv)
        async def _fail(_, ev):
            await self.set_status(device_id, "error", f"Connect failure: {str(ev)[:200]}")

        @c.event(TemporaryBanEv)
        async def _ban(_, ev):
            await self.set_status(device_id, "error", f"Temporary ban: {str(ev)[:200]}")

        @c.event(MessageEv)
        async def _msg(_, ev):
            await db.devices.update_one({"id": device_id}, {"$set": {"last_seen": now_iso()}})
            if self.on_message:
                try:
                    await self.on_message(device_id, ev)
                except Exception as exc:
                    await log_event("error", f"Gagal memproses pesan masuk: {exc}", "error", device_id)

    async def _end_session(self, device_id: str, reason: str):
        await db.device_sessions.update_many({"device_id": device_id, "ended_at": None},
                                             {"$set": {"ended_at": now_iso(), "end_reason": reason}})

    async def start(self, device_id: str, fresh: bool = False):
        # manual and automatic reconnects must never open two clients on one session
        async with self._start_locks.setdefault(device_id, asyncio.Lock()):
            await self._start(device_id, fresh)

    async def _start(self, device_id: str, fresh: bool):
        await self.stop(device_id)
        path = self.session_path(device_id)
        if fresh and path.exists():
            path.unlink()
        has_session = path.exists()
        c = NewAClient(str(path), uuid=device_id)
        self._register(device_id, c)
        self.clients[device_id] = c
        self._started[device_id] = asyncio.get_running_loop().time()
        if has_session:
            await self.set_status(device_id, "reconnecting")
        task = await c.connect()

        def done(t: asyncio.Task):
            if self.clients.get(device_id) is not c or t.cancelled():
                return
            exc = t.exception()
            msg = str(exc) if exc else "Koneksi berhenti"
            self.clients.pop(device_id, None)
            self.qr.pop(device_id, None)
            self._spawn(self._client_ended(device_id, msg[:300]))

        task.add_done_callback(done)

    async def _client_ended(self, device_id: str, msg: str):
        dev = await db.devices.find_one({"id": device_id}, {"_id": 0, "status": 1})
        status = "reconnecting" if dev and dev.get("status") in HEAL_STATES else "error"
        await self.set_status(device_id, status, msg)

    async def ensure_connected(self, device_id: str) -> bool:
        """True when the device can send; restarts a dropped session first (same as clicking Reconnect)."""
        if await self.is_connected(device_id):
            return True
        async with self._locks.setdefault(device_id, asyncio.Lock()):
            if await self.is_connected(device_id):
                return True
            dev = await db.devices.find_one({"id": device_id}, {"_id": 0, "status": 1})
            if not dev or dev.get("status") not in HEAL_STATES or not self.session_path(device_id).exists():
                return False
            loop = asyncio.get_running_loop()
            # a client that was only just started is still connecting: wait, don't restart it
            if device_id not in self.clients or loop.time() - self._started.get(device_id, 0) > CONNECT_WAIT_SEC:
                await log_event("device", "Reconnect otomatis", "warn", device_id)
                try:
                    await self.start(device_id)
                except Exception as exc:
                    log.warning("auto reconnect %s: %s", device_id, exc)
                    return False
            deadline = loop.time() + CONNECT_WAIT_SEC
            while loop.time() < deadline:
                if await self.is_connected(device_id):
                    return True
                await asyncio.sleep(0.5)
            return False

    async def _restart_after_send_failure(self, device_id: str):
        """The library can report "connected" on a dead session. Restart it, but never resend (no duplicates)."""
        now = asyncio.get_running_loop().time()
        if now - self._fail_restart.get(device_id, float("-inf")) < SEND_FAIL_RESTART_SEC:
            return
        self._fail_restart[device_id] = now
        async with self._locks.setdefault(device_id, asyncio.Lock()):
            dev = await db.devices.find_one({"id": device_id}, {"_id": 0, "status": 1})
            if not dev or dev.get("status") not in HEAL_STATES:
                return
            await log_event("device", "Reconnect otomatis setelah gagal kirim", "warn", device_id)
            try:
                await self.start(device_id)
            except Exception as exc:
                log.warning("restart after send failure %s: %s", device_id, exc)

    async def stop(self, device_id: str, wipe: bool = False):
        c = self.clients.pop(device_id, None)
        self.qr.pop(device_id, None)
        if c:
            try:
                await c.stop()
                # neonize also calls Stop(uuid) when the old object is garbage collected,
                # which would kill the next client of the same device.
                finalizer = getattr(c, "_stop_finalizer", None)
                if finalizer:
                    finalizer.detach()
            except Exception as exc:
                log.warning("stop %s: %s", device_id, exc)
            await self._end_session(device_id, "stopped")
        if wipe:
            self.session_path(device_id).unlink(missing_ok=True)

    async def logout(self, device_id: str):
        c = self.clients.get(device_id)
        if c:
            try:
                await c.logout()
            except Exception as exc:
                log.warning("logout %s: %s", device_id, exc)
        await self.stop(device_id, wipe=True)

    async def is_connected(self, device_id: str) -> bool:
        c = self.clients.get(device_id)
        if not c:
            return False
        try:
            return bool(await _maybe(c.is_connected)) and bool(await _maybe(c.is_logged_in))
        except Exception:
            return False

    async def send(self, device_id: str, to: str, kind: str, text: str | None = None,
                   url: str | None = None, caption: str | None = None, filename: str | None = None) -> str:
        jid = to_jid(to)
        if not await self.ensure_connected(device_id):
            raise DeviceNotConnected("Device tidak terhubung")
        # downloaded here, never by the library: the URL comes from the caller
        data = await net_guard.fetch(url) if kind in ("image", "document") else None
        c = self.clients[device_id]
        # no automatic resend: an error can arrive after WhatsApp already accepted the message
        try:
            if kind == "text":
                resp = await c.send_message(jid, text)
            elif kind == "image":
                resp = await c.send_image(jid, data, caption=caption or None)
            elif kind == "document":
                resp = await c.send_document(jid, data, caption=caption or None, title=filename, filename=filename)
            else:
                raise ValueError(f"Tipe pesan tidak didukung: {kind}")
        except ValueError:
            raise
        except Exception:
            if kind == "text":
                self._spawn(self._restart_after_send_failure(device_id))
            raise
        return getattr(resp, "ID", "") or ""

    async def heartbeat_loop(self):
        while True:
            await asyncio.sleep(30)
            try:
                await self.heartbeat_once()
            except Exception as exc:
                log.warning("heartbeat: %s", exc)

    async def heartbeat_once(self):
        # include devices marked active that no longer have a client in this process
        ids = set(self.clients)
        async for d in db.devices.find({"status": {"$in": HEAL_STATES}}, {"_id": 0, "id": 1}):
            ids.add(d["id"])
        for device_id in ids:
            try:
                if await self.is_connected(device_id):
                    self._misses.pop(device_id, None)
                    dev = await db.devices.find_one({"id": device_id}, {"_id": 0, "status": 1})
                    if dev and dev.get("status") != "connected":
                        # through set_status so the recovery is logged and sent to webhooks
                        await self.set_status(device_id, "connected")
                    else:
                        await db.devices.update_one({"id": device_id}, {"$set": {"last_seen": now_iso()}})
                    continue
                dev = await db.devices.find_one({"id": device_id}, {"_id": 0, "status": 1})
                if not dev or dev.get("status") not in HEAL_STATES:
                    self._misses.pop(device_id, None)
                    continue
                if dev["status"] == "connected":
                    await self.set_status(device_id, "reconnecting", "Heartbeat gagal")
                # give the library one beat to recover by itself
                self._misses[device_id] = self._misses.get(device_id, 0) + 1
                if self._misses[device_id] >= 2:
                    self._misses.pop(device_id)
                    self._spawn(self.ensure_connected(device_id))
            except Exception as exc:
                log.warning("heartbeat %s: %s", device_id, exc)

    async def boot(self):
        async for dev in db.devices.find({"status": {"$in": ACTIVE_STATES}}, {"_id": 0, "id": 1}):
            did = dev["id"]
            if self.session_path(did).exists():
                try:
                    await self.start(did)
                except Exception as exc:
                    await self.set_status(did, "error", f"Gagal start: {exc}")
                await asyncio.sleep(1)
            else:
                await self.set_status(did, "disconnected", "Session tidak ditemukan, perlu scan QR")
        self._hb_task = asyncio.create_task(self.heartbeat_loop())

    async def shutdown(self):
        if self._hb_task:
            self._hb_task.cancel()
        for did in list(self.clients):
            await self.stop(did)


manager = DeviceManager()
