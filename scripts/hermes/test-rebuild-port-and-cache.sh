#!/usr/bin/env bash
#
# The rebuild timer must not leave the host exposed, and must not leave
# the disk full.
#
# TWO PROBLEMS, ONE TEST FILE
# ---------------------------
# 1. THE PORT 4002 UFW BYPASS.
#
#    Docker's `-p 4002:4001` publishes the container's port on EVERY
#    interface of the host: 0.0.0.0:4002. And a published Docker port
#    BYPASSES UFW -- UFW's rules sit in the filter table, but Docker
#    inserts its own DNAT rules in the nat table, and nat is evaluated
#    FIRST.
#
#    So `gustale-web-geo` was serving the entire site directly to the
#    internet, past the firewall, with no Caddy in front of it: no
#    HSTS, no security headers, no compression, and no access log.
#
#    The fix is to publish it on the LOOPBACK: `127.0.0.1:4002:4001`.
#    Caddy proxies gustale.com to 127.0.0.1:4002, so Caddy is
#    unaffected, and the port is no longer reachable from outside.
#
# 2. THE BUILD CACHE.
#
#    Every rebuild leaves its intermediate layers in the Docker build
#    cache, and nothing reclaimed them: it was measured at roughly
#    20 GB of a root filesystem that was already at 93% full.
#
#    The fix is `docker builder prune -f --filter "until=24h"`, which
#    removes BUILD CACHE and nothing else. NOT the system-wide prune,
#    which would also remove images, stopped containers and unused
#    volumes -- including the rollback images the deploy keeps on
#    purpose.
#
# WHY THIS IS A TEST AND NOT A COMMENT
# ------------------------------------
# Both of these are the kind of change that is invisible when it
# regresses. A `-p 4002:4001` reappearing does not fail anything; it
# just quietly opens the host again. And a system-wide prune appearing
# in a script that runs unattended on a production host is the kind of
# thing nobody notices until a volume is gone.
#
# HOW IT IS TESTED
# ----------------
# BEHAVIOURALLY, not by grepping the file. The test EXTRACTS the two
# functions from the real script -- `deploy_container` and
# `prune_build_cache` -- sources them, and RUNS them against a stubbed
# `docker` that records every invocation. Then it asserts on what the
# stub was actually asked to do.
#
# Grepping the source would prove only that a string is present. Running
# the function proves that the string is what the function ACTUALLY
# does, and it keeps working when the implementation changes shape.
#
# So the test is:
#   - `deploy_container` must ask docker to publish on 127.0.0.1, and
#     must NOT ask for a bare `4002:4001`.
#   - `prune_build_cache` must ask for the BUILDER prune with the
#     24-hour filter, must NOT ask for any of the broad prunes, and
#     must return 0 even when the prune FAILS.
#
# It touches no container, builds no image, and needs no network.
#
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
SCRIPT="$SCRIPT_DIR/rebuild-web-live.sh"

fail=0
ok()  { echo "   PASS  $*"; }
bad() { echo "   FAIL  $*"; fail=1; }

echo "rebuild-web-live.sh port-binding and cache-prune tests"

if [ ! -f "$SCRIPT" ]; then
  echo "   FAIL  $SCRIPT not found" >&2
  exit 1
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# ---------------------------------------------------------------------------
# The docker stub: it records EVERY invocation, verbatim, one per line.
# ---------------------------------------------------------------------------
SHIM="$TMP/bin"
mkdir -p "$SHIM"

