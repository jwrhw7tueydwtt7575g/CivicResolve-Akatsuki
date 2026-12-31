# CivicResolve · System Design & Architecture

> **Scope:** Local synthetic demonstration built for HackFusion 4.0 (Nanded district). All departments, contacts, categories, historical complaints, SLAs, and work orders are synthetic.

## 1. High-Level Architecture

![CivicResolve — Nanded System Architecture](../Architecture_Diagram.png)

*Full step-by-step installation, environment flags, and Policy Lab setup: [setup.md](../../06_Setup_Instructions/Installation_Guide.md).*

```mermaid
flowchart LR
  subgraph Clients
    Desktop["Electron + React + Vite + Tailwind + Motion"]
    Mobile["Expo Router + RN 0.83 + SQLCipher APK"]
    Shared["@civic/contracts & @civic/design"]
    Desktop --> Shared
    Mobile --> Shared
  end

  subgraph Core["FastAPI Control Plane (:8741)"]
    Auth["JWT (HS256, 1h) + Argon2"]
    Guard["NFKC + PII Masking + Risk Gate"]
    Intake["Multilingual Chat Intake"]
    Consent{"Explicit Versioned Confirmation"}
    Auth --> Guard --> Intake --> Consent
  end

  subgraph AI["Multi-Tier Advisory AI (Privacy-First)"]
    Lex["Deterministic Lexicon (0 ms, local)"]
    E5["E5-base Exemplar-Max (51 ms, local SHA-256 JSON)"]
    STT_S["Sarvam saaras:v4 (consent, <=30s)"]
    STT_L["faster-whisper-small int8 (local, <=60s)"]
    LLM_S["Sarvam sarvam-105b-conversations (masked fallback)"]
    LLM_C["CommandCode deepseek/deepseek-v4-flash (redacted synthesis)"]
    Lex --> E5 --> LLM_S --> LLM_C
    STT_S -.fallback.-> STT_L
  end

  subgraph Data["Authoritative Storage & Queue"]
    PG[("PostgreSQL 17 + pgvector (673 contextual vectors)")]
    Vault["AES-GCM Encrypted Vault (7-day TTL)"]
    Redis[("Redis 7 Broker")]
    Outbox["Transactional Outbox"]
  end

  subgraph Async["Celery Workers & Beat"]
    Beat["Beat Scheduler (outbox 2s, SLA 60s)"]
    Graph["LangGraph Orchestrator (5 parallel reads, max_concurrency=3)"]
    Mock["Mock Work Order & Independent Verifier"]
    Beat --> Graph --> Mock
  end

  subgraph Obs["Observability"]
    LF["Self-Hosted Langfuse v2 (:3090)"]
    Prom["Prometheus (:9098) & Grafana (:3080)"]
  end

  Desktop --> Auth
  Mobile --> Auth
  Intake --> Lex
  Intake --> STT_S
  Consent -->|Confirmed| PG
  Consent -->|Edit| Intake
  Guard --> Vault
  PG --> Outbox --> Redis --> Beat
  Graph --> PG
  Graph --> LLM_C
  Graph --> LF
  Core --> Prom
  Mock --> PG
  PG -->|Scoped Replay Events| Desktop
  PG -->|Scoped Replay Events| Mobile
```

## 2. Privacy-First Multi-Tier Decision Flow

CivicResolve enforces deterministic policy gates **before and after** every AI component. No model or external API can bypass `sensitive`, `identity_hiding`, or `risk` restrictions.

| Layer | Component | Data Sent | Restricted / Risky Cases | Authority |
|---|---|---|---|---|
| 1 | `services/api/app/privacy.py` (`mask`) | Raw user input (in-memory only) | Always runs locally first | Sets `risk=True`, masks PII to `[KIND_N]` tokens |
| 2 | `services/api/app/lexicon.py` | Masked text | Runs locally | Deterministic suggestion (`C001–C030`) |
| 3 | `ml/pipeline.py` (`E5-base exemplar-max`) | Masked text | Skipped if `risk=True` | Advisory; abstains below calibrated `0.84` |
| 4 | `chat.py` `sarvam_classify` (`sarvam-105b-conversations`) | Masked text + category labels | **Never called** if `risk=True` | Advisory fallback when lexicon & E5 abstain |
| 5 | `chat.py` `commandcode_classify` (`deepseek/deepseek-v4-flash`) | Masked text + category labels | **Never called** if `risk=True` | Advisory fallback behind Sarvam |
| 6 | `chat.py` `audio` (`saaras:v4` → `faster-whisper-small`) | Consent-gated audio (`<=6 MB`, single stream) | Requires `consent=True` | Output immediately passed through `mask()` |
| 7 | `graph.py` `synthesize` (`deepseek/deepseek-v4-flash`) | Redacted branch IDs/scores only (zero raw text) | **Strictly skipped** if `restricted=True` | Advisory officer summary & next step |
| 8 | `domain.py` `policy()` | Category flags + draft metadata + verification flag | Forces `RESTRICTED` → `HUMAN_REVIEW` | Sole authority for routing & mock completion |
| 9 | `sync.py` `ocr` (OCR.space free API, Engine 2 `language=auto`) | Consent-gated completed photo (downscaled to the 1 MB free-tier limit) | **Requires per-request `consent=true`**; skipped when key unset | Advisory text; output `mask()`-ed and AES-GCM cached on the upload |
| 10 | `regions.py` (regional status feed) | Public aggregates only: non-sensitive, non-hidden, non-restricted open cases; `k >= 3` groups; advisories are staff-authored | Sensitive/hidden/categories → 403; restricted cases excluded from all counts; no owner/vault/description fields | Advisory verify is a human-only action (`officer`/`supervisor`); `AI_SYSTEM` cannot verify or resolve |

