#!/usr/bin/env bash
# Enable the local receiver for the development pack. Retain the running ML versions.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .cache/judges
if [[ ! -f .env.judges ]]; then
  python3 - <<'PY'
import os, secrets
with os.fdopen(os.open(".env.judges", os.O_CREAT|os.O_WRONLY|os.O_EXCL,0o600),"w") as out:
    for name in ("JUDGE_DEPT_SECRET","JUDGE_NOTIFY_SECRET"):
        print(name+"="+secrets.token_hex(32),file=out)
PY
fi
if docker inspect civicresolve-api-1 >/dev/null 2>&1; then
  while IFS= read -r setting; do
    export "$setting"
  done < <(docker inspect civicresolve-api-1 --format '{{range .Config.Env}}{{println .}}{{end}}' | grep -E '^(MODEL_VERSION|E5_VERSION)=')
fi
dc=(docker compose --env-file .env --env-file .env.judges --project-directory . -f ../Other_Files/compose.yaml -f ../Other_Files/compose.pack.yaml -f ../Other_Files/compose.telegram.yaml -f ../Other_Files/compose.judges.yaml)
"${dc[@]}" config --format json | python3 -c 'import json,sys
s=json.load(sys.stdin)["services"]
if s["api"]["environment"].get("MODE") != "development":
    sys.exit("The local receiver requires development mode.")'
"${dc[@]}" build api
"${dc[@]}" up -d --no-deps --no-build --wait judge-hooks
"${dc[@]}" up -d --no-build --wait --wait-timeout 180 api worker
"${dc[@]}" exec -T api python -m services.api.app.seed_community
uv run python -m services.api.app.seed_community --samples .cache/peer-samples
uv run python -m scripts.judge_demo