cat > "$SHIM/docker" <<'STUB'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$DOCKER_CALLS"
case "${1:-}" in
  system)
    if [ "${2:-}" = "df" ]; then
      printf 'Build Cache 1.234GB\n'
    fi
    ;;
  builder)
    if [ "${2:-}" = "prune" ] && [ "${3:-}" = "--help" ]; then
      # The real CLI's help, or whichever variant the test wants. The
      # script DETECTS the size flag from this, so the stub has to be
      # able to say "this CLI has it" and "this CLI does not".
      printf '%s\n' "${DOCKER_PRUNE_HELP:---max-used-space bytes   Maximum amount of disk space allowed to keep for cache
      --min-free-space bytes   Target amount of free disk space after pruning
      --reserved-space bytes   Amount of disk space always allowed to keep for cache}"
      exit 0
    fi
    # The prune can be made to FAIL, so the test can prove that a
    # failed prune does not fail the rebuild.
    if [ "${DOCKER_PRUNE_FAILS:-0}" = "1" ]; then
      exit 1
    fi
    # ...and it can be made to fail ONLY when the size flag is
    # present, so the test can prove the FALLBACK works.
    if [ "${DOCKER_PRUNE_FAILS_WITH_SIZE:-0}" = "1" ]; then
      case " $* " in
        *" --max-used-space "*|*" --keep-storage "*) exit 1 ;;
      esac
    fi
    ;;
  images)
    # The image list. The format string decides which columns are
    # printed; the fixture holds repository|tag|created|image-id.
    if [ -n "${DOCKER_IMAGES_FIXTURE:-}" ] && [ -f "${DOCKER_IMAGES_FIXTURE}" ]; then
      case " $* " in
        *'{{.Repository}}|'*)
          awk -F'|' '{print $1"|"$2"|"$3}' "${DOCKER_IMAGES_FIXTURE}"
          ;;
        *)
          awk -F'|' '{print $1":"$2}' "${DOCKER_IMAGES_FIXTURE}"
          ;;
      esac
    fi
    ;;
  ps)
    # The containers. The fixture holds name|image-reference|image-id.
    if [ -n "${DOCKER_PS_FIXTURE:-}" ] && [ -f "${DOCKER_PS_FIXTURE}" ]; then
      case " $* " in
        *'{{.Image}}'*)  awk -F'|' '{print $2}' "${DOCKER_PS_FIXTURE}" ;;
        *'{{.Names}}'*)  awk -F'|' '{print $1}' "${DOCKER_PS_FIXTURE}" ;;
      esac
    fi
    ;;
  inspect|rmi|image)
    # `inspect` and `image inspect` answer with an id. The id is
    # looked up by the LAST argument: a container name for a
    # container, a repo:tag for an image.
    fmt=$(printf '%s\n' "$@" | grep -oE '\{\{\.[A-Za-z]+\}\}' | head -1)
    target="${!#}"
    if [ -n "${DOCKER_IMAGES_FIXTURE:-}" ] && [ -n "${DOCKER_PS_FIXTURE:-}" ]; then
      case "$fmt" in
        '{{.Id}}')
          awk -F'|' -v t="$target" '$1":"$2 == t {print $4}' "${DOCKER_IMAGES_FIXTURE}"
          ;;
        '{{.Image}}')
          awk -F'|' -v t="$target" '$1 == t {print $3}' "${DOCKER_PS_FIXTURE}"
          ;;
      esac
    fi
    # The removal can be made to FAIL, so the test can prove that a
    # failed prune returns 0 and cannot fail a deployed rebuild.
    if [ "${1:-}" = "rmi" ] && [ "${DOCKER_RMI_FAILS:-0}" = "1" ]; then
      exit 1
    fi
    ;;
esac
exit 0
STUB
chmod +x "$SHIM/docker"

export DOCKER_CALLS="$TMP/docker-calls.txt"

# ---------------------------------------------------------------------------
# EXTRACT the two functions from the real script and source them.
#
# The script is not sourced whole: it runs the rebuild when sourced. So
# the two functions are pulled out of the real file -- which is the point,
# because the test then exercises the REAL code, not a copy of it.
# ---------------------------------------------------------------------------
extract_function() {
  # $1 = function name. Prints the function's body, braces included.
  awk -v fn="$1" '
    $0 ~ "^"fn"\\(\\) \\{" { inside = 1 }
    inside { print }
    inside && $0 ~ "^\\}" { exit }
  ' "$SCRIPT"
}

deploy_container_body="$(extract_function deploy_container)"
prune_body="$(extract_function prune_build_cache)"

if [ -z "$deploy_container_body" ]; then
  bad "could not extract deploy_container() from the script"
  echo ""
  echo "FAILED"
  exit 1
fi
if [ -z "$prune_body" ]; then
  bad "could not extract prune_build_cache() from the script"
  echo ""
  echo "FAILED"
  exit 1
fi
ok "both functions were extracted from the real script"

# A `log` the functions can call.
log() { echo "$*" >> "$TMP/script.log"; }

