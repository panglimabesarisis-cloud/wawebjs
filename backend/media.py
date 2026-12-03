"""Incoming WhatsApp images/documents, stored in MongoDB (GridFS) so they survive redeploys."""
from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorGridFSBucket

from core import db, log_event
from wa_manager import manager

MAX_BYTES = 16 * 1024 * 1024
# Only these are served with their own content type; anything else is a plain download.
INLINE_TYPES = {"image/jpeg", "image/png", "image/webp", "image/gif"}


def bucket() -> AsyncIOMotorGridFSBucket:
    return AsyncIOMotorGridFSBucket(db, bucket_name="media")


def media_part(message, kind: str):
    return message.imageMessage if kind == "image" else message.documentMessage


async def save_incoming(device_id: str, msg_id: str, kind: str, message):
    try:
        part = media_part(message, kind)
        if part.fileLength > MAX_BYTES:
            raise ValueError("file lebih dari 16 MB")
        client = manager.clients.get(device_id)
        if not client:
            raise ValueError("device tidak terhubung")
        data = await client.download_any(message)
        if not data or len(data) > MAX_BYTES:
            raise ValueError("file kosong atau terlalu besar")
        name = (part.fileName if kind == "document" else "") or f"{kind}-{msg_id[:8]}"
        file_id = await bucket().upload_from_stream(name, data)
        await db.messages.update_one({"id": msg_id}, {"$set": {
            "media_id": str(file_id), "mimetype": part.mimetype[:100], "filename": name[:200]}})
    except Exception as exc:
        await log_event("error", f"Gagal mengunduh {kind} masuk: {str(exc)[:200]}", "error", device_id)


async def read(file_id: str) -> bytes:
    stream = await bucket().open_download_stream(ObjectId(file_id))
    return await stream.read()


async def delete_for_conversations(conv_ids: list[str]):
    async for m in db.messages.find({"conversation_id": {"$in": conv_ids}, "media_id": {"$exists": True}}, {"_id": 0, "media_id": 1}):
        try:
            await bucket().delete(ObjectId(m["media_id"]))
        except Exception:
            pass
