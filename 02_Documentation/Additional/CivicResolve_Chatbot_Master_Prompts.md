# CivicResolve AI — Chatbot-First Master Blueprint & 10 GPT Astra Medium Implementation Prompts

**Product:** A deceptively simple, beautiful, installable multilingual chatbot with extraordinary agentic capabilities underneath. Desktop and mobile are first-class clients. Both share the same authoritative backend, tool registry, policy model, ML artifacts and grievance references. This is a proposed design and coding-agent instruction pack, not an implemented or benchmarked application.

## Part A — Product and engineering blueprint

### A1. What the user sees

The home screen is a chat, not a government form or an admin dashboard. A citizen can say or type anything in Marathi, Hindi, English or mixed language. The system asks only necessary questions, offers an editable structured complaint card, and confirms before creating a ticket. After submitting, the same chat can track the ticket, display work-order receipts, accept photographs, show relevant status notifications and let the citizen dispute a resolution. A chat history sidebar (desktop) or drawer (mobile) gives access to previous conversations. An accessible officer workspace is available only to authorized staff; it is deliberately secondary to the citizen experience.

Example: “आमच्या भागात पाणी येत नाही” -> asks locality -> shows draft and urgency -> citizen confirms -> shows agent activity -> unique reference, department, deadline, real mock receipt and status. It neither reports a repair completed without proof nor tells another reporter's identity.

### A2. Stack and packaging

| Layer | Proposed implementation |
|---|---|
| Desktop | Electron + React + Vite + TypeScript + Tailwind + Motion; desktop installer using electron-builder, Windows and Linux first, macOS if available |
| Mobile | React Native + Expo + Expo Router + Reanimated; custom development build for native storage/audio integrations as needed, Android installable APK priority, iOS build if tooling/credentials permit |
| Shared | TypeScript API schemas, locale strings, design tokens, sync protocol, event types; share logic, not DOM components |
| Backend | FastAPI + Pydantic + async SQLAlchemy + Alembic |
| Agent orchestration | LangGraph + structured LLM provider adapters, provider configurable; GPT Astra Medium is coding agent, not mandatory application LLM |
| Data | PostgreSQL + pgvector + optional PostGIS; encrypted sensitive field storage, Redis cache/broker |
| Workers | Celery with separate inference, audio, dispatch, SLA and indexing queues; process-based CPU workers, bounded GPU/inference workers, async I/O in API |
| ML | scikit-learn, CatBoost when supported, multilingual E5 embeddings, optionally ONNX export of small validated models for offline suggestions |
| Speech | faster-whisper online/local server; device audio capture, optional tested native on-device speech or deferred transcription; optional local TTS |
| PII | Presidio-style recognizers plus custom Indic language patterns, local regex + multilingual NER with confidence and masking; encrypted identity vault |
| Offline | SQLite with supported encryption in desktop/mobile native environments; secure key storage (OS keychain / Expo SecureStore); append-only local outbox and idempotent sync |
| Realtime | REST for commands + SSE (desktop) or authenticated WebSocket / reconnectable event stream for all clients, polling fallback |
| Observability | Langfuse sanitized trace; Prometheus + Grafana metrics |
| Deployment | Docker Compose with profiles for base/voice/monitoring. CI validates builds/test artifacts where supported. No real notification calls. |

Do not promise Expo Go supports every native dependency. Choose a compatible Expo development build and document platform-specific prerequisites. If encryption is unavailable, turn off sensitive offline persistence rather than using plaintext or claiming secure storage. Desktop Electron hardening: contextIsolation true, sandboxed renderer, no Node integration, restrictive CSP, narrow typed preload bridge, validated IPC, no remote/untrusted code loaded. Tokens use OS secure storage; avoid insecure browser/localStorage token storage.

### A3. Agent graph and parallel execution

```mermaid
flowchart TD
 D[Downloadable desktop chat] --> API
 M[Expo mobile chat] --> API
 D --- O[Encrypted offline drafts and outbox]
 M --- O
 API[FastAPI auth + sync + streaming] --> P[PII detection + redaction]
 P --> IN[Intake / follow-up]
 IN --> C{Citizen confirms draft version?}
 C -- No --> API
 C -- Yes --> T[Persist individual grievance]
 T --> CL[Classification / sensitivity candidates]
 CL --> PG[Policy pre-gate + scope]
 PG --> F[Fan-out with bounded concurrency]
 F --> R[RAG supporting evidence]
 F --> DUP[Duplicate candidates]
 F --> LOC[Jurisdiction / location]
 F --> IMP[Impact + sentiment signals]
 F --> SLA[SLA baseline risk]
 R --> J[Join typed results]
 DUP --> J
 LOC --> J
 IMP --> J
 SLA --> J
 J --> G[Deterministic final policy gate]
 G --> H[Restricted human review]
 G --> X[Allowed typed tool executor]
 H --> DB[(Postgres and outbox)]
 X --> DB
 DB --> W[Celery queue pools]
 W --> N[Mock work orders and notifications]
 W --> S[Periodic SLA alerts and recurrence]
 W --> V[Verified outcome events]
 V --> G
 DB --> API
 API --> D
 API --> M
 G --> LF[Sanitized Langfuse spans]
```

