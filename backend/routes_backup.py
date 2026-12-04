import asyncio
import os
import tempfile
import zipfile
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from bson import json_util
from fastapi import APIRouter, Depends
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask

from config import TIMEZONE
from core import db, log_event, require_admin

router = APIRouter(prefix="/api")
ROOT = str(Path(__file__).resolve().parent.parent)
SKIP_DIRS = {"node_modules", ".git", "build", "dist", "__pycache__", ".cache", ".ruff_cache", ".pytest_cache", ".venv", "venv", "wa_sessions"}


async def _dump_db(path: str) -> int:
    total = 0
    with zipfile.ZipFile(path, "a", zipfile.ZIP_DEFLATED) as z:
        for name in sorted(await db.list_collection_names()):
            with z.open(f"database/{name}.jsonl", "w") as out:
                async for doc in db[name].find({}):
                    out.write((json_util.dumps(doc) + "\n").encode())
                    total += 1
    return total


def _build(path: str):
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        for base, dirs, files in os.walk(ROOT):
            dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
            for f in files:
                if f.startswith(".env") or f.endswith((".pem", ".key")):
                    continue  # secrets never leave the server in a download
                full = os.path.join(base, f)
                if os.path.isfile(full) and not os.path.islink(full):
                    z.write(full, os.path.relpath(full, ROOT))


@router.get("/backup/zip")
async def backup_zip(include_db: bool = False, member: dict = Depends(require_admin)):
    stamp = datetime.now(ZoneInfo(TIMEZONE)).strftime("%Y%m%d-%H%M")
    fd, path = tempfile.mkstemp(suffix=".zip")
    os.close(fd)
    await asyncio.to_thread(_build, path)
    docs = await _dump_db(path) if include_db else 0
    size = os.path.getsize(path)
    note = f", + database {docs} dokumen" if include_db else ""
    await log_event("audit", f"{member.get('name') or member.get('user_id')}: unduh backup ZIP proyek ({size // 1024} KB{note})", "info", None,
                    {"email": member.get("email"), "size": size, "include_db": include_db})
    return FileResponse(path, media_type="application/zip", filename=f"koneksiwa-backup-{stamp}.zip",
                        headers={"Cache-Control": "no-store"}, background=BackgroundTask(os.remove, path))
