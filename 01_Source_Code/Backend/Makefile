DC = docker compose --project-directory .
.DEFAULT_GOAL := setup

setup:
	python3 scripts/configure.py
	uv sync --frozen
	cd ../Frontend && npm ci
local:
	uv run alembic upgrade head
	uv run python -m services.api.app.importer ../Database/fixtures --seed
	uv run uvicorn services.api.app.main:app --port 8741 --no-access-log
up:
	python3 scripts/configure.py
	$(DC) -f ../Other_Files/compose.yaml up --build -d --wait
pack:
	python3 scripts/configure.py
	OPENBLAS_NUM_THREADS=1 uv run python -m ml.pipeline train --folder Datasets >.training.log
	@if [ -d models/multilingual-e5-base ] && [ -f models/multilingual-e5-base.sha256 ]; then \
		E5_PATH=models/multilingual-e5-base E5_VERSION=$$(cat models/multilingual-e5-base.sha256) OPENBLAS_NUM_THREADS=1 uv run python -m ml.pipeline train --folder Datasets --e5 --label-weight 0.60 >>.training.log; \
		E5_VERSION=$$(cat models/multilingual-e5-base.sha256) MODEL_VERSION=$$(cat artifacts/E5.sha256) $(DC) -f ../Other_Files/compose.yaml -f ../Other_Files/compose.pack.yaml up --build -d --wait; \
		$(DC) -f ../Other_Files/compose.yaml -f ../Other_Files/compose.pack.yaml exec -T api python -m services.api.app.retrieval; \
	else \
		MODEL_VERSION=$$(cat artifacts/char.sha256) $(DC) -f ../Other_Files/compose.yaml -f ../Other_Files/compose.pack.yaml up --build -d --wait; \
	fi

demo:
	python3 scripts/configure.py
	$(DC) -f ../Other_Files/compose.yaml -f ../Other_Files/compose.demo.yaml up --build -d --wait

telegram:
	python3 scripts/configure.py
	$(DC) -f ../Other_Files/compose.yaml -f ../Other_Files/compose.demo.yaml -f ../Other_Files/compose.telegram.yaml up --build -d --wait

.PHONY: gemini up-gemini
gemini:
	@set -eu; raw=$${GEMINI_API_KEY:-$$(grep -E '^GEMINI_API_KEY=' .env 2>/dev/null | tail -1 | cut -d= -f2-)}; \
	key=$$(printf '%s' "$$raw" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$$//' -e 's/^"\(.*\)"$$/\1/' -e "s/^'\(.*\)'$$/\1/" -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$$//'); \
	if [ -z "$$key" ]; then echo "GEMINI_API_KEY is required for make gemini (set it in .env or the environment)"; exit 1; fi
	python3 scripts/configure.py
	VISION_PROVIDER=gemini $(DC) -f ../Other_Files/compose.yaml up --build -d --wait

up-gemini: gemini

.PHONY: n8n
n8n:
	$(DC) -f ../Other_Files/compose.yaml --profile n8n up -d --no-deps notification-bridge n8n
	uv run python -m scripts.n8n_setup