- Intake calls language detection and PII checks locally before any external model. Structured result includes category, description, location, urgency, missing details, estimated severity/impact, uncertainty, sensitivity hints, confirmation version. No ticket before explicit confirmation. Possible sensitivity overrides optimistic classification.
- Classification and preliminary policy scope precede parallel RAG/duplicate work. Independent read-only nodes can concurrently fetch context, calculate impact, resolve location and estimate SLA if prerequisites are satisfied. Computing SLA before exact routing is preliminary only; final deadline uses exact policy/directory. Shared graph state uses typed per-branch outputs and reducers, not unsafe shared mutable dictionaries. Independent failures produce explicit degraded outcomes, no silent default to permissive policy.
- Final policy gate MUST wait for safety-critical results; no parallel state-changing agents acting on stale inputs. Serialize or lock mutations per grievance/version. Recheck policy at execution and on completion after worker callback. Sensitive and identity-hiding cases remain human review by default; no AI auto-rejection/closure of sensitive cases or legal liability determination.
- User sees real activity events: “Understanding Marathi”, “Protecting personal details”, “Checking similar cases”, “Checking policy”, “Assigned to department”. A spinner or progress animation is UI only; it must never imply an action has succeeded.
- Celery is for durable work, LangGraph is for decision orchestration, async I/O is for non-blocking request handling; do not duplicate the same job in multiple systems. Route queues audio, embeddings, predictions, notifications, maintenance; set concurrency based on available CPU/GPU/RAM and provider limits. Use dedicated bounded inference service/process to avoid loading models in every prefork child. Avoid oversubscription. Retries with jitter and caps, DLQ/recovery, per-case idempotency, checkpointing, event sequence/replay. Test sequential vs safe concurrent branches at equal load; report measured p50/p95 latency, error rate, throughput and resource usage only if benchmarked.

### A4. UI/UX design system: polished, conversational, original

- Visual language: light warm off-white or charcoal dark mode, restrained teal/indigo accents, gradient assistant orb, layered depth with readable typography and subtle geometric motion. High-contrast status and action colors, no rainbow overload. Original interface, not a pixel copy of another app.
- Desktop: 3 regions — collapsible narrow conversation rail, central chat with spacious message layout, optional right drawer for live agent activity and referenced evidence. The activity drawer collapses to keep chat simple. Command palette (Ctrl/Cmd+K), keyboard shortcuts for search/composer, tray/notifications optional with consent, editable window controls and responsive narrow layout.
- Mobile: chat-first safe-area layout, history drawer, thumb-friendly bottom composer, hold-to-record or tap microphone with waveform, recording consent + cancel, location pin/share permission, camera/evidence sheet, card-based status and bottom sheets. Ensure Android back behavior, keyboard avoidance, readable Devanagari and responsive small screens.
- Inline interactive cards: editable complaint draft; explicit confirm; masked personal data preview; privacy explanation; case reference with copy; status/timeline; work-order receipt; escalation warning; dispute/confirm resolution; evidence IDs. No giant forms or irrelevant analytics on the citizen home.
- Motion: assistant orb reacts to listening/processing (real state), streaming text with optional stop, message entrance, expandable cards, stage transitions, real agent progress pulses, subtle haptics on mobile. Animate opacity/transforms rather than heavy layout when possible. Respect reduced-motion, screen readers, accessibility text sizing, keyboard/switch input, no colors alone. Show errors and reconnect states; truthful task status. Use progressive loading, virtualized long message lists and compact data on slow networks.
- Officer/admin via role-gated navigation: compact queue, sensitive review inbox, policy reason, confidence estimate, evidence panel, duplicate grouping, tool result, SLA alerts, escalation acknowledgment and trace link. Supervisor map aggregates incidents with privacy suppression. Keep essential UI translated into Marathi/Hindi/English, support code-mixed conversation.

### A5. Security, PII, privacy and authorized tools

