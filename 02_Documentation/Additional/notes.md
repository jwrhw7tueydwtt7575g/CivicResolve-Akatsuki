# CivicResolve — End-to-End Technical Architecture & USP Implementation Notes

> **Repository baseline:** `main` at `89977ee` (safety backup branch `backup/local-20261230` at `8f26a03`).  
> **Scope:** Complete technical wiring from citizen/officer/admin UI down to FastAPI, PostgreSQL + pgvector, Redis + Celery, ML/AI providers, cryptographic audit ledger, notifications, and Docker Compose overlays.  
> **Security note:** Variable names and safe defaults only — **no real secrets** are stored here.

---

## 1. High-Level System Architecture

```mermaid
flowchart TB
    subgraph Clients["Clients (Shared @civic/contracts & @civic/design)"]
        WEB["Desktop Web / Electron<br/>apps/desktop/src/ (Vite + React)"]
        SITE["Site & Static Proxy :4173<br/>apps/site/server.mjs"]
        MOB["Mobile App (Expo / RN)<br/>apps/mobile/"]
        TG["Telegram User<br/>Bot Polling"]
        TEL["Phone / PSTN Caller<br/>Twilio Voice Webhook"]
    end

    subgraph API["FastAPI Backend :8741 (services/api/app/main.py)"]
        ROUTERS["Routers: api, admin, chat, sync,<br/>regions, news, participation, community,<br/>thread, telegram, notification, voice_call, metrics"]
        PRIV["Privacy Gate<br/>privacy.py + geo.py:protect_terms"]
        GRAPH["Triage Graph<br/>graph.py + retrieval.py + urgency.py"]
        LEDGER["Tamper-Evident Ledger<br/>ledger.py (SHA-256 chain)"]
    end

    subgraph Data["State & Queues"]
        PG["PostgreSQL 17 + pgvector<br/>(SQLite in hermetic tests)"]
        REDIS["Redis 7 Broker"]
        CEL["Celery Worker & Beat<br/>services/worker/tasks.py"]
        TGBOT["Telegram Bot Worker<br/>services/worker/telegram.py"]
    end

    subgraph AI["AI & External Providers (Fail-Closed / Optional)"]
        E5["Local E5 + Classifier<br/>ml/pipeline.py"]
        WHISP["Local faster-whisper-small<br/>(PyAV CPU int8)"]
        SARVAM["Sarvam AI<br/>STT saaras:v4 · Chat sarvam-105b"]
        CMD["CommandCode LLM<br/>deepseek/deepseek-v4-flash"]
        GEM["Gemini Vision / OCR.space<br/>(consent: true required)"]
        LF["Langfuse :3090<br/>telemetry.py"]
        EXT["Optional: SMTP / Twilio / n8n<br/>(--profile n8n)"]
    end

    WEB --> SITE --> ROUTERS
    MOB --> ROUTERS
    TG --> TGBOT --> PG
    TEL --> ROUTERS
    ROUTERS --> PRIV --> PG
    ROUTERS --> GRAPH --> E5
    GRAPH --> PG
    ROUTERS --> LEDGER --> PG
    PG --> CEL
    REDIS --> CEL
    CEL --> EXT
    ROUTERS --> WHISP
    ROUTERS --> SARVAM
    ROUTERS --> CMD
    ROUTERS --> GEM
    ROUTERS --> LF
```

### Runtime Services & Ports
| Service | Source / Image | Default Port | Notes |
|---|---|---|---|
| **Site + Built Desktop App** | `apps/site/server.mjs` | `127.0.0.1:4173` | Serves landing site `/` + built `apps/desktop/dist/` at `/app/`. **Indexes hashed assets into an in-memory `Map` once at startup** — restart after every `npm run build -w desktop`! |
| **FastAPI API** | `services/api/app/main.py` | `127.0.0.1:8741` → `8000` | Mounts 13 routers, **82 OpenAPI paths** (`docs/openapi.json`). |
| **PostgreSQL 17 + pgvector** | `pgvector/pgvector:pg17` | Internal `5432` | Stores 32 ORM tables + `precedent_vectors` cosine index. |
| **Redis 7** | `redis:7-alpine` | Internal `6379` | Celery broker across queues: `dispatch`, `maintenance`, `sla`, `indexing`, `celery`. |
| **Celery Worker & Beat** | `services/worker/tasks.py` | Internal | Pumps `outbox` (2s), `notification_outbox` (2s), SLA `scan()` (60s). |
| **Telegram Worker** | `services/worker/telegram.py` | Internal | Runs via `compose.telegram.yaml`; **explicitly clears `SARVAM_API_KEY`, `CMD_API_KEY`, `ORCH_LLM_URL`** so Telegram never hits external LLMs. |
| **Langfuse** | `ghcr.io/langfuse/langfuse:2` | `127.0.0.1:3090` → `3000` | Profile `langfuse`. |
| **Prometheus / Grafana** | `infra/prometheus.yml` | `9098` / `3080` | Profile `monitoring`. |
| **n8n** | `docker.n8nio/n8n:latest` | `127.0.0.1:5678` | Profile `n8n` (gated so plain `docker compose up` never fails without `N8N_*` secrets). |

---

## 2. Monorepo Module Map

