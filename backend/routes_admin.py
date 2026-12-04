import hashlib
import re
import secrets
from datetime import datetime, time, timezone
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

import engine
from config import TIMEZONE
from core import (db, log_event, new_id, now_iso, current_member, require_admin, ROLES, RANK, IN_ENV, effective_role)
from wa_manager import manager

router = APIRouter(prefix="/api")
P = {"_id": 0}


def audit(member: dict, message: str, meta: dict | None = None, device_id: str | None = None):
    return log_event("audit", f"{member.get('name') or member['user_id']}: {message}", "info", device_id, meta)


@router.get("/me")
async def me(member: dict = Depends(current_member)):
    return {k: member.get(k) for k in ("user_id", "email", "name", "role")}


# ---------- Users ----------
@router.get("/users")
async def list_users(admin: dict = Depends(require_admin)):
    people = await db.users.find(IN_ENV, P).to_list(1000)
    return {"roles": [r for r in ROLES if RANK[r] <= RANK[admin["role"]]],
            "users": [{**p, "role": effective_role(p.get("role"))} for p in people]}


class RoleIn(BaseModel):
    role: str


@router.patch("/users/{user_id}/role")
async def set_role(user_id: str, body: RoleIn, admin: dict = Depends(require_admin)):
    if body.role not in ROLES or RANK[body.role] > RANK[admin["role"]]:
        raise HTTPException(403, "Not allowed")
    target = await db.users.find_one({"user_id": user_id, **IN_ENV}, P)
    if target is None:
        raise HTTPException(404, "Not found")
    if (effective_role(target.get("role")) == "master_admin" and body.role != "master_admin"
            and await db.users.count_documents({"role": "master_admin", **IN_ENV}) <= 1):
        raise HTTPException(409, "Minimal harus ada satu master admin")
    await db.users.update_one({"user_id": user_id}, {"$set": {"role": body.role}})
    await audit(admin, f"ubah role {target.get('email')} -> {body.role}")
    return {"user_id": user_id, "role": body.role}


# ---------- Dashboard ----------
@router.get("/dashboard")
async def dashboard(_: dict = Depends(require_admin)):
    zone = ZoneInfo(TIMEZONE)
    start = datetime.combine(datetime.now(zone).date(), time.min, zone).astimezone(timezone.utc).isoformat()
    total = await db.devices.count_documents({})
    connected = await db.devices.count_documents({"status": "connected"})
    disconnected = await db.devices.count_documents({"status": {"$in": ["disconnected", "error", "reconnecting"]}})
    return {
        "total_devices": total, "connected_devices": connected, "disconnected_devices": disconnected,
        "messages_today": await db.messages.count_documents({"created_at": {"$gte": start}}),
        "active_workflows": await db.workflow_definitions.count_documents({"active": True}),
        "handoff_conversations": await db.conversations.count_documents({"handoff": True}),
        "recent_errors": await db.event_logs.find({"level": "error", "category": "error"}, P).sort("created_at", -1).limit(8).to_list(8),
        "recent_disconnects": await db.event_logs.find({"category": "device", "meta.status": {"$in": ["disconnected", "error", "reconnecting"]}}, P)
        .sort("created_at", -1).limit(8).to_list(8),
        "devices": await db.devices.find({}, {"_id": 0, "id": 1, "name": 1, "status": 1, "phone": 1, "last_seen": 1}).to_list(200),
    }


# ---------- Devices ----------
class DeviceIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    notes: str = ""


def _with_live(dev: dict) -> dict:
    return {**dev, "has_session": manager.session_path(dev["id"]).exists(), "client_running": dev["id"] in manager.clients}


@router.get("/devices")
async def list_devices(_: dict = Depends(require_admin)):
    devs = await db.devices.find({}, P).sort("created_at", 1).to_list(500)
    return [_with_live(d) for d in devs]


@router.post("/devices")
async def create_device(body: DeviceIn, member: dict = Depends(require_admin)):
    dev = {"id": new_id(), "name": body.name, "notes": body.notes, "status": "new", "phone": None, "push_name": None,
           "last_seen": None, "last_error": None, "created_at": now_iso(), "updated_at": now_iso()}
    await db.devices.insert_one(dev)
    dev.pop("_id", None)
    await audit(member, f"tambah device {body.name}", device_id=dev["id"])
    return _with_live(dev)


async def _device(device_id: str) -> dict:
    dev = await db.devices.find_one({"id": device_id}, P)
    if not dev:
        raise HTTPException(404, "Device tidak ditemukan")
    return dev


