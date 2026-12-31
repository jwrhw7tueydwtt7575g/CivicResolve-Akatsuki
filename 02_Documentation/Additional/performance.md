# Local graph measurements
Ran uv run pytest -q -s tests/benchmark.py on SQLite, 20 runs per mode with the same synthetic case, single caller, including LangGraph creation but excluding event writes, model loading, queue delay and external telemetry. CPU seconds cover each set. Peak process RSS reached 188844 KiB. No branch errors occurred. Retrieval and duplicate intervals overlapped in all 20 parallel runs, zero sequential runs.

|Read workload|p50 ms|p95 ms|runs/s|CPU seconds|
|---|---:|---:|---:|---:|
|Local sequential|17.87|22.81|56.83|0.345|
|Local concurrent|14.56|16.88|69.37|0.299|
|10 ms extra per branch, sequential|70.62|80.81|13.83|0.432|
|10 ms extra per branch, concurrent|35.01|43.10|27.60|0.327|

The extra delay is simulated. These measurements do not establish production throughput or SLA behavior.

## Local PostgreSQL and Celery run

A first 12-way run exposed a PostgreSQL deadlock between account row locks, foreign key checks and event ordering. A fresh project repeated the test after switching to non-key updates on account and chat rows and scoping replay serialization to the account. Each report was confirmed twice concurrently. The recheck produced 13 assigned references including the initial warm-up. There were 13 completed triages, 13 completed dispatches and zero retries. Each measured case had one mock acknowledgement.

| Local measurement | Result |
|---|---:|
| First message including cold classifier | 1942.48 ms |
| 12 concurrent message responses, p50 / p95 | 258.15 / 458.98 ms |
| Message request through both confirmation responses, p50 / p95 | 605.27 / 701.72 ms |
| Sampled peak pending plus leased jobs | 13 |
| Time through queue drain, including scheduling and polling | 4.41 s |
| Observed completion rate for 12 warm cases | 2.72 cases/s |
| Post-run API / worker container memory | 188.9 / 275.1 MiB |

Measurements are for 12 synthetic cases on a shared Linux workstation, a single API process, two Celery prefork workers, one scheduler and no GPU model. Memory is a post-run snapshot. The first case could still be draining when the measured burst began. Do not extrapolate production capacity. Reproduce with an unused project name and empty database. This command creates synthetic cases. No volume deletion is required.

```sh
export API_PORT=8742 MODEL_VERSION=$(cat artifacts/char.sha256)
export COMPOSE_FILE=compose.yaml:compose.pack.yaml
export COMPOSE_PROJECT_NAME=civic-load-$(date +%s)
docker compose up -d --wait --build
uv run python scripts/load.py
docker compose stop
```
