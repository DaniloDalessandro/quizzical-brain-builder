# ── Build stage: compila deps com gcc/headers ─────────────────────────────────
FROM python:3.13-slim AS builder

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    libpq-dev gcc \
    libjpeg-dev zlib1g-dev libpng-dev \
    && rm -rf /var/lib/apt/lists/*

RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"

COPY requirements.txt .
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install -r requirements.txt

# ── Runtime stage: somente o necessário para rodar ────────────────────────────
FROM python:3.13-slim AS runner

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/opt/venv/bin:$PATH"

# Apenas runtime deps: libpq5 (psycopg) + curl (healthcheck)
RUN apt-get update && apt-get install -y --no-install-recommends \
    libpq5 curl \
    && rm -rf /var/lib/apt/lists/*

# Usuário não-privilegiado (nunca rodar como root em produção)
RUN addgroup --system --gid 1001 django && \
    adduser  --system --uid 1001 --ingroup django django

# Copia venv compilado e código da aplicação
COPY --from=builder /opt/venv /opt/venv
COPY --chown=django:django . .

# media/ fica fora da imagem (.dockerignore): sem esta pasta o volume de mídia
# era montado como root e o upload de imagem falhava (PermissionError → HTTP 500).
RUN mkdir -p /app/media && chown django:django /app/media

USER django

EXPOSE 8000

CMD ["gunicorn", "core.wsgi:application", \
     "--bind", "0.0.0.0:8000", \
     "--workers", "3", \
     "--timeout", "600", \
     "--graceful-timeout", "30", \
     "--access-logfile", "-", \
     "--error-logfile", "-"]