@router.get("/devices/{device_id}")
async def get_device(device_id: str, _: dict = Depends(require_admin)):
    dev = await _device(device_id)
    sessions = await db.device_sessions.find({"device_id": device_id}, P).sort("started_at", -1).limit(20).to_list(20)
    stats = {"messages_in": await db.messages.count_documents({"device_id": device_id, "direction": "in"}),
             "messages_out": await db.messages.count_documents({"device_id": device_id, "direction": "out"}),
             "tokens": await db.api_tokens.count_documents({"device_id": device_id, "status": "active"})}
    return {**_with_live(dev), "sessions": sessions, "stats": stats}


@router.patch("/devices/{device_id}")
async def update_device(device_id: str, body: DeviceIn, member: dict = Depends(require_admin)):
    await _device(device_id)
    await db.devices.update_one({"id": device_id}, {"$set": {"name": body.name, "notes": body.notes, "updated_at": now_iso()}})
    await audit(member, f"ubah device {body.name}", device_id=device_id)
    return await get_device(device_id, member)


@router.post("/devices/{device_id}/connect")
async def connect_device(device_id: str, member: dict = Depends(require_admin)):
    await _device(device_id)
    try:
        await manager.start(device_id)
    except Exception as exc:
        await manager.set_status(device_id, "error", f"Gagal connect: {exc}")
        raise HTTPException(502, f"Gagal connect: {exc}")
    await audit(member, "connect device", device_id=device_id)
    return {"ok": True}


@router.post("/devices/{device_id}/reconnect")
async def reconnect_device(device_id: str, fresh: bool = False, member: dict = Depends(require_admin)):
    await _device(device_id)
    try:
        await manager.start(device_id, fresh=fresh)
    except Exception as exc:
        await manager.set_status(device_id, "error", f"Gagal reconnect: {exc}")
        raise HTTPException(502, f"Gagal reconnect: {exc}")
    await audit(member, "reconnect device" + (" (QR baru)" if fresh else ""), device_id=device_id)
    return {"ok": True}


@router.post("/devices/{device_id}/disconnect")
async def disconnect_device(device_id: str, logout: bool = False, member: dict = Depends(require_admin)):
    await _device(device_id)
    if logout:
        await manager.logout(device_id)
    else:
        await manager.stop(device_id)
    await manager.set_status(device_id, "disconnected", "Logout manual" if logout else "Diputus manual")
    await audit(member, "disconnect device" + (" + logout" if logout else ""), device_id=device_id)
    return {"ok": True}


@router.delete("/devices/{device_id}")
async def delete_device(device_id: str, member: dict = Depends(require_admin)):
    dev = await _device(device_id)
    await manager.logout(device_id)
    await db.devices.delete_one({"id": device_id})
    await db.api_tokens.update_many({"device_id": device_id}, {"$set": {"status": "revoked", "revoked_at": now_iso()}})
    await audit(member, f"hapus device {dev['name']}", device_id=device_id)
    return {"ok": True}


@router.get("/devices/{device_id}/qr")
async def device_qr(device_id: str, _: dict = Depends(require_admin)):
    dev = await _device(device_id)
    return {"status": dev["status"], "qr": manager.qr.get(device_id), "qr_updated_at": dev.get("qr_updated_at"),
            "phone": dev.get("phone"), "last_error": dev.get("last_error")}


# ---------- Tokens ----------
def _hash(tok: str) -> str:
    return hashlib.sha256(tok.encode()).hexdigest()


def _new_token() -> str:
    return "wac_" + secrets.token_urlsafe(32)


class TokenIn(BaseModel):
    device_id: str
    name: str = Field(min_length=1, max_length=80)


@router.get("/tokens")
async def list_tokens(_: dict = Depends(require_admin)):
    toks = await db.api_tokens.find({}, {"_id": 0, "token_hash": 0}).sort("created_at", -1).to_list(500)
    names = {d["id"]: d["name"] for d in await db.devices.find({}, {"_id": 0, "id": 1, "name": 1}).to_list(500)}
    return [{**t, "device_name": names.get(t["device_id"], "(dihapus)")} for t in toks]


@router.post("/tokens")
async def create_token(body: TokenIn, member: dict = Depends(require_admin)):
    await _device(body.device_id)
    tok = _new_token()
    doc = {"id": new_id(), "device_id": body.device_id, "name": body.name, "token_hash": _hash(tok), "prefix": tok[:10],
           "status": "active", "created_at": now_iso(), "rotated_at": None, "revoked_at": None,
           "last_used_at": None, "last_used_ip": None, "last_used_path": None, "use_count": 0}
    await db.api_tokens.insert_one(doc)
    await audit(member, f"buat token {body.name} ({doc['prefix']}…)", device_id=body.device_id)
    return {"id": doc["id"], "token": tok, "prefix": doc["prefix"]}


