import re
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field

import engine
import media
from core import db, log_event, now_iso, require_staff, require_admin, IN_ENV, effective_role

router = APIRouter(prefix="/api/inbox")
P = {"_id": 0}


def scope(member: dict) -> dict:
    if member["role"] == "master_admin":
        return {}
    # agents: their own conversations plus the unassigned handoff queue
    return {"$or": [{"assigned_agent_id": member["user_id"]}, {"assigned_agent_id": None, "handoff": True}]}


async def _conv(conv_id: str, member: dict) -> dict:
    c = await db.conversations.find_one({"$and": [{"id": conv_id}, scope(member)]}, P)
    if not c:
        raise HTTPException(404, "Percakapan tidak ditemukan")
    return c


@router.get("/agents")
async def agents(_: dict = Depends(require_staff)):
    people = await db.users.find({**IN_ENV, "role": {"$in": ["agent", "master_admin"]}}, {"_id": 0, "user_id": 1, "name": 1, "email": 1, "role": 1}).to_list(500)
    return [{**p, "role": effective_role(p.get("role"))} for p in people]


@router.get("/conversations")
async def list_conversations(filter: str = "all", mode: str = "all", device_id: str | None = None, q: str | None = None,
                             limit: int = Query(100, le=300), member: dict = Depends(require_staff)):
    parts = [scope(member)]
    if mode == "ai":
        parts.append({"handoff": {"$ne": True}})
    elif mode == "you":
        parts.append({"handoff": True})
    if filter == "mine":
        parts.append({"assigned_agent_id": member["user_id"]})
    elif filter == "handoff":
        parts.append({"handoff": True})
    elif filter == "unassigned":
        parts.append({"assigned_agent_id": None})
    if device_id:
        parts.append({"device_id": device_id})
    if q:
        rx = {"$regex": re.escape(q[:60]), "$options": "i"}
        parts.append({"$or": [{"contact_name": rx}, {"phone": rx}, {"last_message": rx}]})
    convs = await db.conversations.find({"$and": parts}, P).sort("last_message_at", -1).limit(limit).to_list(limit)
    names = {d["id"]: d["name"] for d in await db.devices.find({}, {"_id": 0, "id": 1, "name": 1}).to_list(500)}
    return [{**c, "device_name": names.get(c["device_id"], "-")} for c in convs]


@router.get("/conversations/{conv_id}")
async def get_conversation(conv_id: str, member: dict = Depends(require_staff)):
    c = await _conv(conv_id, member)
    contact = await db.contacts.find_one({"id": c["contact_id"]}, P)
    msgs = await db.messages.find({"conversation_id": conv_id}, P).sort("created_at", -1).limit(200).to_list(200)
    dev = await db.devices.find_one({"id": c["device_id"]}, {"_id": 0, "name": 1, "status": 1})
    if c.get("unread"):
        await db.conversations.update_one({"id": conv_id}, {"$set": {"unread": 0}})
    return {**c, "contact": contact, "messages": list(reversed(msgs)), "device": dev}


@router.get("/conversations/{conv_id}/messages/{msg_id}/media")
async def message_media(conv_id: str, msg_id: str, member: dict = Depends(require_staff)):
    await _conv(conv_id, member)
    m = await db.messages.find_one({"id": msg_id, "conversation_id": conv_id}, P)
    if not m or not m.get("media_id"):
        raise HTTPException(404, "File tidak tersedia")
    inline = m.get("mimetype") in media.INLINE_TYPES
    return Response(
        content=await media.read(m["media_id"]),
        media_type=m["mimetype"] if inline else "application/octet-stream",
        headers={"Content-Disposition": f"{'inline' if inline else 'attachment'}; filename*=UTF-8''{quote(m.get('filename') or 'file', safe='')}",
                 "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=3600"})


class ReplyIn(BaseModel):
    text: str = Field(min_length=1, max_length=4000)


