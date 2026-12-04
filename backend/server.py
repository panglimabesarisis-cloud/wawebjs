import asyncio
import sys
import time
import logging
from contextlib import suppress
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from fastapi import FastAPI, Request
from pymongo import ASCENDING, DESCENDING, IndexModel
from starlette.middleware.cors import CORSMiddleware
import os

from core import db, mongo, log_event, RETIRED_ROLES
from clerk_auth import clerk_router
from wa_manager import manager
import engine  # registers WA handlers
import routes_admin
import routes_inbox
import routes_api
import routes_google
import routes_read
import routes_backup
import ai_agents

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")

INDEXES: dict[str, list[IndexModel]] = {
    "users": [IndexModel([("user_id", ASCENDING)], name="user_id", unique=True)],
    "devices": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("status", ASCENDING)], name="status")],
    "device_sessions": [IndexModel([("device_id", ASCENDING), ("started_at", DESCENDING)], name="dev_started")],
    "api_tokens": [IndexModel([("id", ASCENDING)], name="id", unique=True),
                   IndexModel([("token_hash", ASCENDING)], name="token_hash", unique=True)],
    "contacts": [IndexModel([("device_id", ASCENDING), ("jid", ASCENDING)], name="dev_jid", unique=True),
                 IndexModel([("id", ASCENDING)], name="id", unique=True)],
    "conversations": [IndexModel([("device_id", ASCENDING), ("chat_jid", ASCENDING)], name="dev_chat", unique=True),
                      IndexModel([("id", ASCENDING)], name="id", unique=True),
                      IndexModel([("last_message_at", DESCENDING)], name="last_msg"),
                      IndexModel([("assigned_agent_id", ASCENDING)], name="agent")],
    "messages": [IndexModel([("device_id", ASCENDING), ("wa_id", ASCENDING)], name="dedupe", unique=True),
                 IndexModel([("conversation_id", ASCENDING), ("created_at", DESCENDING)], name="conv_created"),
                 IndexModel([("created_at", DESCENDING)], name="created")],
    "webhook_configs": [IndexModel([("id", ASCENDING)], name="id", unique=True)],
    "webhook_deliveries": [IndexModel([("webhook_id", ASCENDING), ("event_id", ASCENDING)], name="dedupe", unique=True),
                           IndexModel([("created_at", DESCENDING)], name="created")],
    "workflow_definitions": [IndexModel([("id", ASCENDING)], name="id", unique=True)],
    "workflow_runs": [IndexModel([("conversation_id", ASCENDING), ("started_at", DESCENDING)], name="conv_started"),
                      IndexModel([("started_at", DESCENDING)], name="started")],
    "assignments": [IndexModel([("conversation_id", ASCENDING)], name="conv")],
    "event_logs": [IndexModel([("category", ASCENDING), ("created_at", DESCENDING)], name="cat_created"),
                   IndexModel([("created_at", DESCENDING)], name="created")],
}


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:
                logging.getLogger(__name__).error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)


app = FastAPI(title="WA Connector Internal")
app.include_router(clerk_router)
app.include_router(routes_admin.router)
app.include_router(routes_inbox.router)
app.include_router(routes_api.router)
app.include_router(routes_google.router)
app.include_router(routes_read.router)
app.include_router(routes_backup.router)
app.include_router(ai_agents.router)


@app.get("/api/")
async def root():
    return {"message": "WA Connector API"}


@app.middleware("http")
async def api_log(request: Request, call_next):
    if not request.url.path.startswith("/api/v1/"):
        return await call_next(request)
    t0 = time.monotonic()
    response = await call_next(request)
    ms = int((time.monotonic() - t0) * 1000)
    level = "error" if response.status_code >= 500 else ("warn" if response.status_code >= 400 else "info")
    await log_event("api", f"{request.method} {request.url.path} -> {response.status_code} ({ms}ms)", level,
                    getattr(request.state, "device_id", None),
                    {"token_prefix": getattr(request.state, "token_prefix", None), "status_code": response.status_code, "ms": ms})
    return response


# Cookies are only shared with origins that are listed by name; "*" never gets them.
CORS_ORIGINS = [o.strip().rstrip("/") for o in os.environ.get("CORS_ORIGINS", "").split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_credentials="*" not in CORS_ORIGINS,
    allow_origins=CORS_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def startup():
    app.state.index_task = asyncio.create_task(ensure_indexes())
    for old, new in RETIRED_ROLES.items():
        await db.users.update_many({"role": old}, {"$set": {"role": new}})
    app.state.boot_task = asyncio.create_task(manager.boot())
    app.state.resume_task = asyncio.create_task(engine.resume_deliveries())
    await ai_agents.ensure_default_agent()


@app.on_event("shutdown")
async def shutdown():
    app.state.index_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    with suppress(Exception):
        await asyncio.wait_for(manager.shutdown(), 10)
    mongo.close()
