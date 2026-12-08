#!/usr/bin/env bash
# Install the systemd units for periodic web rebuilds.
# Run as root on the VPS.
#
# This script pulls the latest service + timer files from a known git
# checkout on the VPS, then enables the timer. Run it after every
# rebuild-web-live.sh / service / timer change.
#
# ---------------------------------------------------------------------------
# OWNERSHIP MODEL — read this before changing anything
#
# The service runs as `gustale`. `gustale` owns everything the rebuild
# touches:
#
#   /home/deploy/gustale-build          the CI deploy's build checkout
#   /home/gustale/gustale-rebuild-checkout   the TIMER's build checkout
#   /home/deploy/gustale-rebuild/        the installed scripts
#   /home/deploy/gustale-rebuild.env     the env file (mode 0600)
#   /var/lib/gustale-rebuild/            the state file
#
# `hermes` owns NOTHING in the deploy chain. That is deliberate.
#
# THE UNIT FILES ARE THE EXCEPTION, AND THEY MUST STAY THAT WAY.
#
# /etc/systemd/system/gustale-rebuild-web.service and its .timer are
# ROOT-OWNED. The service still RUNS as `gustale` — that is set by
# `User=` inside the unit, not by who owns the file. The two are
# different things and only the second one is a privilege boundary.
#
# A unit file that a normal user owns is an escalation to root: systemd
# reads the unit as root and executes what it says, so anyone who can
# write the file can have root run whatever they like. Since `gustale`
# is also the account the operator logs in as, "gustale can edit the
# unit" means "anything that reaches gustale is root".
#
# So: the units and their drop-in directories are installed root:root,
# and the install asserts it afterwards rather than assuming it.
#
# THE LOCK IS NOT IN THAT LIST, and that is deliberate too. The lock is
# /tmp/gustale-deploy.lock -- the SAME file the CI deploy (running as
# root) locks. It cannot be owned by `gustale` and it must not be a
# second, private lock: two different lock files do not exclude each
# other, and both sides swap the same web container. See
# scripts/hermes/rebuild-web-live.sh, Step 1.
#
# WHY THE TIMER GETS ITS OWN CHECKOUT
#
# The CI deploy and the rebuild timer used to share
# /home/deploy/gustale-build. The CI deploy runs as root and writes git
# objects as root; those land in .git/objects/<xx>/ owned by root, mode
# 0755. The timer, running as `gustale`, could then not write into them
# and every run died with:
#
#   error: insufficient permission for adding an object to repository
#          database .git/objects
#   fatal: failed to write object
#   fatal: unpack-objects failed
#
# It was worse than a failure: a failed `git fetch` FREEZES the
# origin/main ref at its old value, and the script's
# `git checkout --force origin/main` then SUCCEEDED against that stale
# ref — rolling the build dir BACKWARDS to an old commit. The timer
# was silently deploying a stale commit every 30 minutes.
#
# So the timer gets its own checkout, owned by `gustale`, and the CI
# deploy keeps the shared one. They cannot corrupt each other.
#
# The rebuild script honours GUSTALE_BUILD_DIR, so pointing the timer
# at its own checkout is a one-line change in the env file.
#
# ---------------------------------------------------------------------------
# Required git checkout (must be the working copy of gustale.com):
#   /home/deploy/gustale-build/  (default; the build dir, owned by
#                                  gustale; this is also the dir the
#                                  service reads scripts/hermes/ from)
#   or
#   ${GUSTALE_SRC_DIR}           (override for ops who keep the source
#                                  elsewhere)
#
# The service's ExecStart points at /home/deploy/gustale-rebuild/...
# so the script (and any updates) must be at that exact path. We copy
# the scripts/hermes/ tree from the source checkout to the deploy dir
# on every install, then reload systemd.
set -euo pipefail
SRC_DIR="${GUSTALE_SRC_DIR:-/home/deploy/gustale-build}"
DEST_DIR="/home/deploy/gustale-build"
DEPLOY_DIR="/home/deploy/gustale-rebuild"
# The timer builds from its OWN checkout, not from DEST_DIR.
TIMER_BUILD_DIR="${GUSTALE_TIMER_BUILD_DIR:-/home/gustale/gustale-rebuild-checkout}"
SERVICE_FILE="/etc/systemd/system/gustale-rebuild-web.service"
TIMER_FILE="/etc/systemd/system/gustale-rebuild-web.timer"
ENV_FILE="/home/deploy/gustale-rebuild.env"
HERMES_ENV="/home/hermes/.hermes/.env"
# The user the service runs as, and the only owner in the deploy chain.
SVC_USER="gustale"
SVC_GROUP="gustale"

