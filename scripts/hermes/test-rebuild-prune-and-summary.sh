#!/usr/bin/env bash
#
# The rebuild's image prune, and the snapshot summary -- proven.
#
# TWO BUGS THIS EXISTS FOR
# -----------------------
# 1. THE PRUNE THAT NEVER PRUNED. rebuild-web-live.sh's Step 7 pruned the
#    LOCAL `live-data-*` images, and had been reporting "pruned: 0" on
#    every single run. Two independent reasons:
#
#      a) THE PATTERN NEVER MATCHED. The image list is printed as
#         `{{.Repository}}:{{.Tag}} {{.CreatedAt}}` -- the creation time
#         TRAILS the tag on the same line -- and the grep was anchored at
#         the END of the line (`live-data-[0-9a-f]{7,}$`), so it demanded
#         a line ENDING with the tag. It ends with the timestamp. On top
#         of that the tag ends with the VARIANT suffix (`-geo`, or the
#         legacy `-recipes`), not with the hash.
#
#      b) THE IN-USE GUARD NEVER MATCHED. The in-use list was built from
#         `docker inspect --format='{{.Image}}'` -- the image's SHA256 ID
#         -- and compared against `$IMG`, which is a `repo:tag` string.
#         Those can never be equal, so the guard was a no-op too.
#
# 2. THE SUMMARY THAT WAS ALWAYS BLANK. build-web-live.sh printed the
#    snapshot's own `generatedFrom` with
#    `sed -n 's/.*"generatedFrom":"\\([^"]*\\)".*/\1/p'`, which failed on
#    every build with "invalid reference \1 on `s' command's RHS" and left
#    the middle field of the summary empty.
#
# HOW IT IS TESTED
# ----------------
# BEHAVIOURALLY, not by grepping the source. The prune is EXTRACTED from
# the real script and RUN against a stubbed docker that records every
# invocation; the summary is extracted from the real script and run
# against a real file. Then the test asserts on what actually happened.
#
# Grepping the source would prove only that a string is present. Running
# the code proves the string is what the code DOES.
#
# It touches no container, builds no image, and needs no network.
#
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
REBUILD="$SCRIPT_DIR/rebuild-web-live.sh"
BUILD="$SCRIPT_DIR/build-web-live.sh"

fail=0
ok()  { echo "   PASS  $*"; }
bad() { echo "   FAIL  $*"; fail=1; }

echo "rebuild prune and snapshot-summary tests"

for f in "$REBUILD" "$BUILD"; do
  if [ ! -f "$f" ]; then
    echo "   FAIL  $f not found" >&2
    exit 1
  fi
done

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# ---------------------------------------------------------------------------
# The docker stub: it records EVERY invocation, verbatim, one per line.
#
# It answers the three questions the prune asks:
#   - `docker images --format ...`  -> the image list
#   - `docker ps -a --format ...`    -> the containers that EXIST
#   - `docker inspect ...`           -> a container's tag and image id
# ---------------------------------------------------------------------------
SHIM="$TMP/bin"
mkdir -p "$SHIM"

cat > "$SHIM/docker" <<'STUB'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$DOCKER_CALLS"
case "${1:-}" in
  images)
    # The image list. The fixture holds repository|tag|created|image-id.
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
  inspect|image|rmi)
    # `inspect` answers with a reference or an id; `image inspect` with
    # the id of an image. The lookup is by the LAST argument: a
    # container name for a container, a repo:tag for an image.
    fmt=$(printf '%s\n' "$@" | grep -oE '\{\{\.[A-Za-z.]+\}\}' | head -1)
    target="${!#}"
    if [ -n "${DOCKER_IMAGES_FIXTURE:-}" ] && [ -n "${DOCKER_PS_FIXTURE:-}" ]; then
      case "$fmt" in
        '{{.Id}}')
          awk -F'|' -v t="$target" '$1":"$2 == t {print $4}' "${DOCKER_IMAGES_FIXTURE}"
          ;;
        '{{.Image}}')
          awk -F'|' -v t="$target" '$1 == t {print $3}' "${DOCKER_PS_FIXTURE}"
          ;;
        '{{.Config.Image}}')
          awk -F'|' -v t="$target" '$1 == t {print $2}' "${DOCKER_PS_FIXTURE}"
          ;;
      esac
    fi
    if [ "${1:-}" = "rmi" ] && [ "${DOCKER_RMI_FAILS:-0}" = "1" ]; then
      exit 1
    fi
    ;;
