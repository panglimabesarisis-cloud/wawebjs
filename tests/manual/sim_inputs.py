import asyncio
import sys

sys.path.insert(0, "/app/backend")
from dotenv import load_dotenv  # noqa: E402

load_dotenv("/app/backend/.env")
import engine  # noqa: E402
from core import db  # noqa: E402

SENT = []


async def fake_send(conv, kind, sender, text="", **kw):
    SENT.append(text)
    return {"status": "sent"}

engine.send_and_store = fake_send


async def main():
    wf = {"id": "TEST_wf_input", "name": "TEST input", "active": True, "device_ids": ["TEST_dev"], "nodes": [
        {"id": "t", "data": {"type": "trigger", "params": {}}},
        {"id": "q", "data": {"type": "ask_question", "params": {"text": "Acara apa?", "var": "event"}}},
        {"id": "b", "data": {"type": "buttons", "params": {"text": "Pilih {{event}}", "options": ["Online", "Offline"]}}},
        {"id": "x", "data": {"type": "set_tag", "params": {"tag": "offline"}}},
        {"id": "y", "data": {"type": "send_wa_client", "params": {"text": "Oke {{event}} {{choice}}"}}}],
        "edges": [{"source": "t", "target": "q"}, {"source": "q", "target": "b"},
                  {"source": "b", "target": "x", "sourceHandle": "opt1"}, {"source": "x", "target": "y"}]}
    await db.workflow_definitions.insert_one(dict(wf))
    await db.contacts.insert_one({"id": "TEST_c2", "tags": []})
    await db.conversations.insert_one({"id": "TEST_conv2", "device_id": "TEST_dev", "chat_jid": "x@s.whatsapp.net", "contact_id": "TEST_c2"})
    try:
        await engine.run_automation("TEST_conv2", {"text": "halo"})
        for msg in ["Wedding", "3", "2"]:
            await engine.run_automation("TEST_conv2", {"text": msg})
        print(SENT)
        print((await db.contacts.find_one({"id": "TEST_c2"}))["tags"])
        print([r["status"] for r in await db.workflow_runs.find({"workflow_id": "TEST_wf_input"}).sort("started_at", 1).to_list(10)])
    finally:
        await db.workflow_runs.delete_many({"workflow_id": "TEST_wf_input"})
        await db.workflow_definitions.delete_one({"id": "TEST_wf_input"})
        await db.contacts.delete_one({"id": "TEST_c2"})
        await db.conversations.delete_one({"id": "TEST_conv2"})
        await db.event_logs.delete_many({"device_id": "TEST_dev"})

asyncio.run(main())