```text
apps/
  desktop/src/
    main.tsx          # Shell, citizen chat, receipt, history (Helpline badge), Staff wrapper, settings
    Intake.tsx        # Resizable autofill sidebar, slot chips, "Just filled" flash, VisionPanel, NewsStrip, pin picker
    HelplineCall.tsx  # Web IVR dial keypad (1-9,*,0,#), Web Audio DTMF tones, voiced EN/MR/HI prompts, submit/track
    OfficerMap.tsx    # 4-tab command console (Map, Queue, History, Insights), KPI strip, SmartCard, CompletionCard
    Admin.tsx         # District-wide cross-dept directory, staff workload view, routing transfer dialog
    CivicMap.tsx      # Interactive SVG/Web Mercator district + road/satellite hybrid map
    StreetLayer.tsx   # Local street vector layer + tile fallback
    Charts.tsx        # Donut category mix + stage bar charts (k-anonymity safe)
    Community.tsx     # Local leader / citizen advisory & recognition controls
    location.ts       # Browser GPS helper
    style.css         # Design tokens, dark mode, responsive 390px layout
  mobile/
    app/index.tsx     # Expo mobile citizen/officer/admin flows, chat, mode pills, History
    HelplineCall.tsx  # Native IVR dial keypad with auto-open, voiced prompts, submit/track
    helpline.ts       # Thin re-export of packages/design/helpline.ts
    voice.ts          # expo-audio capture + expo-speech TTS (exact -> prefix -> OS default)
    IntakePanel.tsx   # Mobile autofill draft sheet & pin picker
    OfficerMap.tsx    # Mobile officer map/queue + geotagged completion card
    AdminPanel.tsx    # Mobile admin console
    conversation.ts   # Mobile event-to-bubble & milestone projection
  site/
    server.mjs        # Static server + SQLite contact inbox + CSP tile origin header
packages/
  contracts/
    index.ts          # Shared TS types (Draft, Ticket, AnalyzedPhoto, Activity, etc.) & useChat/useQueue/useMatch hooks
    community.ts      # Community API contracts
  design/
    index.ts          # Labels, welcome copy, locales (en/mr/hi), statusLabel, re-exports
    intake.ts         # Autofill UI labels, changedSlots, draftCompletion, modeLabel(), urgencyNote()
    actions.ts        # 4 empty-chat starter cards (report, news, issues, map)
    helpline.ts       # Pure TS IVR state machine, DTMF_FREQS, spokenPrompt, submit/track prompts
    nandedMap.ts      # Geo projection, taluka outlines, resolveTaluka(), snapPin(), towns
    streetMap.ts      # Offline street search & viewport bounds
    mapTiles.ts       # XYZ Web Mercator math & CSP validation
    tileOrigin.mjs    # Extracts strict HTTPS tile origin for CSP
    useMap.ts         # Marker clustering, priority tone (red/yellow/green/slate), approx offset logic
    charts.ts         # k-anonymity safe distribution & bar aggregation
    admin.ts          # Admin UI labels & helpers
    categories.ts     # Localized category labels
    chips.ts          # Quick-reply chips for missing draft slots
    journey.ts        # Localized journey/state labels
services/api/app/
  main.py             # FastAPI app, CORS, rate limits, router registration
  db.py               # SQLAlchemy 2.0 async models (32 tables), SQLite WAL/FK pragmas
  domain.py           # Auth guards, can_review(), edit(), submit(), emit(), broadcast(), view(), apply_location()
  privacy.py          # NFKC normalization, PII regex masking, risk detection, AES-256-GCM seal/unseal
  geo.py              # DISTRICT_BBOX, polygon containment, nearest_zone(), snap_pin(), protect_terms(), distance_m()
  ledger.py           # SHA-256 hash-chained append-only Audit ledger + verify()
  api.py              # Auth/signup, catalog, confirm, officer queue/actions/complete/passport/unmask, supervisor
  admin.py            # /admin/overview & /admin/cases/{ref}/transfer (episode-isolated routing transfer)
  chat.py             # Intent routing, EN/MR/HI detection, voice STT (Sarvam/Whisper), LLM fallback, phrase_reply
  intake_text.py      # Starter/empty-issue detection (needs_issue) so complaints carry real content
  urgency.py          # Local AI/rule urgency estimation (never asks user for urgency)
  vision.py           # Optional Gemini/OCR.space analyzer, bounded streaming, DNS pinning, sanitize_analysis
  sync.py             # Offline sync push/pull, chunked upload, OCR, analyze_evidence() + _apply_vision_to_draft()
  news.py             # Grounded local news retrieval, SSRF-hardened feed ingest, advisory-first citations
  regions.py          # Regional status, k>=3 clusters, officer-verified advisories, radar() w/ breach_rates
  matches.py          # Duplicate/same-issue candidates across public cases, advisories & articles
  participation.py    # Follow/join open incident, append public/own masked observation
  community.py        # Community checks, repair verification & local recognition
  thread.py           # Case messaging, quotas, SQLite writer lock, episode-isolated callback consent
  sla.py              # Pre-breach (-4h), breach (0h), dept (24h), district (48h), mandatory review (72h)
  graph.py            # Multi-node triage graph (retrieval, duplicate w/ ZONE_COORDS_JSON, jurisdiction, impact, sla)
  retrieval.py        # Precedent retrieval (retrieve -> list[str], retrieve_detailed -> list[dict], history_stats, breach_rates)
  actions.py          # Durable Outbox workers, work orders, mock/signed webhooks (DEPT_WEBHOOK_URL)
  notification.py     # Consent-gated email/SMS/n8n outbox & verification (uses phone_encrypted)
  voice_call.py       # Twilio Voice webhook (fail-closed signature, authenticated /outbound, Audit ref=None)
  telegram.py         # /telegram link/code/unlink & cursor-safe next_notice()
  telemetry.py        # Optional Langfuse ingestion / OTLP export (public demo allowlisted)
  metrics.py          # Prometheus /metrics & /health/models capability flags
  i18n.py             # EN/MR/HI language detection & grounded templates
  lexicon.py          # Keyword/category pattern matcher (category_patterns.json)
  importer.py         # Policy pack CSV loader (supports 5- or 6-col mock_grievance_history.csv)
  hackfusion.py       # HackFusion pack unpacker (supports optional resolution_text)
  advisories.py       # Development demo advisory seeder
  nanded_demo.py      # Activates 16-taluka Nanded demo policy pack + seeds advisories & news
  seed_officer_demo.py# Idempotent officer queue/history/pins/messages/audit seeder (incl. 33 D002 water cases)
services/worker/
  tasks.py            # Celery queues & beat schedules (outbox, notifications, SLA check)
  telegram.py         # Standalone Telegram bot polling loop
ml/
  pipeline.py         # Local multilingual-e5-base embedding & category classifier pipeline
  sla.py              # ML SLA helpers
```

---

## 3. Core USPs — Exact End-to-End Implementation

