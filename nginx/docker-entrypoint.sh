#!/bin/sh
# Entrypoint do nginx: inicia + recarrega a cada 30s por 10min (pega cert real),
# depois a cada 6h (renovações periódicas do Let's Encrypt).
set -e

nginx -g "daemon off;" &
NGINX_PID=$!

# Recarrega a cada 30s durante os primeiros 10 minutos para pegar o cert real
# assim que o certbot terminar de provisioná-lo
i=0
while [ $i -lt 20 ]; do
    sleep 30
    nginx -s reload 2>/dev/null || true
    i=$((i + 1))
done

# Recarrega a cada 6h para renovações automáticas de cert
while :; do
    sleep 6h
    nginx -s reload 2>/dev/null || true
done &

wait $NGINX_PID
