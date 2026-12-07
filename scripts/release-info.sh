#!/usr/bin/env bash
# Calcula a proxima versao (SemVer) e gera as notas de release a partir dos
# commits (Conventional Commits) desde a ultima tag vX.Y.Z.
#
# Uso:
#   bash scripts/release-info.sh [REF]          # REF padrao: origin/develop
#   bash scripts/release-info.sh [REF] --notes  # imprime so as notas (markdown)
#
# Saida (modo padrao): linhas CHAVE=valor seguidas das notas apos "---NOTES---".
#   LAST_TAG                ultima tag de versao (maior vX.Y.Z)
#   BASE_VERSION            versao de partida: a da ultima tag, ou a do main se for maior (release sem tag)
#   PACKAGE_VERSION         "version" de front/package.json em REF
#   BUMP                    major | minor | patch | none
#   NEXT_VERSION            versao a lancar (vazio se BUMP=none)
#   PACKAGE_OK              true se package.json ja esta em NEXT_VERSION
#   COMMITS                 quantidade de commits (sem merges) no intervalo
#
# Regras de BUMP (ver README > Versionamento e release):
#   major -> algum commit com "!" no tipo (feat!:) ou "BREAKING CHANGE" no corpo
#   minor -> algum feat
#   patch -> algum fix / bugfix / perf / refactor / revert
#   none  -> so docs / ci / test / chore / style / build
set -euo pipefail

REF="${1:-origin/develop}"
NOTES_ONLY="false"
[ "${2:-}" = "--notes" ] && NOTES_ONLY="true"

# RELEASE_BASE_TAG fixa a tag de partida (usado por scripts/tag-release.sh para
# gerar as notas de uma versao antiga sem pegar commits de versoes mais novas).
LAST_TAG="${RELEASE_BASE_TAG:-$(git tag --list 'v[0-9]*.[0-9]*.[0-9]*' --sort=-v:refname | head -n1)}"
[ -n "$LAST_TAG" ] || { echo "Nenhuma tag vX.Y.Z encontrada" >&2; exit 1; }
BASE_VERSION="${LAST_TAG#v}"
BASE_REF="$LAST_TAG"
BASE_LABEL="$LAST_TAG"
# Releases sem tag (ex.: v1.9.2-v1.9.4, que alteraram workflows sem RELEASE_TOKEN):
# se o main ja esta numa versao maior que a ultima tag, parte do main, para nao
# repetir numero de versao nem notas ja lancadas.
if [ -z "${RELEASE_BASE_TAG:-}" ] && git rev-parse -q --verify origin/main >/dev/null; then
  MAIN_VERSION=$(git show "origin/main:front/package.json" | sed -n 's/^ *"version": *"\([^"]*\)".*/\1/p' | head -n1)
  if [ -n "$MAIN_VERSION" ] && [ "$MAIN_VERSION" != "$BASE_VERSION" ] \
     && [ "$(printf '%s\n%s\n' "$BASE_VERSION" "$MAIN_VERSION" | sort -V | tail -n1)" = "$MAIN_VERSION" ]; then
    BASE_VERSION="$MAIN_VERSION"
    BASE_REF="origin/main"
    BASE_LABEL="v${MAIN_VERSION} (main, sem tag)"
  fi
fi
RANGE="${BASE_REF}..${REF}"

PACKAGE_VERSION=$(git show "${REF}:front/package.json" | sed -n 's/^ *"version": *"\([^"]*\)".*/\1/p' | head -n1)

# Assuntos dos commits (sem merges e sem commits de release)
SUBJECTS=$(git log "$RANGE" --no-merges --format='%s' | grep -v -E '^chore\(release\)' || true)
COMMITS=$(printf '%s\n' "$SUBJECTS" | grep -c . || true)

has() { printf '%s\n' "$SUBJECTS" | grep -q -E "$1"; }

BUMP="none"
if has '^[a-z]+(\([^)]*\))?!:' || git log "$RANGE" --no-merges --format='%b' | grep -q 'BREAKING CHANGE'; then
  BUMP="major"
elif has '^feat(\([^)]*\))?:'; then
  BUMP="minor"
elif has '^(fix|bugfix|perf|refactor|revert|Revert)(\([^)]*\))?:?'; then
  BUMP="patch"
fi

IFS=. read -r MA MI PA <<< "$BASE_VERSION"
case "$BUMP" in
  major) NEXT_VERSION="$((MA + 1)).0.0" ;;
  minor) NEXT_VERSION="${MA}.$((MI + 1)).0" ;;
  patch) NEXT_VERSION="${MA}.${MI}.$((PA + 1))" ;;
  *)     NEXT_VERSION="" ;;
esac
PACKAGE_OK=$([ -n "$NEXT_VERSION" ] && [ "$PACKAGE_VERSION" = "$NEXT_VERSION" ] && echo true || echo false)

section() { # $1 titulo  $2 regex
  local lines
  lines=$(printf '%s\n' "$SUBJECTS" | grep -E "$2" | sed -E 's/^/- /' || true)
  [ -n "$lines" ] && printf '### %s\n%s\n\n' "$1" "$lines"
  return 0
}

notes() {
  section 'Mudancas incompativeis' '^[a-z]+(\([^)]*\))?!:'
  section 'Novidades' '^feat(\([^)]*\))?:'
  section 'Correcoes' '^(fix|bugfix|perf|revert|Revert)(\([^)]*\))?:?'
  section 'Melhorias internas' '^(refactor|ci|build|chore|docs|test|style)(\([^)]*\))?:'
  printf '_Commits desde %s: %s_\n' "$BASE_LABEL" "$COMMITS"
}

if [ "$NOTES_ONLY" = "true" ]; then
  notes
  exit 0
fi

echo "LAST_TAG=$LAST_TAG"
echo "BASE_VERSION=$BASE_VERSION"
echo "PACKAGE_VERSION=$PACKAGE_VERSION"
echo "BUMP=$BUMP"
echo "NEXT_VERSION=$NEXT_VERSION"
echo "PACKAGE_OK=$PACKAGE_OK"
echo "COMMITS=$COMMITS"
echo "---NOTES---"
notes
