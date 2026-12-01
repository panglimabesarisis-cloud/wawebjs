import asyncio
import hashlib
import sys

sys.path.insert(0, "/app/backend")
from dotenv import load_dotenv  # noqa: E402

load_dotenv("/app/backend/.env")
from core import db  # noqa: E402
import google_api as g  # noqa: E402


async def main(mode):
    if mode == "add":
        await db.read_keys.insert_one({"id": "TEST_rk", "name": "TEST_rk", "key_hash": hashlib.sha256(b"wacr_TESTKEY").hexdigest(),
                                       "prefix": "wacr_TESTK", "status": "active", "created_at": "x"})
        print([c["summary"] for c in await g.list_calendars()])
    else:
        print((await db.read_keys.delete_one({"id": "TEST_rk"})).deleted_count)


asyncio.run(main(sys.argv[1]))
