import asyncio
import os
import tempfile
import zipfile
from datetime import datetime
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask

from core import log_event, require_admin

router = APIRouter(prefix="/api")
ROOT = "/app"
SKIP_DIRS = {"node_modules", ".git", "build", "dist", "__pycache__", ".cache", ".ruff_cache", ".pytest_cache", ".venv", "venv"}


def _build(path: str):
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        for base, dirs, files in os.walk(ROOT):
            dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
            for f in files:
                full = os.path.join(base, f)
                if os.path.isfile(full) and not os.path.islink(full):
                    z.write(full, os.path.relpath(full, ROOT))


@router.get("/backup/zip")
async def backup_zip(member: dict = Depends(require_admin)):
    stamp = datetime.now(ZoneInfo("Asia/Jakarta")).strftime("%Y%m%d-%H%M")
    fd, path = tempfile.mkstemp(suffix=".zip")
    os.close(fd)
    await asyncio.to_thread(_build, path)
    size = os.path.getsize(path)
    await log_event("audit", f"{member.get('name') or member.get('user_id')}: unduh backup ZIP proyek ({size // 1024} KB)", "info", None,
                    {"email": member.get("email"), "size": size})
    return FileResponse(path, media_type="application/zip", filename=f"koneksiwa-backup-{stamp}.zip",
                        headers={"Cache-Control": "no-store"}, background=BackgroundTask(os.remove, path))
