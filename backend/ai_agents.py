import base64
import csv
import hashlib
import io
import os
from datetime import datetime, timedelta, timezone

import httpx
from cryptography.fernet import Fernet
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from typing import Literal

from core import db, log_event, new_id, now_iso, require_admin

router = APIRouter(prefix="/api")
P = {"_id": 0}
SAFE = {"_id": 0, "api_key_enc": 0}
EMERGENT_MODELS = {"openai": ["gpt-6-luna", "gpt-6-sol", "gpt-5.6-terra", "gpt-5.4", "gpt-5.4-mini"],
                   "anthropic": ["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"],
                   "gemini": ["gemini-3.1-pro-preview", "gemini-3-flash-preview", "gemini-3.5-flash"]}
OPENAI_COMPAT = {"openai": "https://api.openai.com/v1", "deepseek": "https://api.deepseek.com/v1"}


def _fernet() -> Fernet:
    # key derived from server-side secret; never sent to clients
    secret = os.environ["AGENT_KEY_SECRET"]
    return Fernet(base64.urlsafe_b64encode(hashlib.sha256(secret.encode()).digest()))


class AgentIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    key_source: Literal["emergent", "own"] = "emergent"
    provider: Literal["openai", "anthropic", "gemini", "deepseek", "custom"] = "openai"
    model: str = Field(min_length=1, max_length=120)
    base_url: str = ""
    api_key: str | None = None
    prompt: str = Field("", max_length=8000)
    context_limit: int = Field(10, ge=1, le=50)
    max_output_chars: int = Field(500, ge=50, le=4000)
    fallback_text: str = Field("", max_length=1000)
    price_in: float = Field(0, ge=0)
    price_out: float = Field(0, ge=0)
    active: bool = True
    is_default: bool = False


async def ensure_default_agent():
    if await db.ai_agents.count_documents({}):
        return
    old = await db.ai_settings.find_one({"id": "global"}, P) or {}
    await db.ai_agents.insert_one({"id": new_id(), "name": "Agent Default", "key_source": "emergent", "provider": "openai", "model": "gpt-6-luna",
                                   "base_url": "", "api_key_enc": None, "key_last4": None,
                                   "prompt": old.get("prompt_template") or "Kamu adalah asisten customer service yang ramah dan singkat. Jawab dalam Bahasa Indonesia.",
                                   "context_limit": old.get("context_limit", 10), "max_output_chars": old.get("max_output_chars", 500),
                                   "fallback_text": old.get("fallback_text", ""), "price_in": 0, "price_out": 0, "active": True, "is_default": True,
                                   "created_at": now_iso()})


async def get_agent(agent_id: str | None) -> dict | None:
    q = {"id": agent_id} if agent_id else {"is_default": True}
    return await db.ai_agents.find_one({**q, "active": True}, P) or await db.ai_agents.find_one({"active": True}, P)


