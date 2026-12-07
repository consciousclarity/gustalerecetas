#!/usr/bin/env bash
# Has the DEPLOYED copy of the rebuild scripts drifted from the source?
#
# WHY THIS EXISTS
# ---------------
# The rebuild timer does NOT run the repo's script. It runs a COPY:
#
#   /home/deploy/gustale-rebuild/rebuild-web-live.sh
#
# copied there by scripts/hermes/install-rebuild-timer.sh, which is run
# BY HAND after a change to the script.
#
# And here is the trap: the timer also does not run the source
# checkout's script, and the source checkout is not the repo's HEAD
# either -- the timer builds from ITS OWN checkout
# (/home/gustale/gustale-rebuild-checkout) to avoid the root-owned
# .git/objects problem.
#
# So there are THREE copies of the rebuild script:
#
#   1. the repo          scripts/hermes/rebuild-web-live.sh
#   2. the build dir     /home/deploy/gustale-build/scripts/hermes/...
#   3. the DEPLOYED one  /home/deploy/gustale-rebuild/...   <-- the one
#                                                              that runs
#
# The third is a COPY, and a copy is only as fresh as the last time
# somebody ran the installer. The installer copies file by file and
# verifies NOTHING, so a copy that was made before a change is
# indistinguishable from a copy that was made after it -- until the
# behaviour differs.
#
# WHAT IT ACTUALLY COST
# ---------------------
# PR #408 (3820a18, 2026-12-05) taught rebuild-web-live.sh to read
# GET /api/content-version, so the timer can see a DEPTH write -- a
# bundle adding journey beats to a dish does not move dishes.updated_at,
# so the old version said "no content change" and the site kept
# serving a page whose History section said "No dated history is
# available yet" while the API already had seven dated beats.
#
# The change landed in the repo on 2026-12-05. The DEPLOYED copy was
# last written on 2026-11-29 -- eight days BEFORE the change. So the
# timer has been running the OLD, blind version ever since, and every
# depth bundle since then has been invisible to it.
#
# Nothing noticed. The timer reported success, the site rebuilt, and
# the only symptom was a page that did not show what it should.
#
# WHAT THIS SCRIPT DOES
# ---------------------
# Compares every deployed artefact against its source and says so.
#
#   scripts/hermes/check-rebuild-script-drift.sh
#
# It READS. It installs nothing, changes nothing, and needs no
# privileges: the deployed files are world-readable and the source
# checkout is too.
#
# Exit codes:
#   0  no drift -- the deployed copies match the source
#   1  DRIFT -- at least one deployed copy differs from the source
#   2  the check could not run (a file is missing)
#
set -uo pipefail

SRC_DIR="${GUSTALE_SRC_DIR:-/home/deploy/gustale-build}"
DEPLOY_DIR="/home/deploy/gustale-rebuild"
SERVICE_FILE="/etc/systemd/system/gustale-rebuild-web.service"
TIMER_FILE="/etc/systemd/system/gustale-rebuild-web.timer"

drift=0
missing=0

echo "rebuild script drift check"
echo "  source:  $SRC_DIR"
echo "  deployed: $DEPLOY_DIR"
echo ""

# Each pair: the source file and the deployed file.
PAIRS=(
  "scripts/hermes/rebuild-web-live.sh|$DEPLOY_DIR/rebuild-web-live.sh"
  "scripts/hermes/build-web-live.sh|$DEPLOY_DIR/build-web-live.sh"
  "scripts/check-live-sitemaps.sh|$DEPLOY_DIR/scripts/check-live-sitemaps.sh"
  "scripts/hermes/gustale-rebuild-web.service|$SERVICE_FILE"
  "scripts/hermes/gustale-rebuild-web.timer|$TIMER_FILE"
)

for pair in "${PAIRS[@]}"; do
  src="${pair%%|*}"
  dst="${pair##*|}"
  src_path="$SRC_DIR/$src"

  if [ ! -f "$src_path" ]; then
    echo "  MISSING SOURCE  $src"
    missing=$((missing + 1))
    continue
  fi
  if [ ! -f "$dst" ]; then
    echo "  NOT INSTALLED   $dst"
    missing=$((missing + 1))
    continue
  fi

  if cmp -s "$src_path" "$dst"; then
    echo "  in sync         $dst"
  else
    echo "  DRIFT           $dst"
    echo "                  (source: $src_path)"
    # The first differing line, so the report says WHAT differs and
    # not merely that something does.
    diff_line=$(diff "$src_path" "$dst" 2>/dev/null | head -2 | tail -1 || true)
    [ -n "$diff_line" ] && echo "                  $diff_line"
    drift=$((drift + 1))
  fi
done

echo ""
if [ "$missing" -gt 0 ]; then
  echo "FAILED: $missing file(s) could not be compared (source or deployed copy missing)"
  exit 2
fi

if [ "$drift" -gt 0 ]; then
  echo "DRIFT: $drift deployed file(s) differ from the source."
  echo ""
  echo "The rebuild timer runs the DEPLOYED copies, not the source. To sync:"
  echo ""
  echo "  sudo /home/deploy/gustale-build/scripts/hermes/install-rebuild-timer.sh"
  echo ""
  echo "or, for the rebuild script alone, the one-line equivalent:"
  echo ""
  echo "  sudo install -m 0755 -o gustale -g gustale \\"
  echo "    $SRC_DIR/scripts/hermes/rebuild-web-live.sh \\"
  echo "    $DEPLOY_DIR/rebuild-web-live.sh"
  echo ""
  echo "Then verify: bash scripts/hermes/check-rebuild-script-drift.sh"
  exit 1
fi

echo "in sync: every deployed artefact matches its source."
exit 0