@router.post("/conversations/{conv_id}/reply")
async def reply(conv_id: str, body: ReplyIn, member: dict = Depends(require_staff)):
    c = await _conv(conv_id, member)
    m = await engine.send_and_store(c, "text", "agent", body.text, agent=member)
    if m["status"] == "failed":
        raise HTTPException(409, f"Gagal kirim: {m['error']}")
    return m


class AssignIn(BaseModel):
    agent_id: str | None = None


@router.post("/conversations/{conv_id}/assign")
async def assign(conv_id: str, body: AssignIn, member: dict = Depends(require_staff)):
    c = await _conv(conv_id, member)
    if member["role"] != "master_admin" and body.agent_id != member["user_id"]:
        raise HTTPException(403, "Agen hanya bisa mengambil percakapan untuk dirinya sendiri")
    agent = None
    if body.agent_id:
        agent = await db.users.find_one({"user_id": body.agent_id, **IN_ENV, "role": {"$in": ["agent", "master_admin"]}}, P)
        if not agent:
            raise HTTPException(404, "Agen tidak ditemukan")
    await engine.assign(conv_id, agent, member)
    await log_event("audit", f"{member.get('name')}: assign percakapan {c.get('phone')} -> {agent.get('name') if agent else 'tidak ada'}",
                    "info", c["device_id"], {"conversation_id": conv_id})
    return await _conv(conv_id, member) if member["role"] == "master_admin" or agent else {"ok": True}


class ToggleIn(BaseModel):
    active: bool


@router.post("/conversations/{conv_id}/handoff")
async def handoff(conv_id: str, body: ToggleIn, member: dict = Depends(require_staff)):
    c = await _conv(conv_id, member)
    upd = {"handoff": body.active, "automation_paused": body.active, "handoff_at": now_iso() if body.active else None}
    if body.active and not c.get("assigned_agent_id") and member["role"] == "agent":
        await engine.assign(conv_id, member, member)
    await db.conversations.update_one({"id": conv_id}, {"$set": upd})
    await log_event("audit", f"{member.get('name')}: handoff {'aktif' if body.active else 'selesai'} untuk {c.get('phone')}",
                    "info", c["device_id"], {"conversation_id": conv_id})
    return await db.conversations.find_one({"id": conv_id}, P)


class PauseIn(BaseModel):
    paused: bool


@router.post("/conversations/{conv_id}/automation")
async def automation(conv_id: str, body: PauseIn, member: dict = Depends(require_staff)):
    c = await _conv(conv_id, member)
    if not body.paused and c.get("handoff"):
        raise HTTPException(409, "Selesaikan handoff terlebih dahulu untuk melanjutkan automation")
    await db.conversations.update_one({"id": conv_id}, {"$set": {"automation_paused": body.paused}})
    await log_event("audit", f"{member.get('name')}: automation {'pause' if body.paused else 'resume'} untuk {c.get('phone')}",
                    "info", c["device_id"], {"conversation_id": conv_id})
    return await db.conversations.find_one({"id": conv_id}, P)


class TagsIn(BaseModel):
    tags: list[str] = Field(default=[], max_length=30)


class DeleteIn(BaseModel):
    ids: list[str] = Field(min_length=1, max_length=200)


@router.post("/conversations/delete")
async def delete_conversations(body: DeleteIn, member: dict = Depends(require_admin)):
    await media.delete_for_conversations(body.ids)
    await db.messages.delete_many({"conversation_id": {"$in": body.ids}})
    r = await db.conversations.delete_many({"id": {"$in": body.ids}})
    await log_event("audit", f"{member.get('name')}: hapus {r.deleted_count} percakapan", "info")
    return {"deleted": r.deleted_count}


@router.put("/conversations/{conv_id}/tags")
async def set_tags(conv_id: str, body: TagsIn, member: dict = Depends(require_staff)):
    c = await _conv(conv_id, member)
    tags = sorted({t.strip() for t in body.tags if t.strip()})
    await db.contacts.update_one({"id": c["contact_id"]}, {"$set": {"tags": tags}})
    return {"tags": tags}