### USP 1: Privacy-First PII Masking, Sticky Risk & Encrypted Vault
- **Files:** `services/api/app/privacy.py`, `services/api/app/geo.py`, `services/api/app/domain.py`.
- **Normalization & Redaction (`privacy.mask()`):**
  1. Applies `unicodedata.normalize("NFKC")` and strips format characters (`Cf`).
  2. Runs regex `risk` screening for safety/sensitive keywords (`abuse`, `violence`, `threat`, `bribe`, `anonymous`, `छळ`, `धमकी`, `लाच`, `गोपनीय`, prompt-injection phrases like `ignore previous`, etc.).
  3. Replaces PII with indexed tokens: `[EMAIL_1]`, `[ID_1]` (PAN/Aadhaar/Account), `[PHONE_1]`, `[ADDRESS_1]`, `[NUMBER_1]` (`\d{4,}`), `[PERSON_1]`.
  4. **Civic-term protection (`geo.protect_terms()`):** Keeps zone names/aliases and civic keywords after first-person pronouns so `"मी पाणी येत नाही"` or `"मैं नांदेड में रहता हूँ"` preserves the subject and location.
- **Sticky Risk & Protected Scoping:**
  - Once `draft["risk"]` becomes `True` (via text, photo OCR/Gemini, locality, or `Category.hidden`/`Category.sensitive`), it **never reverts to `False`** even if the user edits text or switches category (`domain.py:edit()`).
  - Protected cases route to `RESTRICTED` (`policy()`) and can **only** be viewed by a scoped `reviewer` of the same `(dept, zone)` — **even `admin` is excluded** (`domain.py:can_review()`).
- **Encrypted Storage (`AES-256-GCM`):**
  - `seal(raw, scope)` / `unseal(blob, scope)` bind ciphertext to context (`scope` = `chat.id` for vault entities, `chat.id + digest` for uploaded images, `owner:notification:{channel}` for email/SMS, `helpline:name:{chat.id}` for assisted calls).
  - Original PII entities are kept in `vault` only with explicit consent and a 7-day expiry; officer unmask (`POST /officer/{ref}/unmask`) writes an audited entry.
- **Public Privacy (`k>=3`):**
  - All public region clusters (`regions.py`), charts (`charts.ts`), and map pins (`geo.snap_pin()` on `0.01°` grid ~1.1 km) suppress any group with `<3` cases and exclude `restricted`, `hidden`, and `sensitive` cases.

---

### USP 2: Automatic Conversational Intake, Clear Intent Routing & Live Autofill Sidebar
- **Files:** `services/api/app/chat.py`, `intake_text.py`, `i18n.py`, `news.py`, `regions.py`, `packages/design/{actions.ts,intake.ts}`, `apps/desktop/src/Intake.tsx`, `apps/mobile/IntakePanel.tsx`.
- **Empty-Chat Intuition (`homeActions`):** Displays 4 clear starters on both web & mobile: **Report a problem**, **Local news & updates**, **Issues by people**, and **Area status & map**.
- **Per-Message Intent Pipeline (`chat.py:intake_message()`):**
  1. Checks `chat.version == body.version` (`409` on conflict), masks input via `protect_text()`, detects language (`en`/`mr`/`hi`, preserving voice hint on neutral inputs like digits or `CR-` refs).
  2. Computes `safe = not call and body.smart != "photo" and not p.risky and not chat.draft.get("risk")`. *(Non-risky `smart="voice"` turns DO route cleanly; risky turns, offline helpline calls, and photo OCR turns never bypass into utility intents or external LLMs.)*
  3. **Routing order when `safe`:**
     - `CR-[0-9A-F]{16}` → Case status lookup (`mode="case"`) or proof hint (`mode="proof"`).
     - `timeline` / `घटनाक्रम` / `समयरेखा` → Public timeline hint (`mode="timeline"`).
     - `policy` / `धोरण` / `नीति` → Service SLA catalog summary (`mode="policy"`).
     - `HELP_RE` (`hi`, `hello`, `help`, `नमस्कार`, `मदत`, etc.) → 4-option help guide (`mode="help"`), no draft pollution.
     - `NEWS_RE` (incl. `advisories`, `notices`, `local/latest updates`, `batmya`, `samachar`, `khabar`) → Grounded news retrieval (`mode="news"`); saves `pending_news` if zone missing so replying `"Mahur"` resolves it on the next turn.
     - `PUBLIC_ISSUES_RE` (`issues by people`, `public complaints`, `लोकांच्या तक्रारी`, `लोगों की शिकायतें`) → Aggregated `k>=3` public clusters & active advisories (`mode="issues"`); uses `suppressed_aggregate_count` across areas when zone omitted and saves `pending_issues`.
     - `detect_region_question()` (with word boundaries `(?<!\w)...(?!\w)` so `"Northern lights"` never matches `"North"`) → Regional status card (`mode="region"`). **Disambiguation:** concrete reports with a zone (`"water leak in Mahur"`) skip region status unless `EXPLICIT_STATUS_RE` matches (`status`, `news`, `eta`, `कधी`, `येणार`, `when will`, etc.).
     - `RADAR_RE` → Top SLA risk hotspot (`mode="radar"`).
     - `PROOF_RE` → Before/after proof instructions (`mode="proof"`).
     - `JOIN_RE` → Nearby duplicate join candidates (`mode="join"`).
     - `REPORT_START_RE` (without category/zone/count) → Clean starter reply (`mode="report"`) without polluting `draft.description`.
  4. **Category Extraction Cascade (only if `not risk` and `not code`):**
     - Exact localized variant match (`i18n.category_variants()`) → keyword lexicon (`suggest()`).
     - Local ML classifier (`ml.pipeline.predict` when `MODEL_VERSION` is set).
     - External LLM fallback (guarded by `provider_window()` which commits the masked turn, releases locks, calls provider, then re-locks and rejects stale writes with `409`; `external_labels()` strips `hidden`/`sensitive` codes):
       1. `LOCAL_LLM` (loopback Ollama-compatible URL)
       2. **Sarvam AI Chat** (`sarvam-105b-conversations`)
       3. **CommandCode LLM** (`deepseek/deepseek-v4-flash`, sends `CommandCode-Session-Id`)
  5. **Follow-up Prompt:** `missing` checks only **`category`, `zone`, `affected`** (plus `(category, zone)` pack compatibility). **`urgency` is NEVER asked.** Optional `phrase_reply()` may pick an approved template variant verbatim when `CHAT_LLM_PHRASING=auto|on`.
