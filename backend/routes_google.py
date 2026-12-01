import os
import re

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

import google_api as g
from core import db, log_event, new_id, now_iso, require_admin

router = APIRouter(prefix="/api/google")
P = {"_id": 0}


async def guard(coro):
    try:
        return await coro
    except g.ConnectorError as exc:
        raise HTTPException(409 if exc.code in ("not_connected", "connection_expired", "connection_not_found") else 502, str(exc))


@router.get("/status")
async def status(_: dict = Depends(require_admin)):
    return {k: bool(os.environ.get(f"GOOGLE_{k.upper()}_CONNECTION_ID")) for k in ("calendar", "drive", "sheets")}


# ---------- Calendar ----------
class EventIn(BaseModel):
    summary: str = Field(min_length=1, max_length=200)
    description: str = ""
    location: str = ""
    start: str
    end: str | None = None
    all_day: bool = False
    calendar_id: str = "primary"


@router.get("/calendar/calendars")
async def calendars(_: dict = Depends(require_admin)):
    return await guard(g.list_calendars())


@router.get("/calendar/events")
async def events(time_min: str, time_max: str, calendar_ids: str = "primary", _: dict = Depends(require_admin)):
    out = []
    for cid in [c for c in calendar_ids.split(",") if c][:20]:
        out += await guard(g.list_events(time_min, time_max, cid))
    return out


@router.post("/calendar/events")
async def add_event(body: EventIn, member: dict = Depends(require_admin)):
    ev = await guard(g.create_event(body.model_dump(), body.calendar_id))
    await log_event("audit", f"{member.get('name')}: buat acara kalender '{body.summary}'")
    return ev


@router.patch("/calendar/events/{event_id}")
async def edit_event(event_id: str, body: EventIn, member: dict = Depends(require_admin)):
    ev = await guard(g.update_event(event_id, body.model_dump(), body.calendar_id))
    await log_event("audit", f"{member.get('name')}: ubah acara kalender '{body.summary}'")
    return ev


@router.delete("/calendar/events/{event_id}")
async def remove_event(event_id: str, calendar_id: str = "primary", member: dict = Depends(require_admin)):
    await guard(g.delete_event(event_id, calendar_id))
    await log_event("audit", f"{member.get('name')}: hapus acara kalender {event_id}")
    return {"ok": True}


# ---------- Ratecard files ----------
@router.get("/ratecards")
async def ratecards(_: dict = Depends(require_admin)):
    saved = await db.ratecard_files.find({}, P).to_list(200)
    files = {f["id"]: {"id": f["id"], "name": f["name"], "source": "link"} for f in saved}
    if os.environ.get("GOOGLE_DRIVE_CONNECTION_ID"):
        try:
            for f in await g.drive_spreadsheets():
                files[f["id"]] = {"id": f["id"], "name": f["name"], "source": "drive", "url": f.get("webViewLink")}
        except g.ConnectorError as exc:
            await log_event("error", f"Drive gagal: {exc}", "error")
    return sorted(files.values(), key=lambda x: x["name"].lower())


class LinkIn(BaseModel):
    url: str


@router.post("/ratecards/link")
async def add_link(body: LinkIn, member: dict = Depends(require_admin)):
    m = re.search(r"/d/([a-zA-Z0-9-_]+)", body.url) or re.fullmatch(r"([a-zA-Z0-9-_]{20,})", body.url.strip())
    if not m:
        raise HTTPException(422, "Link spreadsheet tidak valid")
    sid = m.group(1)
    _, title = await guard(g.sheet_tabs(sid))
    await db.ratecard_files.update_one({"id": sid}, {"$set": {"id": sid, "name": title or sid, "added_at": now_iso()}}, upsert=True)
    await log_event("audit", f"{member.get('name')}: tambah ratecard {title}")
    return {"id": sid, "name": title}


class NewSheetIn(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    headers: list[str] = ["Paket", "Harga", "Durasi", "Keterangan"]


@router.post("/ratecards")
async def new_ratecard(body: NewSheetIn, member: dict = Depends(require_admin)):
    f = await guard(g.create_spreadsheet(body.title, [h for h in body.headers if h.strip()] or ["Paket", "Harga"]))
    await db.ratecard_files.update_one({"id": f["id"]}, {"$set": {**f, "added_at": now_iso()}}, upsert=True)
    await log_event("audit", f"{member.get('name')}: buat ratecard {body.title}")
    return f


@router.delete("/ratecards/{sid}")
async def delete_ratecard(sid: str, trash: bool = False, member: dict = Depends(require_admin)):
    if trash:
        await guard(g.trash_file(sid))
    await db.ratecard_files.delete_one({"id": sid})
    await log_event("audit", f"{member.get('name')}: hapus ratecard {sid}" + (" (dibuang ke trash Drive)" if trash else ""))
    return {"ok": True}


@router.get("/ratecards/{sid}/tabs")
async def tabs(sid: str, _: dict = Depends(require_admin)):
    t, title = await guard(g.sheet_tabs(sid))
    return {"title": title, "tabs": t}


@router.get("/ratecards/{sid}/rows")
async def rows(sid: str, tab: str, _: dict = Depends(require_admin)):
    return await guard(g.read_rows(sid, tab))


class RowIn(BaseModel):
    tab: str
    values: list[str]
    sheet_id: int | None = None


@router.post("/ratecards/{sid}/rows")
async def add_row(sid: str, body: RowIn, member: dict = Depends(require_admin)):
    await guard(g.append_row(sid, body.tab, body.values))
    await log_event("audit", f"{member.get('name')}: tambah baris ratecard ({body.values[:1]})")
    return {"ok": True}


@router.put("/ratecards/{sid}/rows/{row}")
async def edit_row(sid: str, row: int, body: RowIn, member: dict = Depends(require_admin)):
    if row < 2:
        raise HTTPException(422, "Baris header tidak bisa diubah di sini")
    await guard(g.update_row(sid, body.tab, row, body.values))
    await log_event("audit", f"{member.get('name')}: ubah baris {row} ratecard")
    return {"ok": True}


@router.delete("/ratecards/{sid}/rows/{row}")
async def del_row(sid: str, row: int, sheet_id: int, member: dict = Depends(require_admin)):
    if row < 2:
        raise HTTPException(422, "Baris header tidak bisa dihapus")
    await guard(g.delete_row(sid, sheet_id, row))
    await log_event("audit", f"{member.get('name')}: hapus baris {row} ratecard")
    return {"ok": True}