## 3. Grievance Lifecycle State Machine

```mermaid
stateDiagram-v2
  [*] --> SUBMITTED: Exact confirmation (non-restricted)
  [*] --> HUMAN_REVIEW: Sensitive / hidden / risky / manual policy
  SUBMITTED --> TRIAGED: LangGraph 5 checks pass
  TRIAGED --> ASSIGNED: No duplicate candidate (mock work order)
  TRIAGED --> HUMAN_REVIEW: Duplicate candidate or incomplete checks
  HUMAN_REVIEW --> IN_PROGRESS: Officer review or approved incident link
  ASSIGNED --> IN_PROGRESS: Officer starts review
  ASSIGNED --> RESOLVED: Eligible mock operation + independent verifier
  RESOLVED --> CLOSED: Citizen confirms resolution
  RESOLVED --> REOPENED: Citizen disputes (new episode & fresh deadline)
  REOPENED --> IN_PROGRESS: Re-review
  CLOSED --> [*]
```

- Every grievance retains its own canonical `CR-*` reference even when linked to an `Incident` group.
- Acknowledgements (`mock_ack`) never mark a case `RESOLVED`.
- Only explicitly eligible mock operations (`C028` routing entry or starter digital receipt) passing the independent `verify` handler can resolve automatically.
- Sensitive, identity-hiding, physical-repair, and disputed cases always require human action.

## 4. End-to-End Request & Worker Sequence

```mermaid
sequenceDiagram
  autonumber
  actor C as Citizen (Desktop / Mobile)
  participant API as FastAPI API
  participant DB as PostgreSQL + pgvector
  participant W as Celery Worker (LangGraph)
  participant LF as Langfuse v2
  participant O as Officer Queue

  C->>API: POST /api/v1/intake/sessions/{id}/messages
  API->>API: mask() + lexicon -> E5-base -> optional masked LLM
  API-->>C: Masked editable draft + version
  C->>API: POST /api/v1/intake/sessions/{id}/confirm (operation UUID)
  API->>DB: Insert Case + Operation + Outbox + Audit + Event (1 tx)
  API-->>C: Canonical CR-* receipt (idempotent on retry)
  W->>DB: Reserve Outbox row (SKIP LOCKED, 60s lease)
  W->>DB: Policy precheck (active pack + restricted flag)
  par Concurrent read checks (max_concurrency=3)
    W->>DB: Contextual pgvector E5 retrieval (top-3, >=0.78)
    W->>DB: Duplicate candidate check (48h window)
    W->>DB: Jurisdiction mapping (department + taluka)
    W->>W: Impact scoring (severity + urgency + population)
    W->>W: Preliminary SLA overdue check
  end
  W->>W: Fresh policy gate + optional redacted synthesis
  W->>DB: Persist Analysis Action + Work Order + Audit + Events
  W->>LF: POST /api/public/ingestion (trace-create + PII check, allowed branches and policy spans)
  O->>API: GET /api/v1/officer/queue (scoped dept + taluka + role)
  API-->>O: Evidence IDs, priority, synthesis summary, duplicate alert
```

## 5. Data Model Summary

```mermaid
erDiagram
  PACKS ||--o{ DEPARTMENTS : defines
  DEPARTMENTS ||--o{ CATEGORIES : maps
  CATEGORIES ||--o{ HISTORY : classifies
  HISTORY ||--o| PRECEDENT_VECTORS : embeds
  ACCOUNTS ||--o{ SESSIONS : owns
  SESSIONS ||--o| VAULT : seals
  SESSIONS ||--o| GRIEVANCES : commits
  GRIEVANCES }o--|| CATEGORIES : routed_via
  GRIEVANCES }o--o| INCIDENTS : linked_to
  GRIEVANCES ||--o{ ACTIONS : records
  GRIEVANCES ||--o{ OUTBOX : schedules
  GRIEVANCES ||--o{ AUDIT : logs
  ACCOUNTS ||--o{ OPERATIONS : idempotency
  ACCOUNTS ||--o{ EVENTS : replays
  SESSIONS ||--o{ UPLOADS : attaches
```