- **UI Synchronization & Mode Badges:**
  - Desktop `IntakeSidebar` (`Intake.tsx`) diffs `prevRemote` vs `remote` using `changedSlots()`, flashes **`Just filled`** badges, and skips overwriting fields the citizen is currently focusing or manually edited (`touchedRef`).
  - Both desktop and mobile display localized `modeLabel()` pills (`News & updates`, `People's issues`, `Area status`, `Report a problem`, `How to ask`, `From photo`, `Report draft`).

---

### USP 3: AI Auto-Urgency Estimation (Zero Urgency Questions)
- **File:** `services/api/app/urgency.py`.
- **Why:** Citizens should never have to guess urgency labels (`low`/`normal`/`high`).
- **Inputs (current, same-service, same-area evidence only; zero external API calls):**
  - `HAZARD` regex (exposed live wires, electrocution, sparking, collapsed, trapped, contaminated water, sewage entering, flash flood, gas leak, Marathi/Hindi equivalents).
  - `affected` people count (`>=50` → `high`; `>=10` combined with news/advisory/`priority == "HIGH"` → `high`).
  - Category `policy_data.default_priority`.
  - Active officer-verified `RegionalAdvisory` severities in the same `(pack, zone, category)`.
  - Recent 7-day `CivicArticle` presence (non-synthetic outside `development`).
  - Optional local HF causal LM (`URGENCY_MODEL_PATH`, single-token logit vote over `low`/`medium`/`high` with 3s timeout & non-blocking lock).
- **Precedence:** Explicit user override (when `"urgency_estimate"` is absent) is kept; otherwise rules + optional model vote produce `(level, { source: "model"|"rules", factors: [...] })`, rendered transparently via `urgencyNote()`.

---

### USP 4: Optional Gemini Vision / OCR.space Photo Analysis & Autofill
- **Files:** `services/api/app/vision.py`, `services/api/app/sync.py`, `apps/desktop/src/main.tsx`, `apps/desktop/src/Intake.tsx`, `apps/mobile/app/index.tsx`.
- **Modes (`VISION_PROVIDER`):** `off` (default, hermetic) | `ocr_space` | `gemini` | `auto` (prefers Gemini, falls back to OCR.space). Fails closed to `off` when provider key is missing.
- **Safety & Security Sequence (`POST /api/v1/intake/sessions/{id}/evidence/{upload}/analyze`):**
  1. Requires citizen role and **explicit `consent: true` in request body** (query param ignored; `422` otherwise).
  2. Returns cached `row.analysis` immediately without re-calling provider or re-emitting follow-ups.
  3. Commits `"vision requested"` `Audit` record and **closes DB transaction before any external HTTPS call**.
  4. Downscales image (`downscale_for_ocr()`, ≤900 KB) and acquires `vision_slot` semaphore (concurrency 2).
  5. **SSRF & Transport hardening:** `vision.endpoint()` enforces official HTTPS Gemini URL (`MODEL_RE`), rejects literals/private hosts/credentials/query/redirects, pins TCP connection to validated public IP with TLS `sni_hostname`, reads bounded streaming response (`MAX_RESPONSE_BYTES = 1_000_000`), enforces `GEMINI_PHOTO_LIMIT` DB attempt cap.
  6. Validates model JSON via Pydantic (`ModelReply`), runs `sanitize_analysis()` (masks `summary`, `extracted_text`, and `hazard_flags`; allowlists `suggested_category` against `safe_codes()` excluding `hidden`/`sensitive`).
  7. Re-locks row in a fresh transaction, stores `row.analysis`, calls `restrict_photo(db, chat, emit_draft=finalized)` if risky (even restricting an already-submitted `Case` if submission raced while Gemini was in flight!).
- **Autofill & Follow-Up (`sync.py:_apply_vision_to_draft()`):**
  - Runs only if no `Case` or `Support` exists for `chat.id`.
  - **Only fills empty/unset slots:** `description`, `category`, unambiguous single `zone` (`zones_in_text()`), explicit `affected` (`affected_count()`). Citizen-entered values are never overwritten.
  - Auto-estimates `urgency` via `urgency.estimate()` incorporating `hazard_flags` and **never downgrading below `urgency_hint`**.
  - Keeps **`confidence = 0`** so Gemini output never triggers auto-resolve.
  - Emits one `draft` event, optional `join_matches` / `match_candidates` (when non-risky with `category` + `zone`), and a localized `message.delta` (`mode="vision"`) combining `from_photo` / `from_photo_filled` preface + next missing question (or `check_draft` when complete, or `fallback` if blank). **Never auto-submits a `Case`.**
- **Client Refresh:** Desktop calls `await c.refresh(); await c.sync();` and re-opens `IntakeSidebar`; mobile calls both and opens the edit modal **only when `!result.missing?.length`** so follow-up questions remain immediately visible in chat.

---

### USP 5: Voice Pipeline, Web/Mobile Dial Keypad & Twilio Voice Webhook