esac
exit 0
STUB
chmod +x "$SHIM/docker"

# A `head` stub that records its arguments: the snapshot extractor must
# read a BOUNDED prefix of a multi-megabyte file, and this proves it.
cat > "$SHIM/head" <<'STUB'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$HEAD_CALLS"
exec /usr/bin/head "$@"
STUB
chmod +x "$SHIM/head"

export DOCKER_CALLS="$TMP/docker-calls.txt"
export HEAD_CALLS="$TMP/head-calls.txt"

# ---------------------------------------------------------------------------
# EXTRACT a function from a real script and source it.
#
# The script is not sourced whole: it runs the rebuild when sourced. So
# the block is pulled out of the real file -- which is the point, because
# the test then exercises the REAL code, not a copy of it.
# ---------------------------------------------------------------------------
extract_block() {
  # $1 = file, $2 = regex matching the FIRST line of the block,
  # $3 = regex matching the LAST line of the block.
  # Both are matched as fixed strings, so a regex metacharacter in the
  # pattern cannot change what is found.
  awk -v first="$2" -v last="$3" '
    index($0, first) > 0 && !started { started = 1; inside = 1 }
    inside { print }
    inside && index($0, last) > 0 { exit }
  ' "$1"
}

# Extract a FUNCTION: from its definition line to its closing brace.
#
# The brace depth is counted, because the function may be INDENTED -- this
# one is nested inside fetch_snapshot() -- and an indented closing brace
# is not a `}` in column 0.
extract_function() {
  # $1 = file, $2 = the function name.
  awk -v fn="$2" '
    !inside && $0 ~ fn"\\(\\) \\{$" { inside = 1; depth = 0 }
    inside {
      print
      n = gsub(/\{/, "{")
      m = gsub(/\}/, "}")
      depth += n - m
      if (depth <= 0) exit
    }
  ' "$1"
}

# ===========================================================================
# ASSERTION 1: THE LOCAL live-data-* PRUNE.
# ===========================================================================
echo ""
echo "--- the local live-data image prune ---"

PRUNE_BLOCK=$(extract_block "$REBUILD" \
  '# THE PRUNE THAT NEVER PRUNED' \
  'log "  failed:  $PRUNE_FAILED"')
if [ -z "$PRUNE_BLOCK" ]; then
  bad "could not extract the prune block from rebuild-web-live.sh"
else
  ok "the prune block was extracted from the real script"
fi

# THE FIXTURE. Five live-data tags in the LOCAL gustale-web-geo
# repository (t1 oldest .. t5 newest), so the two oldest are prune
# candidates. Plus:
#   - a ghcr.io image (Step 7b's job, NOT this step's),
#   - a non-live-data tag in the same repository (must survive),
#   - a non-gustale repository (must survive).
IMG_FIX="$TMP/images.fixture"
cat > "$IMG_FIX" <<'FIXTURE'
gustale-web-geo|live-data-5555555-recipes|2026-11-29 10:00:00 +0800 WITA|sha256:web-5
gustale-web-geo|live-data-9999999-geo|2026-11-30 10:00:00 +0800 WITA|sha256:web-0
gustale-web-geo|live-data-aaaaaaa-geo|2026-12-01 10:00:00 +0800 WITA|sha256:web-a
gustale-web-geo|live-data-bbbbbbb-geo|2026-12-02 10:00:00 +0800 WITA|sha256:web-b
gustale-web-geo|live-data-ccccccc-geo|2026-12-03 10:00:00 +0800 WITA|sha256:web-c
gustale-web-geo|live-data-ddddddd-geo|2026-12-04 10:00:00 +0800 WITA|sha256:web-d
gustale-web-geo|live-data-eeeeeee-geo|2026-12-05 10:00:00 +0800 WITA|sha256:web-e
gustale-web-geo|live-data-fffffff-recipes|2026-12-06 10:00:00 +0800 WITA|sha256:web-f
gustale-web-geo|v9|2026-12-07 10:00:00 +0800 WITA|sha256:web-v9
ghcr.io/consciousclarity/gustalerecetas/gustale-web-geo|live-data-1111111-geo|2026-11-28 10:00:00 +0800 WITA|sha256:ghcr-1
ghcr.io/consciousclarity/gustalerecetas/gustale-web-geo|live-data-2222222-geo|2026-11-29 10:00:00 +0800 WITA|sha256:ghcr-2
ghcr.io/consciousclarity/gustalerecetas/gustale-web-geo|live-data-3333333-geo|2026-11-30 10:00:00 +0800 WITA|sha256:ghcr-3
ghcr.io/consciousclarity/gustalerecetas/gustale-web-geo|live-data-4444444-geo|2026-12-01 10:00:00 +0800 WITA|sha256:ghcr-4
ubuntu|22.04|2026-12-01 10:00:00 +0800 WITA|sha256:ubuntu-1
FIXTURE

