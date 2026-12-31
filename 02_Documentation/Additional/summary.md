# CivicResolve | From a local complaint to accountable closure

**Nanded district · HackFusion 4.0 · Implementation snapshot, 29 December 2026**

CivicResolve lets a resident ask about a local issue, report it in English, Marathi or Hindi, follow the work and challenge an unsatisfactory resolution. Officers can see which reports may describe the same incident, why a case was routed to them and what evidence is still needed.

**The strongest feature to demonstrate is the separation of responsibilities.** Software suggests a match, staff approve links between filed complaints, neighbours can flag a questionable repair, and the original reporter decides whether to accept closure. The system keeps a record of those decisions.

The bundled Nanded demonstration covers **16 talukas, 15 example categories, seven department codes and six seeded public advisories**. It uses synthetic data. The workflows run in software. Department dispatch, work orders and municipal acknowledgements are simulated. The optional Telegram service can send real bot messages.

## 1. Seven implemented USPs

These are differentiators worth demonstrating together. The project has no evidence of market exclusivity or measured superiority over other grievance systems.

| Feature | How it works | What to show a judge |
|---|---|---|
| **Automatic deadline escalation** | Missed deadlines move through supervisor, department and district queues. A reason and revised ETA are required for overdue work. | Show that an expired plan or missing 72-hour review blocks completion. |
| **Community repair checks and recognition** | Any signed-in citizen can flag a public repair. Screening and supervisor verification precede a ten-point award. | Show a verified report reopening a closed case, then the opt-in taluka ranking and local acknowledgment. |
| **TrustLoop** | An officer supplies completion evidence. The reporter reviews it, accepts closure or disputes the result. Missing proof also triggers reopening. | Select **Still active**. Show the same reference, a new deadline and the review alert. |
| **Civic Pulse** | The system proposes links using area, service, timing and description similarity. Staff review the candidate and approve a link between filed complaints. | Show both references before and after approval. A possible shared cause remains a hypothesis. |
| **Decision Passport** | Authorized staff can inspect the actor role, time, trace, rules or model, confidence where applicable, evidence, policy reason, receipt, outcome and override. | Compare a routine action with a protected case held for review. Point to the rule that changed the outcome. |
| **Tamper-evident case audit** | Each audit entry carries the previous entry’s digest. Submission links intake history to case history. A verifier checks the chains against separately signed checkpoints. | Verify a saved checkpoint and show how the tests detect changed or missing records. |
| **Civic Proof Circle** | Eligible supporters who joined before completion can privately flag whether an issue appears fixed or still active. An active signal requests staff review. | Submit a supporter signal and show that the reporter still controls closure. |

## 2. One water complaint, end to end

Imagine a resident in Nanded asks **“नांदेडमध्ये पाणी येत नाही”**. Two neighbours have the same problem. Here is how their paths can differ.

### A. Check the area or start a report

1. The resident checks Regional News or selects Nanded on the map. Chat and map read the same published advisory data. The card shows available updates, verification and an estimate when supplied.
2. **Report in this area** carries the selected taluka into the draft. A resident can also start directly in chat, record speech or attach an image.
3. The assistant masks recognized personal details, suggests a category from the active catalogue and asks about missing or ambiguous information. The resident can correct the description, location, category, urgency and number affected.
4. The resident reviews and confirms a specific draft version. Only a successful server submission produces a **CR reference**. Recording audio, uploading evidence or saving a draft does not file a case.

### B. Join an incident or keep a separate grievance

| Resident’s choice | Result |
|---|---|
| The first resident files a complaint. | They own the reference, private evidence, thread and closure decision. |
| A neighbour sees a likely open match and chooses **Join this complaint**. | They follow public progress on the existing reference. They gain no access to private messages, evidence or contact information. |
| Another neighbour files a separate report. | They receive their own reference. Civic Pulse can suggest a link to the first incident. An authorized officer rechecks and approves the link. Both reports survive. |

Matching considers recent eligible reports within 48 hours for the same area and service. A common topic alone is insufficient. Personal receipt requests remain independent. Additional supporters can raise queue priority by 0.05 each, up to a 0.30 boost and an overall cap of 1. Public participant counts appear from three participants.

### C. Decide who should act

The server checks the active policy pack, category, jurisdiction, sensitivity and version. On eligible cases, the workflow runs five checks.

| Check | Decision support |
|---|---|
| Historical retrieval | Finds relevant past examples and can return no evidence for an unrelated query. Historical examples stay separate from live incident candidates. |
| Duplicate detection | Shows a possible incident anchor, related reference, timestamps, area, service, text similarity and weighted match score. |
| Jurisdiction | Maps the category and area to the responsible department. |
| Impact | Combines category severity, reported urgency and affected population with weights of 50%, 30% and 20%. |
| Service deadline | Checks deadline pressure and whether the case is overdue. |

A policy gate controls the next action. Language models can assist with wording or summaries. They have no authority to bypass the gate.

