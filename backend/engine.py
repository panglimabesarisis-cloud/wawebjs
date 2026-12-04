import asyncio
import copy
import hashlib
import hmac
import json
import os
import re
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import httpx
from pymongo.errors import DuplicateKeyError

import google_api as gapi
import media
from config import TIMEZONE

from core import db, log, log_event, new_id, now_iso
from wa_manager import manager, DeviceNotConnected

MAX_STEPS = 60
WAIT_HOURS = 24
SEND_TYPES = ("send_text", "send_image", "send_document", "ai_reply", "send_ratecard", "greeting", "send_wa_client", "send_wa_artist",
              "send_wa_assistant", "ask_question", "buttons", "form", "date_picker", "offer_package", "negotiate")
INPUT_TYPES = ("ask_question", "buttons", "form", "date_picker", "offer_package", "negotiate")
LOOP_WINDOW_SEC = 60
LOOP_MAX_RUNS = 10
AI_MODEL = ("openai", "gpt-6-luna")

DEFAULT_AI = {
    "id": "global", "enabled": False, "mode": "keyword", "keywords": [],
    "prompt_template": "Kamu adalah asisten customer service yang ramah dan singkat. Jawab dalam Bahasa Indonesia.",
    "context_limit": 10, "max_output_chars": 500, "pause_on_handoff": True,
    "fallback_text": "Maaf, saat ini kami belum bisa menjawab. Agen kami akan segera membantu.",
}


async def get_ai_settings() -> dict:
    doc = await db.ai_settings.find_one({"id": "global"}, {"_id": 0})
    return {**DEFAULT_AI, **(doc or {})}


_tasks: set[asyncio.Task] = set()
_conv_locks: dict[str, asyncio.Lock] = {}


def spawn(coro):
    """Keeps a reference, so a running task cannot be garbage collected halfway."""
    task = asyncio.create_task(coro)
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)


def conv_lock(conv_id: str) -> asyncio.Lock:
    return _conv_locks.setdefault(conv_id, asyncio.Lock())


async def resume_deliveries():
    """Deliveries interrupted by a restart are sent again; older than a day are marked failed."""
    since = (datetime.now(timezone.utc) - timedelta(hours=24)).isoformat()
    open_states = {"$in": ["pending", "retrying"]}
    await db.webhook_deliveries.update_many({"status": open_states, "created_at": {"$lt": since}},
                                            {"$set": {"status": "failed", "error": "Terputus karena server restart"}})
    async for d in db.webhook_deliveries.find({"status": open_states}, {"_id": 0, "id": 1}):
        spawn(deliver(d["id"]))


# ---------- Webhooks ----------
def sign(secret: str, ts: str, body: str) -> str:
    return "sha256=" + hmac.new(secret.encode(), f"{ts}.{body}".encode(), hashlib.sha256).hexdigest()


async def emit_event(event: str, data: dict, event_id: str, device_id: str | None = None):
    hooks = await db.webhook_configs.find({"active": True, "events": event}, {"_id": 0}).to_list(100)
    for h in hooks:
        if h.get("device_ids") and device_id not in h["device_ids"]:
            continue
        payload = {"event": event, "event_id": event_id, "device_id": device_id, "timestamp": now_iso(), "data": data}
        delivery = {"id": new_id(), "webhook_id": h["id"], "webhook_name": h["name"], "url": h["url"], "event": event,
                    "event_id": event_id, "payload": payload, "status": "pending", "attempts": 0,
                    "response_code": None, "error": None, "created_at": now_iso(), "updated_at": now_iso()}
        try:
            await db.webhook_deliveries.insert_one(delivery)
        except DuplicateKeyError:
            continue
        spawn(deliver(delivery["id"]))


async def deliver(delivery_id: str, max_attempts: int = 3):
    backoff = [0, 5, 20]
    for attempt in range(max_attempts):
        d = await db.webhook_deliveries.find_one({"id": delivery_id}, {"_id": 0})
        hook = await db.webhook_configs.find_one({"id": d["webhook_id"]}, {"_id": 0}) if d else None
        if not d or not hook:
            return
        if backoff[min(attempt, 2)]:
            await asyncio.sleep(backoff[min(attempt, 2)])
        body = json.dumps(d["payload"], default=str)
        ts = str(int(datetime.now(timezone.utc).timestamp()))
        headers = {"Content-Type": "application/json", "X-WAC-Event": d["event"], "X-WAC-Event-Id": d["event_id"],
                   "X-WAC-Timestamp": ts, "X-WAC-Signature": sign(hook["secret"], ts, body)}
        code, err = None, None
        try:
            async with httpx.AsyncClient(timeout=10) as hc:
                r = await hc.post(hook["url"], content=body, headers=headers)
            code = r.status_code
            if r.status_code >= 300:
                err = f"HTTP {r.status_code}: {r.text[:200]}"
        except Exception as exc:
            err = str(exc)[:300] or exc.__class__.__name__
        ok = err is None
        await db.webhook_deliveries.update_one({"id": delivery_id}, {
            "$set": {"status": "success" if ok else ("failed" if attempt == max_attempts - 1 else "retrying"),
                     "response_code": code, "error": err, "updated_at": now_iso()}, "$inc": {"attempts": 1}})
        if ok:
            return
    await log_event("webhook", f"Webhook '{d['webhook_name']}' gagal setelah {max_attempts} percobaan: {err}", "error",
                    d["payload"].get("device_id"), {"delivery_id": delivery_id})
    await log_event("error", f"Webhook gagal: {d['webhook_name']} ({err})", "error", d["payload"].get("device_id"))


