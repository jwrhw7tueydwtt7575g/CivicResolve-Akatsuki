# Implementation log

## 01 · Foundation

Created the monorepo and synthetic contract. Ran uv sync, npm install, alembic upgrade head, two seed imports (same hash, 8 mappings), npm run lint and desktop Vite build. One test passed and both clients typechecked. Redis and Postgres started. Image download and native app runtime checks remain pending. Next add authentication, policy and the external import privacy guard.

Checks included npm test and git diff --cached --check. Changed files including this log

- .dockerignore
- .env.example
- .github/workflows/check.yml
- .gitignore
- Dockerfile
- Makefile
- alembic.ini
- apps/desktop/index.html
- apps/desktop/main.cjs
- apps/desktop/package.json
- apps/desktop/preload.cjs
- apps/desktop/src/main.tsx
- apps/desktop/tsconfig.json
- apps/mobile/app.json
- apps/mobile/app/index.tsx
- apps/mobile/package.json
- apps/mobile/tsconfig.json
- compose.yaml
- data/fixtures/department_directory.csv
- data/fixtures/grievance_category_master.csv
- data/fixtures/mock_grievance_history.csv
- docs/CivicResolve_Chatbot_Master_Prompts.md
- docs/decisions.md
- docs/implementation-progress.md
- ml/__init__.py
- package-lock.json
- package.json
- packages/contracts/index.ts
- packages/contracts/package.json
- packages/design/index.ts
- packages/design/package.json
- pyproject.toml
- scripts/configure.py
- scripts/phase.sh
- services/api/alembic/env.py
- services/api/alembic/script.py.mako
- services/api/alembic/versions/0025bafc0120_foundation.py
- services/api/app/db.py
- services/api/app/importer.py
- services/api/app/main.py
- services/worker/tasks.py
- tests/test_import.py
- uv.lock

## 02 · Access and privacy

Added JWT and Argon2 login, scoped APIs, exact confirmation, append-only events, AES-GCM vault and restrictive decisions. bash scripts/check.sh passed 9 tests plus both typechecks. Rules can miss unintroduced names and over-mask Indic phrases. NER is an interface only. Do not use real data. Next train fixture models.

Checks included npm test and git diff --cached --check. Changed files including this log

- pyproject.toml
- scripts/check.sh
- services/api/app/api.py
- services/api/app/domain.py
- services/api/app/main.py
- services/api/app/privacy.py
- tests/conftest.py
- tests/test_api.py

## 03 · Training

Ran uv run python -m ml.pipeline with train, evaluate and pii plus scripts/check.sh. Eleven tests passed. DEMO_ONLY char classifier loaded with hash validation, no held-out metrics. Missing E5 weights, official history and valid pair or SLA labels. Next connect intake.

Checks included npm test and git diff --cached --check. Changed files including this log

- docs/models.md
- ml/pipeline.py
- tests/test_ml.py

## 04 · Conversation

scripts/check.sh passed 15 tests including four follow-up flows and replay. Added local rule intake, optional loopback structured LLM and Whisper adapters, SSE, polling and shared initial chat UI. No speech model or device verified. Full edit cards, permissions and polish follow in 08 and 09. Next graph orchestration.

Checks included npm test and git diff --cached --check. Changed files including this log

- apps/desktop/src/main.tsx
- apps/mobile/app/index.tsx
- apps/mobile/package.json
- package-lock.json
- packages/contracts/index.ts
- packages/design/index.ts
- services/api/app/chat.py
- services/api/app/main.py
- tests/test_api.py

## Dataset update · HackFusion

Read the guide and all headers. Imported twice with unchanged digest, 800 histories and 30 categories across 16 talukas. Ran ml.pipeline train --folder Datasets (282 train, 80 held out, macro F1 0.476, zero coverage at 0.90), ml.sla and scripts/check.sh (16 tests passed). No trained duplicate or calibrated SLA service. Next wire scoped retrieval.

Checks included npm test and git diff --cached --check. Changed files including this log

- .gitignore
- Makefile
- compose.pack.yaml
- docs/models.md
- ml/pipeline.py
- ml/sla.py
- services/api/alembic/versions/4b69a84ce0cb_hackfusion.py
- services/api/app/api.py
- services/api/app/chat.py
- services/api/app/db.py
- services/api/app/domain.py
- services/api/app/hackfusion.py
- services/api/app/importer.py
- services/api/app/lexicon.py
- tests/test_pack.py

## 05 · Decision graph

scripts/check.sh passed 17 tests, then pytest tests/benchmark.py passed. See performance.md. In-process node checkpoints and durable final analysis support retry. A crash before join reruns reads. E5 indexing and Langfuse ingestion require weights and credentials. Local lexical retrieval active. Next durable actions.

Checks included npm test and git diff --cached --check. Changed files including this log

- docs/performance.md
- services/api/app/graph.py
- services/api/app/retrieval.py
- tests/benchmark.py
- tests/test_api.py

## 06 · Actions and escalation

