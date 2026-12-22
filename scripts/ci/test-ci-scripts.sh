#!/usr/bin/env bash
# Unit tests for extracted CI helper scripts under scripts/ci/ (#492).
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

pass=0
fail=0

ok() {
  echo "  ok   $1"
  pass=$((pass + 1))
}

bad() {
  echo "  FAIL $1" >&2
  fail=$((fail + 1))
}

echo "=== scripts/ci/ tests ==="

# 1. Syntax + executability
for s in scripts/ci/apply-ephemeral-schema.sh scripts/ci/apply-ephemeral-migrations.sh scripts/ci/real-verify-deploy.sh; do
  if bash -n "$s"; then
    ok "$s passes bash -n"
  else
    bad "$s failed bash -n"
  fi
  if [ -x "$s" ]; then
    ok "$s is executable"
  else
    bad "$s is not executable"
  fi
done

# 2. apply-ephemeral-schema.sh --dry-run & CLI guards
dry_out="$(bash scripts/ci/apply-ephemeral-schema.sh --dry-run)"
if printf '%s\n' "$dry_out" | grep -q '^role: scripts/ci-migration-role.sql$'; then
  ok "apply-ephemeral-schema.sh --dry-run includes role setup"
else
  bad "apply-ephemeral-schema.sh --dry-run missing role setup"
fi

if printf '%s\n' "$dry_out" | grep -q '^drizzle: packages/db/drizzle/0000_'; then
  ok "apply-ephemeral-schema.sh --dry-run includes drizzle base chain"
else
  bad "apply-ephemeral-schema.sh --dry-run missing drizzle base chain"
fi

if printf '%s\n' "$dry_out" | grep -q '^schema: db/migrations/'; then
  ok "apply-ephemeral-schema.sh --dry-run includes manifest schema migrations"
else
  bad "apply-ephemeral-schema.sh --dry-run missing manifest schema migrations"
fi

if bash scripts/ci/apply-ephemeral-schema.sh --unknown-flag >/dev/null 2>&1; then
  bad "apply-ephemeral-schema.sh accepted unknown flag"
else
  ok "apply-ephemeral-schema.sh rejects unknown flags"
fi

# 2b. apply-ephemeral-migrations.sh --dry-run & CLI guards
mig_dry_out="$(bash scripts/ci/apply-ephemeral-migrations.sh --dry-run)"
if printf '%s\n' "$mig_dry_out" | grep -q '^sql: packages/db/seed-moussaka.sql'; then
  ok "apply-ephemeral-migrations.sh --dry-run includes base seed"
else
  bad "apply-ephemeral-migrations.sh --dry-run missing base seed"
fi

if printf '%s\n' "$mig_dry_out" | grep -q 'ATLAS_SCHEMA_TESTS'; then
  ok "apply-ephemeral-migrations.sh --dry-run includes ATLAS_SCHEMA_TESTS marker"
else
  bad "apply-ephemeral-migrations.sh --dry-run missing ATLAS_SCHEMA_TESTS marker"
fi

if printf '%s\n' "$mig_dry_out" | grep -q 'DISH_SPECTRUM_0079_PROOFS'; then
  ok "apply-ephemeral-migrations.sh --dry-run includes DISH_SPECTRUM_0079_PROOFS marker"
else
  bad "apply-ephemeral-migrations.sh --dry-run missing DISH_SPECTRUM_0079_PROOFS marker"
fi

if bash scripts/ci/apply-ephemeral-migrations.sh --unknown-flag >/dev/null 2>&1; then
  bad "apply-ephemeral-migrations.sh accepted unknown flag"
else
  ok "apply-ephemeral-migrations.sh rejects unknown flags"
fi

# 3. real-verify-deploy.sh against isolated mock docker/curl fixtures
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

SHA="0123456789abcdef0123456789abcdef01234567"
SHORT_SHA="${SHA:0:7}"
MOCK_BIN="$TMP/bin"
MOCK_BUILD="$TMP/build"
MOCK_LOGS="$TMP/logs"
mkdir -p "$MOCK_BIN" "$MOCK_BUILD/scripts" "$MOCK_LOGS"

cat > "$MOCK_BUILD/scripts/check-live-sitemaps.sh" <<'EOF'
#!/usr/bin/env bash
exit "${MOCK_SITEMAP_EXIT:-0}"
EOF
chmod +x "$MOCK_BUILD/scripts/check-live-sitemaps.sh"

cat > "$MOCK_BUILD/scripts/check-live-dish-pages.sh" <<'EOF'
#!/usr/bin/env bash
exit "${MOCK_DISH_PAGES_EXIT:-0}"
EOF
chmod +x "$MOCK_BUILD/scripts/check-live-dish-pages.sh"

