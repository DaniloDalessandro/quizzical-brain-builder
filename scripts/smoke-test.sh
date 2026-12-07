#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# smoke-test.sh — testes basicos apos deploy
# Uso: bash scripts/smoke-test.sh https://nexusimulator.com [--fail-fast]
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

BASE_URL="${1:-https://nexusimulator.com}"
FAIL_FAST="${2:-}"
ERRORS=0
MAX_RETRIES=10
RETRY_INTERVAL=6  # segundos entre retries (total ~60s de espera)

red()    { echo -e "\033[31m[FAIL]  $*\033[0m"; }
green()  { echo -e "\033[32m[PASS]  $*\033[0m"; }
yellow() { echo -e "\033[33m[WARN]  $*\033[0m"; }
info()   { echo -e "\033[36m[INFO]  $*\033[0m"; }

check_http() {
  local label="$1"
  local url="$2"
  local expected="${3:-200}"
  local retries=0

  while [ $retries -lt $MAX_RETRIES ]; do
    STATUS=$(curl -s -o /dev/null -w "%{http_code}" --max-time 10 "$url" 2>/dev/null || echo "000")
    if [ "$STATUS" = "$expected" ]; then
      green "$label ($url) -> HTTP $STATUS"
      return 0
    fi
    retries=$((retries + 1))
    if [ $retries -lt $MAX_RETRIES ]; then
      yellow "$label HTTP $STATUS (tentativa $retries/$MAX_RETRIES) — aguardando ${RETRY_INTERVAL}s..."
      sleep $RETRY_INTERVAL
    fi
  done

  red "$label ($url) -> HTTP $STATUS (esperado $expected)"
  ERRORS=$((ERRORS + 1))
  if [ "$FAIL_FAST" = "--fail-fast" ]; then
    red "Fail-fast ativado — abortando smoke tests"
    exit 1
  fi
}

info "=== Smoke tests: $BASE_URL ==="

check_http "Frontend"             "$BASE_URL/"                    "200"
check_http "Health (legacy)"      "$BASE_URL/api/health/"         "200"
check_http "Health live"          "$BASE_URL/api/health/live/"    "200"
check_http "Health ready"         "$BASE_URL/api/health/ready/"   "200"
check_http "Login page"           "$BASE_URL/login"               "200"
check_http "API accounts"         "$BASE_URL/api/accounts/"       "404"  # 404 = rota existe mas nao ha path raiz

# Teste de autenticacao (deve retornar 400 com credenciais invalidas, nao 500)
info "Testando endpoint de login..."
LOGIN_STATUS=$(curl -s -o /dev/null -w "%{http_code}" --max-time 10 \
  -X POST "$BASE_URL/api/accounts/login/" \
  -H "Content-Type: application/json" \
  -d '{"email":"smoke@test.com","password":"wrongpassword"}' 2>/dev/null || echo "000")
if [ "$LOGIN_STATUS" = "400" ] || [ "$LOGIN_STATUS" = "401" ]; then
  green "Login endpoint responde ($LOGIN_STATUS — credenciais invalidas esperadas)"
else
  red "Login endpoint retornou $LOGIN_STATUS (esperado 400/401)"
  ERRORS=$((ERRORS + 1))
fi

# Relatorio
echo ""
if [ "$ERRORS" -gt 0 ]; then
  red "=== $ERRORS smoke test(s) falharam ==="
  exit 1
else
  green "=== Todos os smoke tests passaram ==="
  exit 0
fi