| Table | Purpose & Key Invariants |
|---|---|
| `packs`, `active_policy` | Versioned SHA-256 digest of the 3 CSVs; stale confirmations fail with `409` on policy switch. |
| `departments`, `categories` | `20` departments × `16` talukas (`320` rows), `30` categories × `16` talukas (`480` rows); flags live in DB. |
| `history`, `precedent_vectors` | `800` synthetic records (`673` non-sensitive indexed in `pgvector` with contextual `E5-base` 768-dim vectors). |
| `vault` | AES-GCM encrypted private mappings bound to session ID scope, auto-purged after 7 days by SLA scanner. |
| `operations`, `outbox` | Account-scoped idempotency fingerprints; `SKIP LOCKED` leased jobs with 60s expiry, bounded jittered retry (5 attempts → dead-letter → `HUMAN_REVIEW`). |
| `events` | Monotonic per-account replay cursor serialized with PostgreSQL `pg_advisory_xact_lock(7411, hashtext(owner))` to prevent replay gaps under concurrency. |
| `uploads` | Resumable chunked photo uploads (<=5 MB, JPEG/PNG only, stripped & re-encoded RGB JPEG, AES-GCM sealed, marked `verified=False`, optional masked OCR text in `ocr`). |
| `case_messages`, `case_callbacks` | Masked officer–citizen case thread and citizen-consented callback contact (AES-GCM, 7-day expiry, denied for restricted/identity-hiding cases). |
| `regional_advisories`, `advisory_feedback` | Officer-verified public advisory feed per taluka (localized EN/MR/HI title/body, severity/status, ETA, human verifier + audit id, versioned) and deduplicated per-owner citizen feedback (`STILL_ACTIVE`/`FIXED_CONFIRMED`). `events.owner`/`events.chat` are nullable for ownerless `region.advisory` broadcasts. |

## 6. Offline-First Client & Sync Design

