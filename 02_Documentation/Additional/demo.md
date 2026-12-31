# HackFusion demonstration

[Open the traceability archive](https://civicresolve-hackfusion.paddedbarracuda128.chatgpt.site/archive.html) · [Watch the 2m 26s replay](https://civicresolve-hackfusion.paddedbarracuda128.chatgpt.site/demo.mp4) · [Check live service health](https://civicresolve-hackfusion.paddedbarracuda128.chatgpt.site/)

## Screenshot walkthrough

These five screens show how to report an issue, review district activity and inspect a routing decision. The dashboard counts come from a local demo. The public archive contains a separate run of four synthetic cases.

### 1. Report an issue

Choose **Report a problem** and describe the issue and location. For example, type “A broken streetlight near a pothole in Nanded affects nine people.” Review the suggested teams and impact estimate before confirming. Keep the case reference for tracking.

[![Citizen home with four actions and a composer for text, photos and voice](../../03_Demo/Screenshots/citizen-chat.png)](../../03_Demo/Screenshots/citizen-chat.png)

### 2. Find the responsible team

In **Admin operations**, filter by department and area. Compare open cases with the staff list, then select a queue entry to review its routing and deadline.

[![Admin operations with department filters, staff coverage and the case queue](../../03_Demo/Screenshots/admin-dashboard.png)](../../03_Demo/Screenshots/admin-dashboard.png)

### 3. Check deadlines and issue counts

Open **Insights**. The captured dashboard shows 104 active cases, including five overdue, and three closed cases. The issue chart groups reports separately and only shows groups of three or more. Its total can differ from the district count.

[![SLA health, map coverage and a breakdown of reports by issue](../../03_Demo/Screenshots/grievance-insights.png)](../../03_Demo/Screenshots/grievance-insights.png)

### 4. Compare policy versions

Open **Policy & fieldwork**. Compare the original V1 snapshot with V4 and preview a change before activation. The [policy lab](hackfusion.md) explains the simulated clock, evidence requirements and linked tasks.

[![Policy and fieldwork panel with V4 selected, policy snapshots and simulated clock controls](../../03_Demo/Screenshots/policy-fieldwork.png)](../../03_Demo/Screenshots/policy-fieldwork.png)

### 5. Inspect the decision

In the [archive](https://civicresolve-hackfusion.paddedbarracuda128.chatgpt.site/archive.html), choose **View trace** for the routine receipt. In the trace tree, select `policy` and compare its output with the root decision. The screenshot shows `MOCK_ONLY`. The [case comparison](monitoring.md#archived-case-traces) explains why the protected and duplicate reports follow different paths.

[![Langfuse trace tree and MOCK_ONLY policy decision for a synthetic receipt](../../03_Demo/Screenshots/langfuse-trace.png)](../../03_Demo/Screenshots/langfuse-trace.png)

## Earlier two-minute local demo

The earlier recording is a local artifact. [Open the current screenshot walkthrough](../README.md#walkthrough) · [Inspect 21 recorded events](trace.html) · [Read the sanitized JSON](demo-trace.json)

The silent 2m 11s video captures Electron interacting with the local PostgreSQL and Celery stack using HackFusion synthetic data. Captions are added by scripts/demo.mjs. The Marathi example is typed. Use only invented examples.

| Approximate time | Demonstration |
|---|---|
| 00:00 | Sign in as citizen and request a routing correction |
| 00:22 | Inspect the graph, acknowledgement, separate mock routing entry and verified receipt |
| 00:36 | Dispute the result and observe REOPENED with the same reference |
| 00:44 | Enter a harassment concern with a synthetic email, check masking and human review |
| 00:57 | Disconnect the renderer and type a Marathi water complaint |
| 01:07 | Inspect the local UUID, reconnect and observe the server reference |
| 01:25 | Sign in as water to inspect and approve a possible incident match |
| 01:42 | Sign in as safety and inspect the restricted queue |

## Reproduce

Run make pack, then npm run desktop. The shared development password is stored in .env. For a scripted recording, run node scripts/demo.mjs after preparing one Nanded water complaint with the Marathi text in the README. The script writes under .cache/video. Choose an unused sample taluka for DEMO_ZONE if a duplicate routing request is still active. Repeated identical reports may go to human review by design.

For the routine flow use **Complaint routed to wrong department**, set an area, normal urgency and one affected person. The C028 demonstration creates a local D020 routing entry. A separate task reads it back and checks the work-order ID, case reference, trace, target, version and eligibility. This only demonstrates a digital routing correction within the mock system. It does not fix another portal or certify a physical repair. A user may accept or dispute the outcome.

For the private flow use a synthetic C017 report in Nanded. The safety queue displays its redacted description. For the duplicate flow use two matching water complaints for Nanded. The incident is linked only on staff approval. Each reference has its own deadlines and events.

## Observability

The [earlier trace page](trace.html) works offline. It contains timestamps, a random correlation ID, node names, statuses, decision and receipt types from the recorded routing case. User text, contact details and secrets are excluded. Generate it from reviewed JSON with python3 scripts/trace.py.

For optional local metrics use the same Compose files and MODEL_VERSION as make pack with --profile monitoring. Grafana listens on loopback 3080 with the generated GRAFANA_PASSWORD. Prometheus listens on 9098. The API exposes /metrics with status counts, latency and outbox depth. For the recorded demo, compare the [metrics snapshot](https://civicresolve-hackfusion.paddedbarracuda128.chatgpt.site/metrics.txt) with the [trace verification guide](monitoring.md).
