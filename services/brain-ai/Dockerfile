# syntax=docker/dockerfile:1
# Build from the REPO ROOT context (docker build -f services/brain-ai/Dockerfile .)
# because brain-ai needs the repo-root queries/ directory (analytics SQL), which
# lives outside the service folder.

# ── build stage: install runtime deps into an isolated venv ───────────────────
FROM python:3.11-slim AS build
WORKDIR /app
RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"
COPY services/brain-ai/requirements.txt ./
# Runtime deps only — requirements-dev (mypy/pytest/ruff) is never installed.
# psycopg[binary] bundles libpq, so no apt build/runtime libs are needed.
RUN pip install --no-cache-dir -r requirements.txt

# ── runtime stage: slim base + the venv + source + queries ────────────────────
FROM python:3.11-slim AS runtime
WORKDIR /app
ENV PATH="/opt/venv/bin:$PATH" \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    QUERIES_DIR=/app/queries
COPY --from=build /opt/venv /opt/venv
COPY services/brain-ai/src ./src
COPY queries ./queries
EXPOSE 8000
# Config comes from the container ENVIRONMENT only — no .env is copied in.
CMD ["uvicorn", "src.main:app", "--host", "0.0.0.0", "--port", "8000"]