@router.post("/tokens/{token_id}/rotate")
async def rotate_token(token_id: str, member: dict = Depends(require_admin)):
    t = await db.api_tokens.find_one({"id": token_id, "status": "active"}, P)
    if not t:
        raise HTTPException(404, "Token tidak ditemukan / sudah dicabut")
    tok = _new_token()
    await db.api_tokens.update_one({"id": token_id}, {"$set": {"token_hash": _hash(tok), "prefix": tok[:10], "rotated_at": now_iso()}})
    await audit(member, f"rotate token {t['name']}", device_id=t["device_id"])
    return {"id": token_id, "token": tok, "prefix": tok[:10]}


@router.post("/tokens/{token_id}/revoke")
async def revoke_token(token_id: str, member: dict = Depends(require_admin)):
    t = await db.api_tokens.find_one({"id": token_id}, P)
    if not t:
        raise HTTPException(404, "Token tidak ditemukan")
    await db.api_tokens.update_one({"id": token_id}, {"$set": {"status": "revoked", "revoked_at": now_iso()}})
    await audit(member, f"revoke token {t['name']}", device_id=t["device_id"])
    return {"ok": True}


# ---------- Webhooks ----------
class WebhookIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    url: str = Field(pattern=r"^https?://")
    events: list[Literal["message.incoming", "device.status"]] = ["message.incoming", "device.status"]
    device_ids: list[str] = []
    active: bool = True


@router.get("/webhooks")
async def list_webhooks(_: dict = Depends(require_admin)):
    return await db.webhook_configs.find({}, P).sort("created_at", -1).to_list(200)


@router.post("/webhooks")
async def create_webhook(body: WebhookIn, member: dict = Depends(require_admin)):
    doc = {"id": new_id(), **body.model_dump(), "secret": "whsec_" + secrets.token_urlsafe(24), "created_at": now_iso()}
    await db.webhook_configs.insert_one(doc)
    doc.pop("_id", None)
    await audit(member, f"buat webhook {body.name}")
    return doc


@router.put("/webhooks/{hook_id}")
async def update_webhook(hook_id: str, body: WebhookIn, member: dict = Depends(require_admin)):
    r = await db.webhook_configs.update_one({"id": hook_id}, {"$set": {**body.model_dump(), "updated_at": now_iso()}})
    if not r.matched_count:
        raise HTTPException(404, "Webhook tidak ditemukan")
    await audit(member, f"ubah webhook {body.name}")
    return await db.webhook_configs.find_one({"id": hook_id}, P)


@router.post("/webhooks/{hook_id}/rotate-secret")
async def rotate_secret(hook_id: str, member: dict = Depends(require_admin)):
    sec = "whsec_" + secrets.token_urlsafe(24)
    r = await db.webhook_configs.update_one({"id": hook_id}, {"$set": {"secret": sec}})
    if not r.matched_count:
        raise HTTPException(404, "Webhook tidak ditemukan")
    await audit(member, "rotate secret webhook")
    return {"secret": sec}


@router.delete("/webhooks/{hook_id}")
async def delete_webhook(hook_id: str, member: dict = Depends(require_admin)):
    await db.webhook_configs.delete_one({"id": hook_id})
    await audit(member, "hapus webhook")
    return {"ok": True}


@router.post("/webhooks/{hook_id}/test")
async def test_webhook(hook_id: str, _: dict = Depends(require_admin)):
    h = await db.webhook_configs.find_one({"id": hook_id}, P)
    if not h:
        raise HTTPException(404, "Webhook tidak ditemukan")
    eid = f"test:{new_id()}"
    d = {"id": new_id(), "webhook_id": h["id"], "webhook_name": h["name"], "url": h["url"], "event": "webhook.test",
         "event_id": eid, "payload": {"event": "webhook.test", "event_id": eid, "device_id": None, "timestamp": now_iso(), "data": {"ping": True}},
         "status": "pending", "attempts": 0, "response_code": None, "error": None, "created_at": now_iso(), "updated_at": now_iso()}
    await db.webhook_deliveries.insert_one(d)
    await engine.deliver(d["id"], max_attempts=1)
    return await db.webhook_deliveries.find_one({"id": d["id"]}, P)


@router.get("/webhook-deliveries")
async def list_deliveries(webhook_id: str | None = None, status: str | None = None, limit: int = Query(100, le=500),
                          _: dict = Depends(require_admin)):
    q = {k: v for k, v in {"webhook_id": webhook_id, "status": status}.items() if v}
    return await db.webhook_deliveries.find(q, P).sort("created_at", -1).limit(limit).to_list(limit)


