#!/usr/bin/env bash
# Restore the REAL cover images into the built tree, for screenshots.
#
# The build wipes `apps/web/dist/`, and the mock API serves synthetic
# covers, so a screenshot taken straight after a build shows a broken
# or placeholder photograph. The real files live on the live site.
#
# They are downloaded into `dist/` only. Nothing here is committed:
# the cover binaries stay out of source control.
set -euo pipefail

DIST="$(cd "$(dirname "$0")/.." && pwd)/dist"
SLUGS="${*:-moussaka-greek nasi-goreng baklava}"

for slug in $SLUGS; do
  mkdir -p "$DIST/media/dishes/$slug"
  for w in 1536w 800w; do
    url="https://gustale.com/media/dishes/$slug/cover-$w.webp"
    out="$DIST/media/dishes/$slug/cover-$w.webp"
    if [ ! -s "$out" ]; then
      curl -sfL "$url" -o "$out" || echo "  MISS $slug/$w"
    fi
  done
  printf '  %-16s %s\n' "$slug" "$(ls -la "$DIST/media/dishes/$slug" 2>/dev/null | awk 'NR>1{printf "%s ", $5}')"
done