# ===========================================================================
# ASSERTION 1: THE WEB CONTAINER IS PUBLISHED ON THE LOOPBACK.
# ===========================================================================
: > "$DOCKER_CALLS"
echo ""
echo "--- deploy_container ---"
(
  # The stub has to be FIRST on PATH, or the real docker answers and
  # the test measures the host instead of the script.
  export PATH="$SHIM:$PATH"
  # shellcheck disable=SC1090
  eval "$deploy_container_body"
  deploy_container "gustale-web-geo" "gustale-web-geo:live-data-0123456-geo" 4002 4001
)

if grep -qE 'run .*-p 127\.0\.0\.1:4002:4001' "$DOCKER_CALLS"; then
  ok "gustale-web-geo is published on 127.0.0.1:4002:4001, not on 0.0.0.0"
else
  bad "the web container is NOT published on the loopback. Recorded:"
  sed 's/^/          /' "$DOCKER_CALLS"
fi

# The negative direction. A bare `-p 4002:4001` means the port is on
# every interface again -- the exact hole this change closes.
if grep -qE 'run .*-p 4002:4001' "$DOCKER_CALLS"; then
  bad "the web container is published on 0.0.0.0 (a bare 4002:4001)"
else
  ok "the web container is NOT published on 0.0.0.0"
fi

# The bind must be the three-part form. A two-part `-p 4002:4001` is
# 0.0.0.0; a two-part `-p 127.0.0.1:4002` is the host port with no
# container port. The assertion is on the three-part form.
if grep -qE 'run .*-p [^ ]+:4002:4001' "$DOCKER_CALLS"; then
  ok "the publish uses the three-part form (address:host:container)"
else
  bad "the publish is not the three-part form"
fi

# The function must default to loopback rather than to 0.0.0.0, so a
# future caller cannot reintroduce the hole by accident.
if grep -qE 'DOCKER_BIND_ADDR:-127\.0\.0\.1' "$SCRIPT"; then
  ok "the default bind address is 127.0.0.1"
else
  bad "the default bind address is not 127.0.0.1"
fi

# ===========================================================================
# ASSERTION 2: THE BUILD CACHE IS PRUNED, AND ONLY THE CACHE.
# ===========================================================================
echo ""
echo "--- prune_build_cache ---"
: > "$DOCKER_CALLS"
(
  export PATH="$SHIM:$PATH"
  # shellcheck disable=SC1090
  eval "$prune_body"
  prune_build_cache
)

# THE HARD SIZE CEILING.
#
# `until=24h` alone has no size ceiling, and on a busy day that is not
# a slow leak: on 2026-12-07 -- four deploys plus the half-hourly
# rebuilds -- the root filesystem went from 72% to 85% in seven and a
# half hours. A time filter only removes what is OLDER than its
# window, so on a busy day the cache grows faster than the window
# ever retires it.
#
# So the prune must carry a SIZE bound as well as a time bound.
if grep -qE '^builder prune .*--max-used-space 4GB' "$DOCKER_CALLS"; then
  ok "the prune carries a hard size ceiling (--max-used-space 4GB)"
else
  bad "the prune has NO size ceiling -- the cache can still grow without bound. Recorded:"
  sed 's/^/          /' "$DOCKER_CALLS"
fi

# The flag is DETECTED, not assumed: buildx renamed it, and the older
# CLIs spell it --keep-storage.
if grep -qE '^builder prune .*--keep-storage 4GB' "$DOCKER_CALLS"; then
  bad "the prune used --keep-storage, which THIS CLI does not have (it has --max-used-space)"
else
  ok "the prune uses the flag this CLI actually has"
fi

# The time window is tighter than it was: six hours is four rebuild
# cycles, which still covers the gap between two runs.
if grep -qE '^builder prune .*--filter until=6h' "$DOCKER_CALLS"; then
  ok "the stale-cache window is until=6h, not until=24h"
else
  bad "the stale-cache window was not tightened to until=6h"
fi

# The old, unbounded form must be GONE.
if grep -qE '^builder prune .*until=24h' "$DOCKER_CALLS"; then
  bad "the prune still uses the 24h window with no ceiling"
else
  ok "the prune does not use the old until=24h form"
fi

# THE DANGEROUS ONES. The system-wide prune removes images, stopped
# containers AND unused volumes. On a production host, running that
# unattended is not a cache cleanup, it is a way to lose a volume.
for dangerous in "system prune" "volume prune" "image prune" "container prune"; do
  if grep -qE "^$dangerous" "$DOCKER_CALLS"; then
    bad "THE SCRIPT ASKS FOR 'docker $dangerous' -- that removes more than cache"
  else
    ok "the script does NOT ask for 'docker $dangerous'"
  fi
