#!/bin/bash
set -eu
cd "$(dirname "$0")/../Backend"
uv run ruff format >/dev/null
uv run ruff check --fix
cd ../Frontend
npm run format >/dev/null
npm test