@router.post("/webhook-deliveries/{delivery_id}/retry")
async def retry_delivery(delivery_id: str, member: dict = Depends(require_admin)):
    d = await db.webhook_deliveries.find_one({"id": delivery_id}, P)
    if not d:
        raise HTTPException(404, "Delivery tidak ditemukan")
    await engine.deliver(delivery_id, max_attempts=1)
    await audit(member, f"retry webhook delivery {d['event']}")
    return await db.webhook_deliveries.find_one({"id": delivery_id}, P)


# ---------- Workflows ----------
StepType = Literal["send_text", "send_image", "send_document", "set_tag", "delay", "call_webhook", "ai_reply",
                   "assign_agent", "handoff", "stop", "send_ratecard", "create_event"]


class Step(BaseModel):
    type: StepType
    params: dict = {}


class Condition(BaseModel):
    type: Literal["keyword_contains", "has_tag", "business_hours"]
    value: str = ""
    negate: bool = False
    start: str | None = None
    end: str | None = None
    days: list[int] | None = None
    timezone: str | None = None


class Trigger(BaseModel):
    type: Literal["incoming_message", "keyword", "form"] = "keyword"
    keywords: list[str] = []
    match: Literal["contains", "exact", "starts_with"] = "contains"


class WorkflowIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    description: str = ""
    active: bool = False
    priority: int = 100
    device_ids: list[str] = []
    trigger: Trigger
    conditions: list[Condition] = []
    steps: list[Step] = Field(default=[], max_length=25)
    nodes: list[dict] = Field(default=[], max_length=60)
    edges: list[dict] = Field(default=[], max_length=120)


@router.get("/workflows")
async def list_workflows(_: dict = Depends(require_admin)):
    return await db.workflow_definitions.find({}, P).sort([("priority", 1), ("created_at", 1)]).to_list(500)


@router.post("/workflows")
async def create_workflow(body: WorkflowIn, member: dict = Depends(require_admin)):
    doc = {"id": new_id(), **body.model_dump(), "created_at": now_iso(), "updated_at": now_iso()}
    await db.workflow_definitions.insert_one(doc)
    doc.pop("_id", None)
    await audit(member, f"buat workflow {body.name}")
    return doc


@router.put("/workflows/{wf_id}")
async def update_workflow(wf_id: str, body: WorkflowIn, member: dict = Depends(require_admin)):
    r = await db.workflow_definitions.update_one({"id": wf_id}, {"$set": {**body.model_dump(), "updated_at": now_iso()}})
    if not r.matched_count:
        raise HTTPException(404, "Workflow tidak ditemukan")
    await audit(member, f"ubah workflow {body.name}")
    return await db.workflow_definitions.find_one({"id": wf_id}, P)


@router.delete("/workflows/{wf_id}")
async def delete_workflow(wf_id: str, member: dict = Depends(require_admin)):
    await db.workflow_definitions.delete_one({"id": wf_id})
    await audit(member, "hapus workflow")
    return {"ok": True}


@router.get("/workflow-runs")
async def list_runs(workflow_id: str | None = None, status: str | None = None, limit: int = Query(100, le=500),
                    _: dict = Depends(require_admin)):
    q = {k: v for k, v in {"workflow_id": workflow_id, "status": status}.items() if v}
    return await db.workflow_runs.find(q, P).sort("started_at", -1).limit(limit).to_list(limit)


# ---------- AI settings ----------
class AISettingsIn(BaseModel):
    enabled: bool
    mode: Literal["all", "keyword"]
    keywords: list[str] = []
    prompt_template: str = Field(min_length=1, max_length=4000)
    context_limit: int = Field(ge=1, le=50)
    max_output_chars: int = Field(ge=50, le=4000)
    pause_on_handoff: bool = True
    fallback_text: str = Field("", max_length=1000)


@router.get("/ai-settings")
async def get_ai(_: dict = Depends(require_admin)):
    return {**(await engine.get_ai_settings()), "model": engine.AI_MODEL[1]}


@router.put("/ai-settings")
async def put_ai(body: AISettingsIn, member: dict = Depends(require_admin)):
    await db.ai_settings.update_one({"id": "global"}, {"$set": {**body.model_dump(), "updated_at": now_iso()}}, upsert=True)
    await audit(member, f"ubah AI settings (enabled={body.enabled})")
    return await get_ai(member)


# ---------- Logs ----------
@router.get("/logs")
async def list_logs(category: str | None = None, level: str | None = None, device_id: str | None = None,
                    q: str | None = None, limit: int = Query(200, le=1000), _: dict = Depends(require_admin)):
    flt = {k: v for k, v in {"category": category, "level": level, "device_id": device_id}.items() if v}
    if q:
        flt["message"] = {"$regex": re.escape(q[:100]), "$options": "i"}
    return await db.event_logs.find(flt, P).sort("created_at", -1).limit(limit).to_list(limit)