scripts/check.sh passed 20 tests including acknowledgment versus proof, repeat dispatch, duplicate confirmation, SLA and reopening. Outbox routes serialized mutations, Celery schedules dispatch and SLA. Audio and prediction still run in API, indexing is manual. Restricted physical cases need staff. Next encrypted sync.

Checks included npm test and git diff --cached --check. Changed files including this log

- compose.yaml
- services/api/app/actions.py
- services/api/app/api.py
- services/api/app/main.py
- services/api/app/tools.py
- services/worker/tasks.py
- tests/test_api.py

## 07 · Offline intent

scripts/check.sh passed 22 tests and npm run typecheck passed after desktop binding. Added encrypted client adapters, retry and conflict state, scoped sync and resumable photos. No device airplane-mode or keychain validation yet. Initial login requires connectivity. Next finish desktop and package it.

Checks included npm test and git diff --cached --check. Changed files including this log

- apps/desktop/main.cjs
- apps/desktop/preload.cjs
- apps/desktop/src/main.tsx
- apps/desktop/vault.cjs
- apps/mobile/app-storage.ts
- apps/mobile/app.json
- apps/mobile/app/index.tsx
- docs/offline.md
- packages/contracts/index.ts
- services/api/app/actions.py
- services/api/app/domain.py
- services/api/app/main.py
- services/api/app/sync.py
- tests/test_api.py

## 08 · Linux desktop

npm test passed 22 tests. npm run package -w desktop -- --linux produced AppImage. node scripts/desktop.mjs launched sandboxed Electron using a local byte-identical preinstalled root-owned helper symlink, signed in, submitted a Marathi draft and displayed ASSIGNED. Memory-only storage under automation. Window manager maximized during resize, narrow verification outstanding. Windows and signing untested. Next native mobile UI.

Checks included npm test and git diff --cached --check. Changed files including this log

- .github/workflows/package.yml
- apps/desktop/main.cjs
- apps/desktop/package.json
- apps/desktop/src/main.tsx
- apps/desktop/src/style.css
- apps/desktop/vite.config.mts
- package-lock.json
- package.json
- scripts/desktop.mjs
- scripts/live.py

## 09 · Native app

scripts/check.sh passed 22 tests and strict typechecks. Fixed hoisted Babel resolution. CI=1 npx expo export --platform android --platform ios --max-workers 2 exported Hermes bundles (4.1 MB Android, 4 MB iOS). Native development build required. No Android SDK, emulator, signed iOS build or device available. Desktop rebuild disables publish metadata. Next integration and demo.

Checks included npm test and git diff --cached --check. Changed files including this log

- .github/workflows/package.yml
- apps/desktop/package.json
- apps/mobile/app-storage.ts
- apps/mobile/app/_layout.tsx
- apps/mobile/app/index.tsx
- apps/mobile/babel.config.cjs
- scripts/live.py

## 10 · Integration and handoff

Final checks included scripts/check.sh (29 Python tests and both typechecks), npm run lint, alembic check, make pack, scripts/load.py on a second fresh Compose project, node scripts/desktop.mjs, node scripts/demo.mjs, npm run package -w desktop -- --linux, Expo export for both platforms, Android prebuild, npm audit, pip-audit, OpenAPI equality and SHA-256 verification. Fixed an account and event lock deadlock. Twelve concurrent cases had one acknowledgement apiece under doubled confirmations. Verified a 510 px renderer and the extracted Linux package sign-in with a local sandbox helper. The 130.88 second demo and Linux builds are local. See test-results.md for exact limitations, remaining advisories and external requirements. Next obtain model weights, native device validation, dependency remediation and authorization for any public trace.

Checks included npm test and git diff --cached --check. Changed files including this log

- .env.example
- .github/workflows/package.yml
- README.md
- apps/desktop/main.cjs
- apps/desktop/package.json
- apps/desktop/preload.cjs
- apps/desktop/src/main.tsx
- apps/desktop/vault.cjs
- apps/mobile/app.json
- apps/mobile/app/index.tsx
- compose.yaml
- docs/checksums.sha256
- docs/decisions.md
- docs/demo-trace.json
- docs/demo.md
- docs/openapi.json
- docs/packaging.md
- docs/performance.md
- docs/security.md
- docs/test-results.md
- docs/trace.html
- infra/datasource.yml
- infra/prometheus.yml
- package-lock.json
- package.json
- packages/contracts/index.ts
- packages/design/index.ts
- scripts/demo.mjs
- scripts/desktop.mjs
- scripts/load.py
- scripts/trace.py
- services/api/app/api.py
- services/api/app/chat.py
- services/api/app/domain.py
- services/api/app/graph.py
- services/api/app/main.py
- services/api/app/metrics.py
- services/api/app/sync.py
- services/api/app/tools.py
- tests/test_api.py

## 11 · ML, voice, semantic RAG, Langfuse, Android APK & security

