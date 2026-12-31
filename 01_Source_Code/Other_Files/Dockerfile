FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.9.21 /uv /usr/local/bin/uv
WORKDIR /app/Backend
COPY Backend/pyproject.toml Backend/uv.lock ./
ARG INSTALL_ML=0
RUN UV_HTTP_TIMEOUT=180 sh -ec 'if [ "$INSTALL_ML" = "1" ]; then uv sync --frozen --no-dev --extra semantic --extra voice; else uv sync --frozen --no-dev; fi'
ENV PATH="/app/Backend/.venv/bin:$PATH" OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
COPY Backend/services services
COPY Backend/ml ml
COPY Backend/alembic.ini .
COPY Database /app/Database
USER 10001
