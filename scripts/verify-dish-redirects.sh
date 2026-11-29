#!/usr/bin/env bash
# Verify the DISH redirects against a REAL nginx.
#
# WHY THIS EXISTS
# ---------------
# A redirect that is written down and never exercised is a redirect that
# does not work. The failures that matter here are all invisible in the
# config file:
#
#   1. `return 301` in a REGEX location works, but the same rule in a
#      plain prefix location would also match the NEW path and redirect
#      it to itself, forever.
#   2. A named capture group that does not match leaves the variable
#      EMPTY, and `/$locale/dishes/x` then becomes `//dishes/x` -- a
#      double slash, which is not the same URL as `/dishes/x`.
#   3. `location /` and a regex `location ~` do NOT have the same
#      precedence: a regex location wins over the prefix one, which is
#      what makes the redirect fire even when a file for the old path
#      still exists on disk.
#   4. `$is_args$args` carries the query string. Without it, a link
#      with parameters loses them on the redirect.
#   5. `absolute_redirect off` makes the Location header RELATIVE.
#      Behind Caddy an absolute Location has to be rebuilt from the
#      Host header, and a relative one just works.
#
# None of that can be seen by reading the config. So the rules are
# TESTED, not asserted: this script starts a throwaway nginx in Docker,
# points it at the repo's config, exercises every rule, and prints a
# PASS/FAIL table. It touches NOTHING on the production server.
#
# USAGE
# -----
#   bash scripts/verify-dish-redirects.sh
#
# REQUIRES: docker, and the nginx:alpine image.
set -uo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# A PRIVATE work directory per run.
#
# The directory used to be a fixed path, `${TMPDIR:-/tmp}/gustale-dish-redirect-test`,
# which meant two concurrent runs -- two CI jobs on the same runner, or
# a developer running it while CI runs -- shared ONE directory. The
# second run's `rm -rf` deleted the first run's BACKUP of the repo's
# map and nginx.conf, and the first run's restore then wrote the
# fixture's rules over the repo's real files.
#
# The directory is now made with mktemp, so it is unique per run and
# the trap can remove exactly its own.
WORK="$(mktemp -d "${TMPDIR:-/tmp}/gustale-dish-redirect-test.XXXXXXXX")"

# THE NGINX VERSION IS PINNED TO THE ONE THAT SERVES PRODUCTION.
#
# The web container on the VPS runs nginx 1.27.5. A rule that parses on
# a newer nginx but not on the production one is a rule that breaks the
# site on deploy, and the test has to be against the version that
# actually answers requests.
#
# This is not hypothetical: the first version of this rule used
# `[a-z]{2}` for the locale, and nginx's CONFIG parser -- not PCRE2 --
# rejected the `{` as the start of a block. A config that fails to
# parse is a container that refuses to start.
IMAGE="${GUSTALE_DISH_REDIRECT_NGINX_IMAGE:-nginx:1.27.5-alpine}"
CONTAINER="gustale-dish-redirect-test"
PORT="${GUSTALE_DISH_REDIRECT_TEST_PORT:-9081}"

# THE FIXTURE MAP.
#
# The repo's own map is EMPTY -- this mechanism ships empty -- so there
# is nothing to exercise with it. The test writes its OWN map with two
# fictional slugs, generates the nginx block from it with the repo's
# generator, and tests THAT. So the test proves the generator and the
# nginx semantics, and it never depends on the repo's map having
# entries.
#
# The fixture uses two pairs so the EXACT-match boundary is proven: a
# longer slug that shares a prefix with a retired one must NOT move.
FIXTURE_MAP='export const DISH_REDIRECTS: Record<string, string> = {
  "shakshouka": "shakshuka",
  "manti-food": "manti",
};
'

if ! command -v docker >/dev/null 2>&1; then
  echo "FAILED: docker is not available; the dish redirects cannot be verified." >&2
  exit 1
fi

# The work directory already exists -- mktemp -d made it -- and it is
# this run's own, so there is nothing to clear and nothing to collide
# with.