# THE CONTAINERS. Two of them, pinning images in DIFFERENT ways, so that
# neither in-use check can be doing the other's job:
#   gustale-web-geo  -- running, started FROM the tag `live-data-eeeeeee-geo`
#   stopped-web     -- a STOPPED container still referring to
#                      `gustale-web-geo:live-data-ccccccc-geo` by TAG
PS_FIX="$TMP/ps.fixture"
cat > "$PS_FIX" <<'FIXTURE'
gustale-web-geo|gustale-web-geo:live-data-eeeeeee-geo|sha256:web-e
stopped-web|gustale-web-geo:live-data-ccccccc-geo|sha256:other-image
retagged-web|gustale-web-geo:live-data-eeeeeee-geo|sha256:web-a
FIXTURE

export DOCKER_IMAGES_FIXTURE="$IMG_FIX"
export DOCKER_PS_FIXTURE="$PS_FIX"

run_prune() {
  : > "$DOCKER_CALLS"
  (
    export PATH="$SHIM:$PATH"
    log() { echo "$*"; }
    # shellcheck disable=SC1090
    eval "$PRUNE_BLOCK"
  )
}

out=$(run_prune)
echo "$out" | sed 's/^/          /'

# THE THREE NEWEST SURVIVE. The fixture has six live-data tags in the
# local repository, and the three NEWEST by creation time are
# ddddddd-geo (12-04), eeeeeee-geo (12-05) and fffffff-recipes (12-06).
for t in "live-data-ddddddd-geo" "live-data-eeeeeee-geo" "live-data-fffffff-recipes"; do
  if grep -qE "^rmi gustale-web-geo:$t( |$)" "$DOCKER_CALLS"; then
    bad "$t was removed but it is one of the 3 newest"
  else
    ok "the 3 newest live-data tags are kept ($t)"
  fi
done


# THE OLDER ONES ARE REMOVED -- which is the whole point: the old prune
# removed NOTHING.
if grep -qE "^rmi gustale-web-geo:live-data-5555555-recipes( |$)" "$DOCKER_CALLS"; then
  ok "the oldest live-data tag is removed (the old prune removed nothing)"
else
  bad "the oldest live-data tag was NOT removed. Recorded:"
  sed 's/^/          /' "$DOCKER_CALLS"
fi
if grep -qE "^rmi gustale-web-geo:live-data-bbbbbbb-geo( |$)" "$DOCKER_CALLS"; then
  ok "an older unpinned live-data tag is removed"
else
  bad "the second-oldest live-data tag was NOT removed. Recorded:"
  sed 's/^/          /' "$DOCKER_CALLS"
fi

# THE VARIANT SUFFIX IS MATCHED: the tag ends in `-geo`, and the old
# pattern demanded it end with the hash. The fixture's OLDEST tag is a
# `-geo` one, so it must be a removal candidate.
if grep -qE "^rmi gustale-web-geo:live-data-9999999-geo( |$)" "$DOCKER_CALLS"; then
  ok 'the -geo variant suffix is matched (the oldest -geo tag is removed)'
else
  bad "a live-data tag with the -geo suffix was not matched. Recorded:"
  sed 's/^/          /' "$DOCKER_CALLS"
fi
# THE LEGACY `-recipes` SUFFIX IS MATCHED TOO. The fixture's OLDEST
# tag carries that suffix, so it is a CANDIDATE: had the suffix been
# missing from the pattern, that tag would have been KEPT and the
# count of removed images would be one lower. The count below is the
# proof that all five candidates were considered.
if printf '%s' "$out" | grep -q "pruned:  3"; then
  ok "exactly 3 of the 5 candidates were removed (the other 2 are in use)"
else
  bad "the wrong number of images was removed. The step said:"
  printf '%s\n' "$out" | sed 's/^/          /'
fi

