<img src="01_Source_Code/Frontend/packages/design/civicresolve.svg" width="76" alt="CivicResolve chat and checkmark logo">

# CivicResolve · Nanded

[![Checks](https://github.com/jwrhw7tueydwtt7575g/CivicResolve/actions/workflows/check.yml/badge.svg)](https://github.com/jwrhw7tueydwtt7575g/CivicResolve/actions/workflows/check.yml)
![Languages](https://img.shields.io/badge/languages-MR%20%C2%B7%20HI%20%C2%B7%20EN-08766b)
![Geography](https://img.shields.io/badge/offline_map-16_talukas-185567)
![Demo](https://img.shields.io/badge/data-synthetic-a95423)
[![Public Langfuse traces](https://img.shields.io/badge/Langfuse-4_public_traces-08766b)](https://civicresolve-hackfusion.paddedbarracuda128.chatgpt.site/archive.html)

**Report a civic issue, follow its progress and see verified updates for your area.** CivicResolve is a multilingual grievance assistant built for HackFusion 4.0. A citizen can ask about water supply in Bhokar, read an officer's update on the map, then start a report with the town already selected.

**This is a demonstration using synthetic cases.** It has no connection to a municipal dispatch service. Notifications and work orders are simulated. Use fictional details, photos and audio.

**[Open the traceability archive](https://civicresolve-hackfusion.paddedbarracuda128.chatgpt.site/archive.html)** · [Live monitoring](https://civicresolve-hackfusion.paddedbarracuda128.chatgpt.site/) · [Watch the 2m 26s demo](https://civicresolve-hackfusion.paddedbarracuda128.chatgpt.site/demo.mp4) · [Verify the run](02_Documentation/Additional/monitoring.md)

[Run the demo](#run-the-demo) · [Setup guide](06_Setup_Instructions/Installation_Guide.md) · [Architecture](02_Documentation/Additional/architecture.md) · [Walkthrough](#walkthrough) · [Privacy](#privacy-and-case-controls) · [Benchmarks](#benchmarks) · [Engineering](#engineering-guide) · [Testing](#testing-and-packaging)

## Where to run commands

All paths below are inside `01_Source_Code/`.

| Command | Run from |
|---|---|
| `make ...`, `uv ...`, `python -m ...` | `Backend/` |
| `npm ...`, `node scripts/*.mjs` | `Frontend/` |
| `docker compose --project-directory . -f ../Other_Files/compose.yaml ...` | `Backend/` |

## System architecture

[![CivicResolve — Nanded System Architecture showing Clients, API & Safety Boundary, AI Layer, Policy & Fieldwork Engine, Data & Async Workers, and Alerts & Observability](02_Documentation/Architecture_Diagram.png)](02_Documentation/Architecture_Diagram.png)

See the [installation & setup guide](06_Setup_Instructions/Installation_Guide.md) and [architecture notes](02_Documentation/Additional/architecture.md) for prerequisites, environment flags, Policy Lab (`:4180`), and troubleshooting.

## Demo screenshots

[![Citizen home with four actions and a composer for text, photos and voice](03_Demo/Screenshots/citizen-chat.png)](03_Demo/Screenshots/citizen-chat.png)

Start with **Report a problem** or ask about local news in English, Marathi or Hindi. Staff can then review the queue, check deadlines and inspect the rules that apply to a case. Select any screenshot to open it at full size.

| Admin operations | Grievance insights |
| --- | --- |
| [![Admin operations with department filters, staff coverage and the case queue](03_Demo/Screenshots/admin-dashboard.png)](03_Demo/Screenshots/admin-dashboard.png) | [![SLA health, map coverage and a breakdown of reports by issue](03_Demo/Screenshots/grievance-insights.png)](03_Demo/Screenshots/grievance-insights.png) |
| **Policy and fieldwork** | **Langfuse trace** |
| [![Policy and fieldwork panel with V4 selected, policy snapshots and simulated clock controls](03_Demo/Screenshots/policy-fieldwork.png)](03_Demo/Screenshots/policy-fieldwork.png) | [![Langfuse trace tree and MOCK_ONLY policy decision for a synthetic receipt](03_Demo/Screenshots/langfuse-trace.png)](03_Demo/Screenshots/langfuse-trace.png) |

[Follow the five screens](02_Documentation/Additional/demo.md#screenshot-walkthrough) · [Try the policy lab](02_Documentation/Additional/hackfusion.md)

### Verify a case in Langfuse

Open the [four archived cases](https://civicresolve-hackfusion.paddedbarracuda128.chatgpt.site/archive.html) and select **View trace** on the routine receipt. Expand `civicresolve-triage` to inspect the checks behind `MOCK_ONLY`. Then compare the protected report, which skips retrieval, and the two water reports, which show how staff handle a possible duplicate. The [verification guide](02_Documentation/Additional/monitoring.md#archived-case-traces) links each trace to its recorded outcome.

## Website and browser app

After setup, start the API using the demo instructions below. In another terminal run `npm run site`. Open [the local website](http://127.0.0.1:4173/) or [the browser app](http://127.0.0.1:4173/app/). English, Marathi and Hindi are available from the header. The web client uses the same API as Electron. Its unsynchronized state lives in memory, so keep the tab open until syncing finishes.

The site serves available local Android and Linux packages and builds a SHA-256 manifest at startup. The contact form writes to a private inbox. Run `npm run site:inbox` on the server to read it. See the [website guide](02_Documentation/Additional/website.md) for build, support and deployment details.

### Notifications and public tracking

While viewing another chat, use the bell to jump to the newest unread reply, escalation, resolution or reopening. Desktop and web receive live events and fall back to three-second polling. Mobile polls every three seconds while the app is active.

Open a public case and choose **Share tracking link**. Desktop copies the link and mobile opens the system share sheet. The QR code opens the same public timeline without signing in. Restricted and hidden cases have no share action.

The browser uses its current origin. Electron and mobile default to `http://127.0.0.1:4173/app/`, which only works on the device running the site. For another device, set `VITE_PUBLIC_SITE_URL` and `EXPO_PUBLIC_SITE_URL` to a reachable, trusted site origin before building. See [website configuration](02_Documentation/Additional/website.md).

### Telegram chat and alerts

With the [Telegram service](02_Documentation/Additional/telegram.md) running, open [@civic_resolve_nanded_bot](https://t.me/civic_resolve_nanded_bot). Use `/demo` for an isolated trial or **Connect Telegram** in the citizen sidebar or mobile preferences to link your account. Send only fictional text. Review the draft, use `/confirm` to submit and `/stop` to disconnect. The optional Telegram service sends real bot messages. Department actions remain simulated.

## Run the demo

Use Node.js 24, npm, Python 3.12, uv, Make, Docker Compose v2 and a graphical desktop with a working Chromium sandbox. A fresh clone includes a small Nanded demo with 16 talukas, 15 example categories, seven department codes and six public advisories. It needs neither the challenge CSVs nor external provider credentials.

~~~sh
git clone https://github.com/jwrhw7tueydwtt7575g/CivicResolve.git
cd CivicResolve
make setup
make demo
npm run desktop
~~~

1. Open the ignored local `.env` file and find `DEMO_PASSWORD`. Setup generates a random password on first use. Keep the file private.
2. Sign in as `citizen`. Choose **Regional News** to ask about the featured area, then click **Open on map**. You can also press **Ctrl+M**.
3. Select **Nanded** for water maintenance, **Bhokar** for a delayed repair or **Loha** for a completed streetlight job. Seeded estimates run from the time of first import.
4. For a conversation with an officer, submit a water complaint in Nanded using category `C004`. Sign out and sign back in as `water` to reply. The development accounts share the generated password.

The API binds to `127.0.0.1:8741`. Check [readiness](http://127.0.0.1:8741/health/ready) and the [development API explorer](http://127.0.0.1:8741/docs). Swagger, ReDoc and the live schema are disabled outside development. A [static OpenAPI snapshot](02_Documentation/Additional/openapi.json) includes both staff sign-in steps.

~~~sh
docker compose --project-directory . -f ../Other_Files/compose.yaml -f ../Other_Files/compose.demo.yaml ps
docker compose --project-directory . -f ../Other_Files/compose.yaml -f ../Other_Files/compose.demo.yaml logs --tail=60 api worker
docker compose --project-directory . -f ../Other_Files/compose.yaml -f ../Other_Files/compose.demo.yaml stop
~~~

Only run one stack on the default port at a time. `make demo` uses its own Compose project, `civicresolve-demo`. The smaller `make up` and `make local` fixtures use Central and North for development tests. The full challenge workflow is described [below](#full-challenge-pack).

### Optional staff verification demo

The default `MFA_ENABLED=0` preserves one-step sign-in for every client. To try the simulated second step in an isolated policy lab with the local datasets, build the desktop app and start a separate instance.

~~~sh
VITE_MFA_DEMO_PORT=4186 npm run build -w desktop
MFA_ENABLED=1 MFA_DEMO_CODE=123456 LAB_WEB_PORT=4186 LAB_API_PORT=8756 uv run python -m scripts.policy_lab
~~~

Choose **Try staff MFA** on the local sign-in page or sidebar. The optional build flag displays this shortcut only on loopback hosts. You can also open [the demo login](http://127.0.0.1:4186/app/), sign in as `admin` using the generated password in `.cache/policy-login-4186`, and enter the configured six digits. This fixed code simulates verification for a demo. No SMS or email is sent. Keep this disabled for production and for scripts that expect a token from the password step.

For Compose, set `MFA_ENABLED=1` and `MFA_DEMO_CODE` in the ignored local `.env` and recreate the API using your usual Compose files. Staff verification requires `MODE=development` and exactly six ASCII digits. Invalid configuration blocks staff access. All non-citizen accounts must sign in again when enabled. Citizen login and signup stay unchanged.

With the flag enabled, a successful staff password check at `POST /api/v1/auth` returns `{mfa_required: true, challenge}`. Send `{challenge, code}` to `POST /api/v1/auth/mfa` to obtain the usual session. The code is a string so leading zeros work. Only the latest challenge per account is valid. It expires after five minutes, five incorrect codes, or one successful redemption. Both steps share the login rate limit.

### Demo accounts

| Account | What to try |
|---|---|
| `citizen`, `second` | Create separate reports, review drafts, add evidence, vote and follow case threads |
| `admin` | District-wide operations workspace across every public department/area, staff workload directory, filters and shared officer map/queue |
| `water` | Review Nanded water cases, respond, request consent for a callback and update the local ETA |
| `water_head` | Review limited water escalation records from 24 hours overdue |
| `district` | Review ordinary cases from 48 hours overdue and approve delay plans at 72 hours |
| `lead` | Supervise water supply cases in Nanded |
| `roads`, `lights`, `sanitation`, `transport` | Manage advisories for the corresponding department |
| `safety` | Review protected Nanded cases through an anonymous masked thread |
| `routing` | Inspect the routing queue within its assigned scope |

### Admin routing review

Sign in as `admin`. Select **Show all departments** or tap a department card, then choose an area. Select **Officer** or **Supervisor** to see the team. Tap a staff card to inspect its shared department and area queue. Counts describe that queue, not personal assignments. Staff outside the active public directory remain visible without a queue link.

Open an active case and choose **Review routing**. A keyword match can suggest a different department. Check the description, destination, category and available local staff before choosing **Confirm transfer**. The server validates the category against the current area and policy pack. A department with no local staff requires admin follow-up. Transferring starts a new review episode, keeps the deadline, rechecks overdue alerts and records the previous and new routes in the passport. Changing departments ends access to the prior callback consent. Protected cases stay with their scoped reviewers.

To exercise the transfer with disposable demo data, run `npm run build -w desktop` and `node scripts/admin-routing-e2e.mjs`.

## Walkthrough

![Sign-in screen with the circular assistant and English, Hindi and Marathi language controls](03_Demo/Screenshots/welcome.jpg)

### Chat in English, Marathi or Hindi

Switch languages at any point. Try “नांदेडमध्ये पाणी येत नाही”, tap a suggested answer, then ask “नीति” for service deadlines or “similar” for nearby reports. Send your CR reference for status, or add “proof” to see how to review closure photos. “SLA radar” shows the highest ranked area visible to your account.

Use the speaker on a reply to hear it, or enable **Auto-speak replies** in the header. Install a matching local voice for English (India), Marathi or Hindi. Configure the mobile speech engine for offline playback if privacy requires it.

Offline, suggested answers update the local draft. Review and confirm it to queue submission. The server returns a receipt when the queued submission succeeds. Set `CHAT_LLM_PHRASING=off` to keep the default wording. With a configured provider, `auto` and `on` allow selection of a reviewed alternative for eligible prompts.

### From a photo or recording to a reviewed report

Choose **Create citizen account** on desktop or mobile. Pick a 3–48 character username starting with a lowercase letter and a password of at least 12 characters. Registration always creates a citizen. The server stores an Argon2 hash and issues a one-hour session. This demo has no identity verification, password recovery or self-service staff registration.

1. Start a conversation or choose **Report a problem** on a taluka. Record speech such as “नांदेडमध्ये पाणी येत नाही” or “भोकर में पानी नहीं आ रहा है”. For an image, choose **Smart report** and consent to OCR. You can attach a photo privately without sending it for text extraction.
2. The client passes masked text to the draft service. The active catalogue, local language patterns and optional local classifier suggest a service. A named or previously selected area supplies the location. Multiple areas need a decision. Voice and photo drafts default to one affected person. The service estimates urgency when the citizen leaves it unspecified.
3. Check the description, category, area, urgency and number affected. Search for another category if necessary. Confirm to submit. A recording or upload alone never files a complaint.

OCR reads text, so an unlabelled photo of a pothole still needs a description. This release supports Latin-script photo text through OCR.space and multilingual speech through configured STT. The optional E5 classifier needs artifacts for the active policy pack. Smart drafts bypass external text generation and treat transcription as input rather than chat commands.

### Join a nearby incident

Try submitting a Nanded water report. With another citizen account, describe the same issue. **Join this complaint** subscribes the second account to public progress. The officer sees one incident and an updated priority. Joining keeps the original owner's evidence, contact details, messages and closure rights private. A separate problem can still be filed independently.

![Matching draft with a choice to join the existing Nanded incident](03_Demo/Screenshots/join.jpg)

The server considers up to 30 recent open candidates in the same policy pack, taluka and service within 48 hours. It compares masked descriptions, using a lexical threshold of 0.72 and optional local E5 with pgvector cosine similarity of at least 0.92. The candidate score is explicitly geo + semantic + temporal: 0.65 description similarity, 0.20 for the same taluka and service, and 0.15 recency weight inside the 48-hour window, with a 0.80 gate. The server rechecks eligibility on join. Each additional account contributes 0.05 to queue priority up to a 0.30 boost, capped at 1. The displayed crowd count includes the reporter and appears from three participants. Map incident totals count open cases separately. Accounts are not verified unique residents.

### Track work and verify closure

Use **Track a public case** on the sign-in screen or in history. Enter a full case reference. The timeline shows each public milestone with the time, department and role. Expand **Audit reference** for the individual record IDs. Restricted cases have no public timeline. In-app events update the owner and followers. No SMS, email or WhatsApp is sent.

![Officer milestones, work order and service targets in the case tracker](03_Demo/Screenshots/timeline.jpg)

### Check completed work and recognize local contributors

1. Choose **Check completed work** in the web or desktop sidebar, or in mobile **History**. Choose a taluka and a repair. Any signed-in citizen can check eligible repairs, including closed work. A public reference also opens the matching timeline.
2. Choose **Incomplete repair** or **Problem persists**. Describe what you observed and attach a clear new JPEG or PNG up to 5 MB. Consent to private review. Use fictional details without faces or private addresses.
3. For Nanded water cases, sign in as `lead` and open **Verify repair reports**. Review evidence and attest to the field check. A confirmed defect reopens the case and earns ten points once per repair episode. Rejection earns zero.
4. Return as the participant to see **My reports**. Choose **Join local ranking** to participate under a code. Linked Telegram accounts can use `/points`.
5. Use `nanded_leader` for Nanded, `central_leader` for the Central fixture or `district` across talukas to record recognition. The participant sees the acknowledgment in the same panel.

The top five enrolled accounts per taluka qualify by default. Set `CIVIC_RECOGNITION_LIMIT` to 5–10 on the API to change this. Leave `CIVIC_RECOGNITION_PROGRAM` blank unless an authorized partner supplies a program label. Recognition is internal to the demonstration. No external official or government scheme is contacted.

Run `uv run pytest -q tests/test_community.py` for API checks. Run `npm run build -w desktop` followed by `node scripts/community-e2e.mjs` for a Chromium walkthrough on a disposable database.

### Review the officer queue

Search by reference, area, service or description. The **All** view puts open work first, then cases awaiting confirmation and closed cases. Each group preserves priority order. The counts change as you search. Expand **Publish advisory · Update ETA** when you need to update the regional feed.

![Officer queue with searchable cases, status counts and service deadlines](03_Demo/Screenshots/queue.jpg)

- Start review and optionally share an estimated completion time once per episode. The service deadline remains distinct from the officer's ETA.
- Submit a new JPEG or PNG after photo. The API re-encodes and encrypts it for this case and episode. The original reporter can compare it with the first original photo if available. Public tracking never includes images. Exact repeats of the original or earlier completion photos are rejected. A different photo alone cannot establish that work happened.
- The internal state `RESOLVED` waits for the original citizen. Only their confirmation moves it to `CLOSED`. **Still active** or a missing proof reopens the case with a fresh deadline and alerts the scoped supervisor, or the reviewer for protected cases. Invalid image files leave work in progress. The worker also checks for missing proof. Verified simulated digital tasks retain their existing receipt-based proof.

### Automatic deadline escalation

The scheduler checks open cases every minute. The original service deadline stays fixed through every escalation. Web, desktop and mobile staff queues show the most advanced escalations first. Select **Overdue** to filter the queue.

| Time relative to the deadline | What happens |
|---|---|
| 4 hours before | A reminder appears in the officer queue. |
| At the deadline | The reporter receives a breach notice and the supervisor can acknowledge the alert. |
| 24 hours overdue | The department head receives a limited oversight record. |
| 48 hours overdue | District administration receives the record. |
| 72 hours overdue | A district review of the current delay plan becomes mandatory before completion. |

At each overdue level, the service team selects a reason and enters a revised estimate in hours. An expired estimate requires a fresh update. At 72 hours the reviewer must accept the latest plan. Acknowledging an alert, approving a delay or reaching a deadline never closes the grievance. The original proof and citizen confirmation rules still apply. Protected reports stay with their scoped reviewer throughout.

These are **internal demonstration queues**. They send no requests to actual officials. Linked Telegram accounts can receive eligible alerts. The public timeline shows milestones and revised times without private explanations.

Use the full Compose stack for scheduled checks. Rebuild with `make demo` or, for an already configured bot, `make telegram`. Development seeding adds missing accounts without replacing existing ones. Restart the site or clients to load the updated screens. `make local` alone starts only the API. To exercise the full ladder without waiting or changing your data, run `uv run pytest -q tests/test_sla.py` against its temporary database.

### Breach radar

Switch on **Breach radar** in Area Map. Select a taluka to see the service with the highest risk there, or clear the selection to compare the district. The coloured boundaries represent deadline pressure. Pins still describe regional news.

![Nanded SLA radar with satellite boundaries and advisory pins](03_Demo/Screenshots/radar.jpg)

The radar uses open non-protected cases. Public results require three cases per area and service. Scoped officers and supervisors can see their own department with fewer reports. Grey means insufficient data. Green, yellow, orange and red indicate low risk, watch, near deadline and overdue. A four-hour window identifies approaching targets. The score weights overdue share up to 65 points, approaching share up to 45, positive growth up to 20 and volume up to 15. Growth compares still-open arrivals in adjacent 24-hour windows. Volume saturates at 20 cases. Results rank by risk level, score and earliest deadline. This heuristic has no measured predictive accuracy.

In desktop **Area updates**, use **Draft advisory for review** to populate the current service, trend and severity. Review the wording and timing before publishing. Staff verification stays separate. Radar never publishes a notice or verifies a repair automatically.

Existing databases need `uv run alembic upgrade head` before the API and worker start. Migration `c71f9a4bd803` adds incident participation and episode photos. The [API schema](02_Documentation/Additional/openapi.json) and [integration tests](01_Source_Code/Backend/tests/test_participation.py) describe the new endpoints.

### Start in Marathi, Hindi or English

Type a description, use the locally translated shortcuts, or record audio when speech recognition is configured. The assistant collects the area, category and number of people affected, then fills the editable urgency field. Review the masked draft, correct mistakes and explicitly confirm the version that will be submitted. A suggested category can be changed.

The circular assistant stays in place. A small snowfall appears only above the message bar. Use the snowflake control to turn it off. Reduced motion stops the animation. **Ctrl+K** opens conversation search and **Ctrl+J** focuses the composer.

### How a chat gets its answers

The [home actions](01_Source_Code/Frontend/packages/design/actions.ts) use the signed-in account's open, non-protected cases, active service catalogue and published regional feed. With a new account you can explore a featured notice, browse the district or look up service timelines. An open case can replace a shortcut. Overdue areas take priority and resolved notices leave the active list. A new advisory triggers a refresh through the event stream.

- **Regional question** — The assistant checks the requested area against the current pack, queries public notices and eligible aggregates, and returns the same records as the map. Selecting a different area changes the query. A region without news has no invented update.
- **Complaint** — The assistant matches the current catalogue, configurable language patterns and optional local classifier. Unambiguous imported labels work even for new service codes. It asks for missing fields, presents a draft and waits for confirmation.
- **After confirmation** — LangGraph runs retrieval, duplicate detection, jurisdiction, impact and deadline checks. A separate policy gate verifies scope, risk and version before routing work to a human or allowing a simulated action. A language model cannot override this gate.
- **Data boundaries** — The [public demo policy](01_Source_Code/Database/fixtures/nanded-services.json) and [sample advisories](01_Source_Code/Database/fixtures/advisories.json) populate the demonstration. Production-style reads use the active database. [Language patterns](01_Source_Code/Backend/services/api/app/category_patterns.json), translations and safety rules are explicit. A clean clone does not contain the private training corpus or trained weights.

![Chat with subtle snow along the message bar, live action cards and evidence and microphone controls](03_Demo/Screenshots/chat.jpg)

### Explore the district

![Satellite view of Nanded district with 16 labelled town pins and a verified water supply advisory](03_Demo/Screenshots/satellite.jpg)

The **Satellite** layer uses a bundled NASA Terra MODIS image from 20 January 2025. **District** shows simplified taluka outlines. Both layers work without map keys or network tile requests. Choose a town, zoom up to 3×, or reset to the full district. Desktop supports keyboard selection with Enter or Space. Mobile also offers a scrollable list of towns.

Pins mark **town centres**, never the locations of private reports. A number shows active public advisories. Desktop green dots mark verified updates. Satellite imagery is historical and regional in resolution. The date of the image has no bearing on the freshness of a news item. See [map credits, projection and boundary caveats](02_Documentation/Additional/map.md).

![District layer zoomed to a delayed road repair in Bhokar](03_Demo/Screenshots/district.jpg)

Officers publish scoped updates and supervisors can cover their department across talukas. Citizens see **On track**, **Delayed** or **Verified Done**, a timestamp and an estimate when provided. Select the verified badge to inspect the role, department, audit reference, verification time and version. Vote **Still active** or **Confirm fixed**. Feedback alone cannot close a case.

| Ask a local question | Browse in Marathi |
|---|---|
| ![Bhokar news card in chat with map and reporting actions](03_Demo/Screenshots/region.jpg) | <img src="03_Demo/Screenshots/marathi.jpg" width="310" alt="Narrow dark-mode Marathi map with Bhokar selected"> |
| “What is going on in Bhokar?” reads the same regional data as the map. | “भोकरमध्ये काय चालले आहे?” and “भोकर में क्या चल रहा है?” open the corresponding regional summary. |

Fresh advisories, verification, feedback and syncing need the API. Offline access depends on the last successful sync. The map artwork remains available even without a cached response. The client caches the region summary and the most recently loaded detail.

### Area and officer charts

Select a taluka in **Area Map** to see the issue breakdown below the area controls. Tap a slice or its legend row to highlight the count and percentage. Tap again to return to the total. The chart uses open reports from the public regional feed. Only categories with at least three eligible reports contribute to the total. When there are more than six visible categories, the five largest appear separately and the rest appear as Other.

The staff dashboard uses the signed-in account’s filtered queue. Its issue chart and case progress bars exclude restricted and hidden cases and independently suppress groups smaller than three. The two totals can therefore differ. The overdue bar counts escalated open cases and excludes early warnings.

The public website uses illustrative counts for the 16 talukas. A demo area without visible groups shows the same labelled example. An empty staff dashboard offers **View example**. Example counts are fixed in `packages/design/charts.ts` and never contribute to live reports, urgency, or staff metrics.

### Automatic intake sidebar, grounded news, duplicate append and photo vision

The chatbot fills a live draft sidebar on desktop (mobile shows a progress pill and sheet): each turn updates description, service, area/pin, urgency and affected people, highlights freshly filled fields, and every field stays editable through versioned draft saves. Submission still requires an explicit confirmation. Tap the map to drop a pin (or use coarse GPS); the server derives the taluka, while public maps only show snapped `k >= 3` clusters. Ask about area news or articles (for example “Nanded water news”) to get grounded, clearly labelled Officer-verified advisories and synthetic local news with citations.

**Urgency estimates.** The draft updates as the citizen supplies the problem, area and number affected. The form shows which signals were available. An explicit urgency in chat or a changed urgency saved in the form takes precedence. On desktop, drag the left edge of the draft or focus the divider and use the arrow keys. Double-click it to restore the 444 px default.

The demo treats a detected hazard, an active high-severity verified advisory or 50 or more affected people as high urgency. Ten or more people combined with a high-priority service, a medium-severity advisory or a matching article from the last seven days also raises the estimate. These are adjustable demo assumptions in `services/api/app/urgency.py`. Articles must match the area and service and remain unexpired. Synthetic news counts only in development and is labelled in the form.

For local model assistance, install the semantic dependencies with `uv sync --frozen --extra semantic`, set `URGENCY_MODEL_PATH` to a local Qwen2.5-0.5B-Instruct directory containing the tokenizer, configuration and safetensors weights, and start the API with `OMP_NUM_THREADS=4 uv run --extra semantic uvicorn services.api.app.main:app --port 8741 --no-access-log`. The development preview uses `models/qwen2.5-0.5b-instruct` (revision `7ae557604adf67be50417f59c2c2f167def9a775`). Model files are ignored by Git. The local model receives a masked issue excerpt and structured context without coordinates, raw news or account identifiers. Restricted reports bypass it. If weights are absent, inference is busy or a prediction takes over three seconds, the draft uses rules. The estimate is advisory and requires citizen review.

When a similar open case, your own open case, active advisory or local article matches your description, an **Append Description** panel opens with a preview: append a masked observation to that report/advisory, add it to your draft description, or keep filing a separate complaint. Duplicate detection never exposes restricted or hidden cases.

Photo advice is optional and off by default (`VISION_PROVIDER=off`). Choose **Attach privately** to skip external photo analysis. Local authenticity screening still runs. To request optional analysis, choose the analysis action, or enable `VISION_PROVIDER=gemini|ocr_space|auto` and run `make gemini` (validates `GEMINI_API_KEY`, starts Compose with Gemini) to get schema-validated, masked, editable suggestions tagged “Suggested from photo”; cloud analysis requires explicit consent in the request body and is audited before transmission. External news ingestion stays off (`NEWS_FEED_ENABLED=0`); synthetic demo articles seed in development with `uv run python -m services.api.app.news --seed-demo`.

## Privacy and case controls

### Evidence and area reports

- Citizen uploads, community checks and officer proof use local image screening. With `AI_IMAGE_BLOCK=1` suspected synthetic photos are rejected. Otherwise staff see a warning. A flagged intake waits for human acceptance before linked assignments, team alerts and area reports. Community checks require a supervisor to verify the site before awarding points. Screening cannot establish authenticity.
- Use **Preview area report** to check the cases, departments and summary. Editing requires another preview before sending. Only reports with lab-clock data show simulated dates. Report history distinguishes templates, manual edits and DeepSeek summaries.
- Policy activation copies unexpired local news for public routes in the target pack. Demo bulletins remain opt-in. In chat, the model can select citations. The displayed news text uses stored titles.
- Conversational intake discards the original values when masking personal details. Reviewers cannot recover them. Only contact data explicitly provided with consent through a supported form or callback flow can enter a vault.

### Masked thread and callback vault

- Case messages pass through local masking for recognized phone numbers, emails, Aadhaar and PAN patterns, introductions and address patterns. Messages carry audit references and `mock_notify` records. The service sends no SMS, WhatsApp or email. Pattern matching can miss unusual phrasing, so review the preview and use synthetic data.
- Staff access requires matching scope. Protected cases use the assigned reviewer and hide identity. All callback routes return `403` for these cases. Closed cases reject new messages and callback requests. A citizen can still withdraw an existing consent.
- A callback request does not disclose a number. The citizen must explicitly opt in. The vault encrypts contact details with AES-GCM bound to the case. Access expires after seven days. The worker purges expired rows, and each authorized reveal is audited.
- Revocation deletes the encrypted row immediately. Repeating a revoke leaves no duplicate notice. Re-sharing after a revoke requires a fresh officer request. The revoke endpoint remains available when message, callback or general IP quotas are full.
- The active problems panel suppresses groups with fewer than **three eligible reports**. The zone total sums only visible groups. Sensitive, hidden and restricted cases are excluded.

![Synthetic citizen thread with live cooldown, escalation gate and revoke button. No contact details are shown.](03_Demo/Screenshots/thread.jpg)

### Default quotas

| Action | Rule |
|---|---|
| Citizen reply | 30 seconds between messages, five per hour per case |
| Case conversation | 20 citizen messages per episode and at most three unanswered |
| Account | 15 citizen messages across cases per rolling day |
| Callback | One unanswered request and two shares or updates per case in 24 hours |
| Escalation eligibility | Overdue or 24 hours without a qualifying response |
| Escalation frequency | Once per case per 48 hours and twice per account per seven days |
| Protected escalation | Scoped reviewer only |

The database enforces thread quotas across workers. Blocked requests return HTTP `429` with `Retry-After`. Repeated violations of a given limit share an audit window. The UI shows remaining replies and a live cooldown. Officers can reply without consuming citizen quotas. See [security controls](02_Documentation/Additional/security.md) and [implementation](01_Source_Code/Backend/services/api/app/thread.py).

### Evidence, voice and optional providers

| Capability | Default and data boundary |
|---|---|
| Evidence | JPEG and PNG validation, upload integrity checks, image re-encoding and encrypted storage |
| Photo OCR | Requires explicit photo consent and `OCR_SPACE_KEY`. The configured OCR.space flow sends an image to the provider, supports Latin-script text and masks and encrypts extracted text for scoped evidence review. |
| Speech | `VOICE_PROVIDER=auto` tries Sarvam when configured and can fall back to a locally installed faster-whisper model. Remote transcription sends the consented audio itself. Local Whisper runs on the API host. |
| Text AI | Local rules and optional multilingual E5 run first. Optional Sarvam and CommandCode text requests use masked, non-risky input. Restricted workflows bypass external synthesis. |
| Offline state | Electron uses OS-backed safe storage when available and can fall back to memory only. Expo uses SQLCipher and per-account keys in SecureStore. Pending edits and uploads sync after reconnection. |

Keep `SARVAM_API_KEY`, `OCR_SPACE_KEY`, `CMD_API_KEY` and observability secrets out of source control. For optional orchestration set the provider URL and model through `ORCH_LLM_URL` and `ORCH_LLM_MODEL`. The demo does not require these services. Review provider privacy and retention terms before enabling uploads.

## Benchmarks

The following reruns used the private synthetic challenge pack. It has 800 historical rows, 30 categories and 20 departments across 16 talukas. Excluding five protected categories leaves 673 eligible examples and **51 distinct normalized templates**. The small number of templates limits how far these results generalize.

| Local multilingual E5-base evaluation | Macro-F1 | Additional measurement |
|---|---:|---|
| Time-aware holdout, 282 training rows and 80 test rows | **0.8217** | Accuracy 0.8250 |
| Leave one template out, 51 folds | **0.8453** | Top-3 accuracy 0.9608 |
| [Multilingual diagnostic v2](01_Source_Code/Backend/ml/eval_protocol_c_v2.json), 66 prompts | **0.9166** | Coverage 69.7% at threshold 0.84 |

The v2 language scores were **0.8400 Marathi**, **0.9467 Hindi**, **1.0000 English** and **1.0000 mixed**. English and mixed each have just eight prompts. At the 0.84 threshold, precision was 1.0000 on the accepted subset of v2. Lower-confidence cases still need review. The original multilingual v1 score was 0.874. The two sets contain different questions.

A previous contextual pgvector evaluation recorded recall@3 of 0.922 on the English template test and 0.985 on the original multilingual test. The [benchmark report](02_Documentation/Additional/benchmarks.md) separates those historical retrieval and provider results from the latest local classifier reruns. See the [model card](02_Documentation/Additional/models.md) for calibration and exclusions.

### Local workflow timing

The SQLite microbenchmark ran 20 iterations per configuration without persisting the graph output. The simulated I/O reader adds 10 ms per read. These measurements describe internal graph execution on one host, excluding network, UI and provider latency.

| Reader | Execution | Median | p95 | Errors |
|---|---|---:|---:|---:|
| Local | Sequential | 10.60 ms | 16.13 ms | 0 |
| Local | Parallel | 13.66 ms | 15.86 ms | 0 |
| Simulated I/O | Sequential | 69.28 ms | 71.13 ms | 0 |
| Simulated I/O | Parallel | 35.59 ms | 37.38 ms | 0 |

Parallel execution helped most when reads waited on I/O. The sequential local reader had the lower median. Reproduce with `uv run pytest -q -s tests/benchmark.py`.

## Engineering guide

~~~mermaid
flowchart LR
  D[Electron] --> API[FastAPI]
  M[Expo] --> API
  API --> Guard[Masking and risk checks]
  Guard --> Draft[Editable draft]
  Draft -->|Citizen confirms| DB[(PostgreSQL and pgvector)]
  Guard --> Local[Rules and E5]
  Local --> Draft
  API --> News[Regional feed]
  News --> DB
  DB --> Worker[Celery and Redis]
  Worker --> Graph[LangGraph checks]
  Graph --> Policy{Policy gate}
  Policy --> Review[Scoped human review]
  Policy --> Mock[Simulated action and verification]
  Review --> DB
  Mock --> DB
  DB --> Events[Replay and SSE]
  Events --> API
~~~

| Location | Responsibility |
|---|---|
| [Desktop](01_Source_Code/Frontend/apps/desktop) | React, Electron sandbox, restricted preload bridge, map, chat and officer console |
| [Mobile](01_Source_Code/Frontend/apps/mobile) | Expo, native SVG map, encrypted local state, drafts, recording and photo capture |
| [Shared packages](01_Source_Code/Frontend/packages) | Typed API client, retry and sync logic, languages, geography and winter illustration |
| [API](01_Source_Code/Backend/services/api/app) | Authentication, policy, intake, regional updates, evidence, callbacks, audit and event replay |
| [Workers](01_Source_Code/Backend/services/worker) | Outbox dispatch, service deadlines, expiry scans and indexing |
| [ML](01_Source_Code/Backend/ml) | Classifier training, evaluation and service-level diagnostics |
| [Infrastructure](01_Source_Code/Other_Files/infra) | Dashboard and metrics configuration |

[Architecture](02_Documentation/Additional/architecture.md) · [Design decisions](02_Documentation/Additional/decisions.md) · [Implementation log](02_Documentation/Additional/implementation-progress.md) · [Demo guide](02_Documentation/Additional/demo.md)

### Full challenge pack

Authorized participants can place `department_directory.csv`, `grievance_category_master.csv` and `mock_grievance_history.csv` under the ignored `Datasets/` directory. Keep the original headers. Stop the public demo first. `make pack` activates the supplied pack and trains a lexical classifier. If installed locally, `models/multilingual-e5-base/` and its sibling `multilingual-e5-base.sha256` enable the semantic workflow. Local voice weights belong under `models/faster-whisper-small/`.

~~~sh
make pack
docker compose --project-directory . -f ../Other_Files/compose.yaml -f ../Other_Files/compose.pack.yaml exec -T api python -m services.api.app.advisories --seed-demo
npm run desktop
~~~

For a standalone classifier evaluation, install the semantic extra and supply the local model. Training writes to `artifacts/`. Preserve previous artifacts if comparing runs.

~~~sh
export E5_PATH=models/multilingual-e5-base
export E5_VERSION=$(cat models/multilingual-e5-base.sha256)
export HF_HUB_OFFLINE=1
uv run --extra semantic python -m ml.pipeline train --folder Datasets --e5 --label-weight 0.60
uv run --extra semantic python -m ml.pipeline sweep --folder Datasets
uv run --extra semantic python -m ml.pipeline evaluate --e5 --queries ml/eval_protocol_c_v2.json
~~~

Optional Compose profiles provide Prometheus on 9098, Grafana on 3080 and Langfuse on 3090. Keep local services on loopback. Credentials, model files, private datasets, databases and generated installers are excluded from Git.

## Testing and packaging

~~~sh
npm run lint
npm test
npm audit
npm run build -w desktop
npm run package -w desktop -- --linux
cd apps/mobile
npx expo export --platform android --platform ios --max-workers 2
~~~

The latest local run passed **161 Python tests**, **18 Node unit tests** and both TypeScript checks. A clean source checkout without the challenge data skips the private pack validation. The Electron map, case-thread and multilingual-chat (`chat-i18n-e2e.mjs`) walkthroughs passed on isolated synthetic data. They create votes, modify example estimates and exercise case actions, so run them only on disposable test stacks. The thread and chat scripts target the full Compose database.

The [verification report](02_Documentation/Additional/test-results.md) also covers a live advisory change and a new service code absent from the lexicon.

The Linux AppImage and Debian packages are unsigned previews. The Android APK uses a development signing key. A device build needs an accessible, trusted HTTPS `EXPO_PUBLIC_API_URL` and a native build with SQLCipher. A JavaScript export does not establish device compatibility. Physical mobile testing, native iOS builds, production signing, privacy review and operational readiness remain open.

[Verification results](02_Documentation/Additional/test-results.md) · [Platform runbook](02_Documentation/Additional/packaging.md) · [Local artifact checksums](02_Documentation/Additional/checksums.sha256)

## Project tags

`civic-tech` · `nanded` · `grievance-redressal` · `hackfusion` · `marathi` · `hindi` · `multilingual-nlp` · `offline-maps` · `satellite-imagery` · `fastapi` · `langgraph` · `langfuse` · `observability` · `traceability` · `postgresql` · `pgvector` · `react-native` · `expo` · `electron` · `privacy`

For an existing installation, run `uv run alembic upgrade head` before starting the API and worker. Revision `7a3f1c9d2b64` adds case locations, article records, advisory notes and upload analysis. Draft coordinates stay in the versioned draft JSON. The public grid requires three distinct citizens in the same cell and service. The client and server use the same simplified boundaries documented in [map credits](02_Documentation/Additional/map.md).

Use `MODE=development` for synthetic articles. For real sources, enable `NEWS_FEED_ENABLED=1` and configure `NEWS_ALLOWLIST_DOMAINS` with approved domains before running `uv run python -m services.api.app.news --ingest https://approved.example/article --zone Nanded --lang en`. Replace the example URL with an approved source. News citations remain separate from officer verification.

### Officer workspace and completion proof

Run `uv run alembic upgrade head` on the deployment database before starting the updated API. Revision `ab289ce42a71` adds nullable completion location fields. Existing proof remains readable.

Select a queue pin or case row to open the action drawer. On mobile, tap the preview to expand it. Attach a JPEG or PNG up to 5 MB. Use **Use current location** or tap the map to add an optional location. Confirm the position, review any distance warning, then request citizen confirmation. The default warning threshold is `COMPLETION_MAX_DISTANCE_M=250`. The [security notes](02_Documentation/Additional/security.md#completion-proof-and-device-location) explain who can read the metadata.

Offline streets require no key. Optional imagery uses `MAP_TILE_URL`, `MAP_TILE_ATTRIBUTION` and `MAP_TILE_MAX_ZOOM` (default 18). Leave the URL blank for offline builds. See [map configuration and verification](02_Documentation/Additional/map.md#officer-workspace-and-imagery).

In a report draft, select **View all** for local articles and verified advisories. Citizens can confirm whether an issue persists. Staff can read the counts. The authenticated news endpoint accepts `lang`, `category`, `source_kind` (`advisory` or `local_news`), `offset` and `limit`.

## Local judging demo

On the development stack with Docker Compose, uv, a configured `.env` and the three participant CSVs in the ignored `Datasets/` directory, run `./scripts/judges.sh`. It rebuilds the backend and switches the API and worker webhook destinations to a local mock receiver. It creates separate signing keys in the ignored `.env.judges` file. Keep both files and the participant data private.

Open the [dispatch monitor](http://127.0.0.1:5679/). To replay, run `uv run python -m scripts.judge_demo` from the repository root, then select **Refresh receipts**. Each run uses a fresh temporary database, calls the application in process, executes its queued jobs and delivers signed HTTP requests to the running receiver. Its synthetic cases appear in the monitor only. The receiver keeps the latest 80 receipts in memory. The latest successful audit summary stays in `.cache/judges/`.

1. Follow **पाणी येत नाही** through Marathi helpline read-back, water supply routing and an officer reply. Match the reference suffix in the receipt table, then scroll to the verified decision passport. The read-back uses text and requires no phone call.
2. Follow the resolved complaint into **Reopened**. The demo repeats the same dispute and checks that only one escalation was delivered.
3. Review **Reviewer only**. The demo advances the SLA check by 73 hours beyond the deadline, checks the reviewer queue against officer, district and admin queues, and verifies that no receipt contains the protected reference.

The mock replaces both n8n webhook routes while this overlay is active. Existing external provider settings remain in `.env`. To restore the previous destinations, recreate the API and worker with your usual Compose files and model versions, omitting `compose.judges.yaml`. Stop the monitor with `docker stop civicresolve-judge-hooks-1`.

## HackFusion live policy lab

See the [nine walkthroughs, API changes, migration notes and verification commands](02_Documentation/Additional/hackfusion.md). Run `npm run build -w desktop` followed by `uv run python -m scripts.policy_lab` for an isolated local rehearsal. This leaves the main database unchanged.
