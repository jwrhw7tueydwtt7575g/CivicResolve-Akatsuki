# Installation guide

Needs Python 3.12, [uv](https://docs.astral.sh/uv/), Node.js 24 and, for the full stack, Docker.

## Quick start without Docker

```bash
cd 01_Source_Code/Backend
make setup      # creates .env, installs Python and Node packages
make local      # migrates, loads sample data, API on :8741
```

In a second terminal:

```bash
cd 01_Source_Code/Frontend
npm run site    # http://127.0.0.1:4173/ and /app/
```

The demo password is `DEMO_PASSWORD` in `Backend/.env`. For Docker, run `make demo` from `Backend/`.

`make pack` and some tests need a `Datasets/` folder in `Backend/`. It is not included.

## Where to run commands

All paths below are inside `01_Source_Code/`.

| Command | Run from |
|---|---|
| `make ...`, `uv ...`, `python -m ...` | `Backend/` |
| `npm ...`, `node scripts/*.mjs` | `Frontend/` |
| `docker compose --project-directory . -f ../Other_Files/compose.yaml ...` | `Backend/` |

---

# Detailed setup reference


![CivicResolve — Nanded System Architecture](../02_Documentation/Architecture_Diagram.png)

> **Scope:** Local synthetic demonstration for HackFusion 4.0 (Nanded district). Never commit `.env`, `.env.judges`, API keys, or real citizen data.

---

## 1. Prerequisites

| Tool | Recommended Version | Purpose |
|---|---|---|
| **Git** | Any modern | Clone repository |
| **Node.js & npm** | Node 24 LTS | Desktop/web build, static site host, Playwright checks |
| **Python & `uv`** | Python 3.12 + `uv` | FastAPI backend, Celery workers, migrations, pytest |
| **Docker & Compose** | Docker Engine + Compose v2 | PostgreSQL 17 + `pgvector`, Redis 7, API, workers, optional Langfuse/n8n/Grafana |
| **Make** | GNU Make | Convenience targets (`make setup`, `make demo`) |

Optional: Chromium/Electron desktop environment for `npm run desktop` and Playwright E2E scripts.

---

## 2. Quick Start (Isolated Demo — No External Keys Needed)

```bash
git clone https://github.com/jwrhw7tueydwtt7575g/CivicResolve.git
cd CivicResolve
make setup
make demo
```

1. Open the generated gitignored `.env` file and locate `DEMO_PASSWORD` (random password created automatically by `make setup`).
2. Start the local website & browser app in a second terminal:
   ```bash
   npm run build -w desktop
   npm run site
   ```
3. Open:
   - **Browser app:** `http://127.0.0.1:4173/app/`
   - **Landing site:** `http://127.0.0.1:4173/`
   - **API readiness:** `http://127.0.0.1:8741/health/ready`
   - **API model/feature flags:** `http://127.0.0.1:8741/health/models`
   - **Dev Swagger UI:** `http://127.0.0.1:8741/docs` *(enabled in `MODE=development` only)*
4. Or launch the Electron desktop app instead of the browser:
   ```bash
   npm run desktop
   ```

### Default Demo Accounts (Shared `DEMO_PASSWORD`)
- **Citizens:** `citizen`, `second` *(or click **Create citizen account**)*
- **Officers / Staff:** `water` (`D002` Nanded), `lead` (water supervisor), `water_head`, `roads`, `lights`, `sanitation`, `transport`, `safety` (`D017` restricted reviewer), `district`, `admin`, `routing`

---

## 3. Policy Lab (Live V1 → V4 Updates, Linked Work DAG & Heatmap)

The main Compose stack keeps policy switching **read-only** so your Postgres DB is never altered unexpectedly. Use the isolated Policy Lab to test **Extensions 01–07**, `V1 → V4` live updates, invalid V3 rejections, hand-off loop freezes, and the simulated clock:

```bash
npm run build -w desktop
uv run python -m scripts.policy_lab
```

- **Open:** `http://127.0.0.1:4180/app/`
- **Password:** generated locally in `.cache/policy-login` (owner-only file)
- **Staff accounts:** `admin`, `officer_d021`, `reviewer_d021`, `supervisor_d021`, `department_head_d005`, `officer_d002`, etc.
- **Database:** Fresh temporary SQLite DB every launch (never reads your main DB or external alert quota).

---

## 4. Full Compose Stack (Pack + Optional Services)

Only run **one** stack on port `8741` at a time.

### Core stack with full `Datasets/` pack + Telegram overlay
```bash
docker compose --project-directory . -f ../Other_Files/compose.yaml -f ../Other_Files/compose.pack.yaml -f ../Other_Files/compose.telegram.yaml up -d --build
```

### Optional observability & workflow profiles
```bash
# Self-hosted Langfuse v2 (:3090)
docker compose --project-directory . -f ../Other_Files/compose.yaml --profile langfuse up -d

# Prometheus (:9098) & Grafana (:3080)
docker compose --project-directory . -f ../Other_Files/compose.yaml --profile monitoring up -d

# Local n8n signed alert fallback bridge (:5678)
make n8n
```

### Loopback HMAC-signed Dispatch Monitor (`:5679`)
```bash
./scripts/judges.sh
# Replay demo run anytime:
uv run python -m scripts.judge_demo
```
Open `http://127.0.0.1:5679/` to inspect verified Marathi helpline, dispute, restricted-report cards, signed webhook receipts, and Decision Passport checksums.

### Stop services
```bash
docker compose --project-directory . -f ../Other_Files/compose.yaml -f ../Other_Files/compose.demo.yaml stop
# Or for the main stack:
docker compose --project-directory . -f ../Other_Files/compose.yaml -f ../Other_Files/compose.pack.yaml -f ../Other_Files/compose.telegram.yaml down
```

---

## 5. Environment Configuration (Names Only — Never Commit Values)

Copy [`.env.example`](../01_Source_Code/Backend/.env.example) to `.env` (or let `make setup` create it). All optional external integrations fail closed when unset.

| Area | Key Env Vars | Default / Notes |
|---|---|---|
| **Core** | `MODE`, `DATABASE_URL`, `REDIS_URL`, `JWT_KEY`, `VAULT_KEY`, `DEMO_PASSWORD` | `MODE=development` for demo seeds & Swagger |
| **Policy Lab** | `POLICY_LAB`, `POLICY_ROOT` | `0` on main stack; `1` inside `scripts.policy_lab` |
| **DeepSeek LLM** | `ORCH_LLM_URL`, `ORCH_LLM_MODEL`, `CMD_API_KEY`, `CHAT_LLM_PHRASING` | Rules fallback when unset; skipped for `C017`/restricted |
| **Voice / STT** | `VOICE_PROVIDER`, `SARVAM_API_KEY`, `SARVAM_STT_MODEL`, `WHISPER_PATH` | `auto`; local `faster-whisper-small` fallback |
| **Vision / Deepfake** | `VISION_PROVIDER`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_PHOTO_LIMIT`, `AI_IMAGE_BLOCK`, `AI_IMAGE_MODEL_PATH` | `VISION_PROVIDER=off`; `AI_IMAGE_BLOCK=0` (warn + human review); local Pillow forensics always active |
| **Maps** | `MAP_TILE_URL`, `MAP_TILE_ATTRIBUTION`, `MAP_TILE_MAX_ZOOM` | Empty uses built-in offline Nanded vector map |
| **Alerts & Fallback** | `SMS_ALERTS_ENABLED`, `CITIZEN_ALERT_PHONE`, `OFFICER_ALERT_PHONE`, `TWILIO_*`, `SMTP_*`, `NOTIFY_WEBHOOK_URL`, `DEPT_WEBHOOK_URL`, `ALERT_FALLBACK_EMAIL` | `SMS_ALERTS_ENABLED=0`; cascade: Twilio → signed `n8n` → SMTP |
| **Optional Staff MFA** | `MFA_ENABLED`, `MFA_DEMO_CODE` | `MFA_ENABLED=0`; dev-only 6-digit demo OTP |
| **Langfuse** | `LANGFUSE_HOST`, `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_PUBLIC_DEMO` | Local v2 at `http://127.0.0.1:3090` |

> **Important:** After editing `.env`, recreate the affected Docker containers (`up -d api worker scheduler`) so updated variables load. After rebuilding `apps/desktop/dist/`, restart `npm run site` (`server.mjs` caches hashed asset filenames at startup).

---

## 6. Mobile App Setup (Expo)

```bash
npm install
npm run typecheck -w mobile
cd apps/mobile && npx expo start
```

Set `EXPO_PUBLIC_SITE_URL` to a trusted, reachable site origin before building for a physical device (defaults to `http://127.0.0.1:4173/app/`).

---

## 7. Verification Commands

```bash
# Database migration head check
uv run alembic heads

# Formatting, lint, strict types & desktop build
npm run lint
npm run typecheck
npm run build -w desktop

# Automated tests
uv run pytest -q
node --test scripts/*.test.mjs

# Independent check across 24,000 policy update examples (V2/V3/V4)
uv run python -m scripts.policy_check

# Isolated end-to-end browser walkthroughs
node scripts/policy-e2e.mjs
node scripts/community-e2e.mjs
node scripts/admin-routing-e2e.mjs
node scripts/site-e2e.mjs
```

---

## 8. Troubleshooting

| Symptom | Cause & Fix |
|---|---|
| `Policy & fieldwork` shows **Read only** | You opened `:4173` (main stack, `POLICY_LAB` off). Open `http://127.0.0.1:4180/app/` from `uv run python -m scripts.policy_lab`. |
| UI still shows old JS/CSS after `npm run build -w desktop` | Restart `apps/site/server.mjs` (`npm run site`) — it caches `dist/` hashes once at startup. |
| `vision_active: "off"` & `photo_attempts_remaining: 0` | `GEMINI_PHOTO_LIMIT` reached in the DB; raise it in `.env` and recreate `api`. |
| Twilio SMS fails on Trial account | Verify recipient numbers in Twilio Console → Verified Caller IDs, or rely on `n8n` / SMTP fallback. |
| Port `8741` already in use | Stop the other Compose project (`make demo` vs main stack) before starting a new one. |

---

## 9. Related Guides

- [System Design & Architecture](../02_Documentation/Additional/architecture.md)
- [End-to-End Technical Notes](../02_Documentation/Additional/notes.md)
- [HackFusion Policy Lab Guide](../02_Documentation/Additional/hackfusion.md)
- [Monitoring & Public Langfuse Traces](../02_Documentation/Additional/monitoring.md)
- [Local n8n Alert Workflow](../02_Documentation/Additional/n8n.md)
- [Static OpenAPI Snapshot](../02_Documentation/Additional/openapi.json)