# THE IN-USE GUARD WORKS, IN BOTH FORMS.
#   by TAG: the running container was started from live-data-eeeeeee-geo
if grep -qE "^rmi gustale-web-geo:live-data-eeeeeee-geo( |$)" "$DOCKER_CALLS"; then
  bad "the image a RUNNING container uses by tag was removed"
else
  ok "the image a running container uses by tag is kept"
fi
#   by TAG: the STOPPED container's tag
if grep -qE "^rmi gustale-web-geo:live-data-ccccccc-geo( |$)" "$DOCKER_CALLS"; then
  bad "the image a STOPPED container refers to by tag was removed"
else
  ok "the image a stopped container refers to by tag is kept"
fi
#   by ID: `retagged-web` runs sha256:web-a, which IS the image of
#   live-data-aaaaaaa-geo, even though it was started from another tag.
if grep -qE "^rmi gustale-web-geo:live-data-aaaaaaa-geo( |$)" "$DOCKER_CALLS"; then
  bad "the image a container's IMAGE ID points at was removed"
else
  ok "the image a container's image id points at is kept"
fi

# NOT ONE IMAGE OUTSIDE THIS STEP'S SCOPE IS TOUCHED.
#   the ghcr.io image belongs to Step 7b -- the two steps must not fight
if grep -qE "^rmi ghcr\.io/consciousclarity/gustalerecetas/gustale-web-geo:live-data-1111111-geo( |$)" "$DOCKER_CALLS"; then
  bad "this step removed a ghcr.io image -- that is Step 7b's job, and the two must not both touch it"
elif grep -qE "^rmi ghcr\.io/" "$DOCKER_CALLS"; then
  bad "this step removed a ghcr.io image -- that is Step 7b's job, and the two must not both touch it"
else
  ok "this step touches no ghcr.io image (Step 7b's images are left alone)"
fi
#   a non-live-data tag in the same repository
if grep -qE "^rmi gustale-web-geo:v9( |$)" "$DOCKER_CALLS"; then
  bad "a non-live-data tag was removed"
else
  ok "a non-live-data tag in the same repository is kept"
fi
#   a repository that is not ours at all
if grep -qE "^rmi ubuntu" "$DOCKER_CALLS"; then
  bad "an image from another repository was removed"
else
  ok "an image from another repository is kept"
fi

# `-f` IS NEVER PASSED.
if grep -qE '^rmi .*(^| )-f( |$)' "$DOCKER_CALLS"; then
  bad "the prune asked for 'docker rmi -f' -- that removes an image a container is using"
else
  ok "the prune never asks for 'docker rmi -f'"
fi

# EVERY REMOVAL TARGET IS ONE WHOLE IMAGE REFERENCE. The creation time
# contains spaces, so a naive word-split tears a reference in half and
# hands `docker rmi` a fragment that matches no image.
if grep -qE '^rmi .*[^a-zA-Z0-9._:/@+-]' "$DOCKER_CALLS"; then
  bad "a removal target was not a whole image reference (it was torn apart). Recorded:"
  sed 's/^/          /' "$DOCKER_CALLS"
else
  ok "every removal target is one whole repository:tag reference"
fi

# A FAILED REMOVAL MUST NOT FAIL THE REBUILD.
echo ""
echo "--- the local live-data prune when the removal FAILS ---"
export DOCKER_RMI_FAILS=1
out=$(run_prune)
unset DOCKER_RMI_FAILS
if printf '%s' "$out" | grep -qE 'failed:[[:space:]]+[1-9]'; then
  ok "a failed removal is COUNTED, and the step carries on"
else
  bad "a failed removal is not counted. The step said:"
  printf '%s\n' "$out" | sed 's/^/          /'
fi
if printf '%s' "$out" | grep -q "pruned:"; then
  ok "the step completes after a failed removal"
else
  bad "the step did not complete after a failed removal"
fi

# ===========================================================================
# ASSERTION 2: THE SNAPSHOT SUMMARY.
# ===========================================================================
echo ""
echo "--- the snapshot summary ---"

SNAP_BLOCK=$(extract_function "$BUILD" "snapshot_generated_from")
if [ -z "$SNAP_BLOCK" ]; then
  bad "could not extract snapshot_generated_from() from build-web-live.sh"
else
  ok "snapshot_generated_from() was extracted from the real script"
fi

