import os
import time
from datetime import date, datetime, time as daytime, timedelta
from urllib.parse import quote
from zoneinfo import ZoneInfo

import httpx

from config import TIMEZONE as TZ

CONNECTORS_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "").strip() or "https://integrations.emergentagent.com"
_tokens: dict[str, tuple[str, float]] = {}
SHEET_MIME = "application/vnd.google-apps.spreadsheet"


class ConnectorError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


def conn(name: str) -> str:
    cid = os.environ.get(name, "")
    if not cid:
        raise ConnectorError("not_connected", f"Google belum terhubung ({name})")
    return cid


async def provider_token(connection_id: str, fresh: bool = False) -> str:
    token, expires = _tokens.get(connection_id, ("", 0.0))
    if token and not fresh and time.time() < expires - 60:
        return token
    async with httpx.AsyncClient(timeout=15) as client:
        r = await client.post(CONNECTORS_BASE.rstrip("/") + "/connectors/v2/access-token",
                              headers={"Authorization": f"Bearer {os.environ['EMERGENT_LLM_KEY']}"},
                              json={"connection_id": connection_id})
    body = r.json()
    if r.status_code != 200:
        raise ConnectorError(body.get("code", "provider_error"), body.get("message", r.text))
    _tokens[connection_id] = (body["access_token"], _expiry(body.get("expires_at")))
    return body["access_token"]


def _expiry(expires_at: str | None) -> float:
    try:
        return datetime.fromisoformat(expires_at.replace("Z", "+00:00")).timestamp()
    except (AttributeError, ValueError):
        return time.time() + 300


async def call(env_name: str, method: str, url: str, **kwargs) -> dict:
    cid = conn(env_name)
    for fresh in (False, True):
        token = await provider_token(cid, fresh=fresh)
        async with httpx.AsyncClient(timeout=30) as client:
            r = await client.request(method, url, headers={"Authorization": f"Bearer {token}"}, **kwargs)
        if r.status_code != 401:
            break
    if r.status_code >= 400:
        try:
            msg = r.json().get("error", {}).get("message", r.text)
        except Exception:
            msg = r.text
        raise ConnectorError("provider_error", f"Google {r.status_code}: {msg[:300]}")
    return r.json() if r.content else {}


# ---------- Calendar ----------
CALS = "https://www.googleapis.com/calendar/v3/calendars"


async def list_calendars() -> list[dict]:
    data = await call("GOOGLE_CALENDAR_CONNECTION_ID", "GET", "https://www.googleapis.com/calendar/v3/users/me/calendarList", params={"maxResults": 250})
    return [{"id": c["id"], "summary": c.get("summaryOverride") or c.get("summary"), "primary": bool(c.get("primary")),
             "color": c.get("backgroundColor") or "#F5A524", "access": c.get("accessRole")} for c in data.get("items", [])]


async def list_events(time_min: str, time_max: str, calendar_id: str = "primary") -> list[dict]:
    data = await call("GOOGLE_CALENDAR_CONNECTION_ID", "GET", f"{CALS}/{quote(calendar_id, safe='')}/events",
                      params={"timeMin": time_min, "timeMax": time_max, "singleEvents": "true", "orderBy": "startTime", "maxResults": 250})
    return [{**e, "calendar_id": calendar_id} for e in data.get("items", [])]


def _event_body(e: dict) -> dict:
    body = {"summary": e.get("summary") or "(tanpa judul)", "description": e.get("description") or "", "location": e.get("location") or ""}
    if e.get("all_day"):
        d = date.fromisoformat(e["start"][:10])
        end = date.fromisoformat((e.get("end") or e["start"])[:10])
        body["start"] = {"date": d.isoformat()}
        body["end"] = {"date": (max(end, d) + timedelta(days=1)).isoformat()}
    else:
        body["start"] = {"dateTime": e["start"], "timeZone": TZ}
        body["end"] = {"dateTime": e.get("end") or e["start"], "timeZone": TZ}
    return body


async def create_event(e: dict, calendar_id: str = "primary") -> dict:
    return await call("GOOGLE_CALENDAR_CONNECTION_ID", "POST", f"{CALS}/{quote(calendar_id, safe='')}/events", json=_event_body(e))


async def update_event(event_id: str, e: dict, calendar_id: str = "primary") -> dict:
    return await call("GOOGLE_CALENDAR_CONNECTION_ID", "PATCH", f"{CALS}/{quote(calendar_id, safe='')}/events/{quote(event_id)}", json=_event_body(e))


async def delete_event(event_id: str, calendar_id: str = "primary"):
    await call("GOOGLE_CALENDAR_CONNECTION_ID", "DELETE", f"{CALS}/{quote(calendar_id, safe='')}/events/{quote(event_id)}")