async def on_device_status(device_id: str, status: str, previous: str | None, error: str | None):
    dev = await db.devices.find_one({"id": device_id}, {"_id": 0, "name": 1, "phone": 1})
    await emit_event("device.status", {"status": status, "previous": previous, "error": error,
                                       "device_name": (dev or {}).get("name"), "phone": (dev or {}).get("phone")},
                     f"dev:{device_id}:{status}:{now_iso()}", device_id)


# ---------- Messages ----------
def _unwrap(m):
    """Disappearing chats and captioned documents nest the real message one level down."""
    for field in ("ephemeralMessage", "documentWithCaptionMessage"):
        if m.HasField(field):
            m = getattr(m, field).message
    return m


def _extract(ev) -> tuple[str, str]:
    m = _unwrap(ev.Message)
    try:
        if m.conversation:
            return "text", m.conversation
        if m.HasField("extendedTextMessage"):
            return "text", m.extendedTextMessage.text
        if m.HasField("imageMessage"):
            return "image", m.imageMessage.caption
        if m.HasField("documentMessage"):
            return "document", m.documentMessage.caption or m.documentMessage.fileName
        if m.HasField("buttonsResponseMessage"):
            return "text", m.buttonsResponseMessage.selectedDisplayText
        if m.HasField("listResponseMessage"):
            return "text", m.listResponseMessage.title
    except Exception:
        pass
    return "other", ""


def chat_address(src) -> str:
    """A chat addressed by LID carries the phone number as the alternative sender: use the number."""
    chat, alt = src.Chat, getattr(src, "SenderAlt", None)
    if chat.Server == "lid" and alt is not None and alt.Server == "s.whatsapp.net" and alt.User:
        chat = alt
    return f"{chat.User}@{chat.Server}"


async def on_wa_message(device_id: str, ev):
    src = ev.Info.MessageSource
    if src.IsFromMe or src.IsGroup or src.Chat.Server in ("broadcast", "newsletter"):
        return
    kind, text = _extract(ev)
    if kind == "other" and not text:
        return
    await process_incoming(device_id, chat_address(src), ev.Info.ID, kind, text or "", ev.Info.Pushname or "",
                           _unwrap(ev.Message) if kind in ("image", "document") else None)


_downloads: set[asyncio.Task] = set()


async def process_incoming(device_id: str, chat_jid: str, wa_id: str, kind: str, text: str, push_name: str = "", raw=None):
    ts = now_iso()
    user = chat_jid.split("@")[0]
    contact = await db.contacts.find_one_and_update(
        {"device_id": device_id, "jid": chat_jid},
        {"$set": {"name": push_name or user, "updated_at": ts},
         "$setOnInsert": {"id": new_id(), "phone": user, "tags": [], "created_at": ts}},
        upsert=True, projection={"_id": 0}, return_document=True)
    conv = await db.conversations.find_one_and_update(
        {"device_id": device_id, "chat_jid": chat_jid},
        {"$setOnInsert": {"id": new_id(), "contact_id": contact["id"], "assigned_agent_id": None, "assigned_agent_name": None,
                          "handoff": False, "automation_paused": False, "unread": 0, "created_at": ts}},
        upsert=True, projection={"_id": 0}, return_document=True)
    msg = {"id": new_id(), "conversation_id": conv["id"], "device_id": device_id, "wa_id": wa_id, "direction": "in",
           "type": kind, "text": text, "sender": "contact", "status": "received", "created_at": ts}
    try:
        await db.messages.insert_one(msg)
    except DuplicateKeyError:
        await log_event("device", f"Event duplikat diabaikan ({wa_id})", "info", device_id)
        return None
    msg.pop("_id", None)
    if raw is not None:
        # in the background: a slow download must not delay webhooks or automation
        task = asyncio.create_task(media.save_incoming(device_id, msg["id"], kind, raw))
        _downloads.add(task)
        task.add_done_callback(_downloads.discard)
    await db.conversations.update_one({"id": conv["id"]}, {
        "$set": {"last_message": text[:200] or f"[{kind}]", "last_message_at": ts, "contact_name": contact["name"], "phone": contact["phone"]},
        "$inc": {"unread": 1}})
    await emit_event("message.incoming", {
        "message_id": msg["id"], "wa_id": wa_id, "conversation_id": conv["id"], "from": chat_jid, "phone": contact["phone"],
        "name": contact["name"], "type": kind, "text": text}, f"msg:{device_id}:{wa_id}", device_id)
    spawn(run_automation(conv["id"], msg))
    return msg


