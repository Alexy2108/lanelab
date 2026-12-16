#!/usr/bin/env bash
# Publie le contenu de dist/ sur la branche gh-pages (GitHub Pages « depuis une branche »).
# Sert quand on ne veut pas passer par le workflow GitHub Actions.
#   npm run build && bash scripts/publish-pages.sh
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
[ -f "$ROOT/dist/index.html" ] || { echo "dist/ absent : lance d'abord npm run build" >&2; exit 1; }
REMOTE=$(git -C "$ROOT" remote get-url origin)
REV=$(git -C "$ROOT" rev-parse --short HEAD)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
cp -R "$ROOT/dist/." "$TMP/"
touch "$TMP/.nojekyll" # pas de build Jekyll : les fichiers sont servis tels quels
cd "$TMP"
git init -q -b gh-pages
git add -A
git commit -q -m "Publication du site (source ${REV})

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_017PJgu2NR1qTCQMmyn3p4iG"
git push -f "$REMOTE" gh-pages