done

# ── the size flag is DETECTED, and there is a FALLBACK ───────────────────
echo ""
echo "--- the size flag is detected from the CLI's own help ---"

# A CLI with NO size flag at all: the prune must still happen, with
# the time filter alone.
: > "$DOCKER_CALLS"
(
  export PATH="$SHIM:$PATH"
  export DOCKER_PRUNE_HELP="      --filter filter          Provide filter values"
  # shellcheck disable=SC1090
  eval "$prune_body"
  prune_build_cache
)
if grep -qE '^builder prune -f --filter until=6h$' "$DOCKER_CALLS"; then
  ok "a CLI with no size flag still gets the time-filter prune"
else
  bad "a CLI with no size flag got no usable prune. Recorded:"
  sed 's/^/          /' "$DOCKER_CALLS"
fi
if grep -qE '^builder prune .*--max-used-space' "$DOCKER_CALLS"; then
  bad "the prune used --max-used-space on a CLI that does not have it"
else
  ok "the prune does not use a flag the CLI does not have"
fi

# An older CLI that spells it --keep-storage: that spelling is used.
: > "$DOCKER_CALLS"
(
  export PATH="$SHIM:$PATH"
  export DOCKER_PRUNE_HELP="      --keep-storage bytes   Amount of disk space to keep for cache"
  # shellcheck disable=SC1090
  eval "$prune_body"
  prune_build_cache
)
if grep -qE '^builder prune .*--keep-storage 4GB' "$DOCKER_CALLS"; then
  ok "an older CLI's --keep-storage spelling is detected and used"
else
  bad "the older CLI's --keep-storage spelling was not used. Recorded:"
  sed 's/^/          /' "$DOCKER_CALLS"
fi

# THE FALLBACK. If the CLI rejects the size flag together with the
# time filter, the prune would remove NOTHING and the cache would keep
# growing -- the exact failure this change exists to prevent, and it
# would be SILENT. So the time filter is tried on its own.
: > "$DOCKER_CALLS"
(
  export PATH="$SHIM:$PATH"
  export DOCKER_PRUNE_FAILS_WITH_SIZE=1
  # shellcheck disable=SC1090
  eval "$prune_body"
  prune_build_cache
)
if grep -qE '^builder prune -f --filter until=6h$' "$DOCKER_CALLS"; then
  ok "when the size-flag prune fails, it falls back to the time filter"
else
  bad "there is NO fallback -- a rejected size flag would prune nothing. Recorded:"
  sed 's/^/          /' "$DOCKER_CALLS"
fi

# A prune failure must not fail the rebuild. The function is called from
# a script that runs under `set -e`, so a non-zero return would abort
# the rebuild AFTER the site was already deployed.
echo ""
echo "--- prune_build_cache when the prune FAILS ---"
: > "$DOCKER_CALLS"
(
  export PATH="$SHIM:$PATH"
  # shellcheck disable=SC1090
  eval "$prune_body"
  DOCKER_PRUNE_FAILS=1
  export DOCKER_PRUNE_FAILS
  prune_build_cache
)
fail_rc=$?

if [ "$fail_rc" -eq 0 ]; then
  ok "a failed prune returns 0 -- it cannot fail the rebuild"
else
  bad "a failed prune returns $fail_rc -- under set -e that would abort the rebuild"
fi

# ===========================================================================
# ASSERTION 3: THE GHCR DEPLOY IMAGES ARE PRUNED, AND ONLY THEY.
# ===========================================================================
#
# THE 12 GB PROBLEM
# ------------------
# The deploy images -- the ones the running containers are made of --
# were never pruned: the old prune only looked at LOCAL `live-data-*`
# tags, so the `ghcr.io/...` images accumulated until ~12 GB had to be
# reclaimed by hand.
#
# The rules this asserts, all of them the ones that matter on a
# production host:
#
#   * the THREE NEWEST tags of each allowlisted repository survive;
#   * the older ones are removed, and NEVER with `-f`;
#   * an image a container refers to is NOT removed, whether the
#     container refers to it by TAG or by IMAGE ID;
#   * an image outside the allowlist is never touched at all;
#   * a failed removal returns 0, so it cannot fail a rebuild that
#     has already deployed the site.
echo ""
echo "--- prune_ghcr_deploy_images ---"

