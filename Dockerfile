# The hosted server (apps/api/antibody_api/hosted.py): the desk, a room for each visitor, and the trained classifier.
FROM python:3.12-slim

COPY --from=ghcr.io/astral-sh/uv:0.9 /uv /bin/uv
RUN useradd --create-home antibody && mkdir /app && chown antibody /app
USER antibody
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_NO_CACHE=1 PYTHONUNBUFFERED=1 PATH=/app/apps/api/.venv/bin:$PATH
# A small host lends a fraction of one core, and gives back little memory that was once used.
ENV ANTIBODY_THREADS=1 MALLOC_ARENA_MAX=2

COPY --chown=antibody packages/meko-immune packages/meko-immune
COPY --chown=antibody apps/api apps/api
RUN uv sync --project apps/api --frozen --no-dev

# The classifier is part of the image, checked against release.json, so a cold start downloads nothing.
RUN python -c "import json; from meko_immune.model import RELEASE, fetch; print(fetch(json.loads(RELEASE.read_text())))"

COPY --chown=antibody data data
COPY --chown=antibody experiments/results experiments/results

EXPOSE 10000
CMD ["antibody-api", "host", "--port", "10000"]