if [ ! -d "$SRC_DIR/scripts/hermes" ]; then
  echo "ERROR: $SRC_DIR is not a gustale.com checkout (no scripts/hermes/)." >&2
  echo "  Either run this from the working repo at /home/gustale/projects/gustale.com" >&2
  echo "  or pass GUSTALE_SRC_DIR=/path/to/gustale.com." >&2
  exit 1
fi

# Install the script + service + timer into the deploy dir. The service
# ExecStart points at $DEPLOY_DIR/rebuild-web-live.sh, so the scripts
# must be at that exact path. The service runs as `gustale`, so the
# deploy dir must be owned by `gustale` — the script is not in the
# build dir any more, so a `git checkout --force` in the build dir can
# never clobber the script that is running.
install -d -o "$SVC_USER" -g "$SVC_GROUP" -m 0755 "$DEPLOY_DIR"
install -m 0755 -o "$SVC_USER" -g "$SVC_GROUP" "$SRC_DIR/scripts/hermes/rebuild-web-live.sh" "$DEPLOY_DIR/rebuild-web-live.sh"
install -m 0755 -o "$SVC_USER" -g "$SVC_GROUP" "$SRC_DIR/scripts/hermes/build-web-live.sh"    "$DEPLOY_DIR/build-web-live.sh"

# ---------------------------------------------------------------------------
# PROVE THE COPY LANDED. A copy that was not made is a silent failure.
#
# WHY THIS IS HERE
# ----------------
# The install copies the script file by file, and the DEPLOYED copy is
# the one the timer actually runs -- the timer does not read the source
# checkout. So "the installer succeeded" is not the same as "the timer
# is running the new code", and before this check NOTHING said which
# one was true.
#
# That is how the deployed copy ended up eight days older than the
# source. PR #408 (3820a18, 2026-12-05) gave rebuild-web-live.sh the
# /api/content-version read, so the timer can see a DEPTH write. The
# deployed copy was last written on 2026-11-29 -- eight days BEFORE --
# so the timer kept running the OLD, blind version: it said "no content
# change" after every depth bundle and the site kept serving a page
# whose History section said "No dated history is available yet" while
# the API already had seven dated beats.
#
# Nothing noticed. The timer reported success every time.
#
# So the installer now VERIFIES each copy against its source, and the
# check is a byte comparison -- not a timestamp, because a timestamp
# says when a file was written and not whether it is the right one.
#
# A mismatch is FATAL here, on purpose. The installer has just copied
# the files; if what landed is not what was shipped, the host is now in
# a state where the operator believes they installed something and the
# timer is running something else. Stopping is the honest outcome.
#
# scripts/hermes/check-rebuild-script-drift.sh runs the same comparison
# at any time, without installing anything.
# ---------------------------------------------------------------------------
verify_copied() {
  local src="$1" dst="$2" what="$3"
  if [ ! -f "$dst" ]; then
    echo "ERROR: $what was not installed at $dst" >&2
    return 1
  fi
  if ! cmp -s "$src" "$dst"; then
    echo "ERROR: $what at $dst does NOT match its source ($src)." >&2
    echo "  The rebuild timer runs the DEPLOYED copy, so it is running" >&2
    echo "  something other than what was just shipped." >&2
    diff "$src" "$dst" 2>/dev/null | head -5 >&2
    return 1
  fi
  echo "  verified: $what"
  return 0
}

verify_copied "$SRC_DIR/scripts/hermes/rebuild-web-live.sh" "$DEPLOY_DIR/rebuild-web-live.sh" "rebuild-web-live.sh" || exit 1
verify_copied "$SRC_DIR/scripts/hermes/build-web-live.sh"    "$DEPLOY_DIR/build-web-live.sh"    "build-web-live.sh"    || exit 1