async def send_and_store(conv: dict, kind: str, sender: str, text: str = "", url: str | None = None,
                         filename: str | None = None, agent: dict | None = None) -> dict:
    ts = now_iso()
    msg = {"id": new_id(), "conversation_id": conv["id"], "device_id": conv["device_id"], "wa_id": None, "direction": "out",
           "type": kind, "text": text, "media_url": url, "filename": filename, "sender": sender,
           "agent_id": (agent or {}).get("user_id"), "agent_name": (agent or {}).get("name"),
           "status": "sent", "error": None, "created_at": ts}
    try:
        msg["wa_id"] = await manager.send(conv["device_id"], conv["chat_jid"], kind, text=text, url=url, caption=text, filename=filename) or None
    except Exception as exc:
        msg["status"], msg["error"] = "failed", str(exc)[:300]
    if not msg["wa_id"]:
        msg["wa_id"] = f"out-{msg['id']}"
    await db.messages.insert_one(msg)
    msg.pop("_id", None)
    await db.conversations.update_one({"id": conv["id"]}, {"$set": {"last_message": (text or f"[{kind}]")[:200], "last_message_at": ts}})
    if msg["status"] == "failed":
        await log_event("error", f"Gagal kirim {kind} ke {conv.get('phone') or conv['chat_jid']}: {msg['error']}", "error", conv["device_id"])
    return msg


# ---------- Workflow ----------
def render(text: str, contact: dict, incoming: dict, vars: dict | None = None) -> str:
    out = (text or "").replace("{{name}}", contact.get("name") or "").replace("{{phone}}", contact.get("phone") or "") \
        .replace("{{message}}", incoming.get("text") or "")
    for k, v in (vars or {}).items():
        out = out.replace("{{" + k + "}}", str(v))
    return out


def with_menu(text: str, options: list[str]) -> str:
    opts = [o for o in (options or []) if o and o.strip()]
    if not opts:
        return text
    lines = "\n".join(f"{i + 1}. {o.strip()}" for i, o in enumerate(opts))
    return f"{text}\n\n{lines}\n\nBalas dengan angka pilihan Anda."


def keyword_match(text: str, keywords: list[str], match: str = "contains") -> bool:
    t = (text or "").strip().lower()
    for k in keywords or []:
        k = (k or "").strip().lower()
        if not k:
            continue
        if (match == "exact" and t == k) or (match == "starts_with" and t.startswith(k)) or (match == "contains" and k in t):
            return True
    return False


def in_business_hours(p: dict) -> bool:
    now = datetime.now(ZoneInfo(p.get("timezone") or TIMEZONE))
    days = p.get("days") or [1, 2, 3, 4, 5]
    hm = now.strftime("%H:%M")
    return now.isoweekday() in days and (p.get("start") or "08:00") <= hm < (p.get("end") or "17:00")


def check_condition(c: dict, contact: dict, incoming: dict) -> bool:
    t, v = c.get("type"), c.get("value") or ""
    if t == "keyword_contains":
        ok = keyword_match(incoming.get("text"), [x.strip() for x in v.split(",")], "contains")
    elif t == "has_tag":
        ok = v.strip().lower() in [x.lower() for x in contact.get("tags", [])]
    elif t == "business_hours":
        ok = in_business_hours(c)
    else:
        ok = True
    return not ok if c.get("negate") else ok


def trigger_match(wf: dict, incoming: dict) -> bool:
    tr = wf.get("trigger") or {}
    if tr.get("type") == "keyword":
        return keyword_match(incoming.get("text"), tr.get("keywords", []), tr.get("match", "contains"))
    return tr.get("type") != "form"


async def conv_for_phone(device_id: str, to: str) -> tuple[dict, dict]:
    from wa_manager import to_jid
    jid = to_jid(to)
    chat_jid = f"{jid.User}@{jid.Server}"
    ts = now_iso()
    contact = await db.contacts.find_one_and_update(
        {"device_id": device_id, "jid": chat_jid},
        {"$setOnInsert": {"id": new_id(), "phone": jid.User, "name": jid.User, "tags": [], "created_at": ts}},
        upsert=True, projection={"_id": 0}, return_document=True)
    conv = await db.conversations.find_one_and_update(
        {"device_id": device_id, "chat_jid": chat_jid},
        {"$setOnInsert": {"id": new_id(), "contact_id": contact["id"], "contact_name": contact["name"], "phone": jid.User,
                          "assigned_agent_id": None, "assigned_agent_name": None, "handoff": False,
                          "automation_paused": False, "unread": 0, "created_at": ts, "last_message_at": ts}},
        upsert=True, projection={"_id": 0}, return_document=True)
    return conv, contact


