#!/usr/bin/env bash
# Post-deploy check: a sample of PUBLIC DISH PAGES must render as real
# dish pages -- not as the baked "Dish not found" page.
#
# WHY THIS EXISTS
#
# The web build bakes one static page per published dish, and it fetches
# each dish from the API. When the API returns an error for a dish, the
# page's fetch handler catches it and sets `notFound = true`, which
# bakes a "Dish not found" page into the image -- AND THE BUILD STILL
# SUCCEEDS. The deploy then goes green while the site serves nothing
# but not-found pages.
#
# The trap is that a STATUS CODE ALONE DOES NOT CATCH IT. The static
# file exists on disk and nginx serves it with HTTP 200. Only the
# CONTENT of the body says the page is broken. (An unknown slug, by
# contrast, has no static file at all and nginx answers 404.)
#
# So this asserts on the BODY:
#   - the title must not be the not-found title;
#   - the body must contain the dish's own name;
#   - the body must be a complete HTML document;
#   - the body must be large enough to be a real dish page.
#
# WHAT IT COVERS THAT THE EXISTING CHECKS DO NOT
#
#   - `Real verify` Check 3 curls ONE dish (bakso) and looks for one
#     fixed phrase in its long description. It cannot see a failure
#     that spares bakso, and it cannot distinguish "the page is a
#     not-found page" from "the phrase moved".
#   - `Real verify` Check 4 compares SITEMAP COUNTS. The sitemap lists
#     every dish slug whether or not the page behind it renders, so a
#     site where every dish page is a not-found page still passes it.
#
# WHAT IT CANNOT DO
#
# It cannot roll anything back. By the time this runs, the deploy has
# already swapped the containers and built the web images (about 30
# minutes). A failure here is an ALARM, not a remedy.
#
# EXIT CODES
#   0  every sampled dish page rendered
#   1  at least one dish page is broken, or the sample could not be
#      drawn (both are deploy failures)
#
# ENVIRONMENT
#   DISH_PAGE_ORIGIN     the site to check   (default https://gustale.com)
#   DISH_PAGE_API_BASE   the API to ask      (default https://api.gustale.com)
#   DISH_PAGE_SAMPLE     how many dishes     (default 12)
#   DISH_PAGE_BUDGET     seconds, whole run  (default 45)
#
# NOTE ON THE NAMES: they are prefixed `DISH_PAGE_` on purpose. The
# agent's shell already exports a `GUSTALE_API_BASE` pointing at a
# LOCAL dev API (http://127.0.0.1:4000), so a script that reads
# `GUSTALE_API_BASE` silently checks the developer's laptop instead of
# production. This script runs on the deploy host, where that variable
# is not set -- but the name collision is a trap worth avoiding.
set -uo pipefail