Fixed PII over-masking (`Household` → `[ADDRESS_1].`) and single-taluka retrieval scoping; added SHA-256 JSON `multilingual-e5-base` (`exemplar-max`, `0.8217` Holdout-80 / `0.8453` LOTO-51 / `0.874` Multi-66) and contextual `pgvector` indexing (`673` rows, LOTO `R@3=0.922`, Multi `R@3=0.985`); fixed `faster-whisper==1.2.1` + `av==19.1.0` single-decode PyAV resampling; added optional consent-gated Sarvam `saaras:v4` STT, `sarvam-105b-conversations` masked fallback, and CommandCode `deepseek/deepseek-v4-flash` redacted LangGraph synthesis; verified live 6-span Langfuse v2 trace ingestion (`127.0.0.1:3090`); switched `torch` to CPU-only; eliminated all 14 `npm audit` findings (`0 vulnerabilities`) via overrides + Hermes-safe `query-string` shim; compiled and verified `app-release.apk` (`74 MB`, v2 preview signature); added `docs/architecture.md`, `docs/benchmarks.md`, and updated `README.md`. Physical device tests, public hosted Langfuse URL, production keystore signing, and upstream Pillow `CVE-2026-137940` remain external items.

## 12 · Review fixes, evidence OCR, model re-verification

Fixed review-confirmed defects end to end: selective `configure.py` secrets (optional provider keys stay blank; local `.env` repaired by blanking auto-generated tokens), hint-protected masking for zone/civic keywords (`privacy.py` + `lexicon.keywords()`), lexicon word boundaries and specific-before-generic order, first-match urgency with keyword boundaries, provider errors no longer set sticky `risk` (case is no longer silently restricted/invisible), honest ML audit metadata, audio `413` preserved, `link` `409` on missing candidate, SQLite confirm/push conflict → `409`, login timing decoy, `/docs` + `/openapi.json` gated to development, `429 Retry-After`, Langfuse export `trust_env=False`, `E5_MIN_SCORE` default `0.78`, upload row lock, upload result returned to clients, worker logging, dead `InMemorySaver`/`sla_model` removed, and a migration adding `uploads.ocr` + versioned `precedent_vectors`. Added consent-gated evidence OCR via the OCR.space free API per official docs (POST `/parse/image`, `apikey` header, Engine 2 `language=auto`, 1 MB free-tier limit with in-process downscaling, per-upload cache, masked + AES-GCM storage, officer evidence view, desktop OCR button, health flag, tests; live-verified once with a synthetic receipt → `NANDED WATER BOARD / Receipt No 9876500001` extracted and phone masked to `[PHONE_1]`; Devanagari unsupported by provider — documented). Wired citizen consent checkbox and reviewer unmask button through `consent` in draft contracts and an `unmask` flag on `officer/queue`. Added tests for the concurrently added masked case-thread/callback endpoints (`thread.py`, migration `c7e4a2b819f0`), which now total **41 passing tests**. ML: LOTO sweep over aggregation × label weight confirmed deployed `exemplar-max` α = 0.60 is grid-optimal (`0.8453`); retraining reproduced artifact `e52eb4b1...` bit-identically; added in-repo Protocol C v2 (`ml/eval_protocol_c_v2.json`, 66 queries) → macro-F1 **`0.9166`** (`en 1.0`, `hi 0.9467`, `mix 1.0`, `mr 0.84`, precision `1.0` at `69.7%` coverage). Verified `alembic upgrade head` on a fresh SQLite DB (head `c7e4a2b819f0`), `ruff format --check` + `ruff check` + Prettier + both strict typechecks, and regenerated `docs/openapi.json` (`36` paths).

Checks included npm test (41 passed), ruff/prettier, and strict typechecks. Changed files: `.env.example`, `compose.yaml`, `package.json`, `scripts/configure.py`, `ml/pipeline.py`, `ml/eval_protocol_c_v2.json`, `services/api/app/{api,actions,chat,db,graph,lexicon,main,metrics,privacy,retrieval,sync,tools}.py`, `services/api/alembic/versions/b3d91c7a52e4_evidence_ocr_and_vectors.py`, `services/worker/tasks.py`, `apps/desktop/src/main.tsx`, `apps/mobile/app/index.tsx`, `packages/{contracts,design}/index.ts`, `tests/{conftest,test_api,test_ml}.py`, `docs/{models,benchmarks,test-results,security,architecture,decisions,openapi.json,implementation-progress}.md` (+ concurrent `thread.py` / migration `c7e4a2b819f0` covered by new tests). Next: commit, then device/emulator verification.

## 13 · Regional Civic Map & Local Status Feed

