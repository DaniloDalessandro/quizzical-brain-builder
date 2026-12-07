#!/usr/bin/env bash
# Cria a tag vX.Y.Z e o GitHub Release de cada release de producao
# que ainda nao tem tag. Roda no fim do deploy-prod.yml, depois dos smoke tests.
#
# Uso:
#   bash scripts/tag-release.sh [REF]          # REF padrao: HEAD (merge commit do main)
#   DRY_RUN=true bash scripts/tag-release.sh   # so mostra o que faria
#
# Como acha os releases: percorre o historico do main (first-parent) desde a
# ultima tag ate REF. Cada commit em que front/package.json muda de versao em
# relacao ao commit anterior do main e um release. Se a tag dessa versao ainda
# nao existe, cria o GitHub Release (que cria a tag) nesse commit, com as notas de
# scripts/release-info.sh. Assim, um release que ficou sem tag (ex.: deploy
# anterior falhou nesta etapa) e criado no proximo deploy.
#
# Idempotente: tag ja existente e pulada; nada e sobrescrito.
# Precisa de: git com historico completo e tags, gh autenticado (GH_TOKEN) com
# permissao contents: write.
set -euo pipefail

REF="${1:-HEAD}"
DRY_RUN="${DRY_RUN:-false}"
TAG_GLOB='v[0-9]*.[0-9]*.[0-9]*'

version_at() {
  git show "$1:front/package.json" 2>/dev/null \
    | sed -n 's/^ *"version": *"\([^"]*\)".*/\1/p' | head -n1
}

BASE=$(git describe --tags --abbrev=0 --match "$TAG_GLOB" "$REF" 2>/dev/null || true)
if [ -n "$BASE" ]; then
  COMMITS=$(git rev-list --first-parent --reverse "${BASE}..${REF}")
else
  COMMITS=$(git rev-list --first-parent --reverse "$REF")
fi

CREATED=0
FAILED=""
for C in $COMMITS; do
  V=$(version_at "$C")
  [ -n "$V" ] || continue
  PARENT=$(git rev-parse "${C}^1" 2>/dev/null || true)
  PV=""
  [ -n "$PARENT" ] && PV=$(version_at "$PARENT")
  [ "$V" != "$PV" ] || continue          # versao nao mudou: nao e release

  TAG="v$V"
  if git rev-parse -q --verify "refs/tags/$TAG" >/dev/null; then
    echo "$TAG ja existe, pulando."
    continue
  fi

  PREV=$(git tag --list "$TAG_GLOB" --sort=-v:refname --merged "$C" | head -n1)
  NOTES_FILE=$(mktemp)
  if [ -n "$PREV" ]; then
    RELEASE_BASE_TAG="$PREV" bash scripts/release-info.sh "$C" --notes > "$NOTES_FILE"
  else
    echo "Primeira versao com tag." > "$NOTES_FILE"
  fi

  echo "Release $TAG no commit ${C:0:7} (anterior: ${PREV:-nenhuma})"
  cat "$NOTES_FILE"

  if [ "$DRY_RUN" = "true" ]; then
    echo "(DRY_RUN) nao criou $TAG"
  else
    # A tag e criada pela API de Releases (--target), nao por git push: o GitHub
    # recusa push de tag do GITHUB_TOKEN quando o commit mexe em workflows
    # ("refusing to allow a GitHub App to create or update workflow").
    # Sem RELEASE_TOKEN (PAT com Workflows: write), o GitHub recusa criar a tag
    # num commit que altera .github/workflows. Nesse caso avisa e segue para a
    # proxima versao, sem travar as seguintes.
    if ! gh release create "$TAG" --target "$C" --title "$TAG" --notes-file "$NOTES_FILE"; then
      # O GitHub recusa (403) quando os workflows do commit-alvo diferem dos
      # workflows atuais do REF. Visto em 06/12/2026: v1.9.4 (sem mudanca de
      # workflow no proprio commit) falhou por ser anterior ao PR 61; v1.9.5
      # (alvo = REF) passou mesmo alterando workflow.
      if ! git diff --quiet "$C" "$REF" -- .github/workflows; then
        # Limite conhecido: sem RELEASE_TOKEN (PAT com Workflows: write) o GitHub
        # nao deixa o GITHUB_TOKEN criar tag em release que altera workflows.
        # Decisao do responsavel: esses releases ficam sem tag, sem quebrar o job.
        echo "::warning::$TAG sem tag: os workflows desse commit diferem dos atuais e nao ha RELEASE_TOKEN."
      else
        echo "::error::Nao foi possivel criar $TAG (commit ${C:0:7})."
        FAILED="$FAILED $TAG"
      fi
    fi
  fi
  # Tag local para o proximo release do loop achar esta como anterior.
  git rev-parse -q --verify "refs/tags/$TAG" >/dev/null || git tag "$TAG" "$C"
  rm -f "$NOTES_FILE"
  CREATED=$((CREATED + 1))
done

echo "Releases processados: $CREATED"
if [ -n "$FAILED" ]; then
  echo "Falharam:$FAILED"
  exit 1
fi
