# Public HackFusion monitoring

[Open the four public Langfuse traces](https://civicresolve-hackfusion.paddedbarracuda128.chatgpt.site/archive.html) · [Live dashboard](https://civicresolve-hackfusion.paddedbarracuda128.chatgpt.site/) · [Watch the 2m 26s replay](https://civicresolve-hackfusion.paddedbarracuda128.chatgpt.site/demo.mp4) · [Read the transcript](https://civicresolve-hackfusion.paddedbarracuda128.chatgpt.site/transcript.txt) · [Download the run](https://civicresolve-hackfusion.paddedbarracuda128.chatgpt.site/run.json)

The dashboard shows signed health samples from the Nanded demo and the rolling 24-hour count of CivicResolve triage traces in its local Langfuse project. A user timer on the demo host publishes aggregate readings every minute. After three minutes without an update the dashboard marks the feed stale and clears the readings.

The [four recorded traces](https://civicresolve-hackfusion.paddedbarracuda128.chatgpt.site/#traces) were captured on 31 December 2026 at 00:18 IST on a separate fixture stack. Their [downloadable timings](https://civicresolve-hackfusion.paddedbarracuda128.chatgpt.site/traces.json) contain 23 spans. The protected example includes only the privacy and policy checks.

The [archive](https://civicresolve-hackfusion.paddedbarracuda128.chatgpt.site/archive.html) preserves the 27 December 2026 synthetic run on an isolated PostgreSQL, Redis, API, Celery and Langfuse stack. Anyone with the links can read the traces without joining the project. The recording replays captured API responses with explanatory text. No real department received a message.

## Archived case traces

Open the [traceability archive](https://civicresolve-hackfusion.paddedbarracuda128.chatgpt.site/archive.html) and choose **View trace** beside a case. No login is required. Select `civicresolve-triage` to see the decision and expand its child observations to check which steps ran. Compare the reference with the [recorded run](https://civicresolve-hackfusion.paddedbarracuda128.chatgpt.site/run.json) to follow the case after triage.

[![Langfuse trace tree and MOCK_ONLY policy decision for a synthetic receipt](../../03_Demo/Screenshots/langfuse-trace.png)](../../03_Demo/Screenshots/langfuse-trace.png)

| Public Langfuse trace | What to check in the trace and run file |
|---|---|
| [Routine receipt](https://cloud.langfuse.com/project/cmy5mewvf00v4ad0ewrfux4ag/traces/94a3b8925b8044bfae78098bba4329dc) | Five successful checks and the MOCK_ONLY gate. The work order, acknowledgement, digital receipt and verification are distinct. The worker recorded RESOLVED and the citizen accepted it, yielding CLOSED. |
| [Protected report](https://cloud.langfuse.com/project/cmy5mewvf00v4ad0ewrfux4ag/traces/4e3cb31463024aaeabe60847467e55d7) | The MANUAL gate skipped retrieval and synthesis. Only the scoped reviewer saw the case in HUMAN_REVIEW. |
| [First water report](https://cloud.langfuse.com/project/cmy5mewvf00v4ad0ewrfux4ag/traces/5eaea25fc4914854afe35897f229523f) | The worker recorded a simulated work order. The reference became the incident anchor. |
| [Similar water report](https://cloud.langfuse.com/project/cmy5mewvf00v4ad0ewrfux4ag/traces/0da7ee301d934edf9e90585d34e6b73b) | The graph allowed assignment. The worker held a matching report in HUMAN_REVIEW. A staff approval linked both references and moved the second case to IN_PROGRESS. |

In the run file, match the routine AI record’s run, evidence, branch results, outcome and reference to the root and child spans. The OTLP trace ID is the audit UUID without hyphens. The public cloud copy wraps the original branch timings and policy in a root observation. The [metrics sample](https://civicresolve-hackfusion.paddedbarracuda128.chatgpt.site/metrics.txt) covers the isolated process, including health checks. It measures no production traffic. Counts and snapshots stay fixed when new traces arrive.

## Capture another run

For a newly captured public demo, set `LANGFUSE_PROJECT_ID` and
`LANGFUSE_PUBLIC_BASE_URL` in the worker/API environment. A public fixture
submission includes `trace_url` in its receipt. The URL is generated only for
the three explicitly allowed synthetic fixture descriptions and only when
`LANGFUSE_PUBLIC_DEMO=1`. Verify every newly generated URL in a signed-out
browser/incognito session before publishing it.

Use a fresh Compose project name and fresh credentials for each run. In a separate local checkout, run `uv run python scripts/configure.py` and set a unique local Langfuse v2 project key pair, admin email and host in its ignored environment file. Use the Compose network hostname `http://langfuse:3000` for the worker and the published loopback host in the script’s separate env file. Leave optional model providers unset to reproduce the six-span rule path.

```sh
docker compose -p civic-review --profile langfuse up -d --build --wait
mkdir -p .cache/review
uv run python scripts/submission.py --env .cache/review/local.env --port 8741 --output .cache/review/run.json
node scripts/submission-record.mjs .cache/review
```

The capture script expects the bundled Central fixture pack, an empty case queue, the shared seed password and a local Langfuse v2 API. It creates four reports and replays each confirmation. The script checks the actual worker receipts, protected routing, preserved references, staff approval and trace agreement. The recorder produces a WebM, poster and transcript. Keep the original run separate from any later recordings.

## Future public traces

For Langfuse Cloud configure the worker with the regional `LANGFUSE_BASE_URL`, project ID in `LANGFUSE_PUBLIC_KEY` and an ingestion key in `LANGFUSE_SECRET_KEY`. Use a separate cloud project from the local Compose Langfuse profile. The cloud exporter uses OTLP. A self-hosted v4 collector can select it with `LANGFUSE_OTLP=1`. The existing local v2 service uses its original ingestion route.

`LANGFUSE_PUBLIC_DEMO=1` requests public sharing for the three exact scenario descriptions, seeded citizen and bundled fixture digest in development. This flag is present in the sample environment. Other accounts, datasets and production workloads cannot opt in through chat. The worker sends structured outcomes, timings, references and evidence IDs. Never place a secret in a URL, client bundle, recording or Git. Check each shared URL from a signed-out session after a new run or organization access change. Administration, the case database and raw infrastructure endpoints stay access-controlled.

## Verify signed audit history

Use an operator machine with a read-only database connection and an externally retained directory. The signing key stays separate from API and worker credentials. Keep a trusted copy of the verification key and dated checkpoints in independent storage.

```sh
umask 077
dir="$HOME/.local/share/civicresolve-audit"
mkdir -p "$dir"
uv run python -m scripts.audit_checkpoint init --key "$dir/key" --public "$dir/pub"
uv run python -m scripts.audit_checkpoint sign --key "$dir/key" --public "$dir/pub" --file "$dir/latest.json"
uv run python -m scripts.audit_checkpoint verify --public "$dir/pub" --file "$dir/latest.json" --exact
systemd-run --user --unit civic-checkpoint --on-active=5min --on-unit-active=5min \
  --working-directory="$PWD" "$PWD/.venv/bin/python" -m scripts.audit_checkpoint sign \
  --key "$dir/key" --public "$dir/pub" --file "$dir/latest.json"
```

The timer is transient. Its user service needs the correct database environment. Install a persistent timer and monitor failures in a long-running deployment. Normal verification permits additional correctly chained events. Use `--exact` against a frozen snapshot to reject every extra event. Signing rechecks the previous checkpoint first. The published key and checkpoint allow signature verification. Full chain verification requires the original audit rows. A checkpoint cannot attest to events removed before its first signature or to events after its timestamp.
