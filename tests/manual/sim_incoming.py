import asyncio, sys
sys.path.insert(0, "/app/backend")
import engine
from core import db
async def main(dev):
    m1 = await engine.process_incoming(dev, "6281200000001@s.whatsapp.net", "TESTWA1", "text", "halo kak", "TEST_Budi")
    m2 = await engine.process_incoming(dev, "6281200000001@s.whatsapp.net", "TESTWA1", "text", "halo kak", "TEST_Budi")
    print("first", bool(m1), "dup", m2)
    await asyncio.sleep(8)
    c = await db.conversations.find_one({"chat_jid": "6281200000001@s.whatsapp.net"}, {"_id":0})
    print("conv handoff", c["handoff"], "paused", c["automation_paused"])
    print("tags", (await db.contacts.find_one({"id": c["contact_id"]}))["tags"])
    print("runs", [(r["status"], r["steps"]) for r in await db.workflow_runs.find({"conversation_id": c["id"]}).to_list(5)])
    print("deliveries", [(d["event"], d["status"], d["response_code"], d["error"]) for d in await db.webhook_deliveries.find({}).to_list(10)])
asyncio.run(main(sys.argv[1]))
