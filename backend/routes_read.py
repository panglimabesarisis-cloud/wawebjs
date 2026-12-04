import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request

import google_api as g
from core import db, log_event, new_id, now_iso, require_admin

router = APIRouter(prefix="/api")
P = {"_id": 0}
# resource -> (collection, projection hiding secrets, date field)
RES = {
    "devices": ("devices", P, "created_at"),
    "contacts": ("contacts", P, "created_at"),
    "conversations": ("conversations", P, "last_message_at"),
    "messages": ("messages", P, "created_at"),
    "workflows": ("workflow_definitions", P, "created_at"),
    "workflow-runs": ("workflow_runs", P, "started_at"),
    "webhooks": ("webhook_configs", {"_id": 0, "secret": 0}, "created_at"),
    "webhook-deliveries": ("webhook_deliveries", P, "created_at"),
    "logs": ("event_logs", P, "created_at"),
    "ai-agents": ("ai_agents", {"_id": 0, "api_key_enc": 0, "key_last4": 0}, "created_at"),
    "ai-settings": ("ai_settings", P, "updated_at"),
    "ai-usage": ("ai_usage", P, "created_at"),
    "users": ("users", {"_id": 0, "user_id": 1, "name": 1, "email": 1, "role": 1}, "created_at"),
    "ratecards": ("ratecard_files", P, "added_at"),
}


def _h(t: str) -> str:
    return hashlib.sha256(t.encode()).hexdigest()


async def read_key(request: Request) -> dict:
    auth = request.headers.get("authorization", "")
    tok = auth[7:].strip() if auth.lower().startswith("bearer ") else ""
    k = await db.read_keys.find_one({"key_hash": _h(tok), "status": "active"}, P) if tok else None
    request.state.token_prefix = tok[:10]
    if not k:
        raise HTTPException(401, "Kunci baca data tidak valid atau dicabut")
    await db.read_keys.update_one({"id": k["id"]}, {"$set": {"last_used_at": now_iso(), "last_used_path": request.url.path}, "$inc": {"use_count": 1}})
    return k


def _without_secrets(value):
    """Webhook steps keep their signing secret inside the workflow: a read key must not see it."""
    if isinstance(value, dict):
        return {k: _without_secrets(v) for k, v in value.items() if k != "secret"}
    if isinstance(value, list):
        return [_without_secrets(v) for v in value]
    return value


@router.get("/v1/data/calendar-events")
async def data_calendar(time_min: str | None = None, time_max: str | None = None, calendar_id: str = "primary", _: dict = Depends(read_key)):
    now = datetime.now(timezone.utc)
    try:
        return {"items": await g.list_events(time_min or now.isoformat(), time_max or (now + timedelta(days=30)).isoformat(), calendar_id)}
    except g.ConnectorError as exc:
        raise HTTPException(502, str(exc))


@router.get("/v1/data/{resource}")
async def data(resource: str, page: int = Query(1, ge=1), per_page: int = Query(50, ge=1, le=200),
               date_from: str | None = None, date_to: str | None = None, _: dict = Depends(read_key)):
    if resource not in RES:
        raise HTTPException(404, f"Resource tidak dikenal. Pilihan: {', '.join(list(RES) + ['calendar-events'])}")
    coll, proj, field = RES[resource]
    q = {}
    if date_from or date_to:
        q[field] = {**({"$gte": date_from} if date_from else {}), **({"$lte": date_to + "T23:59:59" if len(date_to) == 10 else date_to} if date_to else {})}
    total = await db[coll].count_documents(q)
    docs = await db[coll].find(q, proj).sort(field, -1).skip((page - 1) * per_page).limit(per_page).to_list(per_page)
    items = [{k: v for k, v in d.items() if k != "_id"} for d in docs]
    if coll == "workflow_definitions":
        items = [_without_secrets(d) for d in items]
    return {"resource": resource, "page": page, "per_page": per_page, "total": total, "items": items}


# ---------- admin management ----------
@router.get("/read-keys")
async def list_keys(_: dict = Depends(require_admin)):
    return await db.read_keys.find({}, {"_id": 0, "key_hash": 0}).sort("created_at", -1).to_list(200)


@router.post("/read-keys")
async def create_key(body: dict, member: dict = Depends(require_admin)):
    name = str(body.get("name") or "").strip()[:80]
    if not name:
        raise HTTPException(422, "Nama kunci wajib")
    tok = "wacr_" + secrets.token_urlsafe(32)
    doc = {"id": new_id(), "name": name, "key_hash": _h(tok), "prefix": tok[:10], "status": "active", "created_at": now_iso(),
           "last_used_at": None, "last_used_path": None, "use_count": 0}
    await db.read_keys.insert_one(doc)
    await log_event("audit", f"{member.get('name')}: buat kunci baca data {name}")
    return {"id": doc["id"], "token": tok}


@router.post("/read-keys/{key_id}/rotate")
async def rotate_key(key_id: str, member: dict = Depends(require_admin)):
    tok = "wacr_" + secrets.token_urlsafe(32)
    r = await db.read_keys.update_one({"id": key_id, "status": "active"}, {"$set": {"key_hash": _h(tok), "prefix": tok[:10], "rotated_at": now_iso()}})
    if not r.matched_count:
        raise HTTPException(404, "Kunci tidak ditemukan")
    await log_event("audit", f"{member.get('name')}: rotate kunci baca data")
    return {"id": key_id, "token": tok}


@router.post("/read-keys/{key_id}/revoke")
async def revoke_key(key_id: str, member: dict = Depends(require_admin)):
    await db.read_keys.update_one({"id": key_id}, {"$set": {"status": "revoked", "revoked_at": now_iso()}})
    await log_event("audit", f"{member.get('name')}: cabut kunci baca data")
    return {"ok": True}