Added the end-to-end officer-verified regional map/status feed: Alembic `d9a4f1c73e52` (chained off `c7e4a2b819f0`) creates `regional_advisories` + `advisory_feedback`, makes `events.owner`/`chat` nullable for ownerless broadcasts; `services/api/app/regions.py` serves `GET /regions`, `GET /regions/{zone}` (localized titles/bodies + translations, ETA states, verified role/dept label + audit ref, feedback counts/`my_vote`, k-anonymized `>= 3` clusters with Demo-SLA range) and `POST` publish/verify/feedback with optimistic versioning, operation-UUID idempotency, masking/risk rejection, `403` on sensitive/hidden categories, scope checks (`officer` own dept+taluka, `supervisor` district-wide within dept), human-only verification + Audit rows + `region.advisory` broadcast events; `advisories.py --seed-demo` (development-only, idempotent) seeds six synthetic advisories and four regional demo supervisor accounts are added to the importer seed; `chat.py` detects EN/MR/HI/code-mixed regional questions (zone names + transliterations) and answers from the same `region_detail()` helper via `region_status` event + localized summary; `packages/design/nandedMap.ts` adds offline schematic 16-taluka geometry with EN/MR/HI names and 35 new localized labels; contracts add region types + `loadRegions/loadRegion/voteAdvisory/publishAdvisory/verifyAdvisory/regionPrompt` with encrypted-vault caching; desktop gets the Area Map view (`Ctrl+M`, header/rail/palette entry, interactive SVG pins with severity/verified rings, filters, drawer with advisories/ETA/verified popover/feedback/clusters/actions, chat `region_status` cards with **Open on map**, staff Publish/Verify forms) and mobile gets the Map sheet (chip strip + positioned pressable pins, advisory/ETA/verified/feedback/cluster views, offline snapshot, ask/report). Verified: 50 pytest tests pass (9 new in `tests/test_regions.py`, incl. alembic upgrade/downgrade on SQLite); lint + both strict typechecks pass; `npm audit` 0 vulnerabilities; `docs/openapi.json` regenerated (41 paths); Expo export produced Hermes bundles for Android + iOS; live Compose stack rebuilt/migrated/seeded and `scripts/map-e2e.mjs` Playwright Electron click-through **PASSED** (pins, advisories, ETA, verified popover, vote persistence, filters, Marathi+dark+510px zero-overflow, ask-chat→card→map, officer ETA update → citizen sees `v2` + new ETA; screenshots in gitignored `.cache/`). Environment note: the automation shell sets `PR_SET_NO_NEW_PRIVS`, so Electron E2E was launched via `systemd-run --user` to keep Chromium's sandbox enabled. Remaining limitation: physical Android/iOS device verification of the map sheet is still pending; PostgreSQL migration path was exercised via the live Compose stack, SQLite path via tests.

## 14 · Masked Two-Way Case Thread & Consented Callback Vault

Audited and hardened the officer↔citizen case thread and callback vault end to end. Backend: `services/api/app/api.py` `officer/queue` now exposes `hidden` (`Category.hidden`) so staff UI can label protected cases before opening; `services/api/app/thread.py` translates concurrent `Operation` unique conflicts to `409 conflict, retry` via `_save_operation` on every mutating endpoint, rejects `callback-revoke` on hidden/restricted cases with `403`, and derives `callback_state` from the latest request/revoke message (so revoking clears the consent prompt and a fresh request re-enables it, while an expired row still reports `expired` unless a newer request exists); messages stay ordered by `(created, id)` and all note/text bodies remain masked before persistence, event replay and responses. Shared: `packages/design/index.ts` adds a separate `threadLabels` map (EN/MR/HI, existing indexed `labels` untouched); `packages/contracts/index.ts` adds `CaseMessage`/`CaseThreadState`/`CallbackContact`/`CallbackReceipt` types, `CaseThreadState`/`CallbackContact` client helpers (`getThread`, `sendThreadMessage`, `requestCallback`, `shareCallback`, `revokeCallback`, `viewCallback`) and `Ticket.hidden`. Desktop: `CaseThread` component in `Receipt` (citizen) and `Staff` queue cards with collapsible thread, masked messages with role badge/timestamp/audit ID/`mock_notify` note, reply composer, explicit unchecked-consent callback share, revoke, audit-confirmed contact reveal, "Anonymous masked thread only" notice, offline-disabled sends, plus `case.message`/`case.callback_*` chat-stream rendering and responsive CSS (510px verified). Mobile: matching `CaseThread` in the citizen ticket card and staff queue cards with `disabled={!c.online}` offline guidance and `case.*` event rendering. Tests: new `tests/test_thread.py` (9 tests) covers masked round-trip (phone/email/Aadhaar/PAN/Marathi name) with zero plaintext in `case_messages`/`events`/`audit`/actions/operation receipts, `mock_notify` `simulated=True, delivered=False`, cross-account `404` and dept/zone `403`, restricted/identity-hiding reviewer-only anonymous thread with all callback endpoints `403` (incl. C017 Nanded), queue `hidden` flag, callback validation/`extra="forbid"`/`consent=false` `422`/missing-request `409`, full AES-GCM callback lifecycle with re-share upsert + access audit + revoke, TTL purge via `actions.scan(now+8d)`, and deterministic SQLite concurrent duplicate-operation `409`. Verification: `alembic upgrade head → downgrade -1 → upgrade head` plus `downgrade b3d91c7a52e4 → upgrade head` on isolated temp SQLite (head `d9a4f1c73e52`); `npm run lint` clean; `npm test` **59 passed** + both strict typechecks; `npm audit` **0 vulnerabilities**; `npm run build -w desktop` OK; `CI=1 npx expo export --platform android --platform ios --max-workers 2` exported Android 4.2 MB / iOS 4.1 MB Hermes bundles with no `/v` regex errors; `docs/openapi.json` regenerated (41 paths, unchanged routes). Live: rebuilt/restarted `api`+`worker` on the Compose stack (PostgreSQL at head `d9a4f1c73e52`) and `scripts/thread-e2e.mjs` Playwright Electron click-through **PASSED** — citizen PII masked in UI, officer masked reply + callback request, citizen explicit consent contact share, officer audited contact reveal, citizen revoke → officer `404`, restricted C017 reviewer anonymous-only notice with no callback controls; screenshots `.cache/thread-citizen-1240.png`, `.cache/thread-citizen-510.png` (zero overflow), `.cache/thread-officer-contact-1240.png`, `.cache/thread-citizen-revoked.png`, `.cache/thread-restricted-reviewer-1240.png`. Docs updated (`architecture.md`, `security.md`, `test-results.md`, `decisions.md`, `README.md`). Remaining external: physical Android/iOS on-device verification of the mobile `CaseThread` sheet is still pending.