# The post-deploy sitemap check (PR #163). The rebuild script looks for
# it at /home/deploy/gustale-rebuild/scripts/check-live-sitemaps.sh, so
# it must be installed under $DEPLOY_DIR/scripts/ — NOT next to the
# other two scripts. Installing it flat would make the rebuild abort
# with "the sitemap check script is missing" on every run.
install -d -o "$SVC_USER" -g "$SVC_GROUP" -m 0755 "$DEPLOY_DIR/scripts"
if [ -f "$SRC_DIR/scripts/check-live-sitemaps.sh" ]; then
  install -m 0755 -o "$SVC_USER" -g "$SVC_GROUP" "$SRC_DIR/scripts/check-live-sitemaps.sh" "$DEPLOY_DIR/scripts/check-live-sitemaps.sh"
fi

# THE SYSTEM UNITS ARE ROOT-OWNED. ALWAYS.
#
# The service runs as `gustale`, but the unit FILES are system units
# and belong to root. A unit file that a normal user owns is an
# escalation to root: systemd reads the unit as root, so anyone who can
# WRITE the file can put `ExecStartPre=/bin/sh` (or
# `ExecStart=/bin/sh -c ...`) in it and have root execute it.
#
# This is not theoretical. `gustale` is a service account for the
# rebuild, but it is also the account the operator (and this agent)
# logs in as, so `gustale` being able to rewrite a root-executed unit
# turns any write primitive for that account into root.
#
# The units are therefore installed as root:root, and the ownership is
# asserted AFTER the install: a stale unit left over from an earlier
# install with the wrong owner is fixed here rather than silently
# kept.
install -m 0644 -o root -g root "$SRC_DIR/scripts/hermes/gustale-rebuild-web.service" "$SERVICE_FILE"
install -m 0644 -o root -g root "$SRC_DIR/scripts/hermes/gustale-rebuild-web.timer"    "$TIMER_FILE"

# Fail closed if the units are not root-owned. `install -o root` should
# guarantee it, but an existing file's ownership is not always what
# `install` reports afterwards on every filesystem, and the cost of
# being wrong here is total compromise. Check, do not assume.
for unit in "$SERVICE_FILE" "$TIMER_FILE"; do
  owner="$(stat -c '%U:%G' "$unit")"
  if [ "$owner" != "root:root" ]; then
    echo "ERROR: $unit is owned by $owner, not root:root." >&2
    echo "  A system unit owned by a non-root user can be edited to run" >&2
    echo "  arbitrary code as root. Fix it with:" >&2
    echo "      chown root:root $unit" >&2
    exit 1
  fi
done