- **Desktop (`apps/desktop`)**: Hardened Electron (`nodeIntegration: false`, `sandbox: true`, `contextIsolation: true`), navigation/window/download denial, OS `safeStorage` + Node SQLite cache scoped to SHA-256 account ID. Memory-only fallback when OS keyring is unavailable.
- **Mobile (`apps/mobile`)**: Expo SDK 55 + Expo Router + React Native `0.83.10` + `expo-sqlite` (`useSQLCipher: true`) keyed from `expo-secure-store` (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`).
- **Sync protocol (`packages/contracts`, `services/api/app/sync.py`)**:
  - Offline clients create local drafts with local UUIDs and `Waiting to sync` status (never fake `CR-*` references).
  - Confirmed offline intents carry `account`, `local` UUID, `operation` UUID, `pack` hash, `version`, and `confirm: true`.
  - `POST /api/v1/sync/push` validates ownership, idempotency fingerprint, and current `pack` hash before committing atomically; stale policies return `409` conflict for user re-confirmation.
  - Replay uses `GET /api/v1/events?after=<seq>` (SSE stream also exposed at `/api/v1/events/stream`).

## 7. Security Controls

- **Authentication**: Argon2 password hashing, 1-hour HS256 JWT (`sub`, `exp`, `aud="civic"`), live DB account reload on every request.
- **Authorization**: Strict citizen ownership (`404` cross-account), staff scoped by `(dept, zone, role)`; restricted cases require `reviewer` role. Dashboards suppress incident groups with `<3` cases.
- **Input & Resource Limits**: Strict Pydantic `extra="forbid"`, `8 MB` outer body cap, per-client sliding-window rate limits (`15/min` auth, `300/min` API) with stale-key pruning, `no-store` cache headers, strict opaque-origin CORS on loopback.
- **Media Safety**: Audio validated to single audio stream, `<=6 MB`, `<=60s`, decoded once via PyAV. Images restricted to `formats=["JPEG", "PNG"]` (rejects TIFF to mitigate Pillow `CVE-2026-137940`), `<=12 MP`, re-encoded to JPEG.
- **Model Safety**: Zero pickle deserialization; `ml/pipeline.py` accepts only SHA-256 verified JSON files (`<=50 MB`, symlink check). Local embedding weights loaded with `local_files_only=True, trust_remote_code=False`.
- **Supply Chain**: Root npm overrides eliminate all `14` advisories (`0 vulnerabilities`), including a Hermes-compatible linear-time CommonJS shim (`apps/mobile/shims/query-string-cjs.js`) replacing vulnerable `decode-uri-component` inside `expo-router@55`.

## 8. Deployment Profiles & API Surface

| Compose Profile | Command | Services |
|---|---|---|
| Base (starter fixtures) | `make up` | `db`, `redis`, `api` (`:8741`), `worker`, `scheduler` |
| HackFusion Full ML Pack | `make pack` | Adds `INSTALL_ML=1` (`torch+cpu`, `sentence-transformers`, `faster-whisper`), read-only `./Datasets`, `./artifacts`, `./models`, contextual `pgvector` reindex |
| Langfuse Observability | `docker compose --profile langfuse up -d` | Isolated `langfuse-db` (`512M` cap) + `langfuse:2` (`1G` cap, `127.0.0.1:3090`) |
| Metrics & Dashboards | `docker compose --profile monitoring up -d` | Prometheus (`127.0.0.1:9098`) + Grafana (`127.0.0.1:3080`) |

All `72` HTTP paths are documented in [openapi.json](openapi.json). Key groups: `/health/{live,ready,models}`, `/metrics`, `/api/v1/auth`, `/api/v1/catalog`, `/api/v1/admin/overview`, `/api/v1/intake/sessions/*` (`messages`, `draft`, `confirm`, `audio`, `evidence`, `evidence/{upload}/ocr`, `matches`, `join`), `/api/v1/following`, `/api/v1/public/timeline/{ref}`, `/api/v1/grievances/*` (`dispute`, `confirm-resolution`, `messages`, `escalate`, `proof`, `callback-consent`, `callback-revoke`), `/api/v1/officer/*` (`queue`, `review`, `link`, `unmask`, `evidence`, `correction`, `messages`, `callback-request`, `callback-contact`, `eta`, `complete`), `/api/v1/supervisor/*` (`incidents`, `sla`, `corrections`, `acknowledge`), `/api/v1/regions` + `/api/v1/regions/{zone}` + `/api/v1/regions/{zone}/advisories[/{id}/verify|/{id}/feedback]`, and `/api/v1/sync/{push,pull}` + `/api/v1/events{,/stream}`. The `admin` role reads a district-wide cross-department public-case queue plus aggregate overview; restricted/sensitive cases remain scoped to their reviewer.

## 9. Regional Civic Map & Local Status Feed

- The [offline map](map.md) shares 16 georeferenced town points and simplified outlines between Electron and React Native. The satellite layer is bundled. The API supplies notices, thresholded counts and the featured headline. The desktop service filter uses available category labels from the current catalogue.
- **Read feed:** `GET /api/v1/regions` returns every active-pack zone with active/verified/overdue advisory counts, `suppressed_aggregate_count` (sum of clusters `>= 3`, else `0`), top severity, next ETA, last update, active category codes and `data_origin: SYNTHETIC_DEMO`. `GET /api/v1/regions/{zone}` returns published advisories (localized `title`/`body` + `translations`, status, severity, ETA + `eta_state` ON_TRACK/OVERDUE/RESOLVED/UNKNOWN, verified flag + role/dept label + timestamps + `audit_ref`, feedback counts, `my_vote`) and aggregated clusters (`category`, `label`, `count`, dominant `status_summary`, Demo-SLA range) with k-anonymity suppression (`< 3` excluded and flagged via `suppressed_below_k`). Sensitive, identity-hiding and restricted cases never contribute to counts or clusters.
- **Writes:** `POST /api/v1/regions/{zone}/advisories` (officer scoped to own dept+zone, supervisor district-wide within dept) — validates the category belongs to the officer's department and is not sensitive/hidden (`403`), masks all six text fields via `mask()` and rejects risky text (`422`), sets `verified_by`/`verified_at` to the human caller, writes an `Audit` row and an ownerless `region.advisory` `Event` broadcast. `POST .../advisories/{id}/verify` requires `version` + `operation` UUID + `confirm: Literal[True]` (optimistic lock `409`, idempotent replay), updates status/ETA/localized note, refreshes verifier and audit id, sets `resolved_at` on `RESOLVED`. `POST .../advisories/{id}/feedback` is citizen-only, upserts one row per `(advisory_id, owner)`, and never changes status. Every mutating call is idempotent via the shared `operations` table.
- **Chat:** `detect_region_question()` recognises status/news questions in EN/MR/HI/code-mixed (zone names + transliterations) before complaint drafting; the reply is built from the same `region_detail()` helper (no LLM) and emitted as a `region_status` event plus a localized `message.delta` summary; clients render a clickable card with **Open on map** and **Report a problem** actions.
- **Demo seed:** `python -m services.api.app.advisories --seed-demo` (development only, idempotent by stable ids) publishes six synthetic advisories attributed to real seeded staff accounts (`water`, `lead`, `roads`, `lights`, `sanitation`, `transport`), never `AI_SYSTEM`.

## 10. Masked Two-Way Case Thread & Consented Callback Vault

- **Thread API (`services/api/app/thread.py`):** `GET/POST /api/v1/grievances/{ref}/messages` is restricted to the owning citizen (`404` cross-account); `GET/POST /api/v1/officer/{ref}/messages` uses `authorized()` so staff need matching `(dept, zone)` and restricted cases allow only `reviewer`. Messages are ordered by `(created, id)`, every body/note passes through `mask()` before persistence, event emission (`case.message` / `case.callback_request`) and response, and each send writes an `Audit` row (`actor = caller id`) plus a simulated `Action(kind="mock_notify", simulated=True, delivered=False)`; nothing external is contacted. Mutations record an `Operation` UUID receipt (replay returns the saved receipt; reuse with a different body returns `409`; concurrent SQLite unique conflicts translate to `409 conflict, retry`).
- **Callback vault (`case_callbacks`):** For non-hidden, non-restricted cases only, staff call `POST /api/v1/officer/{ref}/callback-request` (optional masked note) and the citizen answers with `POST /api/v1/grievances/{ref}/callback-consent` (`contact`, `consent: Literal[True]`, `operation`). The contact is validated (phone `>= 7` digits or email), AES-GCM sealed under `VAULT_KEY` with scope `ref + ":callback"`, stored with a 7-day expiry (upsert on re-share), and only a fixed notice `"Citizen shared encrypted callback contact..."` is added to the thread/events. `POST /api/v1/officer/{ref}/callback-contact` checks scope/expiry, decrypts, logs `Audit("callback contact accessed")` and returns `{contact, consented_at, expires, verified_consent: true}`. `POST /api/v1/grievances/{ref}/callback-revoke` deletes the row immediately, logs audit and emits `case.callback_revoked`; the derived callback state (`none` / `requested` / `shared` / `expired` / `unavailable`) uses the latest request/revoke message so a revoked case no longer shows the consent form. `actions.scan()` purges expired `CaseCallback` rows with expired `Vault` rows.
- **Protected cases:** `identity_hiding` (`Category.hidden`) or `restricted` cases return `403` on all callback endpoints and allow only the anonymous masked in-app thread with the scoped `reviewer`; `officer/queue` exposes `hidden` so staff cards display "Anonymous masked thread only" before the thread is opened.
- **Clients:** `packages/design` adds a separate `threadLabels` map (EN/MR/HI, existing indexed `labels` untouched); `packages/contracts` adds `CaseMessage`, `CaseThreadState`, `CallbackContact`, `CallbackReceipt`, `ThreadQuota` types and `getThread/sendThreadMessage/requestCallback/shareCallback/revokeCallback/viewCallback/escalateCase` helpers. Desktop (`Receipt` and `Staff` cards) and mobile (`ticket` and staff queue cards) render a collapsible `CaseThread` with masked messages (role badge, timestamp, audit ID, `mock_notify` note), reply composer, explicit unchecked-consent callback share, revoke, audit-confirmed contact reveal, and offline-disabled send controls; citizen views show the live quota indicator, cooldown/cap countdown that disables Send cleanly, and the gated **Escalate to department head** button; `case.message` / `case.callback_*` / `case.escalated` events also render cleanly in the chat stream and trigger open-thread refreshes.
- **DB-enforced flood controls & escalation (`case_messages.episode`, migration `e6b2d9c4a7f1`):** every limit is computed inside the request transaction from `case_messages` (per-case + per-account row locks on PostgreSQL; no in-process counters). Message caps: `30s` cooldown (`THREAD_MSG_COOLDOWN_SEC`), `5/h` (`THREAD_MSG_PER_HOUR`), `3` consecutive unanswered (`THREAD_UNANSWERED_MAX`; reset by officer/reviewer reply), `20` per episode (`THREAD_MSG_PER_EPISODE`), `15/24h` across all owner cases (`THREAD_MSG_PER_DAY`), closed case `409`. Callback caps: `1` pending unanswered request/24h and `2` consent shares/24h (`CALLBACK_REQUEST_PER_DAY`, `CALLBACK_CONSENT_PER_DAY`); `callback-revoke`, staff responses and contact views are never rate-limited. Breaches raise `RateLimited`, handled in `main.py` as `429` with `Retry-After` and `{detail, code, retry_after}` where codes are `cooldown|unanswered|hourly|episode|daily|callback_limit|escalation_limit`; blocked attempts persist at most one `Audit(reason="thread_rate_limited")` per `(case, actor, code, window)` containing only rule code/retry metadata (never text). `POST /grievances/{ref}/escalate` requires an open case that is overdue or has `>=24h` (`ESCALATE_WAIT_HOURS`) without staff message/status activity, enforces `1/case/48h` and `2/account/7d`, writes masked `CaseMessage(kind="escalation")` + `Audit("department head escalation")` + simulated `mock_notify` (`supervisor:<dept>` or `reviewer:<dept>` for protected cases) + `case.escalated`. `GET /grievances/{ref}/messages` includes live `quota` (`cooldown_until`, `unanswered_remaining`, `hour_remaining`, `day_remaining`, `episode_remaining`, `can_escalate`, `escalate_reason`, `escalate_available_at`, `callback_updates_remaining`).

## 11. Multilingual Auto-Detected Chatbot, Read-Aloud & Quick Replies

- **Language detection (`services/api/app/i18n.py`):** `detect_lang(text, fallback, hint)` runs per message (never sticky): distinctive Devanagari Marathi vs Hindi markers, Romanised code-mixed markers (`paani yet nahi madhe` → mr, `pani nahi aa raha hai` → hi), explicit voice/STT `lang` hint for script-neutral transcripts, plain Latin text → en, numeric/`CR-*` text keeps the conversation language. Shared words are excluded from both marker sets to avoid false flips (e.g. `सामान्य`).
- **Grounded reply catalog:** every bot reply comes from `REPLIES` templates in EN/MR/HI plus localized `CATEGORY_LABELS` (C001–C030), state labels and radar-level labels. Prompt keys map missing draft fields (`category/zone/urgency/affected`), plus localized case-status + dispute nudge, policy/service timelines, proof guidance, SLA-radar summary and join-complaint hints. Bot events (`message.delta`) carry `lang` (and `phrased` when optional LLM phrasing was used).
- **Grounded intents:** CR-status lookup, policy, regional status, `join` (reuses `participation.candidates()` with k-anonymity `>=3` count hiding and emits `join_matches`), `radar` (reuses `regions.region_list()` risk ranking) and `proof` (pointer to the citizen-verified closure card) are deterministic DB-driven answers — no invented facts. A bare zone answer while drafting fills the missing zone instead of hijacking into regional news; explicit regional questions still return the grounded `region_status` card.
### Optional phrasing and conversation state

The API saves the detected language before routing a message. Status, policy and regional queries can therefore change the fallback language without advancing a draft version. A language-only draft cannot supply a match. A proof request with a reference checks ownership before providing guidance. The server uses the latest owned case only when the reference is absent.

For eligible intake prompts, `phrase_reply` offers the provider the default wording and one reviewed alternative for that language and field. Sarvam runs first, then CommandCode if configured. Only an exact alternative returned in a validated single-field JSON object changes the reply. The three-second budget covers both providers. A timeout, malformed response, abstention or unexpected statement leaves the template in place. The audit records the phraser only for a displayed alternative.

### Read-aloud and offline intake

Both clients select a voice from the reply language. They persist the auto-speak preference in the encrypted citizen cache. Quick replies use the synchronized catalogue and locale labels. Online taps send the label through normal message processing. Offline taps apply canonical values to the current field of a local draft, preserving its description. A confirmed local draft goes through the pending submission queue. The shared submission transaction emits one localized acknowledgement with the new reference. Replaying the same operation returns the saved receipt without another event.

## Closure, incident review and monitoring

TrustLoop orders original evidence, assignment, staff review, after-photo receipt, the reporter’s decision and any reopening. Uploaded images remain private. A valid image enables review and cannot certify that a repair happened. A dispute starts a new episode on the same reference. A digital receipt follows a separate rule that checks the original order, department, reference and trace.

Civic Pulse compares the service, area, timestamps and text of eligible open reports. The candidate stores text similarity separately from its weighted score. An officer approves the link under row locks after rechecking the anchor, pack, category and review state. Both references survive. Similarity supports a hypothesis, never a root-cause finding. Personal receipt requests skip shared-incident matching.

Civic Proof Circle admits previous supporters of the current photographed completion. The service uses account and case locks, a unique account/case pair, a daily limit of five signals per account and a burst limit of three per case in ten minutes. An active signal opens one staff flag per episode. The reporter retains the decision. Only scoped staff see counts at three or more responses. Public timelines omit signals and reviewer identities. These limits reduce bursts but cannot establish that accounts represent independent people.

The Decision Passport joins the intake and case chains with the intake head captured at submission. Staff can inspect actor roles, time, rule version, outcome, confidence where applicable, evidence, receipts, override and trace. Each record belongs to one trace and references its predecessor. See [monitoring](monitoring.md) for checkpoint signing, the public synthetic run and the two telemetry formats.

## Live events and unread state

After initial replay, the browser and Electron call `subscribeEvents` with the last cached sequence. Fetch streams SSE frames from `/api/v1/events/stream?after=<seq>`. A six-second heartbeat timeout detects stalls. On disconnect the client retries after 500 ms, doubling to 30 seconds on repeated failures. Logout cancels the request and retry timer. The stream sets `window.__sseLive` after receiving data.

The three-second sync loop continues to flush offline operations and refresh changed cases. It polls for events when the stream is unavailable, including on native mobile. Both paths discard already merged sequences and retain the latest 1,000 events. Per-chat read cursors live in the account cache. Selecting a chat, receiving events there or regaining focus advances its cursor. The badge counts qualifying events in other chats. Tapping the bell opens the most recent one.

## Tracking links

The URL parser accepts a CR reference with 16 hexadecimal digits in the query or fragment. The browser prefills Timeline and Expo Linking opens the Tracking sheet. Both use the same public timeline endpoint. Share controls require a successful timeline for the exact reference and exclude restricted or hidden tickets. The QR encodes the same URL shown in the dialog. If the dependency audit fails, remove QR generation and retain the copy and native share controls.

## Automatic escalation of unresolved grievances

The Celery Beat deadline task runs every 60 seconds on the SLA queue. The [rule table](../../01_Source_Code/Backend/services/api/app/sla.py) uses elapsed time from the original episode deadline. The [scanner](../../01_Source_Code/Backend/services/api/app/actions.py) locks open active-pack cases, skips locked work and records each crossed overdue threshold once. The four-hour warning applies only before expiry. A late first scan at 50 hours records breach, department and district routing in order. It skips the obsolete warning. Each action key includes the reference, episode and step. The action, audit entry and events commit together. No new table or migration is required.

The owner receives a receipt, eligible followers get milestone changes and matching staff accounts receive scoped events. The queues are the durable view even if no matching account was online. An unstaffed queue requires the operator to provision the corresponding role. The demonstration does not establish delivery to external authorities.

- `GET /grievances`, `GET /grievances/{ref}` and `GET /officer/queue` project the active alert, latest plan and outstanding requirements. Supervisor acknowledgment is specific to one stage. Ordinary staff work stays within the existing service scope.
- `POST /officer/{ref}/delay` accepts a confirmed version, operation UUID, current overdue step, reason code and future timestamp with time zone. A new stage or expired estimate requires a new plan. The original deadline is unchanged.
- `POST /officer/{ref}/administrative-review` accepts a confirmed version and operation UUID. At 72 hours approval binds to the latest plan receipt. A replacement plan requires fresh approval. A repeated operation returns its receipt and conflicting reuse fails.
- Completion checks elapsed time under the case lock to cover scheduler lag. Overdue mock verification routes to human review. Acknowledgment or review never supplies completion proof. Resolved and closed cases leave the ladder. Reopening starts a fresh episode without carrying forward earlier approvals.

The development seed includes `utilities_head` for Central fixtures and `water_head`, `roads_head`, `sanitation_head`, `lights_head`, `transport_head` and `routing_head` for Nanded departments. `district` handles non-protected administrative review. The role sees only oversight fields. The protected reviewer handles all stages of restricted cases.

## Community inspection of completed repairs

[Community API](../../01_Source_Code/Backend/services/api/app/community.py) · [Shared client](../../01_Source_Code/Frontend/packages/contracts/community.ts) · [Database migration](../../01_Source_Code/Database/alembic/versions/36f735ac91c2_repair_checks.py)

1. A signed-in citizen opens `GET /api/v1/community` with a taluka or eligible reference. The feed excludes the original reporter’s cases. Completed repairs from the same policy lineage qualify only if both the original and current category mappings are public. The current department handles verification. Neither the original reporter nor the flag submitter can review the flag. A confirmed defect reopens under the current policy with its required questions and evidence mode. Both officer-completed work awaiting confirmation and citizen-closed work qualify. Listing returns ten entries per page. A prior subscription is unnecessary.
2. `POST /community/{ref}/report` takes the episode, a fixed issue type, a short observation, a new photo and consent. The local screening rules validate eligibility, text quality, recognized personal patterns, image quality, duplicates and submission frequency. Only successful screening creates a pending report. A screened report leaves the case and score unchanged.
3. A supervisor with matching department and taluka opens the encrypted submission through `GET /community/checks/{id}`. A decision requires an evidence access audit entry for this supervisor and an explicit field-check attestation. Rejection gives zero points. A confirmed defect stores a unique award key for the reference and episode and reopens the same grievance in one transaction. The existing reopening path renews the deadline and supersedes competing pending checks. A later repair needs fresh completion evidence.
4. Each newly confirmed finding credits 20 points. Earlier awards retain their 10-point value. The unique award key binds the finding and its append-only workflow credit to one repair episode. Database triggers protect both rows after confirmation. The coin reads the citizen’s cumulative balance across localities from `GET /community/balance`. Scores follow the base pack and its revisions. Ranking consent and recognition follow the same lineage within a taluka. For legacy duplicate memberships, the most recently created row controls consent. A prior honour remains attached to the participant. Opted-in members rank by score, then by earliest time reaching the score, then by random membership ID. Rankings are recomputed when recognition is recorded. A local leader can acknowledge only their own taluka. District accounts can acknowledge across talukas. One recognition per member, taluka and policy lineage is stored with the rank, date, actor and optional configured program label.
5. The original Proof Circle still supports private, unscored supporter feedback. A community check is a separate evidence and human review process. No citizen vote or screening decision changes case status by itself.

The server compares SHA-256 and crop-aware perceptual hashes with completion evidence. It checks the submitted observation against the local pack classifier and multilingual category terms. Photos stay local. GPS from an image is compared with available site pins before metadata is stripped. Missing GPS is disclosed to the supervisor. Neither category matching nor image similarity establishes whether the defect exists.

For existing databases apply Alembic through revision `fd720beccd14`. The demo Compose startup runs migrations and seeds missing accounts. The local-leader role has no case queue. For non-demo use, provision appropriate supervisor and leader coverage for each locality. The demo fixtures cover selected scopes only.


## 12. Conversational intake sidebar, grounded news, duplicate append, optional vision and map pins

- **Live autofilling intake (`apps/desktop/src/Intake.tsx`, `apps/mobile/IntakePanel.tsx`, `packages/design/intake.ts`):** every chat turn emits structured `draft` snapshots and `message.delta` events; the desktop two-pane sidebar and mobile progress pill/sheet update from those snapshots, highlight freshly filled slots (`changedSlots`), show completion progress over the five required slots (description, category, zone, urgency, affected), and stay manually editable through versioned `PUT /draft` saves without overwriting a field while it is focused or dirty. Submission still requires explicit `Confirm` with `version`, `operation` UUID and `confirm: true`; no turn auto-submits. `Message`/`Draft` accept optional `lat`, `lon`, `locality`, `location_precision`; the server validates the district bounding box and derives the authoritative `zone` from polygon containment with nearest-taluka fallback (`geo.py`), while the client uses polygon containment then nearest-centre fallback (`nandedMap.ts` helpers `projectLatLon`, `unprojectPoint`, `resolveTaluka`, `resolvePin`, `validPin`, `snapPin`, `zoneAliases` incl. `देगळूर`).
- **Intake hardening:** `protect_text()` protects every Devanagari zone alias and civic keyword after first-person pronouns; bounded zone/urgency regexes stop “मध्ये” matching the `मध्य` zone; risk screening runs before utility intents (`radar`, `proof`, `join`, regional, news, status) so risky complaints are never hijacked; `affected` counts (including `1000+`, comma groups and Devanagari digits) parse from raw text before `NUMBER` masking; description truncates to 2000 chars after masking; `edit()` masks with zone/keyword protection, propagates risky locality/sticky risk and bounds text; STT and OCR responses include and propagate `mask(...).risky`; external classifier fallback is sequential (local classifier → local LLM → Sarvam → CommandCode), requires HTTPS (plain HTTP only on loopback), calls `raise_for_status()` and excludes hidden/sensitive categories from external label maps; retrieval guards pgvector on PostgreSQL with logged lexical fallback; `embeddings()` protects civic terms against double-masking; the worker consumes the `indexing` queue.
- **Grounded area news (`services/api/app/news.py`, migration `7a3f1c9d2b64`):** `civic_articles` stores sanitized, masked, deduplicated (`content_hash`) local articles with `source_kind`, `source_url`, `published_at`, `expires_at`, `verified`, `synthetic`; officer advisories remain authoritative. External ingestion is off by default (`NEWS_FEED_ENABLED=0`), constrained by `NEWS_ALLOWLIST_DOMAINS`, HTTPS-only, blocks IP literals/private/loopback/link-local hosts via DNS resolution, refuses redirects, caps response size and strips HTML/scripts (`--ingest URL` CLI; `--seed-demo` seeds synthetic development-only articles and is fail-closed outside development; `nanded_demo` also seeds them). `GET /api/v1/regions/{zone}/news?lang=&category=&limit=` merges advisories (`source_label: Officer-verified`) and articles (`Local news`) with dates, attribution, URLs and `synthetic` flags. Chat news intent retrieves bounded masked snippets (`news.retrieve`), wraps article fields in `<untrusted>` delimiters for optional LLM phrasing, accepts only citations present in the retrieved set, rebuilds the reply from validated DB titles (discarding model prose and fabricated URLs/citation IDs) and falls back to a deterministic template; no-match returns a clear localized sentence.
- **Duplicate / same-problem append flow (`services/api/app/matches.py`, `participation.py`):** after each draft turn chat emits `match_candidates` with structured candidates across the citizen's own open case (`own_case`), another citizen's public open case (`case`, non-restricted/hidden/sensitive), active advisories (`advisory`) and grounded articles (`article`); `GET /intake/sessions/{id}/candidates` exposes the same list. Append endpoints: `POST /grievances/{ref}/append` (owner, masked, non-risky observation stored as `CaseMessage(kind=append)` + audit + simulated notify + event), `POST /intake/sessions/{id}/append` with `target_kind: case` (reuses join eligibility, creates/joins `Support`, records masked append message and `following` event) or `target_kind: advisory` (stores masked `AdvisoryNote`, upserts `STILL_ACTIVE` feedback when absent), both with `operation` idempotency and risky-text rejection. Desktop/mobile show an “Similar issue found — Append Description” panel with candidate cards, editable observation, diff-style preview before saving, “Add to draft description” (never overwrites silently), and “Keep as separate complaint”.
- **Optional photo analysis (`services/api/app/vision.py`, `sync.py`):** flags `VISION_PROVIDER=off|ocr_space|gemini|auto`, `GEMINI_API_KEY=`, `GEMINI_MODEL=gemini-3.5-flash-lite`, `GEMINI_TIMEOUT_SECONDS=20`; explicit provider without a key or `auto` without keys resolves to `off` (private attachment only). `POST /intake/sessions/{id}/evidence/{upload}/analyze` requires `consent: true` in the body, commits an audit row and closes the DB transaction before any HTTPS call, validates provider JSON with a strict Pydantic schema (`suggested_category` allowlisted to non-hidden/sensitive pack codes or `""`, bounded summary/extracted text, urgency enum, hazard flags, confidence 0..1), masks both text fields, propagates risky text to sticky draft risk (bumps version/emits draft), caches masked results on `uploads.analysis` and emits `vision.suggestion`. Provider failures return sanitized `502` codes without secrets. `GET /health/models` exposes `gemini_configured`, `vision_provider`, `vision_active`, `news_feed_enabled` only. `make gemini`/`make up-gemini` validates `GEMINI_API_KEY` before starting Compose with `VISION_PROVIDER=gemini`; `make local`, `make up` and tests stay hermetic with provider off.
- **Map pins & multi-citizen privacy:** `Case` stores optional `lat`, `lon`, `locality`, `location_precision`; exact location appears only to the owning citizen and scoped staff (`view()`/queue) for non-restricted cases, never in public timelines. `GET /api/v1/regions/{zone}` adds `pins`: snapped grid clusters (`PIN_GRID=0.01`, `precision: "snapped"`) with k-anonymity `k>=3`, excluding restricted/hidden/sensitive cases, and `suppressed_pins_below_k`. Clients render the pin picker map, public clusters, verified advisory markers, GPS coarse helper, district validation and accessible searchable zone combobox fallback; mobile uses a tap overlay on the same SVG outlines.