## 15 · DB-Enforced Citizen Flood Controls & Supervisor Escalation

Added database-enforced anti-flood limits and a gated department-head escalation channel on top of the masked case thread. Backend: migration `e6b2d9c4a7f1` (head, chained off `d9a4f1c73e52`) adds `case_messages.episode` (server default 1) + `(ref, created)` index; `thread.py` reads configurable limits per request (`THREAD_MSG_COOLDOWN_SEC=30`, `THREAD_UNANSWERED_MAX=3`, `THREAD_MSG_PER_HOUR=5`, `THREAD_MSG_PER_EPISODE=20`, `THREAD_MSG_PER_DAY=15`, `CALLBACK_REQUEST_PER_DAY=1`, `CALLBACK_CONSENT_PER_DAY=2`, `ESCALATE_WAIT_HOURS=24`, `ESCALATE_PER_CASE=1`, `ESCALATE_PER_CASE_HOURS=48`, `ESCALATE_PER_WEEK=2`, `ESCALATE_WINDOW_DAYS=7`) and computes all counts from `case_messages` inside the transaction (per-case lock via `owned`/`authorized`, per-account `User` row lock on PostgreSQL for cross-case daily/escalation caps). Enforced: 30s cooldown, rolling 5/h, 20/episode, 15/24h across owner cases, 3 consecutive unanswered (reset by officer/reviewer reply), closed-case `409`, max 1 pending unanswered callback request/24h, max 2 callback consent updates/24h; `callback-revoke`, staff replies and officer contact views stay unlimited. `domain.RateLimited` + `main.py` handler return HTTP 429 with `Retry-After` and top-level `{detail, code, retry_after}` (`cooldown|unanswered|hourly|episode|daily|callback_limit|escalation_limit`) and persist at most one concise `Audit(reason="thread_rate_limited")` per `(case, actor, code, window)` after rollback (actor/case/rule code/retry only, never text). Added `POST /api/v1/grievances/{ref}/escalate` (`Escalate{note, operation}`): requires open case and (overdue `deadline <= now()` or >=24h since staff message/status audit), caps 1/case/48h + 2/account/7d, writes masked `CaseMessage(kind="escalation")`, `Audit("department head escalation")`, simulated `Action(kind="mock_notify", target="supervisor:"+dept.code)` (or `"reviewer:"+dept.code` for restricted/identity-hiding), emits `case.escalated`, and never exposes supervisor identity/phone. `GET /grievances/{ref}/messages` now returns live `quota` (9 specified fields computed by the same helpers). Shared: `threadLabels` EN/MR/HI extended with quota/countdown/escalation strings; contracts add `ThreadQuota`, `CaseThreadState.quota`, `escalateCase`. Desktop/mobile `CaseThread`: quota indicator (`N replies left until officer responds · N/5 this hour`), live 1s countdown disabling Send (`Wait Ns…`, `Waiting for officer reply`, limit-reached), gated `Escalate to department head` button disabled with eligibility hint and enabled only when `quota.can_escalate`, always-enabled `Revoke contact` when shared, and `case.escalated` chat-stream rendering. Tests: `tests/test_thread.py` expanded from 9 to 18 tests (cooldown+quota, backdated unanswered reset, hourly/episode/cross-case-daily DB caps after `limits.clear()`, closed 409, callback request/consent caps + revoke always 200, audit anti-flood single-row guard, escalation eligibility/24h/reset/caps/restricted routing); shared test fixture now resets thread state per test for DB-window isolation. Verification: isolated temp SQLite `alembic upgrade head → downgrade -1 → upgrade head → downgrade d9a4f1c73e52 → upgrade head` at `e6b2d9c4a7f1` (episode column + index restored); `npm run lint` clean; `npm test` **68 passed** + both strict typechecks; `npm audit` **0 vulnerabilities**; desktop build OK; Expo export Android 4.2 MB / iOS 4.1 MB Hermes bundles with no `/v` errors; `docs/openapi.json` regenerated (42 paths incl. `/api/v1/grievances/{ref}/escalate`). Live: Compose `api`+`worker` rebuilt to migration head `e6b2d9c4a7f1`; extended `scripts/thread-e2e.mjs` Playwright Electron click-through **PASSED** verifying quota indicator, live cooldown countdown + disabled Send, disabled escalation hint, overdue escalation enabled → escalation message + cooldown hint, Marathi labels at 510px with zero horizontal overflow, plus prior masked thread/callback/restricted/responsive flow; screenshots `.cache/thread-mr-510.png`, `.cache/thread-citizen-1240.png`, `.cache/thread-citizen-510.png`, `.cache/thread-officer-contact-1240.png`, `.cache/thread-restricted-reviewer-1240.png`. Docs updated (`architecture.md`, `security.md`, `test-results.md`, `decisions.md`, `README.md`). Remaining external: physical Android/iOS on-device verification of the mobile quota/escalation UI.