# THE FIXTURE. Four allowlisted repositories, five tags each, oldest
# first, and the two oldest of each are prune candidates. Plus repos
# that are NOT ours, which must survive untouched.
R1="ghcr.io/consciousclarity/gustalerecetas/gustale-api"
R2="ghcr.io/consciousclarity/gustalerecetas/gustale-web-geo"
R3="ghcr.io/consciousclarity/gustale.com/gustale-api"
R4="ghcr.io/consciousclarity/gustale.com/gustale-web-geo"
FOREIGN="ghcr.io/someoneelse/other-app"

IMG_FIX="$TMP/images.fixture"
: > "$IMG_FIX"
for repo in "$R1" "$R2" "$R3" "$R4"; do
  for n in 1 2 3 4 5; do
    # repository|tag|created|image-id -- oldest (t1) to newest (t5).
    printf '%s|t%s|2026-12-0%s 10:00:00 +0800 WITA|sha256:%s-t%s\n' \
      "$repo" "$n" "$n" "${repo##*/}" "$n" >> "$IMG_FIX"
  done
done
# NOT OURS. A different owner, a base image, and the LOCAL
# `gustale-web-geo` tag the CI deploy makes. None of these may be
# removed by this prune.
for n in 1 2 3 4; do
  printf '%s|n%s|2026-12-0%s 10:00:00 +0800 WITA|sha256:foreign-t%s\n' \
    "$FOREIGN" "$n" "$n" "$n" >> "$IMG_FIX"
done
printf 'ubuntu|22.04|2026-12-01 10:00:00 +0800 WITA|sha256:ubuntu-1\n' >> "$IMG_FIX"
printf 'ubuntu|latest|2026-12-01 10:00:00 +0800 WITA|sha256:ubuntu-2\n' >> "$IMG_FIX"
printf 'gustale-web-geo|live-data-abc1234-geo|2026-12-01 10:00:00 +0800 WITA|sha256:local-1\n' >> "$IMG_FIX"

# THE CONTAINERS. Three of them, each pinning an image in a DIFFERENT
# way, so that neither check can be doing the other's job:
#   gustale-api    -- the newest image of R3, running. Kept anyway.
#   stopped-web    -- a STOPPED container still referring to R4:t2 BY
#                     TAG, but running an image whose ID is NOT R4:t2's
#                     (the tag was moved onto a newer image). Only the
#                     TAG check can save R4:t2 here.
#   retagged-api   -- a container whose image was re-tagged: it refers
#                     to R1:t5 by tag, but its IMAGE ID is R1:t1's, so
#                     only the ID check can save R1:t1.
PS_FIX="$TMP/ps.fixture"
cat > "$PS_FIX" <<FIXTURE
gustale-api|$R3:t5|sha256:gustale-api-t5
stopped-web|$R4:t2|sha256:stopped-web-old-image
retagged-api|$R1:t5|sha256:gustale-api-t1
FIXTURE

export DOCKER_IMAGES_FIXTURE="$IMG_FIX"
export DOCKER_PS_FIXTURE="$PS_FIX"

# The function, extracted from the REAL script.
ghcr_body="$(extract_function prune_ghcr_deploy_images)"
if [ -z "$ghcr_body" ]; then
  bad "could not extract prune_ghcr_deploy_images() from the script"
else
  ok "prune_ghcr_deploy_images() was extracted from the real script"
fi

: > "$DOCKER_CALLS"
(
  export PATH="$SHIM:$PATH"
  # shellcheck disable=SC1090
  eval "$ghcr_body"
  prune_ghcr_deploy_images
)
ghcr_rc=$?

if [ "$ghcr_rc" -eq 0 ]; then
  ok "the prune returns 0"
else
  bad "the prune returned $ghcr_rc"
fi

# THE THREE NEWEST OF EACH REPO SURVIVE.
for repo in "$R1" "$R2" "$R3" "$R4"; do
  kept_ok=1
  for n in 3 4 5; do
    if grep -qE "^rmi ${repo//./\\.}:t${n}( |$)" "$DOCKER_CALLS"; then
      kept_ok=0
    fi
  done
  if [ "$kept_ok" -eq 1 ]; then
    ok "$repo keeps its 3 newest tags"
  else
    bad "$repo had one of its 3 newest tags removed. Recorded:"
    sed 's/^/          /' "$DOCKER_CALLS"
  fi