# ─── the fixture ───────────────────────────────────────────────────────
#
# The generator reads the map from apps/web/src/lib/dish-redirects.ts,
# so the fixture is written THERE, the block is generated, and the
# original map is restored immediately. The generator takes the map path
# as an argument only for the parser; the CLI reads the fixed path, so
# the fixture has to live at the real path for the duration.
#
# The trap restores the original file whatever happens, so a failed test
# can never leave the repo's map overwritten.
MAP_PATH="${REPO_ROOT}/apps/web/src/lib/dish-redirects.ts"
MAP_BACKUP="${WORK}/dish-redirects.ts.backup"

# nginx.conf IS RESTORED TOO.
#
# The generator writes the fixture's rules into the repo's nginx.conf,
# so BOTH files have to be put back -- otherwise the test leaves the
# repo with rules for two fictional dishes in it, and the next
# `--check` fails for a reason that has nothing to do with the map.
NGINX_PATH="${REPO_ROOT}/apps/web/nginx.conf"
NGINX_BACKUP="${WORK}/nginx.conf.backup"

if ! cp "$MAP_PATH" "$MAP_BACKUP" || ! cp "$NGINX_PATH" "$NGINX_BACKUP"; then
  echo "FAILED: could not back up the map or nginx.conf" >&2
  exit 1
fi

# THE RESTORE IS VERIFIED, NOT ASSUMED.
#
# The restore used to be `cp ... 2>/dev/null || true` -- it swallowed
# every error, which is exactly wrong for the one piece of code that
# has to put the repository back the way it found it. A restore that
# failed silently leaves the repo carrying the FIXTURE's rules for two
# fictional dishes, and the next `--check` fails for a reason that has
# nothing to do with the map. Nobody would connect that failure to
# this script.
#
# So the restore now:
#
#   - reports a failure, loudly, on stderr;
#   - checks that the restored file is byte-identical to the backup;
#   - and sets a non-zero exit code, so a failed restore is a FAILED
#     test and not a passing one.
RESTORE_FAILED=0

restore_all() {
  for pair in "${MAP_BACKUP}:${MAP_PATH}" "${NGINX_BACKUP}:${NGINX_PATH}"; do
    backup="${pair%%:*}"
    target="${pair##*:}"
    if [ ! -f "$backup" ]; then
      echo "FAILED: the backup of $(basename "$target") is missing ($backup); the repo may still carry the test's fixture." >&2
      RESTORE_FAILED=1
      continue
    fi
    if ! cp "$backup" "$target" 2>/dev/null; then
      echo "FAILED: could not restore $(basename "$target"); the repo may still carry the test's fixture." >&2
      RESTORE_FAILED=1
      continue
    fi
    if ! cmp -s "$backup" "$target"; then
      echo "FAILED: the restored $(basename "$target") does not match its backup." >&2
      RESTORE_FAILED=1
    fi
  done
}
trap restore_all EXIT

printf '%s' "$FIXTURE_MAP" > "$MAP_PATH"

# ─── the generated nginx config ────────────────────────────────────────
#
# The repo's apps/web/nginx.conf, with the dish block regenerated from
# the fixture map. Everything else in the file is the repo's file,
# verbatim -- the cache headers, the try_files, the other redirects.
#
# THE ORDER MATTERS:
#
#   1. the generator writes the fixture's dish block into the repo's
#      nginx.conf (--write);
#   2. the result is COPIED to the work directory;
#   3. the repo's file is restored;
#   4. only the copy gets its listen port changed.
#
# Copying BEFORE restoring is what keeps the fixture's block in the
# tested config. And the port is changed only in the COPY, so the
# repo's file is never left listening on the test port.
WORK_CONF="${WORK}/nginx.conf"

# Regenerate the dish block from the fixture, into the repo's file.
node "${REPO_ROOT}/apps/web/scripts/generate-redirect-rules.mjs" --write \
  >/dev/null 2>&1 || {
  echo "FAILED: the generator refused the fixture map" >&2
  restore_all
  exit 1
}

cp "${REPO_ROOT}/apps/web/nginx.conf" "$WORK_CONF"
restore_all