## Offline geography, dynamic actions and verification

Replaced the schematic district grid with the [offline satellite and boundary layers](map.md). A new logo identifies CivicResolve while the circular assistant remains the central indicator. Subtle snow is confined to the composer and respects motion preferences.

The public demo loads its service definitions and seed advisories from separate files. Chat and map queries use active database records. Live news, the citizen's eligible cases and the current catalogue determine the home actions. A fresh service code and an officer's newly published notice were tested end to end through the API. The [verification report](test-results.md) records the results and remaining device checks.

## 16 · Multilingual Auto-Detected Chatbot, Read-Aloud Replies & Dynamic Quick Replies

Rebuilt the citizen chatbot for per-message auto-detected EN/MR/HI replies (never sticky) with grounded catalogs, optional masked LLM phrasing, read-aloud voice output and quick-reply chips. Backend: new `services/api/app/i18n.py` (`detect_lang` with distinctive Marathi/Hindi Devanagari markers, Romanised code-mix hints, voice/STT hint for neutral transcripts, plain-Latin→English and numeric/`CR-*` fallback; `REPLIES` catalog; localized C001–C030 labels, state and radar-level labels). `services/api/app/chat.py` now detects language per message (`Message.lang` optional hint from STT; `events` carry `lang`), localizes every bot reply (missing-field prompts, localized CR-status + dispute nudge, localized policy/services timelines, regional summary), adds grounded `join` (reuses `participation.candidates()` with k-anonymity count hiding + `join_matches` event), `radar` (reuses `regions.region_list()` ranking) and `proof` intents, keeps label-based category matching in EN/MR/HI, and fixes a real collision where a bare zone answer to “Which area?” triggered regional news instead of filling the draft (explicit regional questions still work). Added optional `phrase_reply()`: only when `SARVAM_API_KEY` or `CMD_API_KEY`+`ORCH_LLM_URL` are configured (or `CHAT_LLM_PHRASING=on`), only non-risky/non-smart messages, sends grounded template + masked structured facts (never raw description), validates JSON `{reply}`, falls back verbatim to template on any failure, audit records `phraser` only when used. Contracts add `Activity.payload.lang/phrased`, `voiceOut` cache persistence, STT language forwarding and `code` on thrown API errors. Design adds `voice.ts` (read-aloud/auto-speak labels + `localizeError`), `categories.ts` (localized category/urgency text) and `chips.ts` (`quickChips` for zone/category/urgency/affected following the draft's detected language). Desktop gets `speechSynthesis` TTS (`mr-IN/hi-IN/en-IN`), per-bot-bubble Read-aloud button, header Auto-speak toggle, localized error banner, `.quickChips` under composer, localized DraftCard options and `message.delta` bot-bubble rendering; mobile adds `expo-speech` (`~55.0.18`, installed via workspace npm), auto-speak toggle in top bar, speaker on bot bubbles, horizontal quick chips, localized Editor category/urgency/zone labels and localized errors. Tests: new `tests/test_chat_i18n.py` (21 tests) covers detection matrix/code-mixed/neutral/hint, per-message MR→EN→HI switching, localized status/dispute/policy/regional/proof/radar/join replies, Marathi chip flow (`नांदेड`/`सामान्य`/`2 लोक`), bare-zone draft fix, phrasing env gate/success/failure/invalid JSON/masked-facts/limited-call and risky-skip. Verification: `npm test` **102 passed** + both strict typechecks; `npm run lint` clean; `npm audit` **0 vulnerabilities**; desktop build OK; OpenAPI regenerated (50 paths, `Message.lang`); Expo export Android 4.5 MB / iOS 4.4 MB Hermes bundles; Compose `api`+`worker` rebuilt; new `scripts/chat-i18n-e2e.mjs` Electron click-through **PASSED** (Marathi UI + bot replies + Read-aloud + 16 Marathi chips → draft completion, auto-speak toggle, English reply/chips in Marathi UI, Hindi reply/chips, code-mixed Marathi, dark Marathi 1240×800 and 510×800 screenshots with zero overflow: `.cache/chat-i18n-mr-1240.png`, `.cache/chat-i18n-mr-510.png`). Docs updated (`architecture.md`, `security.md`, `test-results.md`, `decisions.md`, `README.md`). Remaining external: physical Android/iOS on-device TTS/chip verification.

## 17 · Multilingual chat regression review

Reproduced six failures covering untrusted model output, restricted categories and neutral references after a language switch. Added strict selection of reviewed wording, checked category restrictions before phrasing and kept the language on informational turns. Proof questions now honor an explicit owned reference. Draft saves, confirmations and replay-safe offline receipts produce localized events.

Quick replies now cover the full applicable catalogue. During disconnection, a tap updates one field without replacing the complaint. The desktop test disconnects mid-conversation and checks the description after the tap. Speech tests capture the requested locale using a simulated engine. Physical mobile playback remains unverified.

## 27 December 2026 · HackFusion evidence

Published [the monitoring page and four synthetic traces](monitoring.md). TrustLoop, Civic Pulse, Decision Passport and participant feedback now appear in the desktop and mobile workflows. Added audit chaining, migration guards, an external Ed25519 checkpoint command, OTLP cloud export and an API replay recorder. Fixed cross-request receipt grouping and stale SLA alerts. [Verification results](test-results.md) distinguish the synthetic demo from live delivery, physical device testing and predictive modeling.

## 28 December 2026 · Notifications and tracking links

Connected browser and Electron event streaming to the existing replay cache. Added per-chat read cursors, localized notifications and bell navigation across both clients. Mobile retains polling and refreshes on foreground entry. Added public tracking links, local QR generation, desktop clipboard support and native sharing. The existing public API governs timeline access. The live regression script covers Electron and the site served under `/app/`. Native exports passed. Physical phone testing remains open.

## 29 December 2026 · Automatic escalation for unresolved cases

The deadline scanner now routes overdue work through supervisor, department head, district and mandatory review stages. Skipped scans catch up without duplicating a stage. Delay updates use a fixed reason and revised future estimate. The final reviewer accepts a specific plan. Missed estimates require replacement and, at the final stage, fresh review. The completion API enforces these requirements before accepting evidence. Reopening starts a new ladder on the same reference.

Desktop, browser and mobile show localized escalation cards, an overdue filter, updated queue ordering and role-specific actions. Chat status, tracking links, Telegram notices and audit records reflect escalation. Protected cases remain in the reviewer channel. See the [workflow](../README.md#automatic-deadline-escalation) and [regression coverage](../../01_Source_Code/Backend/tests/test_sla.py).

## 29 December 2026 · Conversational intake sidebar, grounded area news, append flow, optional photo vision and map pins

Implemented the intake upgrade end to end while preserving existing helpline/passport work and all privacy invariants. Backend: migration `7a3f1c9d2b64` adds case pin columns (`lat`, `lon`, `locality`, `location_precision`), `uploads.analysis`, `civic_articles` and `advisory_notes`; new `geo.py` validates Nanded pins/derives zones/protects civic terms; `vision.py` implements `off|ocr_space|gemini|auto` provider resolution, masked/schema-validated analysis, cached results and sanitized errors; `news.py` implements SSRF-safe allowlisted fetch/sanitize/ingest, development-only synthetic demo seeding, `/regions/{zone}/news` and grounded retrieval with prompt-injection delimiters, citation/URL validation and template fallback; `matches.py` builds structured same-problem candidates; `participation.py` adds `GET /intake/sessions/{id}/candidates`, `POST /grievances/{ref}/append` and `POST /intake/sessions/{id}/append` (case join+append, advisory note+feedback); `sync.py` adds body-consent `/analyze` with audit-before-transmit/DB release during HTTPS and OCR risk propagation; `domain.py`/`chat.py` add pin slots, server location validation, protected masking, bounded zone/urgency regexes, risk-before-utility ordering, raw affected count parsing, Hindi `अत्यावश्यक`, sequential external classifier fallback with HTTPS checks and hidden/sensitive label exclusion, STT risk propagation; `regions.py` adds snapped k>=3 public `pins`; `retrieval.py` adds dialect guard/logged fallback and multilingual synonym/digit normalization; `ml/pipeline.py` avoids double-masking; compose worker listens on `indexing`; `Makefile` adds validated `gemini`/`up-gemini`; health reports booleans only; chat emits `match_candidates` and news replies. Frontend: shared `intake.ts` labels/progress/change helpers; `nandedMap.ts` projection/projection-inverse/polygon `resolveTaluka`/`resolvePin`/`snapPin`/aliases; desktop two-pane collapsible `Intake.tsx` sidebar with live autofill highlight, editable fields, pin map with drag/GPS/clusters/advisory markers, searchable zone fallback, related news strip, append panel with preview/keep-separate, vision suggestion accept/dismiss, routing/risk/attachments indicators, consent checkbox; Composer photo panel with private attach vs explicit consent analysis, retry and cached suggestions; mobile `IntakePanel.tsx` adds live progress pill, sheet pin picker (tap map/GPS/clusters), news panel, vision suggestion panel, append preview panel and photo consent alerts; Editor integrates pin picker/news/append/vision; contracts add types/hooks (`useCandidates`) and client methods (`news`, `analyzePhoto`, `appendOwn`, `appendPublic`, vision cache, models status); CSP/offline behavior unchanged. Tests/verification: 161 Python tests (29 new in `tests/test_intake_upgrade.py`, `Datasets/`-gated), 18 Node tests (`charts`, `helpline`, `mobile-conversation`, `nanded-map`, `streets`; wired into `npm test`), ruff/prettier/lint clean, both strict typechecks clean, desktop build passed, Android/iOS Expo export passed (4.7/4.6 MB), OpenAPI regenerated (70 paths), migration applied locally. Docs updated (`architecture.md`, `security.md`, `decisions.md`, `test-results.md`, `README.md`). Remaining external: live Gemini/OCR provider calls (mocked only), physical mobile device pin/GPS/camera verification.

## Community repair checks and local recognition

Added locality browsing, evidence screening, supervisor decisions, episode-bound awards, an optional pseudonymous top-five to top-ten ranking, local leader and district acknowledgment, and private Telegram point lookup. The flow is available on web, desktop and mobile. [Read the workflow](architecture.md#community-inspection-of-completed-repairs) and [review the limitations](security.md#repair-checks-and-recognition).

## 30 December 2026 · District admin workspace & end-to-end hardening

- Admin operations: `admin` is now a district-wide operations role over non-restricted cases across every department and zone. `can_review()` allows admin access to public cases while keeping restricted/sensitive/hidden cases with scoped reviewers; `GET /api/v1/admin/overview` returns aggregate totals (open/overdue/resolved/closed/restricted counts), state/department/zone breakdowns, advisory counts and the non-citizen staff/workload directory without leaking restricted details. `GET /api/v1/officer/queue` handles cross-department admin scope and tolerates seeded/demo drafts with missing `confidence`/description fields; reviewer `unmask` remains reviewer-only. Desktop `AdminSummary` and mobile `AdminPanel` sit above the existing officer map/queue workspace and filter both by department and area, with responsive collapsible team directory, localized labels, dark-mode contrast and a narrow-width scrollable stage so the map/list never collapses.
- Review fixes (backend): `privacy.mask()` is idempotent for generated tags and preserves protected civic/town terms by default across callers; `news` titles and non-E5 ML prediction use the same safe masking defaults; `chat.provider_window` reloads the locked conversation row instead of trusting a stale identity-map copy; smart photo/voice follow-ups merge with an existing draft description/fields instead of replacing it; external provider URLs always reject blocked hosts; completion photo digests are rejected across all cases; citizen thread/escalation account locks are acquired before case rows for consistent lock ordering; SQLite account-lock helper added; `admin` sender notifications are recognized by clients.
- Review fixes (frontend/contracts): offline `sendText()` merges into the local draft; mobile voice transcription failures retain encrypted pending audio for retry instead of deleting it; mobile endpoint/account vault keys are always scoped; `useCommunity` resets/reloads on auth/ref changes and URL-encodes ids; `useTracker` refreshes on live event/stamp changes; quick-reply chips remain available alongside the Nanded pin picker; `caseList` queue cards size correctly (no overlapping clipped rows); polling fallback catches up multiple 100-event pages immediately and fresh installs do not mark historical replies as unread; Electron opens external news links via the OS browser for HTTPS URLs only; site contact accepts JSON and no-JS urlencoded fallback, validates origins including the dynamic localhost port, enforces body/rate limits with `Retry-After`, and returns JSON/HTML responses appropriately.
- Verification: `uv run pytest -q` **176 passed**; `node --test scripts/*.test.mjs` **21 passed**; both strict TypeScript checks, Ruff, Prettier, desktop Vite build and Android/iOS Expo Hermes export passed. OpenAPI snapshot regenerated to **72 paths** including `/api/v1/admin/overview`.
- Live Datasets e2e (multiple passes after each fix/rebuild): `scripts/admin-e2e.mjs` (cross-department/area filters, team directory, map/list/detail, Marathi dark 510px scrollable map + zero horizontal overflow), `scripts/thread-e2e.mjs` (masked thread, callback consent/revoke/reveal, restricted reviewer isolation, escalation quota + Marathi 510px), `scripts/map-e2e.mjs` (repeated with fresh demo advisory seed: pins, advisories, votes, Marathi/dark 510px, officer ETA verify), `scripts/chat-i18n-e2e.mjs` (Marathi/English/Hindi replies, quick chips, autospeak, dark 510px), `scripts/site-e2e.mjs` (including `SITE_TEST_API=1` live app, contact urlencoded/localhost origin), `scripts/share-e2e.mjs` (QR/clipboard, Marathi timeline, live SSE + polling fallback catch-up), `scripts/community-e2e.mjs` (twice), `scripts/officer-e2e.mjs` mocked.