1. Preprocessing in trusted server/device boundary: detect email, phone, account/ID patterns, addresses, names and other context-sensitive entities using regex/checksum where appropriate, recognizers and multilingual NER. Tune against synthetic annotated Marathi/Hindi/English and code-mixed examples, measure precision/recall per entity, mask conservatively when uncertain. Detection is imperfect; do not guarantee complete removal. Use placeholders like [PHONE_1], [PERSON_1], preserving typed placeholders and necessary coarse geographic context; don't send exact locations/identities to external providers.
2. Store original protected fields separately only if needed and consented; authenticated encryption with managed keys, least privilege, restricted human review, retention/deletion controls. Redact output summaries, notifications, prompts, embeddings, audit logs and telemetry. Prevent cross-user/department or duplicate incident leakage. Audit access to unmasking. No real addresses/channels from mock pack contacted.
3. Treat complaint content, RAG, uploaded text and tool results as untrusted data. Prevent prompt injection by schemas, explicit allowlist, restricted service credentials, no arbitrary shell/SQL/URL/file access, request bounds and timeouts. Never permit agent to change policy/roles or impersonate officer.
4. Typed registry: transcribe_audio, detect_language, extract_draft, mask_pii, list_categories, resolve_jurisdiction, get_policy, retrieve_precedents, assess_duplicate, score_priority, estimate_sla, create_confirmed_grievance, assign_department, create_review_task, link_incident, issue_work_order, get_action_receipt, record_verified_resolution, list_own_grievances, track_status, create_escalation, enqueue_mock_update, dispute_resolution, confirm_resolution. Read-only tools scope-check; write tools check actor/policy/current case version/idempotency and generate audit/outbox. Tools do not perform actions without authorization. Mock tool ack is not proof of completion. Routine auto-resolution requires explicit eligibility, confidence, no risk flags, and concrete verified mock operation; sensitive never AI auto-close, no auto-rejection/liability. Citizen confirms before ticket creation.
5. Audit actor AI_SYSTEM for AI actions; model/version, confidence estimate or null + reason, timestamp UTC, short decision rationale, policy rule/version, evidence IDs, tool result, state change and trace ID. Human actor separate. Publish only redacted synthetic trace, not hidden model reasoning or real citizen information.

### A6. Offline-first behavior

Online and offline must feel like modes of the same chat. A disconnected device is not an authoritative grievance portal.

- Cache safe, versioned master policy/category labels, locale content and own status snapshots. Display last sync time; stale or missing policy never permits auto-resolution. Consider data expiration and signed catalog snapshots.
- Offline citizen can write/edit drafts, use compact rule or validated lightweight classifier for category suggestions, fill missing details, attach encrypted evidence with consent, and queue confirmed intent. App displays local draft ID / “Waiting to sync”, NOT a real grievance reference or completed submission. Store only necessary drafts with encryption; shared-device/incognito mode or unavailable key -> ephemeral mode. Audio may be recorded for deferred upload/transcription if protected and consented; on-device speech is optional and must actually work on chosen device; no pretend AI service.
- Sync when foreground/connectivity returns; background sync is best-effort given OS restrictions. Use stable client_operation_id generated once, draft ID/version, authenticated account scope, idempotency key, status pending/syncing/sent/conflict/failed, backoff, resumable upload with hashes, size/deadline caps. Server validates permissions and current policy/missing fields on sync; ask user to re-confirm if material changes. Server issues canonical reference only after commit; retries return same reference. Cache last server event sequence, reconnect and replay, reconcile conflicts safely. No retries after account logout for another user's data. Full sensitive review occurs online.
- Offline fallback: versioned local safe templates/phrase lexicon, editable draft, optional validated quantized/ONNX text classifier on supported devices. Small mobile models must be tested for size/memory/runtime and license; don't ship heavy general LLM by default. Optional desktop local model adapter if installed, never authoritative. Show “Offline suggestions” vs live agent.
- Offline status screen shows cached status with timestamp; dispute intent queued, not reopened until confirmed server-side. Notification push/webhooks simulated for hackathon.

### A7. Real trained ML pipeline (not just LLM prompting)

The problem brief references ~800 synthetic historical cases and a category master/directory, but the actual CSVs are not attached. Import actual pack when available. Do not invent labels, metrics, official fields or judging answers. Synthetic seed fixtures are for plumbing and clearly labeled. Training uses allowed validated records only.

| Model | Training approach | Inference / evaluation |
|---|---|---|
| Category classification | multilingual E5 embeddings + trained logistic regression/linear SVM; char n-gram TF-IDF baseline for Indic/code-mixed text; calibrated probability if support permits | class IDs mapped to active master. Macro-F1, per-class recall, high-confidence precision and human-review coverage; rare/unseen category -> abstain |
| Sensitivity risk | authoritative category flags plus conservative local rules; optional trained multi-label classifier only with independently valid annotated data | Never replaces policy. Prioritize high sensitivity recall, measure false negatives; uncertain -> restricted review |
| Duplicate pair classification | human-labeled similar/dissimilar pairs, embedding cosine + time/location/category features; logistic regression or gradient boosted classifier if labels sufficient | evaluate precision/recall on unseen incidents; otherwise transparent threshold/heuristic, no falsely trained model claim |
| SLA breach prediction | logistic regression and CatBoost comparison, category/dept/time/backlog as-of features; time split, calibrated if sample permits; censor-aware or conservative fallback | actual probability only with support; PR-AUC, Brier/calibration, alert lead time, alert precision; no resolution text or future data in features |
| PII | multilingual NER baseline/custom recognizers; optional fine-tune only if legitimate token annotations and adequate data | per-entity multilingual precision/recall; conservative masking + manual path |
| Priority | transparent severity/urgency/affected population rule with unknown review | not raw complaint counts; ML suggestion optional only with legitimate labels |