#### A. App Voice Capture → STT → LLM → TTS
```mermaid
sequenceDiagram
    actor User
    participant Client as Desktop/Mobile
    participant API as FastAPI /audio
    participant STT as Sarvam saaras:v4 / Whisper
    participant Chat as /messages (smart="voice")
    participant LLM as Rules / E5 / Sarvam / DeepSeek

    User->>Client: Hold/tap mic (consent confirmed)
    Client->>API: POST /intake/sessions/{id}/audio?consent=true
    API->>API: Validate duration (<=60s) & slot semaphore(1)
    alt SARVAM_API_KEY set & clip <=30s
        API->>STT: Sarvam speech-to-text (saaras:v4)
    else Fallback / local
        API->>STT: faster-whisper-small (CPU int8)
    end
    STT-->>API: transcript + language_code
    API->>API: privacy.mask()
    API-->>Client: masked transcript + lang hint
    Client->>Chat: POST /messages (smart="voice", lang hint)
    Chat->>LLM: If non-risky & not helpline: rules -> E5 -> Sarvam -> DeepSeek
    Chat-->>Client: draft + localized reply + mode pill
    Client-->>User: Local TTS playback
```
- **Desktop TTS:** `window.speechSynthesis`. **Mobile TTS (`apps/mobile/voice.ts`):** `expo-speech` matching exact locale → language prefix → OS default (fixed silent-mute bug when exact `en-IN`/`mr-IN`/`hi-IN` wasn't installed).

#### B. Built-In IVR Dial Keypad (Web & Mobile)
- **Shared engine:** `packages/design/helpline.ts` (re-exported by `apps/mobile/helpline.ts` and `@civic/design/helpline`).
- **Desktop:** `apps/desktop/src/HelplineCall.tsx` (citizen header **Helpline** button, Web Audio API ITU `DTMF_FREQS` dual-tone beeps, physical keyboard dialing, consent-gated mic).
- **Mobile:** `apps/mobile/HelplineCall.tsx` (auto-opens keypad on connect, keeps it open across steps).
- **Guided `1`, `2`, `3` flow:** Every choice step speaks `"Press 1 for …, Press 2 for …, Press 3 for …"` in EN/MR/HI (`१ दाबा` / `1 दबाएँ`) and displays option labels right beneath keys `1`, `2`, `3`:
  - **Language:** `1` English, `2` मराठी, `3` हिंदी
  - **Menu (`who`):** `1` Myself, `2` Someone else (role + consent checkbox + first name only, sealed with `helpline:name:{chat.id}`), **`3` Track a complaint**
  - **Quick-example steps (`problem`, `zone`, `locality`):** `1–3` dial examples immediately, or speak/type custom text
  - **`affected`:** dial count digits + `#` (Next) / `*` (backspace)
  - **`summary` (masked via `POST /helpline/preview`):** **`1` Submit now** (idempotent `pendingDraft` + `pendingOp` → `POST /helpline/draft` → `POST /intake/sessions/{chat}/confirm` → in-pad `CR-...` receipt with `1` Open in History, `2` New call, `3` Track all), **`2` Review draft**, **`3` Edit problem**
- **Track mode:** Reads top 3 complaints (`1`/`2`/`3`) or looks up any `CR-...` ref; jumps straight to **Open in History**.
- **History badges:** `Draft.channel === "helpline_sim"` displays a **`Helpline`** pill + short `CR-` suffix + live status in both desktop and mobile History lists (desktop search also matches `CR-` refs).

#### C. Twilio PSTN Webhook (`services/api/app/voice_call.py`)
- Routes under `/helpline/voice` (`""`, `/language`, `/recorded`, `/confirm`, `/outbound`) — fixed during merge:
  - Uses `from .lexicon import suggest` (not missing `.retrieval.suggest`).
  - Unpacks `sarvam_transcribe()` `(text, _)` tuple.
  - Writes `Audit(actor="HELPLINE_VOICE", ref=None, decision={..., "voice_ref": ref})` to satisfy `grievances.id` FK.
  - `TWILIO_VALIDATE_SIGNATURE` **fails closed** (defaults to `"1"`; skipped only if explicitly `"0"` in `MODE=development`).
  - `POST /helpline/voice/outbound` requires `AUTH` (`admin` or `supervisor`).
  - `_PENDING_CALLS` TTL-cleaned and bounded to 500 entries.

---

### USP 6: Grounded Local News, Advisories & Duplicate/Append Flow
- **Grounded News (`services/api/app/news.py`):**
  - `NEWS_FEED_ENABLED=0` by default (hermetic). External ingestion requires HTTPS allowlist (`NEWS_ALLOWLIST_DOMAINS`), rejects private/literal IPs and redirects, pins DNS TCP target, bounds size (`MAX_BYTES = 400_000`), strips HTML/`</untrusted>` tags, deduplicates by SHA-256 `content_hash`.
  - Officer-verified `RegionalAdvisory` rows take precedence over external/demo `CivicArticle` rows.
  - Optional LLM phrasing (`ask_provider`: Sarvam → CommandCode) only summarizes retrieved records with citations — never invents dates/names/URLs.
- **Regional Status (`services/api/app/regions.py`):**
  - Aggregates open public cases into `k>=3` clusters (`suppressed_aggregate_count`).
  - `radar()` computes live deadline-pressure score combining overdue ratio, soon-due ratio, arrival growth, volume, and optional diagnostic `breach_rates` (`>=5` completed historical rows; small weight, never triggers auto-actions).
  - Advisories can only be created/verified by scoped human staff (`officer`/`supervisor`), never `AI_SYSTEM`; citizens can vote `STILL_ACTIVE` / `FIXED_CONFIRMED`.
- **Duplicate Matching & Append (`services/api/app/matches.py`, `participation.py`):**
  - Checks same-pack open public cases (48h window, up to 30 candidates), active verified advisories, and local articles.
  - Citizens can **join/follow** an existing open public incident (each supporter adds `+0.05` queue priority up to `+0.30`, capped at `1.0`; crowd count displays from `>=3`) or **append a short masked observation** (`AdvisoryNote` / case append with rate caps) instead of creating duplicate noise.

---

### USP 7: Accurate Hybrid Road/Satellite Map & Geotagged Completion Proof
- **Files:** `packages/design/{nandedMap.ts,streetMap.ts,mapTiles.ts,tileOrigin.mjs,useMap.ts}`, `apps/desktop/src/{CivicMap.tsx,StreetLayer.tsx,OfficerMap.tsx}`, `apps/mobile/{CivicMap.tsx,StreetLayer.tsx,OfficerMap.tsx}`, `services/api/app/geo.py`.
- **Projection & Containment:**
  - `DISTRICT_BBOX = (18.25, 76.90, 19.95, 78.40)` aligned with simplified geoBoundaries ADM3 outlines across all 16 Nanded talukas.
  - Both clients and backend resolve taluka via polygon containment (`_outlines()`, splitting multi-subpath exclaves cleanly) with nearest town-centre fallback.
  - Optional HTTPS XYZ satellite/street tiles (`MAP_TILE_URL`) follow strict Web Mercator math; `tileOrigin.mjs` extracts only the concrete HTTPS origin for CSP (`img-src`). Works 100% offline with bundled road vectors (`streets.generated.ts`).
- **Officer Pins & Clustering (`useMap.ts`):**
  - Teardrop markers colored by **highest-priority case in cluster**: red (overdue / high), yellow (`#f59e0b`, WCAG dark ink `#1b1f23`, pending / normal), green (low / resolved), slate (closed).
  - Unpinned citizen cases (no `lat`/`lon`) render as **dashed approximate taluka-centre badges** beneath exact pins (`zIndex: 1` vs `3`) and offset sideways when colliding so they never intercept exact pin clicks.
- **Geotagged Completion Proof:**
  - Officers upload JPEG/PNG after-photo (`≤5 MB`) with GPS / adjusted map pin / EXIF coordinates (`completion_photos` stores `lat`, `lon`, `accuracy_m`, `location_source`, `captured_at`, `distance_to_case_m`, `geotag_mismatch`).
  - `COMPLETION_MAX_DISTANCE_M` (default `250m`) flags mismatches; citizen must explicitly accept closure (or reopen into a new episode).

---

### USP 8: Multi-Agent Triage Graph, Precedent Retrieval & SLA Escalation
- **Triage Graph (`services/api/app/graph.py`):** 5 nodes (`retrieval`, `duplicate`, `jurisdiction`, `impact`, `sla`) producing redacted decision facts + optional CommandCode synthesis (strictly skipped for `restricted` cases!).
  - **`retrieval` (`retrieval.py`):** `retrieve()` returns **`list[str]`** precedent source IDs (preserves `api.py` and officer `r.evidence?.join(" · ")` compatibility); `retrieve_detailed()` returns rich dicts (`id, text, status, resolved, resolution_text, score, method, reason`). Uses `pgvector` E5 cosine similarity (`>= E5_MIN_SCORE`, default `0.78`) with automatic lexical fallback (`>=0.32`). `history_stats()` and `breach_rates()` expose `DIAGNOSTIC_ONLY` history metrics.
  - **`duplicate`:** Scores candidates with `0.65 * sim + 0.20 * geo + 0.15 * (1 - age)` within 48h (`sim >= 0.72`, `geo >= 0.5`, `age <= 1`, `score >= 0.8`). Supports optional `ZONE_COORDS_JSON` / `ZONE_PROXIMITY_KM` (`15 km` default) proximity without leaking coordinates.
  - **`sla`:** Attaches `historical` (`history_stats()`) diagnostic block; exposes `probability` only when `sample >= 5`.
- **Durable Outbox & Actions (`services/api/app/actions.py`):**
  - Transactional `outbox` table leased via `SKIP LOCKED` (`reserve()`) and pumped every 2s by Celery (`services/worker/tasks.py`).
  - Optional HMAC-SHA256 signed `webhook()` (`X-Civic-Signature`) dispatches minimal masked fields to `DEPT_WEBHOOK_URL` (off when empty; failures logged/audited, never block workflow).
- **Episode-Scoped SLA Ladder (`services/api/app/sla.py`):**
  - `pre_breach` (`-4h` → `officer`), `breach` (`0h` → `supervisor`), `department_escalation` (`+24h` → `department_head`), `district_escalation` (`+48h` → `district`), `mandatory_review` (`+72h` → `district`, requires accepted `delay_update` + `admin_review` before completion).
  - Protected cases route **every** escalation solely to scoped `reviewer`.
  - Every receipt key includes `{ref}:{episode}:{kind}`, so reopening a case never carries stale approvals forward.

---

### USP 9: Officer Command Console & Admin Operations
- **Officer Dashboard (`apps/desktop/src/OfficerMap.tsx`):**
  - **KPI Strip (clickable):** Active, Overdue, In progress, Awaiting confirm, Completed, Pinned (`pinned/total`).
  - **4 Views** (left rail on desktop `>=1024px`, segmented tabs below `1024px` with `scrollWidth <= 390`):
    - **Map:** Split road/satellite map + queue cards/SmartCard drawer + floating category/search/urgency bar + bottom status bar & legend.
    - **Queue:** Full triage list with severity badges, `CR-` ref, SLA countdown (`Due in` / `Overdue`), locality/pin status, supporter counts.
    - **History:** Dedicated `CLOSED`, `RESOLVED`, and `REOPENED` ledger opening full Decision Passport, audit chain, evidence & thread.
    - **Insights:** Full-stage **SLA health** bars, **Map pin coverage**, `<QueueCharts />`, and **Department tools** (`Community`, `AreaUpdates`, supervisor incidents).
- **Admin Console (`services/api/app/admin.py`, `apps/desktop/src/Admin.tsx`, `apps/mobile/AdminPanel.tsx`):**
  - `/api/v1/admin/overview` exposes district-wide directory across every public `(dept, zone, category)` queue, staff workload, and overdue counts. Protected cases contribute **totals only** (`restricted_total`, `restricted_open`).
  - `/api/v1/admin/cases/{ref}/transfer` validates destination category against the active policy pack and zone, increments `episode` (`routing_episode`), preserves `deadline`, rechecks SLA alerts, records old/new route in `Audit`, and **cuts off prior department access to callback consent** (`CaseMessage.episode >= routing_episode` in `thread.py`).
- **Demo Seed (`services/api/app/seed_officer_demo.py`):**
  - `MODE=development` only, deterministic IDs (`CR-DEMO...`), idempotent across repeated runs, non-sensitive/non-hidden categories only, synthetic text, real Nanded localities.
  - Populates `D001`, `D002` (**33 cases / 21 pinned** for `water`/`lead`), `D003`, `D005`, `D012`, `D020` plus `news.seed_demo(db)`.

---

### USP 10: Tamper-Evident Audit Ledger & Decision Passport
- **Files:** `services/api/app/ledger.py`, `scripts/audit_checkpoint.py`.
- Every `Audit` insert runs SQLAlchemy `before_insert` hook `ledger.append()`:
  - PostgreSQL serializes per trace with `pg_advisory_xact_lock(7412, hashtext(:trace))`.
  - Computes monotonic `seq`, `previous` (`GENESIS = "0"*64` for `seq=1`), canonical JSON (`sort_keys=True`, compact separators, `allow_nan=False`), and SHA-256 `checksum`.
  - SQLite/PG database triggers enforce **append-only** (block `UPDATE`, `DELETE`, `INSERT OR REPLACE`).
- `Case.trace` stays a **distinct UUID from `chat.id`** (prevents duplicate `Audit` rows in `GET /officer/{ref}/passport`).
- `verify(rows, trusted, exact)` validates chain integrity; `scripts/audit_checkpoint.py` signs/verifies checkpoints with Ed25519.

---

### USP 11: Omnichannel Notifications, Threads, Telegram & Observability
- **Case Threads (`services/api/app/thread.py`):**
  - Rolling rate quotas serialized via `FOR UPDATE` on PostgreSQL and harmless no-op `UPDATE` writer lock on SQLite (`_lock_account`).
  - Callback consent expires and is gated by `CaseMessage.episode >= c.details.get("routing_episode", 1)`.
  - Calls `enqueue_notification()` (DB-only outbox row — **no outbound HTTPS while holding DB locks**).
- **Notifications (`services/api/app/notification.py`):**
  - Consent-gated, double-verified email (`SMTP_HOST`, supports `SMTP_PASS`/`SMTP_PASSWORD` & `SMTP_FROM`/`EMAIL_FROM`) and SMS (`TWILIO_*`), encrypted at rest with `email_encrypted` / `phone_encrypted`.
  - Skips `restricted`/`hidden`/`sensitive` cases and cases with `category is None`.
  - Routes through signed `NOTIFY_WEBHOOK_URL` (n8n) when configured; falls back to direct SMTP/Twilio.
  - Async Celery task `notification_pump` → `notify` retries up to 5 attempts with exponential backoff (`2**attempts`).
- **Telegram (`services/api/app/telegram.py`):**
  - Short-lived pairing code sets `link.cursor = max(Event.seq)` on link creation (no historical replay flood).
  - `next_notice()` filters `~Case.restricted, ~Category.hidden, ~Category.sensitive` **in SQL** so restricted events never stall the cursor.
- **Observability (`telemetry.py`, `metrics.py`):**
  - Prometheus `/metrics` (`civic_requests`, `civic_request_seconds`, `civic_outbox`).
  - `/health/live`, `/health/ready`, `/health/models` (reports booleans/active providers only — zero secrets).
  - Optional Langfuse tracing (`export_intake`, `export_action`, `public_trace_url` strictly limited to allowlisted development demo cases).

---

## 4. Database Schema & Alembic Chain (Single Head)

### Linear Migration Chain (`uv run alembic heads` → `fa31b84a91cc`)
```text
0025bafc0120 foundation
  → 4b69a84ce0cb hackfusion
  → b3d91c7a52e4 evidence_ocr_and_vectors
  → c7e4a2b819f0 case_thread_and_callback
  → d9a4f1c73e52 regional_advisories
  → e6b2d9c4a7f1 thread_quotas
  → c71f9a4bd803 participation
  → a761bea985d0 passports
  → 17c53bf46d20 telegram
  → 36f735ac91c2 repair_checks
  → 7a3f1c9d2b64 pins_news_vision
  → ab289ce42a71 completion_location
  → fa31b84a91cc notifications  (HEAD — rebased onto ab289ce42a71)
```

### 32 ORM Tables (`services/api/app/db.py`)
- **Policy & Auth:** `packs`, `active_policy`, `departments`, `categories`, `history`, `accounts`, `vault`
- **Intake & Cases:** `sessions`, `incidents`, `grievances`, `uploads`, `incident_support`, `completion_photos`
- **Execution & Ledger:** `actions`, `operations`, `audit`, `events`, `outbox`
- **Threads & Callbacks:** `case_messages`, `case_callbacks`
- **Regions, News & Community:** `regional_advisories`, `advisory_feedback`, `advisory_notes`, `civic_articles`, `circle_votes`, `repair_checks`, `local_recognition`
- **Integrations:** `telegram_links`, `telegram_offsets`, `notification_preferences`, `notification_outbox`, `notification_deliveries`

---

## 5. Complete API Endpoint Map (82 OpenAPI Paths)

- **Health:** `/health/live`, `/health/ready`, `/health/models`
- **Auth & Catalog:** `POST /api/v1/auth`, `POST /api/v1/signup`, `GET /api/v1/catalog`
- **Intake & Sync:** `GET/POST /api/v1/intake/sessions`, `PUT .../draft`, `POST .../messages`, `POST .../confirm`, `PUT .../evidence`, `POST .../evidence/{upload}/ocr`, `POST .../evidence/{upload}/analyze`, `POST .../audio`, `GET .../candidates`, `GET .../matches`, `POST .../join`, `POST .../append`, `GET /api/v1/events`, `GET /api/v1/events/stream`, `GET /api/v1/sync/pull`, `POST /api/v1/sync/push`
- **Citizen Cases & Threads:** `GET /api/v1/grievances`, `GET /api/v1/grievances/{ref}`, `POST .../append`, `POST .../confirm-resolution`, `POST .../dispute`, `POST .../escalate`, `GET/POST .../messages`, `GET .../proof`, `POST .../callback-consent`, `POST .../callback-revoke`, `GET /api/v1/following`, `POST /api/v1/following/{ref}/signal`, `GET /api/v1/public/timeline/{ref}`
- **Helpline (App & PSTN):** `POST /api/v1/helpline/{audio,draft,preview}`, `POST /helpline/voice`, `/helpline/voice/{language,recorded,confirm,outbound}`
- **Regions, News & Community:** `GET /api/v1/regions`, `GET /api/v1/regions/{zone}`, `GET .../news`, `POST .../advisories`, `POST .../advisories/{id}/{verify,feedback}`, `GET /api/v1/community`, `GET/POST /api/v1/community/checks/{key}`, `POST /api/v1/community/{enroll,recognize/{key},{ref}/report}`
- **Officer & Supervisor:** `GET /api/v1/officer/queue`, `POST /api/v1/officer/{ref}/{review,complete,reopen,eta,delay,administrative-review,correction,link,unmask,callback-request,callback-contact}`, `GET/POST .../messages`, `GET .../evidence`, `GET .../passport`, `GET /api/v1/supervisor/{corrections,incidents,sla}`, `POST /api/v1/supervisor/{ref}/acknowledge`
- **Admin:** `GET /api/v1/admin/overview`, `POST /api/v1/admin/cases/{ref}/transfer`
- **Notifications & Telegram:** `GET/PUT /api/v1/notifications/preferences`, `POST .../opt-out`, `POST .../verify/{request,confirm}`, `GET /api/v1/telegram`, `POST /api/v1/telegram/{code,unlink}`

---

## 6. Key Environment Variables Reference (Names & Safe Defaults Only)

| Area | Variables & Defaults |
|---|---|
| **Core** | `MODE` (`development`), `DATABASE_URL`, `REDIS_URL`, `JWT_KEY`, `VAULT_KEY`, `POSTGRES_PASSWORD`, `DEMO_PASSWORD` |
| **Voice & Chat LLM** | `VOICE_PROVIDER` (`auto`\|`sarvam`\|`local`), `WHISPER_PATH`, `SARVAM_API_KEY`, `SARVAM_STT_MODEL` (`saaras:v4`), `SARVAM_CHAT_MODEL` (`sarvam-105b-conversations`), `CMD_API_KEY`, `ORCH_LLM_URL`, `ORCH_LLM_MODEL` (`deepseek/deepseek-v4-flash`), `CHAT_LLM_PHRASING` (`auto`), `LOCAL_LLM` |
| **Vision / OCR** | `VISION_PROVIDER` (`off`\|`ocr_space`\|`gemini`\|`auto`), `GEMINI_API_KEY`, `GEMINI_MODEL` (`gemini-3.5-flash-lite`), `GEMINI_TIMEOUT_SECONDS` (`20`), `GEMINI_PHOTO_LIMIT` (`2`), `OCR_SPACE_KEY` |
| **ML & Urgency** | `MODEL_VERSION`, `E5_PATH`, `E5_VERSION`, `E5_MIN_SCORE` (`0.78`), `URGENCY_MODEL_PATH` |
| **Map & News** | `MAP_TILE_URL`, `MAP_TILE_ATTRIBUTION`, `MAP_TILE_MAX_ZOOM` (`18`), `COMPLETION_MAX_DISTANCE_M` (`250`), `NEWS_FEED_ENABLED` (`0`), `NEWS_ALLOWLIST_DOMAINS`, `ZONE_COORDS_JSON`, `ZONE_PROXIMITY_KM` (`15`) |
| **Notifications / Webhooks / Twilio** | `DEPT_WEBHOOK_URL`, `WEBHOOK_SECRET`, `NOTIFY_WEBHOOK_URL`, `NOTIFY_WEBHOOK_SECRET`, `SMTP_HOST`, `SMTP_PORT` (`587`), `SMTP_TLS` (`1`), `SMTP_SSL` (`0`), `SMTP_USER`, `SMTP_PASS` (or `SMTP_PASSWORD`), `SMTP_FROM` (or `EMAIL_FROM`), `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`, `TWILIO_TWIML_URL`, `TWILIO_VALIDATE_SIGNATURE` (`1`) |
| **n8n & Telemetry** | `N8N_HOST`, `N8N_PROTOCOL`, `N8N_WEBHOOK_URL`, `N8N_BASIC_AUTH_USER`, `N8N_BASIC_AUTH_PASSWORD`, `N8N_ENCRYPTION_KEY`, `LANGFUSE_HOST`, `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_PROJECT_ID`, `LANGFUSE_PUBLIC_BASE_URL`, `LANGFUSE_PUBLIC_DEMO` (`1`) |

---

## 7. Essential Commands & Operational Gotchas

### Verification Suite
```bash
uv run alembic heads
npm run lint
uv run pytest -q
node --test scripts/*.test.mjs
npm run typecheck
npm run build -w desktop
node scripts/officer-e2e.mjs
```

### Live Docker Stack (Preserve All Active Overlays!)
```bash
E5_VERSION=$(cat models/multilingual-e5-base.sha256) \
MODEL_VERSION=$(cat artifacts/E5.sha256) \
docker compose -f compose.yaml -f compose.pack.yaml -f compose.telegram.yaml up --build -d --wait
```
Add `--profile n8n`, `--profile langfuse`, or `--profile monitoring` only when needed.

### Seed Rich Officer & Water Test Data (Idempotent, Dev Only)
```bash
docker exec civicresolve-api-1 python -m services.api.app.seed_officer_demo --seed
```

### Key Operational Gotchas
1. **Stale `:4173` assets:** `apps/site/server.mjs` indexes `apps/desktop/dist/` once at startup — always restart it after `npm run build -w desktop` to avoid 404s on new hashed `.js`/`.css` bundles.
2. **Never run plain `docker compose up --build`** on the live `:8741` stack — omit `compose.pack.yaml` or `compose.telegram.yaml` and you lose E5/Whisper/Telegram wiring.
3. **Demo password & accounts:** Seeded under `MODE=development` using `DEMO_PASSWORD` from `.env`:
   - Citizens: `citizen`, `second`
   - Officers/Supervisors: `water`, `lead` (`D002` Nanded), `roads` (`D001`), `sanitation` (`D003`), `lights` (`D005`), `transport` (`D012`), `routing` (`D020`), `safety` (`D017` restricted reviewer)
   - Oversight/Admin: `admin`, `water_head`, `roads_head`, `sanitation_head`, `lights_head`, `transport_head`, `routing_head`, `district`, `nanded_leader`
4. **Safety branch:** `backup/local-20261230` (`8f26a03`) preserves the exact pre-merge local state.
5. **Known backlog for production hardening:** `notification.py:deliver_notification()` still holds `with_for_update=True` during external SMTP/Twilio/n8n calls; `voice_call.py` uses in-memory `_PENDING_CALLS` (single-worker only); `vision.py` `NUMBER` (`\d{4,}`) flags ordinary 4-digit years/pincodes; `/metrics` and `/health/models` are unauthenticated; `compose.yaml` profile secrets should use strong unique values outside development.
