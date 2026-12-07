#!/bin/bash
# Script de inicialização SSL — roda UMA VEZ antes do primeiro deploy com HTTPS.
# Pré-requisito: DNS de nexusimulator.com e www.nexusimulator.com apontando para 82.25.75.110
#
# Uso: LETSENCRYPT_EMAIL=seu@email bash nginx/init-letsencrypt.sh

set -e

DOMAIN="nexusimulator.com"
DOMAINS="-d nexusimulator.com -d www.nexusimulator.com"
EMAIL="${LETSENCRYPT_EMAIL:?defina LETSENCRYPT_EMAIL (e-mail do Lets Encrypt)}"
COMPOSE_FILE="docker-compose.backend.yml"

echo "==> [1/5] Criando diretórios necessários..."
mkdir -p /etc/letsencrypt/live/$DOMAIN

echo "==> [2/5] Gerando certificado dummy temporário..."
docker compose -f $COMPOSE_FILE run --rm --entrypoint \
  "openssl req -x509 -nodes -newkey rsa:2048 -days 1 \
    -keyout /etc/letsencrypt/live/$DOMAIN/privkey.pem \
    -out /etc/letsencrypt/live/$DOMAIN/fullchain.pem \
    -subj '/CN=localhost'" certbot

echo "==> [3/5] Iniciando nginx com certificado dummy..."
docker compose -f $COMPOSE_FILE up --force-recreate -d nginx

echo "==> [4/5] Removendo certificado dummy e solicitando Let's Encrypt..."
docker compose -f $COMPOSE_FILE run --rm --entrypoint \
  "rm -rf /etc/letsencrypt/live/$DOMAIN \
          /etc/letsencrypt/archive/$DOMAIN \
          /etc/letsencrypt/renewal/$DOMAIN.conf" certbot

docker compose -f $COMPOSE_FILE run --rm --entrypoint \
  "certbot certonly --webroot -w /var/www/certbot \
    $DOMAINS \
    --email $EMAIL \
    --rsa-key-size 4096 \
    --agree-tos \
    --non-interactive \
    --force-renewal" certbot

echo "==> [5/5] Recarregando nginx com certificado real..."
docker compose -f $COMPOSE_FILE exec nginx nginx -s reload

echo ""
echo "✓ SSL configurado com sucesso para $DOMAIN"
echo "  Acesse: https://$DOMAIN"
