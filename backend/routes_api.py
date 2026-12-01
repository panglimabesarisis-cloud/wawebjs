import hashlib

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field

import engine
from core import db, now_iso, new_id
from wa_manager import manager, to_jid

router = APIRouter(prefix="/api/v1")
P = {"_id": 0}


async def token_device(request: Request) -> dict:
    auth = request.headers.get("authorization", "")
    tok = auth[7:].strip() if auth.lower().startswith("bearer ") else request.headers.get("x-api-token", "")
    if not tok:
        raise HTTPException(401, "Token diperlukan (Authorization: Bearer <token>)")
    t = await db.api_tokens.find_one({"token_hash": hashlib.sha256(tok.encode()).hexdigest()}, P)
    if not t or t["status"] != "active":
        request.state.token_prefix = tok[:10]
        raise HTTPException(401, "Token tidak valid atau sudah dicabut")
    request.state.token_prefix = t["prefix"]
    request.state.device_id = t["device_id"]
    ip = (request.headers.get("x-forwarded-for") or (request.client.host if request.client else "")).split(",")[0].strip()
    await db.api_tokens.update_one({"id": t["id"]}, {"$set": {"last_used_at": now_iso(), "last_used_ip": ip, "last_used_path": request.url.path},
                                                     "$inc": {"use_count": 1}})
    dev = await db.devices.find_one({"id": t["device_id"]}, P)
    if not dev:
        raise HTTPException(404, "Device untuk token ini sudah dihapus")
    return dev


class TextIn(BaseModel):
    to: str = Field(min_length=5, max_length=60)
    text: str = Field(min_length=1, max_length=4096)


class MediaIn(BaseModel):
    to: str = Field(min_length=5, max_length=60)
    url: str = Field(pattern=r"^https?://")
    caption: str = Field("", max_length=1024)
    filename: str | None = None


async def _conversation_for(dev: dict, to: str) -> dict:
    try:
        jid = to_jid(to)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    chat_jid = f"{jid.User}@{jid.Server}"
    ts = now_iso()
    contact = await db.contacts.find_one_and_update(
        {"device_id": dev["id"], "jid": chat_jid},
        {"$setOnInsert": {"id": new_id(), "phone": jid.User, "name": jid.User, "tags": [], "created_at": ts}},
        upsert=True, projection=P, return_document=True)
    return await db.conversations.find_one_and_update(
        {"device_id": dev["id"], "chat_jid": chat_jid},
        {"$setOnInsert": {"id": new_id(), "contact_id": contact["id"], "contact_name": contact["name"], "phone": jid.User,
                          "assigned_agent_id": None, "assigned_agent_name": None, "handoff": False,
                          "automation_paused": False, "unread": 0, "created_at": ts, "last_message_at": ts}},
        upsert=True, projection=P, return_document=True)


async def _send(dev: dict, to: str, kind: str, text: str = "", url: str | None = None, filename: str | None = None):
    if dev["status"] != "connected" or not await manager.is_connected(dev["id"]):
        raise HTTPException(409, {"error": "device_not_connected", "status": dev["status"], "message": "Device tidak terhubung"})
    conv = await _conversation_for(dev, to)
    m = await engine.send_and_store(conv, kind, "api", text, url=url, filename=filename)
    if m["status"] == "failed":
        raise HTTPException(502, {"error": "send_failed", "message": m["error"], "message_id": m["id"]})
    return {"ok": True, "message_id": m["id"], "wa_id": m["wa_id"], "conversation_id": conv["id"], "status": m["status"]}


@router.post("/messages/text")
async def send_text(body: TextIn, dev: dict = Depends(token_device)):
    return await _send(dev, body.to, "text", body.text)


@router.post("/messages/image")
async def send_image(body: MediaIn, dev: dict = Depends(token_device)):
    return await _send(dev, body.to, "image", body.caption, url=body.url)


@router.post("/messages/document")
async def send_document(body: MediaIn, dev: dict = Depends(token_device)):
    return await _send(dev, body.to, "document", body.caption, url=body.url, filename=body.filename or body.url.rsplit("/", 1)[-1][:100])


@router.get("/device/status")
async def device_status(dev: dict = Depends(token_device)):
    return {"device_id": dev["id"], "name": dev["name"], "status": dev["status"], "phone": dev.get("phone"),
            "last_seen": dev.get("last_seen"), "last_error": dev.get("last_error"),
            "connected": await manager.is_connected(dev["id"])}


@router.get("/conversations")
async def conversations(limit: int = Query(50, le=200), skip: int = Query(0, ge=0), dev: dict = Depends(token_device)):
    return await db.conversations.find({"device_id": dev["id"]}, P).sort("last_message_at", -1).skip(skip).limit(limit).to_list(limit)


@router.get("/conversations/{conv_id}/messages")
async def messages(conv_id: str, limit: int = Query(50, le=200), skip: int = Query(0, ge=0), dev: dict = Depends(token_device)):
    conv = await db.conversations.find_one({"id": conv_id, "device_id": dev["id"]}, P)
    if not conv:
        raise HTTPException(404, "Percakapan tidak ditemukan")
    return await db.messages.find({"conversation_id": conv_id}, P).sort("created_at", -1).skip(skip).limit(limit).to_list(limit)