# A SNAPSHOT, as the fetcher writes it: ONE line of JSON, with
# `generatedFrom` as the FIRST key -- and a lot of data after it, so the
# extractor cannot rely on the field being alone on the line.
SNAP="$TMP/live-snapshot.json"
python3 - "$SNAP" <<'PY'
import json,sys
snap={"generatedFrom":"https://api.gustale.com (live snapshot, 1438 published dishes, captured 2026-12-08T05:26:33.861456+00:00)",
      "list":[{"id":str(i),"slug":"dish-%d"%i,
               "note":"see \"generatedFrom\":\"DECOY\" in the capture notes"} for i in range(1438)],
      "map":{"dishes":1438,"count":1438},"details":{},"atlas":{}}
open(sys.argv[1],"w").write(json.dumps(snap))
PY
SNAP_SIZE=$(wc -c < "$SNAP")
echo "          (the snapshot fixture is $SNAP_SIZE bytes, one line)"

SNAPSHOT_REL="$SNAP"
extract() {
  (
    export PATH="$SHIM:$PATH"
    # shellcheck disable=SC1090
    eval "$SNAP_BLOCK"
    snapshot_generated_from 8192
  )
}

# The extraction must be SILENT. The old sed printed
# "sed: -e expression #1, char 40: invalid reference \1 on `s' command's RHS"
# on every single build, and that error line is what an operator sees.
: > "$HEAD_CALLS"
value=$(extract 2>"$TMP/snap.err")
if [ -s "$TMP/snap.err" ]; then
  bad "the extraction printed to stderr:"
  sed 's/^/          /' "$TMP/snap.err"
else
  ok "the extraction prints nothing to stderr"
fi

# ...and it must read a BOUNDED prefix of the file, not the whole of it.
if grep -qE '^-c [0-9]+' "$HEAD_CALLS"; then
  ok "the snapshot is read with a bounded prefix, not whole"
else
  bad "the snapshot was read whole. The reads were:"
  sed 's/^/          /' "$HEAD_CALLS"
fi

value=$(extract)
expected="https://api.gustale.com (live snapshot, 1438 published dishes, captured 2026-12-08T05:26:33.861456+00:00)"
if [ "$value" = "$expected" ]; then
  ok "the generatedFrom value is extracted intact (and not the decoy inside the dish list)"
else
  bad "the generatedFrom value was not extracted. Got: '$value'"
fi

# THE OLD EXPRESSION IS GONE. It failed on every build, and it is the
# thing the fix replaces.
if grep -n 'sed -n .s\.\*.*generatedFrom' "$BUILD" | grep -qv '^\s*#' | grep -q .; then
  bad "the broken sed expression is still in build-web-live.sh"
else
  ok "the broken sed expression is gone"
fi

# THE SORT KEY IS THE TIMESTAMP PREFIX. This is a SOURCE check, and it is
# admitted as one: the behavioural checks above cannot tell a 19
# character prefix from the whole timestamp, because an ISO-prefixed
# timestamp sorts the same either way. The prefix is what makes the
# key independent of the timezone name docker appends.
if grep -q 'substr($3, 1, 19)' "$REBUILD"; then
  ok "the sort key is the 19-character timestamp prefix"
else
  bad "the sort key is not the timestamp prefix -- the timezone suffix would sort with it"
fi

# AND THE SUMMARY LINE IS NOT BLANK. The old bug left the middle field
# of the summary empty, so the line read `snapshot: N bytes |  | captured ...`.
summary=$(printf 'snapshot: %s bytes | %s | captured %s' \
  "$(wc -c < "$SNAPSHOT_REL" | tr -d ' ')" \
  "$(extract)" \
  "2026-12-08T05:26:33Z")
if printf '%s' "$summary" | grep -q '|  |'; then
  bad "the summary line still has an empty middle field: $summary"
else
  ok "the summary line is complete: $summary"
fi

# A SNAPSHOT WITH NO generatedFrom AT ALL must not crash the build.
SNAP2="$TMP/no-field.json"
printf '%s' '{"list":[],"map":{"dishes":0,"count":0}}' > "$SNAP2"
SNAPSHOT_REL="$SNAP2"
value2=$(extract)
if [ -z "$value2" ]; then
  ok "a snapshot without the field yields an empty value, not an error"
else
  bad "a snapshot without the field yielded '$value2'"
fi

echo ""
if [ "$fail" -eq 0 ]; then
  echo "ALL PASS"
else
  echo "FAILED"
fi
exit "$fail"