# The container listens on 8080 and the test reaches it there.
# The repo's file keeps its own port: this edit is to the COPY only.
python3 - "$WORK_CONF" <<'PY'
import re
import sys

path = sys.argv[1]
src = open(path).read()
# The repo listens on 4001; the container publishes 8080.
src = re.sub(r"^\s*listen\s+(\[::\]:)?4001;", lambda m: f"    listen {(m.group(1) or '')}8080;", src, flags=re.M)
open(path, "w").write(src)
PY

if ! grep -q 'location ~ \^/dishes/shakshouka/?\$ {' "$WORK_CONF"; then
  echo "FAILED: the generated config does not carry the dish rule" >&2
  exit 1
fi

# ─── the throwaway nginx ───────────────────────────────────────────────
docker rm -f "$CONTAINER" >/dev/null 2>&1 || true

docker run -d --name "$CONTAINER" \
  -p "${PORT}:8080" \
  -v "${WORK}:/etc/nginx/conf.d:ro" \
  "$IMAGE" \
  >/dev/null || {
  echo "FAILED: could not start the throwaway nginx" >&2
  exit 1
}

cleanup() {
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
  # The work directory is this run's own, so it is safe to remove --
  # and it holds the BACKUPS, so it must not outlive the restore.
  rm -rf "$WORK" >/dev/null 2>&1 || true
}
# THE EXIT TRAP RUNS THE RESTORE FIRST, THEN THE CLEANUP, AND A FAILED
# RESTORE FAILS THE RUN.
#
# The order matters: the cleanup removes the backups, so the restore
# has to happen while they still exist. And a restore that could not
# put the repository back is a FAILED test -- the script's whole job
# includes not breaking the tree -- so the exit code has to carry it.
trap 'status=$?; restore_all; cleanup; if [ "$RESTORE_FAILED" -ne 0 ]; then exit 1; fi; exit $status' EXIT

# THE CONFIG MUST PARSE.
#
# This is checked BEFORE any request is made, because a config that
# nginx refuses is a container that never starts -- and every check
# below would fail with a connection error, which says nothing about
# the redirects.
#
# `nginx -t` is the same parser the server uses to start.
#
# The output is CAPTURED, not piped into grep: the image's entrypoint
# writes to stdout as well, and a `grep -q` in the pipe exits at the
# first match, which sends SIGPIPE to the container and makes a
# perfectly good config look like a failure.
NGINX_TEST_OUT="$(docker run --rm -v "${WORK}:/etc/nginx/conf.d:ro" "$IMAGE" nginx -t 2>&1)"
if ! printf '%s' "$NGINX_TEST_OUT" | grep -q "syntax is ok"; then
  echo "FAILED: the generated config does not parse in ${IMAGE}." >&2
  echo "--- nginx's own complaint ---" >&2
  printf '%s\n' "$NGINX_TEST_OUT" | grep -E "emerg" >&2
  exit 1
fi
echo "config parses in ${IMAGE}"

# Wait for nginx to accept connections.
for _ in $(seq 1 30); do
  if curl -s -o /dev/null --max-time 2 "http://127.0.0.1:${PORT}/"; then
    break
  fi
  sleep 0.5
done

# ─── the assertions ────────────────────────────────────────────────────
#
# Each check is: the path, the expected status, and the expected
# Location header (or "-" for "no redirect").
#
# THE RAW HEADER IS READ, NOT curl's %{redirect_url}.
#
# `%{redirect_url}` RESOLVES the Location against the request URL and
# prints it absolute -- `http://127.0.0.1:9081/dishes/shakshuka`.
# The header nginx actually sends is RELATIVE (`/dishes/shakshuka`),
# and the relative form is the one that matters: it is what
# `absolute_redirect off` is for, so that the redirect works behind
# Caddy without rebuilding the scheme and Host from the request.
#
# So the Location is read out of the response headers, unparsed.
PASS=0
FAIL=0