- **Routine digital task** — An eligible simulated action generates a work order, acknowledgement and verifiable mock receipt. Repeating the same operation reuses its result.
- **Field service** — An officer receives an assigned case, starts work, can provide an ETA and submits completion evidence.
- **Possible duplicate** — Staff review the proposed relationship before linking filed cases.
- **Protected case** — A scoped reviewer handles the case. The protected path bypasses external synthesis, blocks public sharing and callbacks, and prevents automatic closure.

### D. Communicate, escalate and verify

The officer can search the queue by reference, area, service or description. The **service deadline** comes from policy. The **ETA** is a staff estimate. Changing the estimate does not reset the policy deadline.

Citizens and authorized staff exchange masked messages. For an eligible case, a callback requires explicit consent. The encrypted contact expires after seven days, authorized reveals are audited and the citizen can revoke access immediately. Message cooldowns and quotas limit abuse. An overdue case or 24 hours without a qualifying response can make escalation available, subject to rate limits.

| What happens | Case outcome |
|---|---|
| Officer uploads an invalid image or an exact repeat of the original or prior completion photo | The proof check fails. The work remains unfinished. |
| Officer submits acceptable completion evidence, or an eligible digital action produces a verified simulated receipt | **RESOLVED** means awaiting the original reporter’s decision. A photo supports review and cannot establish that a repair happened. |
| Eligible supporter reports **Still active** | Proof Circle flags the episode for staff review without changing case status. |
| Original reporter accepts with required proof present | **CLOSED** records acceptance. |
| Original reporter disputes, or required proof is missing | **REOPENED** keeps the same reference, starts a new episode, resets the deadline and alerts the appropriate supervisor or protected reviewer. |

Proof Circle allows one signal per eligible account and case, up to five per account per day and three per case in ten minutes. Only scoped staff see aggregate counts from three responses. Public timelines omit signals and reviewer identities. These controls limit bursts. They cannot prove that accounts represent independent residents.

### E. If the service deadline passes

The worker warns the officer four hours before the deadline. At expiry it alerts the reporter and supervisor. The department head receives the case at 24 hours overdue and district administration at 48 hours. At 72 hours the district must review the revised plan before completion. Protected cases stay with their scoped reviewer. These are internal queues, separate from the citizen’s manual escalation option.

Staff must provide a reason and a future ETA for the current overdue level. A later level or an expired ETA requires an updated plan. The deadline never moves to hide a breach. The audit records the escalation, plan and review. The reporter retains the right to dispute the repair.

### F. If a repair fails after closure

A neighbour who never joined the case can open **Check completed work**, choose the taluka and submit a fresh photo and observation. A local rules check filters low-quality or repeated submissions. The supervisor reviews the evidence and must attest to a site check. Confirmation reopens the same reference and awards ten points once per repair episode. Rejection earns nothing. Competing pending reports are retired when the case reopens.