def _pick(reply: str, opts: list[str]) -> int | None:
    r = (reply or "").strip().lower()
    if r.isdigit() and 1 <= int(r) <= len(opts):
        return int(r) - 1
    for i, o in enumerate(opts):
        if r and (r == o.lower() or o.lower() in r):
            return i
    return None


async def run_automation(conv_id: str, incoming: dict):
    # two quick messages must be handled in order, not both at once
    async with conv_lock(conv_id):
        await _automate(conv_id, incoming)


async def _automate(conv_id: str, incoming: dict):
    try:
        conv = await db.conversations.find_one({"id": conv_id}, {"_id": 0})
        if conv.get("handoff") or conv.get("automation_paused"):
            await log_event("workflow", "Automation dilewati: handoff/pause aktif", "info", conv["device_id"], {"conversation_id": conv_id})
            return
        contact = await db.contacts.find_one({"id": conv["contact_id"]}, {"_id": 0}) or {}
        w = conv.get("flow_wait")
        if w and w.get("at", "") >= (datetime.now(timezone.utc) - timedelta(hours=WAIT_HOURS)).isoformat():
            wf = await db.workflow_definitions.find_one({"id": w["workflow_id"], "active": True}, {"_id": 0})
            if wf:
                await execute_workflow(wf, conv, contact, incoming, resume=w)
                return
        since = (datetime.now(timezone.utc) - timedelta(seconds=LOOP_WINDOW_SEC)).isoformat()
        flows = await db.workflow_definitions.find({"active": True}, {"_id": 0}).sort("priority", 1).to_list(200)
        for wf in flows:
            if wf.get("device_ids") and conv["device_id"] not in wf["device_ids"]:
                continue
            if trigger_match(wf, incoming) and all(check_condition(c, contact, incoming) for c in wf.get("conditions", [])):
                recent = await db.workflow_runs.count_documents({"conversation_id": conv_id, "workflow_id": wf["id"], "started_at": {"$gte": since}})
                if recent >= LOOP_MAX_RUNS:
                    await log_event("workflow", f"Loop protection: workflow '{wf['name']}' >{LOOP_MAX_RUNS} run dalam {LOOP_WINDOW_SEC}s, ditahan", "warn",
                                    conv["device_id"], {"conversation_id": conv_id})
                    return
                await execute_workflow(wf, conv, contact, incoming)
                return
        ai = await get_ai_settings()
        if ai["enabled"] and (ai["mode"] == "all" or keyword_match(incoming.get("text"), ai["keywords"])):
            await ai_reply(conv, incoming, ai)
    except Exception as exc:
        await log_event("error", f"Automation error: {exc}", "error", incoming.get("device_id"))


async def _post_signed(url: str, payload: dict, secret: str | None):
    body = json.dumps(payload, default=str)
    ts = str(int(datetime.now(timezone.utc).timestamp()))
    headers = {"Content-Type": "application/json", "X-WAC-Timestamp": ts}
    if secret:
        headers["X-WAC-Signature"] = sign(secret, ts, body)
    async with httpx.AsyncClient(timeout=10) as hc:
        r = await hc.post(url, content=body, headers=headers)
    if r.status_code >= 400:
        raise RuntimeError(f"HTTP {r.status_code}")
    return r.status_code


async def _handoff_active(conv_id: str) -> bool:
    c = await db.conversations.find_one({"id": conv_id}, {"_id": 0, "handoff": 1, "automation_paused": 1})
    return bool(c and (c.get("handoff") or c.get("automation_paused")))


MONTHS = {"jan": 1, "feb": 2, "mar": 3, "apr": 4, "mei": 5, "may": 5, "jun": 6, "jul": 7, "agu": 8, "agt": 8, "aug": 8,
          "sep": 9, "okt": 10, "oct": 10, "nov": 11, "des": 12, "dec": 12}


def parse_date(text: str | None):
    t = (text or "").lower()
    today = datetime.now(ZoneInfo(TIMEZONE)).date()
    try:
        if m := re.search(r"(\d{4})-(\d{1,2})-(\d{1,2})", t):
            return date(int(m[1]), int(m[2]), int(m[3]))
        if m := re.search(r"\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b", t):
            y = int(m[3]) if m[3] else today.year
            return date(y + 2000 if y < 100 else y, int(m[2]), int(m[1]))
        if m := re.search(r"\b(\d{1,2})\s+([a-z]{3})[a-z]*\.?(?:\s+(\d{4}))?", t):
            if m[2] in MONTHS:
                d = date(int(m[3]) if m[3] else today.year, MONTHS[m[2]], int(m[1]))
                return d if m[3] or d >= today else date(d.year + 1, d.month, d.day)
    except ValueError:
        return None
    return None