async def is_day_free(d: date, calendar_id: str = "primary") -> bool:
    data = await call("GOOGLE_CALENDAR_CONNECTION_ID", "POST", "https://www.googleapis.com/calendar/v3/freeBusy",
                      json={"timeMin": datetime.combine(d, daytime.min, ZoneInfo(TZ)).isoformat(),
                            "timeMax": datetime.combine(d, daytime(23, 59, 59), ZoneInfo(TZ)).isoformat(),
                            "timeZone": TZ, "items": [{"id": calendar_id}]})
    return not data.get("calendars", {}).get(calendar_id, {}).get("busy")


# ---------- Drive + Sheets (ratecard) ----------
SHEETS = "https://sheets.googleapis.com/v4/spreadsheets"


async def drive_spreadsheets() -> list[dict]:
    data = await call("GOOGLE_DRIVE_CONNECTION_ID", "GET", "https://www.googleapis.com/drive/v3/files",
                      params={"q": f"mimeType='{SHEET_MIME}' and trashed=false", "orderBy": "modifiedTime desc",
                              "pageSize": 100, "fields": "files(id,name,webViewLink,modifiedTime)"})
    return data.get("files", [])


async def trash_file(file_id: str):
    await call("GOOGLE_DRIVE_CONNECTION_ID", "PATCH", f"https://www.googleapis.com/drive/v3/files/{file_id}", json={"trashed": True})


async def create_spreadsheet(title: str, headers: list[str]) -> dict:
    data = await call("GOOGLE_SHEETS_CONNECTION_ID", "POST", SHEETS, json={"properties": {"title": title}})
    sid = data["spreadsheetId"]
    tab = data["sheets"][0]["properties"]["title"]
    await call("GOOGLE_SHEETS_CONNECTION_ID", "PUT", f"{SHEETS}/{sid}/values/{quote(_rng(tab, 'A1'))}",
               params={"valueInputOption": "USER_ENTERED"}, json={"values": [headers]})
    return {"id": sid, "name": title}


def _rng(tab: str, cells: str) -> str:
    return f"'{tab.replace(chr(39), chr(39) * 2)}'!{cells}"


async def sheet_tabs(sid: str) -> list[dict]:
    data = await call("GOOGLE_SHEETS_CONNECTION_ID", "GET", f"{SHEETS}/{sid}", params={"fields": "properties.title,sheets.properties"})
    return [{"title": s["properties"]["title"], "sheet_id": s["properties"]["sheetId"]} for s in data.get("sheets", [])], data.get("properties", {}).get("title")


def _col(n: int) -> str:
    s = ""
    while n:
        n, r = divmod(n - 1, 26)
        s = chr(65 + r) + s
    return s


async def read_rows(sid: str, tab: str) -> dict:
    data = await call("GOOGLE_SHEETS_CONNECTION_ID", "GET", f"{SHEETS}/{sid}/values/{quote(_rng(tab, 'A1:Z1000'))}")
    values = data.get("values", [])
    headers = values[0] if values else []
    rows = [(r + [""] * len(headers))[:len(headers)] for r in values[1:]]
    return {"headers": headers, "rows": [{"row": i + 2, "values": r} for i, r in enumerate(rows) if any(c.strip() for c in r)]}


async def append_row(sid: str, tab: str, values: list[str]):
    await call("GOOGLE_SHEETS_CONNECTION_ID", "POST", f"{SHEETS}/{sid}/values/{quote(_rng(tab, 'A1'))}:append",
               params={"valueInputOption": "USER_ENTERED", "insertDataOption": "INSERT_ROWS"}, json={"values": [values]})


async def update_row(sid: str, tab: str, row: int, values: list[str]):
    rng = _rng(tab, f"A{row}:{_col(max(len(values), 1))}{row}")
    await call("GOOGLE_SHEETS_CONNECTION_ID", "PUT", f"{SHEETS}/{sid}/values/{quote(rng)}",
               params={"valueInputOption": "USER_ENTERED"}, json={"values": [values]})


async def delete_row(sid: str, sheet_id: int, row: int):
    await call("GOOGLE_SHEETS_CONNECTION_ID", "POST", f"{SHEETS}/{sid}:batchUpdate", json={"requests": [{"deleteDimension": {
        "range": {"sheetId": sheet_id, "dimension": "ROWS", "startIndex": row - 1, "endIndex": row}}}]})


async def ratecard_text(sid: str, tab: str | None, intro: str = "") -> str:
    if not tab:
        tabs, _ = await sheet_tabs(sid)
        tab = tabs[0]["title"]
    data = await read_rows(sid, tab)
    lines = []
    for r in data["rows"]:
        vals = [v for v in r["values"]]
        first = vals[0] if vals else ""
        rest = ", ".join(f"{h}: {v}" for h, v in zip(data["headers"][1:], vals[1:]) if v)
        lines.append(f"• {first}" + (f" — {rest}" if rest else ""))
    return (intro.strip() + "\n\n" if intro.strip() else "") + ("\n".join(lines) or "(ratecard kosong)")