Citizens can opt into a pseudonymous locality ranking. The top five qualify by default, configurable up to ten. A local leader or district administrator records recognition inside CivicResolve. A program name can be configured with authorization. No government award, payment or real-world inspection is guaranteed. [Workflow and demo accounts](../README.md#check-completed-work-and-recognize-local-contributors).

## 3. How the channels connect

The clients share the same backend case record. A resident can file on a phone, follow the case on a laptop and receive an eligible Telegram alert after linking the same account.

| Channel | Implemented experience | Important boundary |
|---|---|---|
| Website and browser app | The site serves the web client at `/app/`, public tracking, available downloads and a contact form. | Unsynced browser drafts live in memory. Keep the tab open until synchronization completes. |
| Electron desktop | Citizen chat, officer queue, map, case review, live notifications and OS-protected local storage where available. | Desktop and web use authenticated server-sent events with three-second polling as fallback. |
| Native mobile | Chat, voice, camera and evidence workflows, map, case tracking, officer tools, unread banner and native sharing. Submitted chats have collapsible conversation history. | Foreground updates poll every three seconds. Durable offline storage requires the native SQLCipher build and secure keys. |
| Telegram | Pair privately with a five-minute, single-use command. Send text, review a draft, use `/confirm`, check `/status CR-…` or disconnect with `/stop`. | Requires a running bot worker. Telegram receives text before local masking. Alerts omit private reply text. Use fictional, non-sensitive details. |
| Public link and QR | Copy or share a URL such as `/app/?lang=mr&ref=CR-…`. A neighbour can open the public milestones without signing in. | The URL carries the language and reference. Private images and messages stay out. Hidden and restricted cases cannot be shared. A second device needs a reachable site address. |

**Notifications.** A bell counts unread updates from other conversations. Desktop and browser show a toast and history dots. Mobile shows a dismissible banner. Selecting the update opens its conversation. Telegram can additionally deliver eligible status, reply, escalation, estimate and deadline alerts.

**Offline recovery.** After an online login, a citizen can draft offline and queue a confirmed intent. Reconnection retries the same operation and version. A stale policy or mismatched version prompts review. A pending local operation is never presented as a filed complaint. Attachments require connectivity. Signing out clears local pending work.

## 4. District intelligence and accessible intake

- **Area map and advisories.** Bundled district outlines and historical satellite imagery work without live tile requests. Pins identify town centres. Private complaint coordinates stay off the map. Officers publish scoped updates and can separately verify an advisory. Fresh news requires synchronization.
- **Breach radar.** The system distinguishes approaching deadlines within four hours from overdue work and excludes resolved and closed cases. Public area and service results require at least three eligible cases. Grey indicates insufficient data. The ranking uses overdue share, approaching deadlines, growth and volume. It is rule-based. A staff member reviews any suggested advisory before publication.
- **Language and voice.** English, Marathi and Hindi prompts, editable suggestions and read-aloud replies support different ways to participate. Speech recognition needs a configured local model or remote provider. Consented OCR extracts Latin-script text from images. A photo without text still needs a description.
- **Configurable service catalogue.** Imported category and jurisdiction mappings drive routing, deadlines and sensitivity rules. The optional local E5 classifier requires matching artifacts. Core demonstration flows can run without paid AI credentials.

## 5. What runs behind the scenes

| Layer | Responsibility |
|---|---|
| React, Electron, Expo and shared TypeScript packages | Reuse API contracts, event handling, translations and case presentation across clients. |
| FastAPI and PostgreSQL | Enforce authentication, account scope, version checks, consent and policy. Store authoritative cases, events, receipts and audit records. Optional pgvector supports semantic matching. |
| LangGraph, Redis and Celery | Coordinate decision checks, queue work through a transactional outbox, retry failed jobs, recover expired worker leases and scan deadlines. |
| Audit ledger and monitoring | Link records with SHA-256, guard audit rows against ordinary edits, verify history and export signed checkpoints. Synthetic Langfuse traces show decision paths without exposing private model reasoning. |

**Operational limits.** Separate checkpoint storage, signing keys and a persistent signing schedule require operator setup. The audit is tamper-evident. A privileged operator controlling both data and signing keys remains a risk. Pattern-based masking can miss unusual personal details. Development accounts do not establish verified resident identity.

## 6. A three-minute demonstration

| Time | Show | What the audience should notice |
|---|---|---|
| 0:00–0:35 | Ask about Nanded in Marathi, open the map and review an editable draft. | The resident can check existing information before reporting. |
| 0:35–1:05 | Open a routine digital case, show its simulated receipt, then compare a protected case in human review. | The policy branch changes what automation can do. |
| 1:05–1:40 | Open two prepared water reports and approve the suggested incident link. | The officer sees the match evidence and both references remain available. |
| 1:40–2:25 | Open a prepared completion photo, flag it from an eligible supporter account, then dispute it as the reporter. | Community feedback requests review. The reporter reopens the original case. |
| 2:25–3:00 | Show the Decision Passport, trace and public QR timeline side by side. | Staff can inspect the decision while neighbours see only permitted milestones. |

This is a suggested walkthrough using prepared cases. The [recorded synthetic run](monitoring.md) separately documents a routine receipt, protected review and approved incident link across four traces.

## 7. Evidence and remaining boundaries

| Verify | Repository evidence |
|---|---|
| Routing, scoring and simulated execution | [Decision graph](../../01_Source_Code/Backend/services/api/app/graph.py) · [Actions and reopening](../../01_Source_Code/Backend/services/api/app/actions.py) · [API tests](../../01_Source_Code/Backend/tests/test_api.py) |
| Participation, proof and audit | [Participation service](../../01_Source_Code/Backend/services/api/app/participation.py) · [Ledger](../../01_Source_Code/Backend/services/api/app/ledger.py) · [Signature tests](../../01_Source_Code/Backend/tests/test_signature.py) · [Participation tests](../../01_Source_Code/Backend/tests/test_participation.py) |
| Privacy, communication and offline recovery | [Security](security.md) · [Thread tests](../../01_Source_Code/Backend/tests/test_thread.py) · [Offline guide](offline.md) · [Telegram guide](telegram.md) |
| Client and deployment evidence | [Share and notification walkthrough](../../01_Source_Code/Frontend/scripts/share-e2e.mjs) · [Mobile conversation tests](../../01_Source_Code/Frontend/scripts/mobile-conversation.test.mjs) · [Recorded verification](test-results.md) · [Setup](../README.md) |

**Checks run for this snapshot.** All 130 backend tests passed using temporary SQLite storage with external providers disabled. All three mobile conversation tests passed. Separate PostgreSQL, Celery, Redis and browser checks passed for escalation. Community checks also passed on PostgreSQL and in Chromium. No live Telegram delivery or physical phones were tested for this change.

**Keep claims precise.** The project demonstrates working software on synthetic cases. It does not establish real repair rates, response-time improvements, predictive accuracy or government adoption. Real municipal dispatch, SMS, WhatsApp, verified-resident voting, a neglected-area detector and predictive SLA forecasting are outside the implemented demonstration. Physical-device coverage, human screen-reader testing and production operational controls still require validation.