# The drop-in directories must be root-owned too, for the same reason.
# A drop-in is a unit file fragment and systemd executes what it says.
for dir in /etc/systemd/system/gustale-rebuild-web.service.d \
           /etc/systemd/system/gustale-backup.service.d; do
  if [ -d "$dir" ]; then
    chown root:root "$dir"
    chmod 0755 "$dir"
    for frag in "$dir"/*.conf; do
      [ -e "$frag" ] || continue
      chown root:root "$frag"
    done
  fi
done

# Lock + state dirs. The script uses flock on the SHARED deploy lock
# (/tmp/gustale-deploy.lock -- the same one the CI deploy takes) and
# writes state to /var/lib/gustale-rebuild/state.json. The state dir
# must be writable by the service user (gustale).
#
# The LOCK lives in /tmp, not here: it must be the SAME file the CI
# deploy (which runs as root) locks, and /tmp is where the deploy
# creates it. There is no lock file to install -- the timer creates it
# on first use, and falls back to a read-only open when the root-owned
# file is not writable by `gustale`.
install -d -o "$SVC_USER" -g "$SVC_GROUP" -m 0755 /var/lib/gustale-rebuild

# State file may be left over from a previous install with bad perms.
# Touch it as the service user so the first run can write to it.
[ -f /var/lib/gustale-rebuild/state.json ] || install -m 0644 -o "$SVC_USER" -g "$SVC_GROUP" /dev/null /var/lib/gustale-rebuild/state.json
chown -R "$SVC_USER:$SVC_GROUP" /var/lib/gustale-rebuild

# The CI deploy's build dir must stay writable by the deploy path
# (root) and by the service user, so that a `git fetch` from either
# side can write into .git/.
chown -R "$SVC_USER:$SVC_GROUP" "$DEST_DIR"

# The TIMER's build dir: a checkout owned by the service user. It must
# be a git checkout of the repo, because the rebuild script fetches
# origin/main from it and checks out the fetched commit.
if [ ! -d "$TIMER_BUILD_DIR/.git" ]; then
  echo "--- creating the timer's build checkout at $TIMER_BUILD_DIR ---"
  install -d -o "$SVC_USER" -g "$SVC_GROUP" -m 0755 "$TIMER_BUILD_DIR"
  git -C "$TIMER_BUILD_DIR" init -q
  git -C "$TIMER_BUILD_DIR" remote remove origin 2>/dev/null || true
  git -C "$TIMER_BUILD_DIR" remote add origin github-gustale:consciousclarity/gustalerecetas.git
fi
chown -R "$SVC_USER:$SVC_GROUP" "$TIMER_BUILD_DIR"

# The docker config dir the build uses. The service runs as `gustale`,
# so the docker credentials must live under gustale's HOME, not
# hermes's. The rebuild sets GUSTALE_NO_PUSH=1 and needs no login, but
# a manual run that pushes needs the credential file to be writable.
install -d -o "$SVC_USER" -g "$SVC_GROUP" -m 0755 "/home/$SVC_USER/.docker"

# Env file for the service.
#
# THE TIMER'S CREDENTIAL IS A DEPLOY KEY, NOT A TOKEN.
#
# The rebuild script reads the (private) repository with a read-only
# deploy key through the SSH alias GUSTALE_REBUILD_SSH_ALIAS. It
# REFUSES to run if GUSTALE_REBUILD_TOKEN is set: a long-lived bearer
# token in a file that anything running as `gustale` can read is a
# credential that can be exfiltrated, and the deploy key can be
# revoked from the repo's Deploy keys page in one click.
#
# So the installer writes the ALIAS and never a token:
#
#   GUSTALE_REBUILD_SSH_ALIAS   the SSH host alias for the deploy key
#                               (production: github-gustale-ro)
#   GUSTALE_API_BASE             the API the content version is read
#                               from (production: https://api.gustale.com)
#
# BOTH ARE WRITTEN ON EVERY INSTALL, for the same reason
# GUSTALE_BUILD_DIR is: a re-install must reproduce exactly the
# working setup, whatever the env file happened to contain before.
#
# THIS WAS A REAL BUG. The installer rewrote the env file from
# scratch, keeping only GITHUB_TOKEN* and GUSTALE_BUILD_DIR -- so it
# DROPPED GUSTALE_REBUILD_SSH_ALIAS. The new script requires that
# alias and refuses to run without it, so installing the timer
# produced a timer that failed on every single run with
# "GUSTALE_REBUILD_SSH_ALIAS is not set". The installer made the
# thing it installed unusable.
#
# GUSTALE_API_BASE matters for the same reason: it defaults to
# https://api.gustale.com in the script, but the env file used to
# carry a stale base (gustale.recipes, which only redirects), and an
# env file beats a default.
#
# GITHUB_TOKEN is still carried through for the deploy path: the
# rebuild sets GUSTALE_NO_PUSH=1 and needs no push credential, but a
# manual run that pushes to ghcr.io does.
#
# GUSTALE_BUILD_DIR is what points the timer at its OWN checkout.
{
  if [ -f "$HERMES_ENV" ] && grep -q '^GITHUB_TOKEN=' "$HERMES_ENV"; then
    grep -E '^(GITHUB_TOKEN|GITHUB_ACTOR|GITHUB_REPOSITORY)=' "$HERMES_ENV" || true
  fi
  echo "GUSTALE_BUILD_DIR=$TIMER_BUILD_DIR"
  echo "GUSTALE_REBUILD_SSH_ALIAS=${GUSTALE_REBUILD_SSH_ALIAS:-github-gustale-ro}"
  echo "GUSTALE_API_BASE=${GUSTALE_API_BASE:-https://api.gustale.com}"
} > "$ENV_FILE.tmp"
install -m 0600 -o "$SVC_USER" -g "$SVC_GROUP" "$ENV_FILE.tmp" "$ENV_FILE"
rm -f "$ENV_FILE.tmp"
echo "wrote $ENV_FILE (GUSTALE_BUILD_DIR=$TIMER_BUILD_DIR)"

# THE INSTALLED ENV FILE MUST BE USABLE.
#
# The script refuses to run without the SSH alias, so an env file
# without it is a timer that fails every 30 minutes. Check, do not
# assume: the installer is the only thing that writes this file, and
# it is the only chance to catch it being written wrong.
#
# The token check is the other half. A token in this file is a
# credential with no expiry and no revocation, and the script refuses
# to run when it sees one -- so an installer that quietly carried one
# forward would produce a timer that fails on every run.
if ! grep -q "^GUSTALE_REBUILD_SSH_ALIAS=" "$ENV_FILE"; then
  echo "ERROR: $ENV_FILE has no GUSTALE_REBUILD_SSH_ALIAS." >&2
  echo "  The rebuild script refuses to run without it, so the timer" >&2
  echo "  would fail on every run." >&2
  exit 1
fi
if grep -q "^GUSTALE_REBUILD_TOKEN=" "$ENV_FILE"; then
  echo "ERROR: $ENV_FILE contains GUSTALE_REBUILD_TOKEN." >&2
  echo "  The timer uses the read-only deploy key only; the script" >&2
  echo "  refuses to run when a token is present. Remove it from" >&2
  echo "  $HERMES_ENV and re-install." >&2
  exit 1
fi

# The service's User= must match the owner of everything above.
if ! grep -q "^User=$SVC_USER$" "$SERVICE_FILE"; then
  echo "ERROR: $SERVICE_FILE does not have User=$SVC_USER." >&2
  echo "  The service must run as the owner of the build dir, the state" >&2
  echo "  file and the env file, or the same permission bug returns." >&2
  exit 1
fi

systemctl daemon-reload
systemctl enable --now gustale-rebuild-web.timer
systemctl status gustale-rebuild-web.timer --no-pager

# -------------------------------------------------------------------------
# PROVE THE TIMER IS ARMED. A timer can be enabled, active and still never
# fire again -- and on 2026-11-15 that is exactly what happened.
#
# `enable --now` starts the unit, but the rebuild service is Type=oneshot.
# If the timer is started while that service has not just run, no activation
# happens, no next elapse is ever computed, and systemd reports:
#
#     Active: active (elapsed)     Trigger: n/a
#     NextElapseUSecMonotonic=infinity
#
# The unit LOOKS healthy -- `systemctl is-enabled` says `enabled`,
# `systemctl is-active` says `active`, `list-timers` shows the row -- and
# it will never fire again. That is the worst kind of failure: silent,
# permanent, and invisible to every status check short of the one below.
#
# `NextElapseUSecMonotonic=infinity` is the tell. A correctly armed timer
# shows a finite value.
#
# The unit file uses OnActiveSec (seed) + OnUnitInactiveSec (re-arm) so
# that this state cannot arise. This check proves it.
# -------------------------------------------------------------------------
NEXT_ELAPSE=$(systemctl show gustale-rebuild-web.timer -p NextElapseUSecMonotonic --value)
if [ "$NEXT_ELAPSE" = "infinity" ] || [ -z "$NEXT_ELAPSE" ]; then
  echo "ERROR: the timer is NOT armed -- NextElapseUSecMonotonic=$NEXT_ELAPSE" >&2
  echo "  The unit is enabled and active but will never fire again." >&2
  echo "  Check that the unit has BOTH OnActiveSec and OnUnitInactiveSec," >&2
  echo "  then: systemctl restart gustale-rebuild-web.timer" >&2
  exit 1
fi
echo "timer armed: next elapse in $NEXT_ELAPSE"