check() {
  local path="$1" want_status="$2" want_location="$3" label="$4"
  local headers status location
  headers="$(curl -s -D - -o /dev/null --max-time 10 "http://127.0.0.1:${PORT}${path}")"
  status="$(printf '%s' "$headers" | head -1 | awk '{print $2}')"
  location="$(printf '%s' "$headers" | grep -i '^location:' | head -1 | sed 's/^[Ll]ocation:[[:space:]]*//' | tr -d '\r')"
  # A response with no Location header has an EMPTY one -- not "-".
  # The expectation for "no redirect" is written as "" below.
  if [ "$status" = "$want_status" ] && [ "$location" = "$want_location" ]; then
    printf '  PASS  %-42s %s -> %s %s\n' "$label" "$path" "$status" "$location"
    PASS=$((PASS + 1))
  else
    printf '  FAIL  %-42s %s -> %s (want %s), location "%s" (want "%s")\n' \
      "$label" "$path" "$status" "$want_status" "$location" "$want_location"
    FAIL=$((FAIL + 1))
  fi
}

echo ""
echo "=== the dish redirects, against a real nginx ==="

# THE TWO RETIRED SLUGS.
check "/dishes/shakshouka" 301 "/dishes/shakshuka" "the retired slug redirects"
check "/dishes/shakshouka/" 301 "/dishes/shakshuka" "the trailing slash redirects"
check "/dishes/manti-food" 301 "/dishes/manti" "the second retired slug redirects"

# THE LOCALE PREFIX.
#
# A reader who followed a link to the French page must land on the
# FRENCH page, not the English one.
check "/fr/dishes/shakshouka" 301 "/fr/dishes/shakshuka" "the locale is carried across"

# THE QUERY STRING.
check "/dishes/shakshouka?utm_source=x" 301 "/dishes/shakshuka?utm_source=x" \
  "the query string survives"

# THE BOUNDARY.
#
# `shakshouka-with-eggs` is a different dish. It must NOT be caught by
# the rule for `shakshouka`.
check "/dishes/shakshouka-with-eggs" 404 "" "a longer slug is not caught"

# THE SURVIVING SLUG.
#
# The new page must still be SERVED -- not redirected. A rule that
# matched the new path would be a redirect loop.
check "/dishes/shakshuka" 404 "" "the surviving slug is not redirected"

# THE PATH REDIRECTS STILL WORK.
#
# The dish block must not have disturbed the path block next to it.
check "/lineages/chili-condiment" 301 "/history/chili-condiment" \
  "the path redirects still work"

# THE LOCATION MUST BE RELATIVE.
#
# An absolute Location would have to be rebuilt from the Host header
# and the scheme, and behind Caddy (which terminates TLS) that is how
# a redirect ends up pointing at `http://gustale.com/...` -- a scheme
# downgrade the browser follows. The relative form sidesteps all of
# it, and `absolute_redirect off` is what produces it.
#
# The check above already asserts an EXACT relative Location, so a
# regression to an absolute one fails there. This check states the
# property on its own, because it is the property that matters.
ABSOLUTE_COUNT=0
for path in "/dishes/shakshouka" "/fr/dishes/shakshouka"; do
  loc="$(curl -s -D - -o /dev/null --max-time 10 \
    "http://127.0.0.1:${PORT}${path}" \
    | grep -i '^location:' | head -1 | sed 's/^[Ll]ocation:[[:space:]]*//' | tr -d '\r')"
  case "$loc" in
    http://* | https://*)
      ABSOLUTE_COUNT=$((ABSOLUTE_COUNT + 1))
      printf '  FAIL  %-42s %s -> absolute Location "%s"\n' \
        "the Location is relative" "$path" "$loc"
      FAIL=$((FAIL + 1))
      ;;
    *)
      printf '  PASS  %-42s %s -> %s\n' "the Location is relative" "$path" "$loc"
      PASS=$((PASS + 1))
      ;;
  esac
done
void_abs=0
echo ""
if [ "$FAIL" -gt 0 ]; then
  echo "=== ${FAIL} dish redirect check(s) FAILED ==="
  exit 1
fi
echo "=== all ${PASS} dish redirect checks PASSED ==="