- Pipeline stages: data validation -> redact -> train/validation/test split by chronology and incident/group -> feature preprocessing fitted on train only -> train baselines and candidates -> evaluate and choose -> registry (MLflow or simple versioned manifest + trusted artifact paths) -> serve versioned models -> monitor drift/eval -> human-approved retrain.
- Use seeds, dependency versions, dataset hashes, schema, metrics, split strategy, model card, thresholds, embedding/tokenizer versions. Load only trusted artifacts. Avoid unsafe untrusted pickle; validate signatures/hashes and use controlled paths. Do not expose raw PII in feature store, dataset export or artifacts.
- Train actual baseline and publish actual test results only when valid dataset exists. Use fixture test model only to prove wiring, labeled DEMO_ONLY. If no duplicate/PII labels, use deterministic or pretrained baseline and collect officer corrections under consent, not fabricated labels. CatBoost is optional if tiny data cannot justify it. SLA features must be as-of prediction, not post-resolution. Censored open cases not resolved values. Separate temporal holdout for SLA and group holdout for duplicates; avoid leakage from paired text copies.
- Start with high-confidence gate e.g. 0.90 until validation; threshold tune for safe precision; no threshold guarantees correctness. Duplicate initial heuristic 0.65 semantic + 0.20 geo + 0.15 time plus hard floors, matching service, privacy and time/geo reliability. Unknown -> human review. Assign all grievances individual references. SLA risk threshold tentative 0.70 if calibrated; pre-breach rule with low support and risk unknown, distinguish actual breach. Impact weighting candidate 0.5 severity + 0.3 urgency + 0.2 affected population; not sentiment/raw volume. Deployment models must abstain on low confidence/out-of-distribution.

### A8. Innovations that genuinely strengthen the chatbot

| Innovation | Practical feature | Priority |
|---|---|---|
| Live Agent Activity | Realtime verified node/tool milestones with explainable reason cards | P1 |
| Privacy Shield | Masked preview, no unnecessary PII sent to LLM, scope-gated vault | P1 |
| Offline Queue + Sync | Encrypted drafts, eventual idempotent delivery, no fake ticket | P1 |
| Compact ML on Edge | Offline category suggestion if validated/exportable, safe template fallback | P1 |
| Parallel Agent Fan-out | Fast read branches + bounded queue workers + actual benchmarking | P1 |
| Conversation-to-Action Cards | Interactive draft, receipt, status, review and dispute in chat | P1 |
| Recurrence Intelligence | Aggregate root incidents over geography/time; supervisor validates root-cause hypotheses | P2 |
| Hotspot Heatmap | Privacy-safe coarse geographic map, suppress restricted/small groups | P2 |
| Before/After Evidence | Private photo descriptions labeled unverified; trusted completion/human proof required | P2 |
| Active Learning | Officer corrections -> authorized redacted labels -> offline retraining/review | P2 |
| Voice-first Accessibility | Localized read-aloud, transcript correction, haptic cues, push-to-talk | P2 |

### A9. Contracts, repo and demo

```
apps/desktop/            Electron main/preload/renderer + packaging
apps/mobile/             Expo Router + native build configuration
packages/contracts/      OpenAPI clients/events/sync types
packages/design/         tokens/locales/shared pure logic
services/api/app/        auth, piiguard, intake, policy, agents, tools,
                        retrieval, incidents, sla, sync, audit, events
services/api/alembic/
services/worker/         Celery tasks + queues + schedules
ml/                      training, eval, inference, artifact manifest
data/fixtures/            synthetic-only; real pack external/ignored
infra/                   Compose, Prometheus/Grafana/Langfuse profiles
docs/                    decisions, API, security, model cards, demo
tests/                   unit, integration, e2e, load, adversarial, sync
```
Suggested APIs: /api/v1/auth, /intake/sessions/{id}/messages|audio|draft|confirm, /grievances/{ref}, /grievances/{ref}/dispute|confirm-resolution, /sync/push,/sync/pull,/catalog, /events (resumable), /officer/queue|review, /supervisor/sla|incidents, /admin/imports, /health/live,/health/ready,/metrics. Use shared structured events containing sequence, user scope, timestamp, type, safe payload, run/trace ID. Never stream hidden reasoning.
Data tables: categories/versioned flags, departments, jurisdictions, contacts, secure identities, draft/session, grievance/state/version/deadline, historical_cases/embedding, incident/membership, policy decisions, agent runs, evidence retrievals, ML prediction versions, offline operation receipt, review tasks, resolution evidence, dispute, escalation, audit/status event, outbox/delivery. Transactional DB events and safe worker side effects.

Mandatory demo: 1 explicitly eligible routine case resolved by actual trusted mock operation (or labeled synthetic-only fixture if official pack not available/eligible); 1 sensitive case kept under human review; 1 duplicate or escalation scenario with individual updates. Strong add-ons demo: capture Marathi complaint offline -> show pending -> reconnect -> new real reference, privacy masking, parallel real node progress, officer correction, dispute/reopen, sanitized live trace link. Record 2–5 min; verify share link signed-out if hosting available. No fabricated benchmark, public trace, installable build or test results. Do not publish external assets/services without authorization.

