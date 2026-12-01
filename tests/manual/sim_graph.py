import asyncio, sys
sys.path.insert(0, "/app/backend")
import engine
from core import db


async def main():
    wf = {"id": "TEST_wf_graph", "name": "TEST graph", "nodes": [
        {"id": "t", "type": "block", "data": {"type": "trigger", "params": {}}},
        {"id": "c", "type": "block", "data": {"type": "condition", "params": {"type": "keyword_contains", "value": "halo"}}},
        {"id": "y", "type": "block", "data": {"type": "set_tag", "params": {"tag": "yes-branch"}}},
        {"id": "n", "type": "block", "data": {"type": "set_tag", "params": {"tag": "no-branch"}}},
        {"id": "h", "type": "block", "data": {"type": "handoff", "params": {}}}],
        "edges": [{"source": "t", "target": "c"}, {"source": "c", "target": "y", "sourceHandle": "yes"},
                  {"source": "c", "target": "n", "sourceHandle": "no"}, {"source": "y", "target": "h"},
                  {"source": "c", "target": "n", "sourceHandle": "yes"}]}
    await db.contacts.insert_one({"id": "TEST_c", "tags": []})
    await db.conversations.insert_one({"id": "TEST_conv", "device_id": "TEST_dev", "chat_jid": "x@s.whatsapp.net", "contact_id": "TEST_c"})
    conv = {"id": "TEST_conv", "device_id": "TEST_dev", "chat_jid": "x@s.whatsapp.net"}
    await engine.execute_workflow(wf, conv, {"id": "TEST_c", "tags": []}, {"text": "halo kak"})
    await db.conversations.update_one({"id": "TEST_conv"}, {"$set": {"handoff": False}})
    await engine.execute_workflow(wf, conv, {"id": "TEST_c", "tags": []}, {"text": "pagi"})
    for r in await db.workflow_runs.find({"workflow_id": "TEST_wf_graph"}).to_list(5):
        print(r["status"], [(s["type"], s["detail"]) for s in r["steps"]])
    print((await db.contacts.find_one({"id": "TEST_c"}))["tags"])
    await db.workflow_runs.delete_many({"workflow_id": "TEST_wf_graph"})
    await db.contacts.delete_one({"id": "TEST_c"})
    await db.conversations.delete_one({"id": "TEST_conv"})
    await db.event_logs.delete_many({"device_id": "TEST_dev"})

asyncio.run(main())