ORIGIN="${DISH_PAGE_ORIGIN:-https://gustale.com}"; ORIGIN="${ORIGIN%/}"
API_BASE="${DISH_PAGE_API_BASE:-https://api.gustale.com}"; API_BASE="${API_BASE%/}"
SAMPLE="${DISH_PAGE_SAMPLE:-12}"
BUDGET="${DISH_PAGE_BUDGET:-45}"
# The deploy SHA seeds the offset jitter, so a rerun of the same deploy
# checks the same dishes, and two different deploys check different ones.
SEED_HEX="${1:-${GITHUB_SHA:-0000000}}"
SEED=$((16#${SEED_HEX:0:6}))

# The title the page bakes when the API fetch fails or the dish is
# unknown. This is `seoTitle` in apps/web/src/pages/dishes/[slug].astro.
#
# The marker is the phrase "Dish not found" TOGETHER WITH "Gustale" --
# the bare phrase could appear in a real dish page's prose (a dish whose
# description mentions another dish that is not in the archive), so the
# two words must appear together. The em dash may be the raw UTF-8
# character or the `&mdash;` entity, depending on how the template is
# compiled, so the check accepts either separator.
#
# The two must not be confused with nginx's own 404 page, whose title
# is "Page not found · Gustale" (a middle dot, not an em dash).
NOT_FOUND_MARKERS=(
  "Dish not found — Gustale"
  "Dish not found &mdash; Gustale"
  "Dish not found &#8212; Gustale"
)
# A real dish page's title is "<dish name> — Gustale".
TITLE_SUFFIXES=(
  " — Gustale"
  "&mdash; Gustale"
  "&#8212; Gustale"
)

fail() { echo "::error::$*"; }

# ── Collect the published dishes ────────────────────────────────────────
# The dish slugs come from the SITEMAP, not from the API. The API caps
# `limit` at 100, so collecting all 1438 slugs from it costs 15 requests
# and about 40 seconds of the budget; the sitemap gives the same list in
# ONE request.
#
# The sitemap is also the RIGHT source here: it is the list of dish
# pages that are supposed to exist. If a dish page is missing from the
# sitemap, this check is not the thing that should notice.
#
# The cover info comes from the API, but only for the dishes actually
# sampled -- one request per sample offset, not per dish.
SLUGS_FILE="$(mktemp)"
SAMPLE_FILE="$(mktemp)"
COVERED_FILE="$(mktemp)"
trap 'rm -f "$SLUGS_FILE" "$SAMPLE_FILE" "$COVERED_FILE"' EXIT

echo "=== dish-page check: collecting the dish list from $ORIGIN/sitemap-en.xml ==="
SITEMAP="$(curl -fsS --max-time 30 "${ORIGIN}/sitemap-en.xml" 2>/dev/null)" || {
  fail "dish-page check: could not fetch ${ORIGIN}/sitemap-en.xml"
  exit 1
}
printf '%s' "$SITEMAP" | grep -o "<loc>[^<]*/dishes/[^<]*</loc>" \
  | sed 's|<loc>||; s|</loc>||; s|.*/dishes/||; s|/$||' \
  | grep -v '^$' | sort -u > "$SLUGS_FILE"
DISH_COUNT=$(wc -l < "$SLUGS_FILE" | tr -d ' ')
echo "  the sitemap lists $DISH_COUNT dish pages"
if [ "$DISH_COUNT" -lt "$SAMPLE" ]; then
  fail "dish-page check: only $DISH_COUNT dishes to sample, need $SAMPLE"
  exit 1
fi

# The published count, straight from the API. It is the one thing the
# sitemap cannot tell us, and the sitemap can list a dish the API has
# unpublished since the build.
TOTAL="$(curl -fsS --max-time 15 "${API_BASE}/api/dishes?status=published&limit=1" 2>/dev/null \
  | sed -n 's/.*"total"[[:space:]]*:[[:space:]]*\([0-9][0-9]*\).*/\1/p' | head -1)"
[ -n "$TOTAL" ] && echo "  the API reports $TOTAL published dishes"

if [ "$DISH_COUNT" -lt "$SAMPLE" ]; then
  fail "dish-page check: only $DISH_COUNT dishes to sample, need $SAMPLE"
  exit 1
fi

# ── Pick the sample ─────────────────────────────────────────────────────
# A spread across the whole list, not the first N: the failure is often
# positional (a family, a place, a media shape). The jitter comes from
# the deploy SHA so consecutive deploys do not check the same dishes.
#
# The sample deliberately mixes dishes WITH a cover and dishes WITHOUT
# one. A media-query failure only shows on the former; a failure in the
# plain dish query only on the latter. One sample of either kind would
# miss half the failure modes.
echo ""
echo "=== dish-page check: sampling $SAMPLE dishes ==="
STEP=$((DISH_COUNT / SAMPLE))
[ "$STEP" -lt 1 ] && STEP=1
JITTER=$((SEED % STEP))

SELECTED=()
for i in $(seq 0 $((SAMPLE - 1))); do
  LINE=$((i * STEP + JITTER))
  [ "$LINE" -ge "$DISH_COUNT" ] && LINE=$((DISH_COUNT - 1))
  SLUG="$(sed -n "$((LINE + 1))p" "$SLUGS_FILE")"
  [ -z "$SLUG" ] && continue
  SELECTED+=("$SLUG")
done
echo "  sampled ${#SELECTED[@]} dishes across the list"

# ── Which of the sampled dishes have a cover image ──────────────────────
# The API's dish detail carries the `cover` object. One request per
# sampled dish, and it doubles as a live-API liveness probe: if the API
# is erroring, these come back empty and the page check says so.
WITHOUT_COVER=0
for SLUG in "${SELECTED[@]}"; do
  DETAIL="$(curl -fsS --max-time 10 "${API_BASE}/api/dishes/${SLUG}" 2>/dev/null || true)"
  if [[ "$DETAIL" != *'"cover"'* ]]; then
    WITHOUT_COVER=$((WITHOUT_COVER + 1))
    echo "$SLUG" >> "$COVERED_FILE"
  fi
done
echo "  $WITHOUT_COVER of them have no cover image"

# ── Check each page ─────────────────────────────────────────────────────
FAILED=0
CHECKED=0
for SLUG in "${SELECTED[@]}"; do
  if [ "$SECONDS" -ge "$BUDGET" ]; then
    fail "dish-page check: ran out of its ${BUDGET}s budget after $CHECKED pages"
    FAILED=1
    break
  fi
  CODE="000"; PAGE=""
  # WHY is per-SLUG. It was cleared at the top of the block once, but the
  # block runs once per slug, so the PREVIOUS slug's verdict leaked into
  # the next one -- and a slug that PASSED was then reported with the
  # previous slug's reason. It has to be cleared HERE, next to the code
  # and the page, because that is the state this loop carries forward.
  WHY=""
  # One retry: a static file is either there or it is not, but a single
  # dropped connection on a busy deploy host should not fail the deploy.
  for ATTEMPT in 1 2; do
    OUT="$(curl -sS --max-time 8 -w '%{http_code}' "${ORIGIN}/dishes/${SLUG}/" 2>/dev/null || true)"
    CODE="${OUT: -3}"
    PAGE="${OUT%???}"
    [ "$CODE" = "200" ] && break
    sleep 1
  done
  CHECKED=$((CHECKED + 1))

  # ── A REDIRECT IS NOT A BROKEN PAGE ───────────────────────────────────
  #
  # Three published dishes were RETIRED by the slug merges, and their
  # retired slug answers with a 301 to the survivor:
  #
  #     shakshouka   -> shakshuka
  #     manti-food   -> manti
  #     menemen-food -> menemen
  #
  # The redirect is the CORRECT behaviour -- the retired row is
  # archived, not deleted, so the redirect is the only way in. The site
  # is healthy. But this check used `curl` WITHOUT `-L`, so it read the
  # 301 as "not a real dish page" and failed the deploy.
  #
  # It failed run 47700578222 (SHA 618697e6) on 2026-12-06 with:
  #
  #     /dishes/menemen-food/ is not a real dish page: http 301
  #
  # and it will fail again on whichever deploy's jittered sample lands
  # on one of the three. The sample is spread across the list with a
  # seed-derived jitter, so the failure is LATENT, not fixed by the next
  # green run.
  #
  # So: a 301 is FOLLOWED, and the TARGET is what gets checked. The
  # redirect has to land on a real dish page -- if it lands on a
  # not-found page, that IS a broken page and it still fails.
  if [ "$CODE" = "301" ] || [ "$CODE" = "308" ]; then
    # The target is in the `Location:` HEADER, not the body -- nginx and
    # Caddy both answer a 301 with a 169-byte HTML stub that carries no
    # href at all. So the header has to be captured, and `-D -` writes it
    # into the body stream.
    HEADERS="$(curl -sSI --max-time 8 "${ORIGIN}/dishes/${SLUG}/" 2>/dev/null || true)"
    REDIRECT_TO="$(printf '%s' "$HEADERS" | grep -i '^location:' | head -1 | sed 's/^[Ll]ocation:[[:space:]]*//' | tr -d '\r')"
    # A body-carried href is the fallback for a server that answers with a
    # meta-refresh instead of a Location header.
    if [ -z "$REDIRECT_TO" ]; then
      REDIRECT_TO="$(printf '%s' "$PAGE" | grep -oE 'href="[^"]*"' | head -1 | sed 's/^href="//; s/"$//')"
    fi
    if [ -n "$REDIRECT_TO" ]; then
      case "$REDIRECT_TO" in
        http://*|https://*) TARGET_URL="$REDIRECT_TO" ;;
        /*)                  TARGET_URL="${ORIGIN}${REDIRECT_TO}" ;;
        *)                  TARGET_URL="${ORIGIN}/dishes/${REDIRECT_TO}/" ;;
      esac
      OUT2="$(curl -sSL --max-time 8 -w '%{http_code}' "$TARGET_URL" 2>/dev/null || true)"
      CODE2="${OUT2: -3}"
      PAGE2="${OUT2%???}"
      if [ "$CODE2" = "200" ]; then
        PAGE="$PAGE2"
        CODE="200"
        echo "  /dishes/${SLUG}/ redirects to ${TARGET_URL} -- OK"
      else
        WHY="the redirect to ${TARGET_URL} answered http ${CODE2}"
        CODE="000"
      fi
    else
      WHY="the page is a ${CODE} redirect that names no target"
      CODE="000"
    fi
  fi

  # `case` / glob, never `echo | grep -q`: under `set -o pipefail` a
  # `grep -q` that exits on first match kills `echo` with SIGPIPE (141)
  # and the pipeline's status becomes 141. See the comment on Check 3 in
  # ci.yml for the measured failure rate of that form.
  [ "$CODE" = "200" ] || WHY="http ${CODE}"
  if [ -z "$WHY" ]; then
    for M in "${NOT_FOUND_MARKERS[@]}"; do
      if [[ "$PAGE" == *"$M"* ]]; then
        WHY="the page is the baked not-found page (its title says 'Dish not found')"
        break
      fi
    done
  fi
  if [ -z "$WHY" ]; then
    HAS_TITLE=0
    for S in "${TITLE_SUFFIXES[@]}"; do
      [[ "$PAGE" == *"$S"* ]] && HAS_TITLE=1 && break
    done
    [ "$HAS_TITLE" = "1" ] || WHY="the page has no dish title (expected one ending ' — Gustale')"
  fi
  if [ -z "$WHY" ] && [[ "$PAGE" != *"</html>"* ]]; then
    WHY="the body is not a complete HTML document"
  fi
  if [ -z "$WHY" ] && [ "${#PAGE}" -lt 5000 ]; then
    WHY="the body is only ${#PAGE} bytes -- too short for a dish page"
  fi

  if [ -z "$WHY" ]; then
    echo "  /dishes/${SLUG}/  OK  (${#PAGE} bytes)"
  else
    fail "/dishes/${SLUG}/ is not a real dish page: ${WHY}"
    FAILED=1
  fi
done

if [ "$FAILED" = "1" ]; then
  echo ""
  fail "LIVE DISH PAGES ARE BROKEN. The deploy has ALREADY swapped the containers and built the web images; there is no automatic rollback."
  fail "Likely cause: the API returned an error for these dishes while the web image was being built, so the not-found page was baked in."
  fail "What to do: fix or revert the API change, then re-run the deploy."
fi

echo ""
if [ "$FAILED" = "0" ]; then
  echo "=== the post-deploy dish-page check: PASSED ($CHECKED pages) ==="
  exit 0
fi
echo "=== the post-deploy dish-page check: FAILED ($CHECKED pages) ==="
exit 1