def _graph(wf: dict):
    nodes = {n["id"]: n for n in wf.get("nodes") or []}
    if nodes:
        edges = wf.get("edges") or []
        trig = next((n for n in nodes.values() if (n.get("data") or {}).get("type") == "trigger"), None)
        return nodes, edges, _next(edges, trig["id"], None) if trig else None
    steps = wf.get("steps") or []
    nodes = {f"s{i}": {"id": f"s{i}", "data": {"type": s["type"], "params": s.get("params") or {}}} for i, s in enumerate(steps)}
    edges = [{"source": f"s{i}", "target": f"s{i + 1}"} for i in range(len(steps) - 1)]
    return nodes, edges, "s0" if steps else None


def _next(edges: list, src: str, branch: str | None):
    nxt = _nexts(edges, src, branch)
    return nxt[0] if nxt else None


def _nexts(edges: list, src: str, branch: str | None) -> list:
    return [e.get("target") for e in edges
            if e.get("source") == src and (branch is None or (e.get("sourceHandle") or "yes") == branch)]


async def execute_workflow(wf: dict, conv: dict, contact: dict, incoming: dict, resume: dict | None = None, init_vars: dict | None = None):
    run = {"id": new_id(), "workflow_id": wf["id"], "workflow_name": wf["name"], "conversation_id": conv["id"],
           "device_id": conv["device_id"], "message_id": incoming.get("id"), "status": "running", "steps": [],
           "error": None, "started_at": now_iso(), "finished_at": None, "resumed": bool(resume)}
    await db.workflow_runs.insert_one(run)
    status, error = "completed", None
    nodes, edges, cur = _graph(wf)
    ctx: dict = {"vars": dict(init_vars or {})}
    pending: list = []
    trig = next((n for n in nodes.values() if (n.get("data") or {}).get("type") == "trigger"), None)
    if trig:
        firsts = _nexts(edges, trig["id"], None)
        pending = [(t, copy.deepcopy(ctx)) for t in firsts[1:]]
    reply_for = None
    if resume:
        cur, ctx, pending, reply_for = resume["node_id"], resume.get("ctx") or {"vars": {}}, [tuple(x) for x in resume.get("pending") or []], resume["node_id"]
    await db.conversations.update_one({"id": conv["id"]}, {"$unset": {"flow_wait": ""}})
    R = lambda s: render(s, contact, incoming, ctx.get("vars"))  # noqa: E731
    i = -1
    while cur or pending:
        if not cur:
            cur, ctx = pending.pop(0)
        i += 1
        if i >= MAX_STEPS:
            status, error = "failed", f"Melebihi {MAX_STEPS} langkah (loop protection)"
            break
        node = nodes.get(cur)
        if not node:
            cur = None
            continue
        t, p = (node.get("data") or {}).get("type"), (node.get("data") or {}).get("params") or {}
        entry = {"index": i, "node_id": cur, "type": t, "status": "ok", "detail": None, "at": now_iso()}
        branch = None
        try:
            if t in SEND_TYPES and await _handoff_active(conv["id"]):
                entry.update(status="stopped", detail="Handoff aktif, automation dihentikan")
                status = "stopped"
                await _push_step(run["id"], entry)
                break
            if t in INPUT_TYPES:
                got = (incoming.get("text") or "") if cur == reply_for else None
                reply_for = None
                res = await _input_step(t, p, ctx, got, conv, contact, incoming, R, wf)
                if res == "wait":
                    entry.update(status="waiting", detail="menunggu balasan pelanggan")
                    await _push_step(run["id"], entry)
                    await db.conversations.update_one({"id": conv["id"]}, {"$set": {"flow_wait": {
                        "workflow_id": wf["id"], "node_id": cur, "ctx": ctx, "pending": [list(x) for x in pending], "at": now_iso()}}})
                    status = "waiting"
                    break
                branch, entry["detail"] = res
            elif t == "greeting":
                done = wf["id"] in (contact.get("greeted") or [])
                if done and p.get("once", True):
                    entry["detail"] = "sudah pernah disapa"
                else:
                    m = await send_and_store(conv, "text", "workflow", R(p.get("text") or "Halo {{name}}!"))
                    if m["status"] == "failed":
                        raise RuntimeError(m["error"])
                    await db.contacts.update_one({"id": contact["id"]}, {"$addToSet": {"greeted": wf["id"]}})
            elif t in ("send_wa_client", "send_wa_artist", "send_wa_assistant"):
                target = conv
                if t != "send_wa_client":
                    if not p.get("phone"):
                        raise RuntimeError("Nomor tujuan belum diisi")
                    target, _ = await conv_for_phone(conv["device_id"], p["phone"])
                m = await send_and_store(target, "text", "workflow", R(p.get("text")))
                if m["status"] == "failed":
                    raise RuntimeError(m["error"])
                entry["detail"] = target.get("phone") or target["chat_jid"]
            elif t == "send_text":
                m = await send_and_store(conv, "text", "workflow", with_menu(R(p.get("text")), p.get("options")))
                if m["status"] == "failed":
                    raise RuntimeError(m["error"])
            elif t in ("send_image", "send_document"):
                kind = t.split("_")[1]
                m = await send_and_store(conv, kind, "workflow", R(p.get("caption")), url=p.get("url"), filename=p.get("filename"))
                if m["status"] == "failed":
                    raise RuntimeError(m["error"])
            elif t == "set_tag":
                tag = (p.get("tag") or "").strip()
                if tag:
                    await db.contacts.update_one({"id": contact["id"]}, {"$addToSet": {"tags": tag}})
                    contact.setdefault("tags", []).append(tag)
                entry["detail"] = tag
            elif t == "delay":
                secs = max(0, min(int(p.get("seconds") or 0), 300))
                await asyncio.sleep(secs)
                entry["detail"] = f"{secs}s"
            elif t == "call_webhook":
                entry["detail"] = await _post_signed(p.get("url"), {"event": "workflow.call", "workflow_id": wf["id"], "conversation_id": conv["id"],
                                                                     "contact": {"phone": contact.get("phone"), "name": contact.get("name"), "tags": contact.get("tags")},
                                                                     "message": {"text": incoming.get("text"), "type": incoming.get("type")}}, p.get("secret"))
            elif t == "ai_knowledge":
                ctx["kb"] = {"text": p.get("text") or "", "agent_id": p.get("agent_id"), "mode": p.get("mode") or "only", "unknown_action": p.get("unknown_action") or "fallback"}
                entry["detail"] = f"{len(ctx['kb']['text'])} karakter, mode {ctx['kb']['mode']}"
            elif t == "ai_reply":
                ok = await ai_reply(conv, incoming, await get_ai_settings(), force=True, kb=ctx.get("kb"), workflow_name=wf["name"])
                entry["detail"] = "replied" if ok else "fallback/skip"
            elif t == "assign_agent":
                agent = await db.users.find_one({"user_id": p.get("agent_id")}, {"_id": 0})
                if not agent:
                    raise RuntimeError("Agent tidak ditemukan")
                await assign(conv["id"], agent, None)
                entry["detail"] = agent.get("name")
            elif t == "handoff":
                await db.conversations.update_one({"id": conv["id"]}, {"$set": {"handoff": True, "automation_paused": True, "handoff_at": now_iso()}})
                await log_event("workflow", "Handoff ke manusia via workflow", "info", conv["device_id"], {"conversation_id": conv["id"]})
                if p.get("text"):
                    await send_and_store(conv, "text", "workflow", R(p["text"]))
                await _push_step(run["id"], entry)
                if status != "failed":
                    status = "stopped"
                cur = None
                continue
            elif t == "condition":
                branch = "yes" if check_condition(p, contact, incoming) else "no"
                entry["detail"] = branch
            elif t == "check_calendar":
                d = date.fromisoformat(ctx["date"]) if ctx.get("date") else parse_date(incoming.get("text"))
                if not d:
                    branch, entry["detail"] = "no", "tanggal tidak ditemukan di pesan"
                else:
                    ctx["date"] = d.isoformat()
                    free = await gapi.is_day_free(d, p.get("calendar_id") or "primary")
                    branch, entry["detail"] = ("yes" if free else "no"), f"{d.isoformat()} {'kosong' if free else 'terisi'}"
            elif t == "create_event":
                d = date.fromisoformat(ctx["date"]) if ctx.get("date") else parse_date(incoming.get("text"))
                if not d:
                    raise RuntimeError("Tanggal acara tidak ditemukan di pesan")
                ev = await gapi.create_event({"summary": R(p.get("title") or "Booking {{name}}"),
                                              "description": f"WhatsApp +{contact.get('phone')}: {incoming.get('text')}",
                                              "start": d.isoformat(), "all_day": True}, p.get("calendar_id") or "primary")
                entry["detail"] = f"{d.isoformat()} {ev.get('id', '')}"
            elif t == "send_ratecard":
                if not p.get("spreadsheet_id"):
                    raise RuntimeError("File ratecard belum dipilih")
                text = await gapi.ratecard_text(p["spreadsheet_id"], p.get("tab"), R(p.get("intro")))
                m = await send_and_store(conv, "text", "workflow", text)
                if m["status"] == "failed":
                    raise RuntimeError(m["error"])
            elif t == "stop":
                await _push_step(run["id"], entry)
                if status != "failed":
                    status = "stopped"
                cur = None
                continue
            else:
                raise RuntimeError(f"Step tidak dikenal: {t}")
            await _push_step(run["id"], entry)
            nxt = _nexts(edges, cur, branch)
            pending = [(n, dict(ctx)) for n in nxt[1:]] + pending
            cur = nxt[0] if nxt else None
        except Exception as exc:
            entry.update(status="failed", detail=str(exc)[:300])
            await _push_step(run["id"], entry)
            status, error = "failed", f"Step {i + 1} ({t}): {exc}"
            cur = None
    await db.workflow_runs.update_one({"id": run["id"]}, {"$set": {"status": status, "error": error, "finished_at": now_iso()}})
    level = "error" if status == "failed" else "info"
    await log_event("workflow", f"Workflow '{wf['name']}' {status}" + (f": {error}" if error else ""), level, conv["device_id"], {"run_id": run["id"]})
    if error:
        await log_event("error", f"Workflow '{wf['name']}' gagal: {error}", "error", conv["device_id"])


