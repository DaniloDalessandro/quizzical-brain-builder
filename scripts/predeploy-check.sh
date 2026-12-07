#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# predeploy-check.sh — validacao antes de qualquer deploy
# Uso: bash scripts/predeploy-check.sh [hml|prod]
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

ENV="${1:-hml}"
ERRORS=0

red()    { echo -e "\033[31m[ERRO]  $*\033[0m"; }
green()  { echo -e "\033[32m[OK]    $*\033[0m"; }
yellow() { echo -e "\033[33m[AVISO] $*\033[0m"; }
info()   { echo -e "\033[36m[INFO]  $*\033[0m"; }

info "=== Pre-deploy check: ambiente=$ENV ==="

# 1. ENV vars obrigatorias
info "Verificando variaveis de ambiente..."
REQUIRED_VARS=("SECRET_KEY" "DB_NAME" "DB_USER" "DEEPSEEK_API_KEY")
for var in "${REQUIRED_VARS[@]}"; do
  if [ -z "${!var:-}" ]; then
    red "Variavel $var nao configurada"
    ERRORS=$((ERRORS + 1))
  else
    green "$var configurado"
  fi
done

# 2. Compose file exists
if [ "$ENV" = "prod" ]; then
  COMPOSE_FILE="docker-compose.backend.yml"
else
  COMPOSE_FILE="docker-compose.hml.yml"
fi

info "Verificando arquivo Compose: $COMPOSE_FILE"
if [ ! -f "$COMPOSE_FILE" ]; then
  red "Arquivo $COMPOSE_FILE nao encontrado"
  ERRORS=$((ERRORS + 1))
else
  green "Arquivo $COMPOSE_FILE existe"
fi

# 3. Compose config valido
info "Validando sintaxe do Compose..."
if docker compose -f "$COMPOSE_FILE" config --quiet 2>/dev/null; then
  green "Compose config valido"
else
  red "Compose config invalido"
  ERRORS=$((ERRORS + 1))
fi

# 4. Disco disponivel (minimo 2GB)
info "Verificando espaco em disco..."
AVAIL_KB=$(df -k / 2>/dev/null | tail -1 | awk '{print $4}')
AVAIL_GB=$((AVAIL_KB / 1024 / 1024))
if [ "$AVAIL_GB" -lt 2 ]; then
  red "Menos de 2GB disponivel: ${AVAIL_GB}GB"
  ERRORS=$((ERRORS + 1))
else
  green "Disco: ${AVAIL_GB}GB disponivel"
fi

# 5. Docker funcionando
info "Verificando Docker..."
if docker info > /dev/null 2>&1; then
  green "Docker OK"
else
  red "Docker nao acessivel"
  ERRORS=$((ERRORS + 1))
fi

# 6. Imagem existe (se usando GHCR)
if [ -n "${BACKEND_IMAGE:-}" ]; then
  info "Verificando imagem: $BACKEND_IMAGE"
  if docker manifest inspect "$BACKEND_IMAGE" > /dev/null 2>&1; then
    green "Imagem $BACKEND_IMAGE existe no registry"
  else
    red "Imagem $BACKEND_IMAGE NAO encontrada no registry"
    ERRORS=$((ERRORS + 1))
  fi
fi

# 7. Relatorio
echo ""
if [ "$ERRORS" -gt 0 ]; then
  red "=== $ERRORS erro(s) encontrado(s) — deploy bloqueado ==="
  exit 1
else
  green "=== Todos os checks passaram — deploy pode prosseguir ==="
  exit 0
fi