---

# Part B — 10 sequential prompts for GPT Astra Medium

## Shared instructions — apply to EVERY prompt
You are the lead implementation engineer. Read this entire blueprint, repo instructions, code, docs, migrations, git status and previous phase handoff before changes. Execute the current phase with actual code, migrations, tests, UX and documentation; do not stop at a plan. Work incrementally in the existing repository, preserve working functionality/unrelated edits, use secure defaults, and do not hard-code judging scenarios. Fix relevant failures and perform regression tests. Do not silently stub mandatory functionality. If a dependency, platform or credentials block execution, document exact blocker and provide honest local fallback. Keep all provider keys outside repo; no raw PII in prompts/logs/traces. Official CSV pack absent -> validated mapping and labeled synthetic fixtures. Mandatory safety constraints in A5 apply everywhere including desktop, mobile, offline, direct APIs and workers. No real notifications or external publication. All AI actions are logged as AI_SYSTEM with required fields and actual outcome. No disclosure of hidden reasoning. All trace milestones reflect real execution.

At the end of every phase update docs/implementation-progress.md with exact files changed, commands, observed tests, limitations and next step. Run git diff checks. Do not invent pass counts, model scores, benchmarks or packages. Report what is actually implemented and tested.

## PROMPT 01 — Foundation, dual app monorepo, infrastructure and data import
Implement the initial working monorepo from A2/A9. Inspect existing repo and official pack; document decisions and dependencies. Scaffold apps/desktop (Electron main/preload/React renderer), apps/mobile (Expo Router), shared TypeScript contracts/locales/tokens, services/api, worker and ml directories. Set up package manager workspace, dependency lockfiles, Python env, lint, format, TypeScript, CI and .env.example. Build minimal matching chat screens with real health/backend status rather than mock demo chat. Create Docker Compose base for Postgres + pgvector, Redis, API and worker; optional PostGIS/monitoring profiles, health checks, migrations, startup Makefile/run commands. No exposed DB secrets; mobile emulator/device base URL configurable; development network exceptions explicit only.
Implement SQLAlchemy/Alembic foundational schemas in A9 with FKs, unique references, versioned policy flags, UTC timestamps, protected identity refs, revisions, separate audit and outbox, and offline operation unique keys. Data import: inspect actual grievance_category_master.csv, mock_grievance_history.csv, department_directory.csv when available. Canonical schema mapping with strict sensitive/identity-hiding boolean validation, required IDs, date/SLA units, department/jurisdiction matches, row errors, version/hash, idempotent import, atomic policy activation. No permissive assumptions. Add dev-only fixtures for routine, sensitive, identity-hiding, ambiguous/no-auto and multiple locations; label synthetic. Seed scoped citizen/officer/supervisor accounts; not production defaults. Create health/readiness and import report CLI.
Acceptance: API/DB/worker health, migrations clean, import rejects malformed policy, no duplicates on repeat; desktop runs and Expo development app boots in supported runtime with same API health. CI catches lint/type errors. Explicitly report platforms not tested; document official pack gap.

## PROMPT 02 — Secure domain core, PII guard and deterministic policy
Build role-based auth and identity security before any external model. Implement citizen ownership, scoped department/jurisdiction officer, restricted reviewer, supervisor and admin; rate/request limits, private JWT handling, versioned drafts, grievance states SUBMITTED/TRIAGED/ASSIGNED/HUMAN_REVIEW/IN_PROGRESS/RESOLVED/CLOSED/REOPENED with escalation separate, exact confirmation and idempotent insert, optimistic lock/transaction, append-only status/audit. Reject unauthorized transitions/direct tool calls; sensitive AI closure forbidden, no AI rejection/liability rule.
Implement local PIIGuard pipeline using regex, custom Indian/Indic recognizers and multilingual NER interface, confidence, placeholder mapping and secure vault via authenticated encryption with externally supplied keys. Redact before inference/retrieval/embeddings/traces/webhooks; preserve only needed coarse locality. Restrict unmask access, audit, secure retention and no raw sensitive logs. Attach tests with synthetic Marathi/Hindi/English/code-mixed names/phone/email/IDs and uncertain cases; document false positives/negatives. Build safe DTOs all roles. No plaintext offline fallback.
Implement PolicyEngine from exact master row/active version and directory jurisdiction, sensitivity hints, identity flags, eligibility/confidence, action type and verified outcome. Fail closed for unknown policy or mapping. Preserve applied policy version, recheck w/latest policy before mutations and worker completion. Return explicit reason codes + allowed actions. All AI audit actions AI_SYSTEM with model/confidence/timestamp, concise rationale and refs. Implement APIs draft/confirm, own refs, officer review, catalog. Add private attachment validation limits if available.
Acceptance: citizen A cannot read B; scoped reviewer only sees permitted data; PII fixture not leaked to provider, trace or notification; stale confirmation rejected, duplicate retry one ref; direct malicious sensitive closure/AI rejection rejected, unsupported resolution denied, identity-hiding restricted review.