async def _push_step(run_id: str, entry: dict):
    await db.workflow_runs.update_one({"id": run_id}, {"$push": {"steps": entry}})


async def _say(conv: dict, text: str):
    m = await send_and_store(conv, "text", "workflow", text)
    if m["status"] == "failed":
        raise RuntimeError(m["error"])


async def _input_step(t: str, p: dict, ctx: dict, got: str | None, conv: dict, contact: dict, incoming: dict, R, wf: dict):
    v = ctx.setdefault("vars", {})
    if t == "ask_question":
        if got is None:
            await _say(conv, R(p.get("text") or "Boleh dijelaskan kebutuhan Anda?"))
            return "wait"
        v[p.get("var") or "answer"] = got
        return None, got[:80]
    if t == "date_picker":
        if got is None:
            await _say(conv, R(p.get("text") or "Tanggal berapa acaranya? Contoh: 25/12/2026"))
            return "wait"
        d = parse_date(got)
        if not d:
            await _say(conv, R(p.get("retry_text") or "Maaf, tanggalnya belum terbaca. Kirim dengan format 25/12/2026 ya."))
            return "wait"
        ctx["date"] = d.isoformat()
        v[p.get("var") or "date"] = d.strftime("%d/%m/%Y")
        return None, d.isoformat()
    if t in ("buttons", "offer_package"):
        opts = [o.strip() for o in (p.get("options") or []) if o and o.strip()]
        intro = p.get("text") or ("Berikut paket kami:" if t == "offer_package" else "Silakan pilih:")
        if got is None:
            await _say(conv, with_menu(R(intro), opts))
            return "wait"
        idx = _pick(got, opts)
        if idx is None:
            await _say(conv, with_menu("Maaf, pilihan belum dikenali. " + R(intro), opts))
            return "wait"
        v[p.get("var") or ("package" if t == "offer_package" else "choice")] = opts[idx]
        return (f"opt{idx}" if t == "buttons" else None), opts[idx]
    if t == "form":
        fields = [f for f in (p.get("fields") or []) if (f.get("label") or "").strip()]
        if not fields:
            return None, "form kosong"
        if got is None:
            ctx["_fi"] = 0
            await _say(conv, R(f"{p.get('text') or 'Mohon isi data berikut ya.'}\n\n{fields[0]['label']}"))
            return "wait"
        fi = min(int(ctx.get("_fi") or 0), len(fields) - 1)
        v[fields[fi].get("var") or f"field{fi + 1}"] = got
        if fi + 1 < len(fields):
            ctx["_fi"] = fi + 1
            await _say(conv, R(fields[fi + 1]["label"]))
            return "wait"
        ctx.pop("_fi", None)
        return None, f"{len(fields)} isian"
    deal = [k.strip() for k in (p.get("deal_keywords") or "deal, setuju, sepakat").split(",") if k.strip()]
    nodeal = [k.strip() for k in (p.get("cancel_keywords") or "batal, tidak jadi, gak jadi").split(",") if k.strip()]
    if got is not None:
        if keyword_match(got, nodeal):
            return "no", "tidak deal"
        if keyword_match(got, deal):
            v["deal"] = got
            return "yes", "deal"
        ctx["_round"] = int(ctx.get("_round") or 0) + 1
        if ctx["_round"] >= int(p.get("rounds") or 3):
            ctx.pop("_round", None)
            return "no", "batas putaran negosiasi"
    else:
        ctx["_round"] = 0
    rules = (f"Kamu sedang bernegosiasi harga dengan pelanggan.\nPenawaran: {R(p.get('offer') or '-')}\n"
             f"Harga normal: {p.get('price') or '-'}. Harga terendah yang boleh diberikan: {p.get('min_price') or '-'}.\n"
             "Jangan pernah menawarkan di bawah harga terendah. Jika pelanggan setuju, minta ia membalas 'deal'.")
    ok = await ai_reply(conv, incoming, await get_ai_settings(), force=True,
                        kb={"text": rules, "agent_id": p.get("agent_id"), "mode": "general"}, workflow_name=wf["name"])
    if not ok:
        return "no", "AI tidak membalas"
    return "wait"


