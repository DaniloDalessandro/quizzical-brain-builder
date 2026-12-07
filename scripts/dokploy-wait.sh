#!/usr/bin/env bash
# Aguarda o deploy de um compose no Dokploy terminar e falha se nao der certo.
#
# Uso: dokploy-wait.sh <DOKPLOY_URL> <COMPOSE_ID> <DESDE_ISO8601> [TIMEOUT_SEGUNDOS]
#   - Requer o cookie de sessao em /tmp/dokploy_cookies.txt (step "Login Dokploy").
#   - Considera apenas deployments criados a partir de DESDE (os disparados por este job).
#   - done      -> sucesso
#   - error     -> falha
#   - cancelled -> falha se nenhum deployment mais novo assumir em ~1 min
#   - timeout   -> falha
#
# Motivo: os jobs de deploy so disparavam o Dokploy e terminavam verdes; o HML
# ficou fora do ar por semanas com o pipeline "ok".
set -euo pipefail

URL="$1"; COMPOSE_ID="$2"; SINCE="$3"; TIMEOUT="${4:-1500}"
COOKIES=/tmp/dokploy_cookies.txt
INPUT=$(jq -rn --arg id "$COMPOSE_ID" '{json:{composeId:$id}}|@uri')
DEADLINE=$(( $(date +%s) + TIMEOUT ))
CANCELLED_POLLS=0

while [ "$(date +%s)" -lt "$DEADLINE" ]; do
  RESP=$(curl -s -b "$COOKIES" "$URL/api/trpc/deployment.allByCompose?input=$INPUT" || true)
  LAST=$(echo "$RESP" | jq -c --arg s "$SINCE" \
    '[.result.data.json[]? | select(.createdAt >= $s)] | sort_by(.createdAt) | last // empty' 2>/dev/null || true)

  if [ -z "$LAST" ]; then
    echo "$(date -u +%H:%M:%S) aguardando o deployment aparecer no Dokploy..."
    sleep 15; continue
  fi

  STATUS=$(echo "$LAST" | jq -r '.status')
  echo "$(date -u +%H:%M:%S) status=$STATUS"

  case "$STATUS" in
    done)
      echo "Deploy concluido no Dokploy."
      exit 0 ;;
    error)
      echo "::error::Deploy terminou com ERRO no Dokploy (ver Dokploy > Deployments)."
      echo "$LAST" | jq '{title, createdAt, errorMessage}'
      exit 1 ;;
    cancelled)
      CANCELLED_POLLS=$((CANCELLED_POLLS + 1))
      if [ "$CANCELLED_POLLS" -ge 4 ]; then
        echo "::error::Deploy CANCELADO no Dokploy e nenhum outro assumiu."
        exit 1
      fi ;;
    *)
      CANCELLED_POLLS=0 ;;
  esac
  sleep 15
done

echo "::error::Timeout de ${TIMEOUT}s aguardando o Dokploy."
exit 1