## PROMPT 03 — Real ML training and inference services
Implement ml CLI and dataset validation using available pack; inspect actual headers, do not invent historical labels. Build redacted dataset version manifest and reproducible training workflow. Fit category classifier char n-gram TF-IDF baseline and multilingual E5 embedding + logistic regression/linear model; evaluate grouped/time held-out data, macro F1, per-class recall, calibrated precision/coverage when sample permits. Use category IDs from master, unknown -> abstain; fit post-hoc calibration if supported and report method. Train sensitivity model only with valid independently annotated labels, otherwise rule/NER guard. Build SLA logistic baseline and optional CatBoost with chronological split, features as-of, actual configured deadline labels, sparse/uncertain rule fallback, calibration/PR metrics when supported; no post-resolution leakage, handle censored open cases explicitly. Build duplicate pair feature/model pipeline only with valid pair labels, incident holdout, else semantic+geo+time heuristic. Add PII eval harness and optional correction dataset export.
Persist only trusted artifacts with hashes, data/model versions, metrics and model cards. Use registry (simple manifest or MLflow), safe controlled model loading, lazy warm-up and health, version-aware inference and bounded process resource config. Optional ONNX/quantized edge export for lightweight classifier if feasible; validate parity, size/runtime and license; mobile fallback templates if unsupported. Do not claim trained/evaluated real models if data insufficient; DEMO_ONLY fixture model can demonstrate end-to-end plumbing.
Acceptance: train/evaluate commands reproducible, saved model loaded in inference, real metric report only if data provided; leak tests verify train-only preprocess and chronological/group splits. Unseen categories/low confidence abstain, sparse SLA no fake probability, model failures route safe. Document actual CPU/RAM/runtime constraints.

## PROMPT 04 — Multilingual conversational intake, voice, rich chat protocol
Implement chat sessions and Pydantic structured outputs from A1/A3. Provider abstraction for configurable LLM and multilingual faster-whisper, bounded upload/duration/MIME, consent, transcript correction, secure temporary storage cleanup; actual provider errors -> text fallback or pending offline audio. Optional TTS with locale/read-aloud and consent. Local language + PII guard before external data; model only sees redacted context. Support Marathi/Hindi/English/code-mixed inputs and follow-up questions for category, location, description, urgency and affected population. Use trained category inference from Phase 3, confidence/uncertainty captured; user can correct draft, explicit confirm required. Never create ticket from chat/STT alone; clarification and version changes require preview, material sync change re-confirm. Keep source text separate from AI summary, no invented facts.
Implement typed streaming events for message delta, draft/card, node started/completed/failed, confirmation, receipt, status, error. Auth scope and monotonic sequence/reconnect, SSE or WebSocket + polling fallback, bounded buffers, cancel generation (not accidentally committed backend action). Chat can track own refs, query available policy, display status and ask dispute confirmation. No arbitrary tool execution. Minimal real desktop/mobile chat components: composer, history, microphone, editable transcript, localized draft/confirm cards; shared event client.
Acceptance: Marathi/Hindi/English and mixed complaints ask missing fields, editable transcript, stale confirm defense, one reference; unsupported mic leaves text option; PII redacted before provider, malicious prompt cannot bypass guard. Real events carry IDs, reconnect replay; distinguish pending vs committed. LLM/mock mode labeled, no pretend voice.

## PROMPT 05 — LangGraph agent supervisor, RAG and bounded parallelism
Build actual LangGraph checkpointed supervisor from A3, immutable typed state/reducers, persisted grievance ID/ref, run ID, trace ID, policy version, evidence IDs and per-branch results. Implement multilingual E5 history embedding with model-specific prefixes/normalization when applicable; redact historic text, pgvector top-k with category/access filters, score/minimum threshold, stable IDs, reindex command/version; no cross-restricted exposure and no evidence presented as completion. Evaluate held-out recall@k if labels available. Treat RAG text as untrusted.
After confirmation, classification, PII and policy scope gates, concurrently execute independent safe read nodes: retrieval, eligible duplicate candidate query, location/jurisdiction, impact/sentiment, preliminary SLA. Join with typed branch timeout/error outcomes; missing safety-critical branch -> review, never permissive default. Final policy gate after join. Read-only tasks can use bounded async APIs/concurrency, CPU/GPU inference queued/dedicated; do not let agents concurrently mutate same grievance. Save checkpoints, guard resume and recheck fresh policy. Add real progress events to chat and sanitized Langfuse spans on start/end/failure/retrieval/policy with evidence refs. Add typed tool interface for next phase; no arbitrary URL/SQL/shell. Unit/test mocked provider deterministic; use actual runs where credentials available.
Acceptance: observe graph branch overlap with actual timestamps, failed branch degrades safely, multiple languages retrieve expected scoped cases, no PII in exporter. Compare sequential vs parallel safe graph at equal test load and report measured results/limitations, do not invent speedup. Checkpoint replay no duplicate submit, injection ignored.

