#!/usr/bin/env bash
# PROVE THE FIELD GUIDE'S PREVIEW FIXTURE PRERENDERS.
#
# WHY THIS EXISTS
# ---------------
# The site's own build renders 16,524 pages across 11 locales and
# takes about SEVEN HOURS. The preview fixture is one page at the
# bottom of that queue, so proving it prerenders by watching the
# site's build means waiting seven hours for one file.
#
# This stages a MINIMAL Astro project that mirrors the site's own
# imports -- the same React integration, the same Layout, the same
# components, the same fixture -- and builds ONE route in seconds.
#
# It answers a single question: does the fixture page prerender
# without an error?
#
# IT PROVES NOTHING ELSE. It is not the site's build, it does not
# check the dish pages, and it must never be mistaken for them. The
# site's build is the site's build.
#
# Usage:
#   bash scripts/hermes/fixture-build.sh
#
# Exit codes:
#   0  the fixture prerendered
#   1  it did not, or the build failed

set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WEB="$REPO/apps/web"
PROJ="$REPO/scripts/fixture-build"

echo "==> staging the fixture project"
rm -rf "$PROJ/src" "$PROJ/public" "$PROJ/dist"

mkdir -p "$PROJ/src/pages/preview/field-guide"
cp "$WEB/src/pages/preview/field-guide/bibimbap.astro" \
   "$PROJ/src/pages/preview/field-guide/bibimbap.astro"

# The page's imports are relative, so the tree has to mirror the
# site's: the same components, the data, the layout, the lib and the
# styles.
for dir in components data layouts lib styles; do
  rm -rf "$PROJ/src/$dir"
  cp -r "$WEB/src/$dir" "$PROJ/src/$dir"
done

mkdir -p "$PROJ/public"
cp -r "$WEB/public/preview" "$PROJ/public/preview"

if [ ! -e "$PROJ/node_modules" ]; then
  ln -s "$WEB/node_modules" "$PROJ/node_modules"
fi

echo "==> building the one route"
cd "$WEB"
if pnpm exec astro build --root "$PROJ" 2>&1 | tail -6; then
  :
else
  echo "FAILED: the fixture build errored"
  exit 1
fi

OUT="$PROJ/dist/preview/field-guide/bibimbap/index.html"
if [ ! -f "$OUT" ]; then
  echo "FAILED: the fixture page was not prerendered"
  exit 1
fi

echo "==> checking what was built"
for needle in \
  'field-guide-anatomy__stage' \
  'field-guide-legend__button' \
  'Preview fixture'
do
  if ! grep -q "$needle" "$OUT"; then
    echo "FAILED: the built fixture has no '$needle'"
    exit 1
  fi
  echo "    ok: $needle"
done

# The fixture must not compete with the dishes in the index.
if ! grep -q 'name="robots" content="noindex' "$OUT"; then
  echo "FAILED: the fixture is not noindex"
  exit 1
fi
echo "    ok: it is noindex"

echo
echo "THE FIXTURE PRERENDERS."