async def call_agent(agent: dict, system: str, prompt: str, max_chars: int) -> tuple[str, int, int]:
    max_tokens = max(64, max_chars // 2)
    if agent["key_source"] == "emergent":
        from emergentintegrations.llm.chat import LlmChat, UserMessage, TextDelta, StreamDone
        chat = LlmChat(api_key=os.environ["EMERGENT_LLM_KEY"], session_id=new_id(), system_message=system).with_model(agent["provider"], agent["model"])
        out, ti, to = "", 0, 0
        async for ev in chat.stream_message(UserMessage(text=prompt)):
            if isinstance(ev, TextDelta):
                out += ev.content
            elif isinstance(ev, StreamDone):
                u = ev.usage
                ti, to = getattr(u, "input_tokens", 0) or 0, getattr(u, "output_tokens", 0) or 0
                break
        return out, ti, to
    key = _fernet().decrypt(agent["api_key_enc"].encode()).decode()
    async with httpx.AsyncClient(timeout=60) as hc:
        if agent["provider"] == "anthropic":
            r = await hc.post("https://api.anthropic.com/v1/messages", headers={"x-api-key": key, "anthropic-version": "2023-06-01"},
                              json={"model": agent["model"], "system": system, "max_tokens": max_tokens, "messages": [{"role": "user", "content": prompt}]})
            r.raise_for_status()
            d = r.json()
            return "".join(c.get("text", "") for c in d.get("content", [])), d["usage"]["input_tokens"], d["usage"]["output_tokens"]
        if agent["provider"] == "gemini":
            r = await hc.post(f"https://generativelanguage.googleapis.com/v1beta/models/{agent['model']}:generateContent", headers={"x-goog-api-key": key},
                              json={"systemInstruction": {"parts": [{"text": system}]}, "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                                    "generationConfig": {"maxOutputTokens": max_tokens}})
            r.raise_for_status()
            d = r.json()
            text = "".join(p.get("text", "") for p in d["candidates"][0]["content"].get("parts", []))
            u = d.get("usageMetadata", {})
            return text, u.get("promptTokenCount", 0), u.get("candidatesTokenCount", 0)
        base = (agent.get("base_url") or OPENAI_COMPAT.get(agent["provider"], "")).rstrip("/")
        r = await hc.post(f"{base}/chat/completions", headers={"Authorization": f"Bearer {key}"},
                          json={"model": agent["model"], "max_tokens": max_tokens,
                                "messages": [{"role": "system", "content": system}, {"role": "user", "content": prompt}]})
        r.raise_for_status()
        d = r.json()
        u = d.get("usage", {})
        return d["choices"][0]["message"]["content"] or "", u.get("prompt_tokens", 0), u.get("completion_tokens", 0)


async def record_usage(agent: dict, task: str, tin: int, tout: int, device_id=None, conversation_id=None, workflow_name=None, ok=True):
    cost = (tin * agent.get("price_in", 0) + tout * agent.get("price_out", 0)) / 1_000_000
    await db.ai_usage.insert_one({"id": new_id(), "created_at": now_iso(), "task": task, "workflow_name": workflow_name, "agent_id": agent["id"],
                                  "agent_name": agent["name"], "model": agent["model"], "key_source": agent["key_source"], "device_id": device_id,
                                  "conversation_id": conversation_id, "input_tokens": tin, "output_tokens": tout, "cost_usd": round(cost, 6), "ok": ok})


# ---------- Agents CRUD ----------
@router.get("/ai-agents")
async def list_agents(_: dict = Depends(require_admin)):
    await ensure_default_agent()
    return {"agents": await db.ai_agents.find({}, SAFE).sort("created_at", 1).to_list(200), "emergent_models": EMERGENT_MODELS}


async def _save(agent_id: str | None, body: AgentIn, member: dict):
    doc = body.model_dump(exclude={"api_key"})
    if body.api_key:
        doc["api_key_enc"] = _fernet().encrypt(body.api_key.encode()).decode()
        doc["key_last4"] = body.api_key[-4:]
    if body.key_source == "own" and not body.api_key and not (agent_id and (await db.ai_agents.find_one({"id": agent_id}, P) or {}).get("api_key_enc")):
        raise HTTPException(422, "API key wajib diisi untuk sumber 'API key sendiri'")
    if body.provider == "custom" and body.key_source == "own" and not body.base_url.startswith("https://"):
        raise HTTPException(422, "Alamat API (https) wajib untuk penyedia kompatibel OpenAI")
    if body.is_default:
        await db.ai_agents.update_many({}, {"$set": {"is_default": False}})
    if agent_id:
        r = await db.ai_agents.update_one({"id": agent_id}, {"$set": {**doc, "updated_at": now_iso()}})
        if not r.matched_count:
            raise HTTPException(404, "Agent tidak ditemukan")
    else:
        agent_id = new_id()
        await db.ai_agents.insert_one({"id": agent_id, **doc, "created_at": now_iso()})
    await log_event("audit", f"{member.get('name')}: simpan AI agent {body.name}")
    return await db.ai_agents.find_one({"id": agent_id}, SAFE)


@router.post("/ai-agents")
async def create_agent(body: AgentIn, member: dict = Depends(require_admin)):
    return await _save(None, body, member)


@router.put("/ai-agents/{agent_id}")
async def update_agent(agent_id: str, body: AgentIn, member: dict = Depends(require_admin)):
    return await _save(agent_id, body, member)


@router.delete("/ai-agents/{agent_id}")
async def delete_agent(agent_id: str, member: dict = Depends(require_admin)):
    a = await db.ai_agents.find_one({"id": agent_id}, P)
    if not a:
        raise HTTPException(404, "Agent tidak ditemukan")
    if a.get("is_default"):
        raise HTTPException(409, "Jadikan agent lain sebagai default sebelum menghapus agent ini")
    await db.ai_agents.delete_one({"id": agent_id})
    await log_event("audit", f"{member.get('name')}: hapus AI agent {a['name']}")
    return {"ok": True}


class TestIn(BaseModel):
    message: str = "Halo, bisa bantu saya?"


@router.post("/ai-agents/{agent_id}/test")
async def test_agent(agent_id: str, body: TestIn, _: dict = Depends(require_admin)):
    a = await db.ai_agents.find_one({"id": agent_id}, P)
    if not a:
        raise HTTPException(404, "Agent tidak ditemukan")
    try:
        text, tin, tout = await call_agent(a, a["prompt"], body.message, a["max_output_chars"])
    except Exception as exc:
        raise HTTPException(502, f"Agent gagal: {str(exc)[:300]}")
    await record_usage(a, "test_agent", tin, tout)
    cost = (tin * a.get("price_in", 0) + tout * a.get("price_out", 0)) / 1_000_000
    return {"reply": text[:a["max_output_chars"]], "input_tokens": tin, "output_tokens": tout, "cost_usd": round(cost, 6)}


# ---------- Knowledge file extraction ----------
@router.post("/knowledge/extract")
async def extract(file: UploadFile = File(...), _: dict = Depends(require_admin)):
    raw = await file.read()
    if len(raw) > 10 * 1024 * 1024:
        raise HTTPException(413, "File maksimal 10 MB")
    name = (file.filename or "").lower()
    try:
        if name.endswith(".pdf"):
            from pypdf import PdfReader
            text = "\n".join(p.extract_text() or "" for p in PdfReader(io.BytesIO(raw)).pages)
        elif name.endswith(".docx"):
            import docx
            text = "\n".join(p.text for p in docx.Document(io.BytesIO(raw)).paragraphs)
        else:
            raise HTTPException(422, "Hanya PDF atau DOCX")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(422, f"Gagal membaca file: {exc}")
    return {"filename": file.filename, "text": text.strip()[:60000]}


# ---------- Usage ----------
def _usage_filter(start, end, agent_id, task, device_id):
    q = {k: v for k, v in {"agent_id": agent_id, "task": task, "device_id": device_id}.items() if v}
    if start or end:
        q["created_at"] = {**({"$gte": start} if start else {}), **({"$lte": end + "T23:59:59" if len(end) == 10 else end} if end else {})}
    return q


async def _sum(q: dict) -> dict:
    r = await db.ai_usage.aggregate([{"$match": q}, {"$group": {"_id": None, "calls": {"$sum": 1}, "tin": {"$sum": "$input_tokens"},
                                                                 "tout": {"$sum": "$output_tokens"}, "cost": {"$sum": "$cost_usd"}}}]).to_list(1)
    return {k: v for k, v in (r[0] if r else {"calls": 0, "tin": 0, "tout": 0, "cost": 0}).items() if k != "_id"}


@router.get("/ai-usage")
async def usage(start: str | None = None, end: str | None = None, agent_id: str | None = None, task: str | None = None,
                device_id: str | None = None, limit: int = Query(300, le=2000), _: dict = Depends(require_admin)):
    now = datetime.now(timezone.utc)
    q = _usage_filter(start, end, agent_id, task, device_id)
    breakdown = {}
    for field in ("task", "agent_name", "model"):
        rows = await db.ai_usage.aggregate([{"$match": q}, {"$group": {"_id": f"${field}", "calls": {"$sum": 1}, "tokens": {"$sum": {"$add": ["$input_tokens", "$output_tokens"]}},
                                                                       "cost": {"$sum": "$cost_usd"}}}, {"$sort": {"cost": -1}}]).to_list(50)
        breakdown[field] = [{"key": r["_id"], **{k: v for k, v in r.items() if k != "_id"}} for r in rows]
    return {
        "summary": {"today": await _sum({"created_at": {"$gte": now.replace(hour=0, minute=0, second=0).isoformat()}}),
                    "d7": await _sum({"created_at": {"$gte": (now - timedelta(days=7)).isoformat()}}),
                    "d30": await _sum({"created_at": {"$gte": (now - timedelta(days=30)).isoformat()}})},
        "breakdown": breakdown,
        "rows": await db.ai_usage.find(q, P).sort("created_at", -1).limit(limit).to_list(limit),
    }


@router.get("/ai-usage.csv")
async def usage_csv(start: str | None = None, end: str | None = None, agent_id: str | None = None, task: str | None = None,
                    device_id: str | None = None, _: dict = Depends(require_admin)):
    rows = await db.ai_usage.find(_usage_filter(start, end, agent_id, task, device_id), P).sort("created_at", -1).to_list(20000)
    cols = ["created_at", "task", "workflow_name", "agent_name", "model", "key_source", "device_id", "conversation_id", "input_tokens", "output_tokens", "cost_usd"]
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(cols)
    for r in rows:
        w.writerow([r.get(c) for c in cols])
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=ai-usage.csv"})