## PROMPT 06 — Autonomous tool execution, duplicate incidents, SLA worker & dispute
Implement typed tool registry A5 with narrow services, actor RBAC, schema validation, policy allowlist/version, locks/idempotency, action receipts, correlation IDs. Atomic DB status/assignment and transactional outbox. Set Celery queues and bounded workers for audio/indexing/inference/dispatch/SLA, avoid duplicate models in process pool, provider limits, retry jitter/caps/dead-letter, health/metrics, periodic scanner. Implement allowlisted mock webhook and inbox adapters only; acknowledgements not completion. Routine auto-resolution only after concretely performed mock operation and independent correlated completion receipt + explicit eligible category/valid policy. Human restricted queue otherwise. Never claim physical repair via past cases/LLM.
Implement duplicate grouping with actual ML classifier if validated else weighted heuristic from A7; hard service/location/time/privacy gates, canonical incident match, uncertain manual review, atomic membership with unique separate references, independent status and notification, no transitive unsafe merges. Priority severity/urgency/affected population, unknown review, not number of complaints. Implement SLA deadline/risk inference, fallback rule, actual breach separate, pre-breach idempotent alerts and supervisor scope. Recurrence aggregate on distinct incidents. Citizen own ref lookup, confirm-resolution and dispute reopens via authoritative transaction; preserve SLA history and new episode. Audit all actions, human action separate, emit actual safe chat receipts.
Acceptance: routine verified mock action resolves only if allowed; ACK/failure no resolution; sensitive always review; worker retries no duplicate delivery/mutation, concurrent requests one effective operation; duplicate reports both refs, false matches untouched; frozen clock pre-breach alert before deadline, no spam; dispute reopens exactly once, status visible in chat. Queue stress/benchmark and concurrency resource measurements if feasible.

## PROMPT 07 — Offline-first encrypted sync and resilient edge mode
Implement local storage adapters for Electron and Expo with supported encrypted SQLite/native secure key store, account scoping, logout key/cache handling and retention. If encryption unavailable disable durable protected content; no fake encryption. Cache minimal safe catalog and own status with version/last-sync; offline suggestion via tested small model or safe rule/template with label, optional actual native speech only if supported; encrypted audio capture for deferred transcription, cancel/consent, size cap; no PII to external offline tools. Minimal offline composer/clarification/edit flow; local draft ID, explicit pending-sync indicator, no server ref before commit.
Define sync contracts: stable operation UUID/idempotency, version, account scope, timestamps, local sequence, pending/syncing/sent/conflict/failed, attach hashes and resumable upload, server receipts. Implement /sync/push and pull/replay, auth, current policy/category validation, stale data/material change -> re-confirm, idempotent push in DB, no account cross-over. Retry/backoff and connectivity detection on startup/resume/foreground; best-effort background sync only supported platforms. Reconnect event stream and dedup events, conflict resolution UI, cache status timestamp. Queue own dispute intent offline, server reopens only when accepted. Secure key failures -> ephemeral mode and clear warning. Test actual airplane mode toggles if device available.
Acceptance: type/record/edit pending offline, close/reopen if encrypted, reconnect -> exactly one authoritative ticket and reference; repeated retries/partial upload no duplicate, changed policy safe review/re-confirm, offline status never presented live, logout blocks prior account outbox, inspect DB/logs for plaintext. Document Android/iOS/desktop support differences and actual tested runtime.

## PROMPT 08 — High-quality animated downloadable desktop application
Implement polished original Electron UI from A4. Desktop layout history rail, main conversation, optional live agent panel, role-gated officer/supervisor views, settings (locale, light/dark, reduced motion, privacy, connection). Build typographic hierarchy, gradient orb with state-driven motion, streaming messages, real activity pulses, collapsible evidence cards, draft/confirmed ref/timeline/receipt/dispute in chat, voice waveform/permission/cancel, attachment preview, reconnect/offline/sync indicators, keyboard shortcuts and command palette. Avoid fake data, copied interfaces, unnecessary complexity or misleading status. Responsive window widths, keyboard navigation, screen reader labels, high contrast, reduced motion, font fallback for Devanagari, virtualized long conversations.
Integrate real API/stream/offline adapters. Electron main security: context isolation, sandbox, no renderer Node integration, restrictive CSP, allowlisted navigation/external open, strict preload IPC, no arbitrary file paths, token/key stored securely; validate downloads and config. No secrets bundled. Installer via electron-builder: target Windows installer, Linux AppImage/deb where build runners support; macOS optional. CI packaging jobs with artifact names, unsigned dev build labels, signing prerequisites; test actual launch if environment supports. Add optional desktop notifications/tray only with user consent. Officer view compact, scoped policy review and evidence; supervisor SLA/incident overview, no sensitive leaks.
Acceptance: real complaint/history/review/tracking/dispute/agent activity and offline flow in desktop client, resize/accessibility test, Electron security checks, actual package built/tested where possible, document cross-platform/signing blockers rather than claiming all installers produced.