cat > "$MOCK_BIN/docker" <<'EOF'
#!/usr/bin/env bash
case "$1" in
  ps|images)
    echo "mock docker $1"
    exit 0
    ;;
  inspect)
    name="${@: -1}"
    if [ "$name" = "gustale-api" ]; then
      echo "${MOCK_API_IMAGE}"
      exit 0
    elif [ "$name" = "gustale-web-geo" ]; then
      echo "${MOCK_WEB_IMAGE}"
      exit 0
    fi
    exit 1
    ;;
esac
exit 0
EOF
chmod +x "$MOCK_BIN/docker"

cat > "$MOCK_BIN/curl" <<'EOF'
#!/usr/bin/env bash
url="${@: -1}"
case "$url" in
  *health*)
    printf '%s' "${MOCK_HEALTH_BODY}"
    exit 0
    ;;
  *bakso*)
    printf '%s' "${MOCK_PAGE_BODY}"
    exit 0
    ;;
esac
exit 1
EOF
chmod +x "$MOCK_BIN/curl"

cat > "$MOCK_LOGS/gustale-deploy-999.log" <<'EOF'
DEPLOY_EXIT_CODE=0
EOF

run_verify() {
  PATH="$MOCK_BIN:$PATH" \
  GITHUB_RUN_ID=999 \
  DEPLOY_SHA="$SHA" \
  DEPLOY_BUILD_DIR="$MOCK_BUILD" \
  DEPLOY_SSH_HOME="$TMP" \
  DEPLOY_LOG_DIR="$MOCK_LOGS" \
  MOCK_API_IMAGE="ghcr.io/consciousclarity/gustalerecetas/gustale-api:${SHA}" \
  MOCK_WEB_IMAGE="gustale-web-geo:live-data-${SHORT_SHA}-geo" \
  MOCK_HEALTH_BODY="{\"status\":\"ok\",\"build\":{\"sha\":\"${SHA}\"}}" \
  MOCK_PAGE_BODY="<html><body>Bakso is an Indonesian meatball soup.</body></html>" \
  "$@" \
  bash scripts/ci/real-verify-deploy.sh
}

if out="$(run_verify 2>&1)" && printf '%s\n' "$out" | grep -q "Real verify OK"; then
  ok "real-verify-deploy.sh passes when all checks are healthy"
else
  bad "real-verify-deploy.sh failed on healthy fixtures: $out"
fi

if out="$(run_verify env GITHUB_RUN_ID=888 2>&1)"; then
  bad "real-verify-deploy.sh passed with missing deploy log"
elif printf '%s\n' "$out" | grep -q "Deploy log .* not found"; then
  ok "real-verify-deploy.sh fails when deploy log is missing"
else
  bad "real-verify-deploy.sh gave unexpected error for missing log: $out"
fi

if out="$(run_verify env MOCK_HEALTH_BODY='{"status":"ok","build":{"sha":"deadbeefdeadbeefdeadbeefdeadbeefdeadbeef"}}' 2>&1)"; then
  bad "real-verify-deploy.sh passed with mismatched served SHA"
elif printf '%s\n' "$out" | grep -q "THE SERVED SHA DOES NOT MATCH"; then
  ok "real-verify-deploy.sh fails on served SHA mismatch"
else
  bad "real-verify-deploy.sh gave unexpected error on SHA mismatch: $out"
fi

if out="$(run_verify env MOCK_PAGE_BODY='<html><body>Placeholder page</body></html>' 2>&1)"; then
  bad "real-verify-deploy.sh passed when live page phrase was missing"
elif printf '%s\n' "$out" | grep -q "does not contain 'Indonesian meatball'"; then
  ok "real-verify-deploy.sh fails when live page phrase is missing"
else
  bad "real-verify-deploy.sh gave unexpected error on missing phrase: $out"
fi

if out="$(run_verify env MOCK_WEB_IMAGE='gustale-web-geo:live-data-0000000-geo' 2>&1)"; then
  bad "real-verify-deploy.sh passed on stale web container image"
elif printf '%s\n' "$out" | grep -q "expected suffix"; then
  ok "real-verify-deploy.sh fails on stale container image tag"
else
  bad "real-verify-deploy.sh gave unexpected error on stale image tag: $out"
fi

printf 'DEPLOY_FAILED_AT=web_build\nDEPLOY_EXIT_CODE=0\n' > "$MOCK_LOGS/gustale-deploy-998.log"
if out="$(run_verify env GITHUB_RUN_ID=998 2>&1)"; then
  bad "real-verify-deploy.sh passed when DEPLOY_FAILED_AT was present"
elif printf '%s\n' "$out" | grep -q "Deploy reported failure"; then
  ok "real-verify-deploy.sh fails when DEPLOY_FAILED_AT is recorded"
else
  bad "real-verify-deploy.sh gave unexpected error on DEPLOY_FAILED_AT: $out"
fi

echo ""
if [ "$fail" -eq 0 ]; then
  echo "ALL PASS (${pass} checks)"
  exit 0
else
  echo "FAILED (${fail} failed, ${pass} passed)" >&2
  exit 1
fi