async def assign(conv_id: str, agent: dict | None, by: dict | None):
    await db.conversations.update_one({"id": conv_id}, {"$set": {
        "assigned_agent_id": agent["user_id"] if agent else None, "assigned_agent_name": agent.get("name") if agent else None}})
    await db.assignments.insert_one({"id": new_id(), "conversation_id": conv_id, "agent_id": agent["user_id"] if agent else None,
                                     "agent_name": agent.get("name") if agent else None,
                                     "assigned_by": (by or {}).get("user_id", "workflow"), "created_at": now_iso()})


# ---------- AI ----------
async def ai_reply(conv: dict, incoming: dict, ai: dict, force: bool = False, kb: dict | None = None, workflow_name: str | None = None) -> bool:
    if not ai["enabled"]:
        return False
    if ai["pause_on_handoff"] and await _handoff_active(conv["id"]):
        return False
    import ai_agents
    agent = await ai_agents.get_agent((kb or {}).get("agent_id"))
    if not agent:
        await log_event("error", "Tidak ada AI agent aktif", "error", conv["device_id"])
        return False
    limit = max(1, min(int(agent.get("context_limit") or 10), 50))
    hist = await db.messages.find({"conversation_id": conv["id"]}, {"_id": 0, "direction": 1, "text": 1, "type": 1}) \
        .sort("created_at", -1).limit(limit).to_list(limit)
    lines = [f"{'Pelanggan' if h['direction'] == 'in' else 'Kami'}: {h.get('text') or '[' + h['type'] + ']'}" for h in reversed(hist)]
    max_chars = max(50, min(int(agent.get("max_output_chars") or 500), 4000))
    system = f"{agent.get('prompt') or ai['prompt_template']}\nBatasi jawaban maksimal {max_chars} karakter. Jawab sebagai teks biasa tanpa markdown."
    if kb and kb.get("text"):
        rule = ("Jawab HANYA berdasarkan KNOWLEDGE di bawah. Jika jawabannya tidak ada di knowledge, balas persis: [TIDAK_TAHU]"
                if kb.get("mode", "only") == "only" else "Utamakan KNOWLEDGE di bawah, boleh dilengkapi pengetahuan umum.")
        system += f"\n\n{rule}\n\nKNOWLEDGE:\n{kb['text'][:30000]}"
    prompt = "Riwayat percakapan:\n" + "\n".join(lines) + "\n\nTulis balasan untuk pesan terakhir pelanggan."
    reply, task = "", "ai_reply_workflow" if force else "ai_reply_auto"
    try:
        text, tin, tout = await asyncio.wait_for(ai_agents.call_agent(agent, system, prompt, max_chars), timeout=60)
        reply = text.strip()[:max_chars]
        await ai_agents.record_usage(agent, task, tin, tout, conv["device_id"], conv["id"], workflow_name)
    except Exception as exc:
        await ai_agents.record_usage(agent, task, 0, 0, conv["device_id"], conv["id"], workflow_name, ok=False)
        await log_event("error", f"AI reply gagal ({agent['name']}): {str(exc)[:300]}", "error", conv["device_id"], {"conversation_id": conv["id"]})
    if "[TIDAK_TAHU]" in reply:
        reply = ""
        if kb and kb.get("unknown_action") == "handoff":
            await db.conversations.update_one({"id": conv["id"]}, {"$set": {"handoff": True, "automation_paused": True, "handoff_at": now_iso()}})
    ai = {**ai, "fallback_text": agent.get("fallback_text") or ai.get("fallback_text")}
    if ai["pause_on_handoff"] and await _handoff_active(conv["id"]):
        await log_event("workflow", "AI reply dibatalkan: handoff aktif saat AI memproses", "info", conv["device_id"], {"conversation_id": conv["id"]})
        return False
    if not reply:
        if ai.get("fallback_text"):
            await send_and_store(conv, "text", "ai", ai["fallback_text"])
            await log_event("workflow", "AI fallback dikirim", "warn", conv["device_id"], {"conversation_id": conv["id"]})
        return False
    m = await send_and_store(conv, "text", "ai", reply)
    await log_event("workflow", "AI reply terkirim" if m["status"] == "sent" else "AI reply gagal dikirim",
                    "info" if m["status"] == "sent" else "error", conv["device_id"], {"conversation_id": conv["id"]})
    return m["status"] == "sent"


manager.on_message = on_wa_message
manager.on_status = on_device_status