## PROMPT 09 — Mobile Expo app, kinetic UX and practical innovations
Implement polished Expo Router app across Android/iOS-compatible layouts, same design tokens/locale and contract. Main chat with safe-area and keyboard handling, drawer history, animated assistant orb, recording waveform/tap-to-record, bottom sheets for draft/location/evidence, haptics optional, streaming message transitions, collapsible agent status, cards for case reference, timeline, receipts and dispute. One-handed layout, accessible text sizes, screen reader labels, reduced motion, slow connection and offline states. Use real mobile audio/image/location permissions with consent, denial/cancel fallback; no background location/face recognition. Offline sync and encrypted cache from Phase 7; safe reconnect and clear local pending ID. Native integrations via appropriate Expo development build, not unsupported assumptions about Expo Go.
Add high-value innovations after mandatory workflows: privacy preview with masked entity categories (without leaking values), evidence-linked action receipts, privacy-safe coarse GIS hotspot map scoped officers if supported, supervisor recurrence and alert explanations, correction feedback export to authorized redacted training dataset. Optional before/after photo descriptions explicitly unverified; no auto physical completion. Voice read-aloud if tested. Build Android APK via suitable local/CI/EAS development or preview route; iOS requires signing/build credentials; do not publish or incur external costs without permission. Use device/emulator/Expo development testing where available, test performance on low-memory assumptions with measurements.
Acceptance: real mobile chat, Marathi/Hindi/English, mic denial fallback, camera/location consent, offline reconnect once, same ref/history across devices scoped correctly, reduced motion and small screen test; actual APK if environment supports, document iOS/credentials/device gaps. No synthetic fake activity. Innovations do not compromise PII or policy.

## PROMPT 10 — Integration, performance, security, installable builds and judging
Perform full codebase audit, implement fixes rather than just checklist. Fresh Compose boot, migrations, pack import, model train/eval with actual data or explicit fixture-only, API/worker/device build/test, desktop packaging and Expo build validation where supported. Run unit/integration/e2e/adversarial tests: all languages, missing fields, transcript edit, confirmation idempotency, PII before provider/logs, ownership, sensitive flags, injection, duplicate positives/negatives, verified completion vs ACK, outbox failure/replay, SLA pre-breach, dispute reopen, offline account switch/partial sync/version conflict and event replay. Fail-closed policy, secure IPC, encrypted storage, attachment limits, token expiry/CORS/rate limits, dependency scan, no real placeholder contacts. Use unheard/unseen test scenarios not training rows. Evaluate ML legitimately (macro-F1, recall@k, duplicate precision/recall and SLA lead time/calibration as data support); no fabricated claims.
Benchmark sequential vs concurrent graph, worker throughput under load, p50/p95, time to first status/message, queue depth, CPU/GPU/RAM, cold/warm latency; tune concurrency and backpressure. Monitor spans/tasks, correlation and sanitized traces (Langfuse); Prometheus/Grafana metrics with no PII labels. Create sanitized demo trace share link if authorized/hosting available and verify signed-out access, otherwise exact setup gap. Never expose hidden reasoning or raw text.
Deliver README, architecture diagram, OpenAPI, setup commands, import and ML model cards, security and offline protocol, platform packaging runbook, docs/test-results.md, docs/demo.md, .env.example, installable artifacts where actually built, no false claims. Demo 2–5 minutes: beautiful chat + Marathi voice; routine case trusted mock completion; sensitive case restricted queue; duplicate refs or SLA pre-breach; offline pending then sync canonical ref; inspect real agent parallel stages, masked data, dispute/reopen and sanitized trace. Score against official requirements: understanding 20%, technical 20%, innovation 15%, feasibility 15%, safety 10%, inclusion 10%, observability 10%. Ensure all six compulsory agentic capabilities and public trace requirement addressed. Distinguish implemented, mock, optional and blocked work. Do not publish repo or external releases without authorization.

---

## Part C — How to use this single file
1. Put this Markdown file in repository root or docs/ and select GPT Astra Medium.
2. Ask the coding agent: “Read this entire file; apply shared instructions and execute PROMPT 01 only. Make actual code, test, fix and document.”
3. Review diff and commit each verified phase before telling it to execute the next prompt. Keep this file as context across sessions. Do not run all ten phases blindly in one request.
4. Run phases sequentially; within phases use safe concurrent worker execution and independent feature tasks if supported. Prioritize core + PII + offline sync + installable builds; ship optional innovations when core passes.
5. The actual official CSVs/guide, runtime LLM credentials, hosting, Android/iOS signing and device test environments are not supplied in the brief. Obtain them when available, use honest local/synthetic fallback meanwhile. The architecture and thresholds are proposals, not official rules or measured performance.
