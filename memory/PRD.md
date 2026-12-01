# PRD — Internal WhatsApp Connector + Workflow Web App

## Original problem statement
PRD (Bahasa Indonesia) — Aplikasi web internal untuk menghubungkan banyak device WhatsApp unofficial ke sistem sendiri: token/API per device, webhook, inbox agen, workflow automation step-based, AI reply settings, logs, dashboard operasional. Bukan SaaS publik, tanpa blast/billing/canvas/analytics mewah, tanpa deep test, tanpa fitur di luar PRD. Halaman wajib: Login, Dashboard, Devices, Device Detail, Tokens/API, Webhooks, Workflows, AI Settings, Inbox, Logs. Aturan: handoff → automation pause; device disconnect → send gagal jelas / retry terbatas; fallback text-menu; event duplikat tidak diproses dua kali; stop protection loop.

User choices: koneksi WhatsApp asli via scan QR; login email + password; master admin panglimabesarisis@gmail.com; model AI GPT 6 Luna.

## Architecture
- Backend FastAPI + MongoDB. WhatsApp connector: neonize (whatsmeow) in-process, one client per device, sqlite session per device in backend/wa_sessions/ (git-ignored).
- Files: core.py (db, roles, log_event), wa_manager.py (DeviceManager: QR, status, heartbeat, send w/ 1 retry), engine.py (incoming pipeline, dedupe, webhooks HMAC + retry, workflow runner, AI reply gpt-6-luna), routes_admin.py, routes_inbox.py, routes_api.py (/api/v1 token API), clerk_auth.py.
- Auth: Emergent-managed Clerk (email+password). Roles: master_admin, agent, pending (default, no access until approved on Pengguna page).
- Frontend React + shadcn, Plus Jakarta Sans, emerald theme, Indonesian UI, polling for live status.

## User personas
- Master admin: manages devices, tokens, webhooks, workflows, AI, users, logs.
- Agen: Inbox only (assigned conversations + unassigned handoff queue).

## Implemented (2026-12-01)
- Devices: add, QR connect (real WhatsApp QR), reconnect / new QR, disconnect, logout, delete, status (new/qr_ready/pairing/connected/disconnected/reconnecting/error), heartbeat 30s, session history, device logs.
- Tokens: generate (shown once, sha256 stored), rotate, revoke, last used (time/IP/path/count).
- REST API /api/v1: messages/text|image|document, device/status, conversations, conversations/{id}/messages; 409 when device not connected; API logs.
- Webhooks: message.incoming + device.status, HMAC SHA-256 signature, 3 attempts backoff, dedupe (webhook_id+event_id), delivery log, manual retry, test ping, rotate secret.
- Workflows step-based: triggers (keyword/any), conditions (keyword contains, has tag, business hours, negate), actions (send text + text-menu fallback, image, document, set tag, delay, call webhook, AI reply, assign agent, handoff, stop); loop protection (10 runs/60s per workflow per conversation), max 25 steps, handoff halts send steps.
- AI settings: enable, mode all/keyword, prompt, context limit, output limit, pause on handoff (checked before and after generation), fallback text.
- Inbox: list/filter/search, thread, manual reply, assign/reassign/claim, handoff toggle, pause/resume automation, tags.
- Logs: device, webhook, workflow (+runs), API, error, audit. Dashboard operasional widgets.

## Backlog / open points
- P1: incoming media (image/document) is stored as caption only, not downloadable in inbox.
- P1: pending webhook retries / delayed workflow steps are in-memory (lost on restart).
- P1: double-submit guards (Enter on reply, token generate/rotate), workflow pause check for non-send steps.
- P2: WhatsApp sessions on disk — after redeploy devices may need re-scan QR.
- P2: Clerk session revocation check, stricter CORS.

## Next tasks
- Address P1 items above as user approves.
