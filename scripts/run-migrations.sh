#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# run-migrations.sh — executa migrations de forma controlada e segura
# Uso: bash scripts/run-migrations.sh [hml|prod] [--dry-run]
#
# Este script deve ser chamado ANTES de subir a nova versao da aplicacao.
# Se as migrations falharem, o script sai com erro e o deploy e abortado.
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

ENV="${1:-hml}"
DRY_RUN="${2:-}"

red()    { echo -e "\033[31m[ERRO]  $*\033[0m"; }
green()  { echo -e "\033[32m[OK]    $*\033[0m"; }
info()   { echo -e "\033[36m[INFO]  $*\033[0m"; }

if [ "$ENV" = "prod" ]; then
  COMPOSE_FILE="docker-compose.backend.yml"
  SERVICE="backend"
else
  COMPOSE_FILE="docker-compose.hml.yml"
  SERVICE="backend"
fi

info "=== Migrations: env=$ENV compose=$COMPOSE_FILE ==="

if [ "$DRY_RUN" = "--dry-run" ]; then
  info "Modo dry-run — verificando migrations pendentes..."
  docker compose -f "$COMPOSE_FILE" run --rm "$SERVICE" \
    python manage.py migrate --noinput --check
  green "Nenhuma migration pendente"
  exit 0
fi

info "Rodando migrate..."
docker compose -f "$COMPOSE_FILE" run --rm "$SERVICE" \
  python manage.py migrate --noinput

green "=== Migrations aplicadas com sucesso ==="
