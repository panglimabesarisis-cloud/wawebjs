import asyncio, sys
sys.path.insert(0, "/app/backend")
import engine
from core import db
async def main():
    c = await db.conversations.find_one({"chat_jid": "6281200000001@s.whatsapp.net"}, {"_id":0})
    c["handoff"] = False
    await db.conversations.update_one({"id": c["id"]}, {"$set": {"handoff": False, "automation_paused": False}})
    ai = {**engine.DEFAULT_AI, "enabled": True}
    ok = await engine.ai_reply(c, {"text": "halo kak"}, ai)
    m = await db.messages.find({"conversation_id": c["id"], "sender": "ai"}).sort("created_at", -1).to_list(1)
    print(ok, m[0]["text"][:200], m[0]["status"], m[0]["error"])
asyncio.run(main())