done

# THE OLDER ONES ARE REMOVED. Every repo has two candidates (t1, t2);
# the ones that are NOT pinned by a container must be gone.
if grep -qE "^rmi ${R2//./\\.}:t1( |$)" "$DOCKER_CALLS"; then
  ok "the oldest unpinned tag of a repo is removed"
else
  bad "the oldest unpinned tag of a repo was NOT removed. Recorded:"
  sed 's/^/          /' "$DOCKER_CALLS"
fi
if grep -qE "^rmi ${R3//./\\.}:t2( |$)" "$DOCKER_CALLS"; then
  ok "the second-oldest unpinned tag of a repo is removed"
else
  bad "the second-oldest unpinned tag of a repo was NOT removed. Recorded:"
  sed 's/^/          /' "$DOCKER_CALLS"
fi

# `-f` IS NEVER PASSED. This is the one that can take the running
# image out under a live container.
if grep -qE '^rmi .*(^| )-f( |$)' "$DOCKER_CALLS"; then
  bad "the prune asked for 'docker rmi -f' -- that removes an image a container is using"
else
  ok "the prune never asks for 'docker rmi -f'"
fi

# EVERY REMOVAL TARGET IS ONE WHOLE IMAGE REFERENCE. The creation
# time contains spaces, so a naive word-split of the image list tears
# a reference in half -- and `docker rmi` is then handed a fragment
# that matches no image. The target must be exactly `repository:tag`:
# no spaces, no pipes.
if grep -qE '^rmi .*[^a-zA-Z0-9._:/@+-]' "$DOCKER_CALLS"; then
  bad "a removal target was not a whole image reference (it was torn apart). Recorded:"
  sed 's/^/          /' "$DOCKER_CALLS"
else
  ok "every removal target is one whole repository:tag reference"
fi

# AN IMAGE A CONTAINER REFERS TO IS NOT REMOVED. Twice: once by tag
# (the stopped container) and once by image id (the re-tagged one).
if grep -qE "^rmi ${R4//./\\.}:t2( |$)" "$DOCKER_CALLS"; then
  bad "the image a STOPPED container refers to by tag was removed"
else
  ok "the image a stopped container refers to by tag is kept"
fi
if grep -qE "^rmi ${R1//./\\.}:t1( |$)" "$DOCKER_CALLS"; then
  bad "the image a container's IMAGE ID points at was removed"
else
  ok "the image a container's image id points at is kept"
fi

# NOT ONE IMAGE OUTSIDE THE ALLOWLIST IS TOUCHED.
foreign_touched=0
for repo in "$FOREIGN" ubuntu gustale-web-geo; do
  if grep -qE "^rmi ${repo//./\\.}(:| )" "$DOCKER_CALLS"; then
    foreign_touched=1
  fi
done
if [ "$foreign_touched" -eq 0 ]; then
  ok "no image outside the allowlist is touched"
else
  bad "the prune removed an image OUTSIDE the allowlist. Recorded:"
  sed 's/^/          /' "$DOCKER_CALLS"
fi

# AND NO BROAD PRUNE IS EVER ASKED FOR.
for dangerous in "image prune" "system prune" "volume prune" "container prune" "builder prune"; do
  if grep -qE "^$dangerous" "$DOCKER_CALLS"; then
    bad "the prune asked for 'docker $dangerous'"
  else
    ok "the prune does NOT ask for 'docker $dangerous'"
  fi
done

# A FAILED REMOVAL RETURNS 0. The rebuild has already deployed the
# site by the time the prune runs, so a failed prune must not take the
# rebuild down with it.
echo ""
echo "--- prune_ghcr_deploy_images when the removal FAILS ---"
: > "$DOCKER_CALLS"
(
  export PATH="$SHIM:$PATH"
  export DOCKER_RMI_FAILS=1
  # shellcheck disable=SC1090
  eval "$ghcr_body"
  prune_ghcr_deploy_images
)
fail_rc=$?
if [ "$fail_rc" -eq 0 ]; then
  ok "a failed removal returns 0 -- it cannot fail the rebuild"
else
  bad "a failed removal returns $fail_rc -- under set -e that would abort the rebuild"
fi

echo ""
if [ "$fail" -eq 0 ]; then
  echo "ALL PASS"
else
  echo "FAILED"
fi
exit "$fail"
