#!/usr/bin/env bash
# Install the systemd timer that runs the orphan-media sweep as a
# WEEKLY, REPORT-ONLY job.
#
# WHAT IT INSTALLS
# ----------------
#   * the sweeper script, out of the checkout, into a directory the
#     unit's `ExecStart` names, ROOT-OWNED and mode 0755;
#   * `gustale-sweep-orphan-media.service` and
#     `gustale-sweep-orphan-media.timer` into systemd's SYSTEM unit
#     directory, ROOT-OWNED and mode 0644;
#   * `systemctl daemon-reload` + `systemctl enable --now` on the
#     TIMER -- never on the service, and never with a delete flag.
#
# WHAT IT NEVER DOES
# ------------------
# It never passes `--delete` to anything, never writes a drop-in, and
# REFUSES to install a unit whose `ExecStart` carries `--delete`. The
# scheduled job deletes nothing: it prints a report. Deleting is a
# deliberate act by a person who has read that report -- see the
# service file's own comment for the exact commands.
#
# ---------------------------------------------------------------------------
# OWNERSHIP MODEL -- read this before changing anything
#
# The service RUNS as an ordinary account, set by `User=` inside the
# unit. The unit FILES, and the sweeper script the unit runs, are owned
# by root. Those are different things and only the first one is about
# who the sweep runs as.
#
# systemd reads and parses a unit as root and then executes what it
# says, so anyone who can WRITE a unit file can put
#
#     ExecStartPre=/bin/sh -c '...'
#
# in it and have root execute it. A unit file that a normal user owns is
# an escalation to root -- and the account the service runs as is also
# the account an operator logs in as, so "that account can edit the
# unit" means "anything that reaches that account is root".
#
# The sweeper script is the same argument one step further out. The
# service needs only READ and EXECUTE on it, and `ProtectSystem=full`
# already makes the filesystem read-only for the unit -- so giving the
# service account WRITE on the script buys the sweep nothing and hands
# anything that reaches that account the ability to change the very
# script a human later runs by hand with `--delete`.
#
# So the units are installed root:root, mode 0644, and the sweeper
# root:root, mode 0755, and the ownership is ASSERTED afterwards rather
# than assumed: `install -o root` is not proof on every filesystem that
# what landed is owned by root, and the cost of being wrong here is
# total compromise. Check, do not assume.
#
# ---------------------------------------------------------------------------
# WHY THE UNIT DIRECTORY IS DERIVED, NOT WRITTEN DOWN
#
# This repository is PUBLIC. Nothing committed to it may carry a host
# address, an internal filesystem path or a credential, so this script
# does not hardcode a unit directory: it ASKS systemd where its system
# unit directory is (`systemctl show -p UnitPath`) and takes the first
# entry that is a local system unit directory. An operator who needs
# something else sets GUSTALE_SWEEP_UNIT_DIR.
#
# ---------------------------------------------------------------------------
# IDEMPOTENCE, AND WHAT "SAFE TO RUN TWICE" MEANS HERE
#
# Running this twice is normal -- it is how an updated unit reaches the
# host. So for each file the installer decides between three outcomes
# and says which one it took:
#
#   * the destination does not exist            -> install it;
#   * the destination is byte-identical         -> nothing to REWRITE;
#   * the destination differs AND is recognisably
#     this installer's                          -> it is ours; replace it;
#   * the destination differs and is NOT ours   -> REFUSE, and say exactly
#                                                  what it would have done.
#
# The last case is the one that matters. A system unit that this
# installer did not write is somebody's deliberate file -- a
# hand-edited unit, another tool's unit, a root-owned file placed for a
# reason -- and silently replacing it is how a root-executed unit ends
# up being something nobody reviewed. The refusal names the file, its
# current owner and what would have been written.
#
# "Nothing to rewrite" is NOT "nothing happens". The installer still
# re-installs the files, still runs `daemon-reload` and still runs
# `enable --now` on the timer. Over an unchanged tree all three are
# no-ops and the END STATE is identical -- which is what idempotent
# means here -- but the log says what ran, because an operator reading
# "nothing to do" and then seeing a daemon-reload has no idea what
# happened.
#
# ---------------------------------------------------------------------------
# REHEARSAL
#
# GUSTALE_SWEEP_REHEARSAL=1 takes every DECISION this installer would
# take on the host -- including the refusal above, the "--delete is
# forbidden" check and the marker check -- and performs no privileged
# write and no systemctl call. It exists so the decision logic can be
# exercised by a test on a machine that is not the host, and so an
# operator can see what an install would do before running it for real.
#
# Run as root on the host.  Re-run it after every change to the sweeper,
# the unit or the timer.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# The checkout the units and the sweeper are read from. It defaults to
# the repository this script lives in, so an operator who runs it from a
# checkout does not have to name the checkout; GUSTALE_SRC_DIR overrides
# it for a host that keeps its source elsewhere.
SRC_DIR="${GUSTALE_SRC_DIR:-$(cd "$HERE/../.." && pwd)}"

# systemd's own system unit directory, asked for rather than written
# down -- see the hygiene note in the header.
if [ -n "${GUSTALE_SWEEP_UNIT_DIR:-}" ]; then
  UNIT_DIR="$GUSTALE_SWEEP_UNIT_DIR"
else
  UNIT_DIR="$(systemctl show -p UnitPath --value 2>/dev/null \
              | tr ':' '\n' | grep -m1 -E '/systemd/system$' || true)"
  [ -n "$UNIT_DIR" ] || {
    echo "ERROR: could not ask systemd where its system unit directory is." >&2
    echo "  Set GUSTALE_SWEEP_UNIT_DIR to name it explicitly." >&2
    exit 1
  }
fi

# Where the sweeper itself is installed. It is copied out of the
# checkout so that a `git checkout --force` in a build directory can
# never clobber the script that is running.
#
# This is NOT a deployment override, and the header must not pretend it
# is one. The unit hardcodes the path it runs, and step 2 REFUSES a unit
# whose `ExecStart` names anything else -- so pointing this at another
# directory does not move the sweeper, it makes the install fail
# loudly. It exists so the rehearsal and its tests can aim at a scratch
# directory, and so a host that genuinely needs a different path edits
# the UNIT (the reviewed artefact) and then sets this to match.
SCRIPT_DIR="${GUSTALE_SWEEP_SCRIPT_DIR:-/usr/local/lib/gustale}"

# The account the service runs as -- an EXPECTATION, not an override.
# The unit hardcodes `User=`, and step 2 refuses a unit that declares
# anything else, so this cannot move the service to another account on
# its own. It exists so that:
#
#   * the installer asserts the unit declares the account it expects;
#   * the account's existence and its docker access are CHECKED rather
#     than assumed -- a unit that runs as an account that does not
#     exist fails at start, and one that cannot reach the Docker socket
#     fails at the first `docker exec`;
#   * setting it to `root` exercises the "the sweep must never run as
#     root" guard, which the `User=$SVC_USER` check alone can never
#     reach.
SVC_USER="${GUSTALE_SWEEP_USER:-gustale}"

REHEARSAL="${GUSTALE_SWEEP_REHEARSAL:-}"

SERVICE_SRC="$SRC_DIR/scripts/hermes/gustale-sweep-orphan-media.service"
TIMER_SRC="$SRC_DIR/scripts/hermes/gustale-sweep-orphan-media.timer"
SWEEP_SRC="$SRC_DIR/scripts/sweep-orphan-media.sh"

SERVICE_DST="$UNIT_DIR/gustale-sweep-orphan-media.service"
TIMER_DST="$UNIT_DIR/gustale-sweep-orphan-media.timer"
SWEEP_DST="$SCRIPT_DIR/sweep-orphan-media.sh"

TIMER_UNIT="gustale-sweep-orphan-media.timer"

# The provenance marker. Every unit this installer writes carries it,
# and the installer refuses to overwrite a unit that does not.
MARKER="Installed-by: scripts/hermes/install-orphan-media-sweeper-timer.sh"

log() { echo "[sweep-install] $*"; }
die() { echo "[sweep-install] ERROR: $*" >&2; exit 1; }

# ── 1. the sources ──────────────────────────────────────────────────────
for src in "$SERVICE_SRC" "$TIMER_SRC" "$SWEEP_SRC"; do
  [ -f "$src" ] || die "missing source: $src (is SRC_DIR=$SRC_DIR a checkout?)"
done
log "source checkout: $SRC_DIR"

# ── 2. refuse anything that would delete ────────────────────────────────
# The scheduled job must never delete. Comment lines are stripped
# first: the unit explains in prose how an operator deletes by hand, and
# a check that could not tell prose from a directive would refuse the
# unit for saying so.
for src in "$SERVICE_SRC" "$TIMER_SRC"; do
  if grep -v '^[[:space:]]*#' "$src" | grep -q -- '--delete'; then
    die "$src passes --delete in a DIRECTIVE. The scheduled sweep must be
  report-only; deleting is a manual act. Refusing to install it."
  fi
done

# Every unit this installer writes must carry the provenance marker. If
# a source did not, the FIRST install would write a unit that the SECOND
# run refuses to overwrite -- the installer would make itself
# un-runnable, which is the opposite of idempotent.
for src in "$SERVICE_SRC" "$TIMER_SRC"; do
  if ! grep -qF "$MARKER" "$src"; then
    die "$src does not carry this installer's marker:
      $MARKER
  Installing it would write a unit that the next run refuses to
  overwrite. Add the marker line to the unit."
  fi
done

# The unit must run as an ordinary account, not as root.
if ! grep -qxF "User=$SVC_USER" "$SERVICE_SRC"; then
  die "$SERVICE_SRC does not declare User=$SVC_USER.
  The service must run as an unprivileged account; the file's ownership
  is a separate concern and does not make running as root acceptable."
fi
# The root guard, and the ONE way to reach it. With the default
# SVC_USER the check above already refuses `User=root`, so this line can
# only fire when GUSTALE_SWEEP_USER=root -- which is exactly what the
# test that covers it sets. It is kept rather than deleted because a
# host that overrides the expected account to `root` is precisely the
# host where "the unit declares the account I asked for" must NOT be
# enough to let a root-run sweep through.
if grep -qxF 'User=root' "$SERVICE_SRC"; then
  die "$SERVICE_SRC runs the sweep as root. Refusing to install it."
fi

# The unit's ExecStart must name the copy this installer is about to
# install. A unit pointing somewhere else is a timer that runs a path
# that does not exist -- or, worse, an old copy nobody updated.
if ! grep -qxF "ExecStart=$SWEEP_DST" "$SERVICE_SRC"; then
  die "$SERVICE_SRC does not start $SWEEP_DST.
  The unit's ExecStart and the installed path must agree, or the timer
  runs something other than what was just shipped."
fi

# The timer must be the shape that actually fires, and must be weekly.
#
# `Persistent=` is deliberately NOT required here. systemd.timer(5):
# `Persistent=` "only has an effect on timers configured with
# OnCalendar=", and this timer has no `OnCalendar=` -- so a timer
# without it does NOT "look armed and never fire", and demanding it
# would refuse a perfectly good monotonic timer. The two keys below are
# the ones that decide whether the timer fires at all: `OnActiveSec`
# seeds the first run and `OnUnitInactiveSec` re-arms every one after
# it. Without both, the timer can sit `active (elapsed)` with
# `NextElapseUSecMonotonic=infinity` and never fire again.
for key in OnActiveSec OnUnitInactiveSec; do
  grep -qE "^${key}=" "$TIMER_SRC" \
    || die "$TIMER_SRC has no ${key}= -- a timer without it can look armed and never fire.
  OnActiveSec seeds the first run; OnUnitInactiveSec re-arms every one
  after it. Without both, systemd reports active (elapsed) with
  NextElapseUSecMonotonic=infinity and the schedule is silently dead."
done
grep -qE '^WantedBy=timers\.target$' "$TIMER_SRC" \
  || die "$TIMER_SRC has no WantedBy=timers.target, so enabling it does nothing."
if ! grep -E '^OnUnitInactiveSec=' "$TIMER_SRC" | grep -qE '(^|=)(1w|7d|168h|604800s)'; then
  die "$TIMER_SRC does not re-arm weekly (OnUnitInactiveSec is not one week)."
fi

# The sweeper must still carry its live-database gate.
grep -q 'GUSTALE_LIVE_DB_ALLOW' "$SWEEP_SRC" \
  || die "$SWEEP_SRC no longer checks GUSTALE_LIVE_DB_ALLOW."

# ── the service account must EXIST, and must reach the Docker socket ───
#
# A unit that names an account that does not exist fails at start; one
# whose account cannot reach the Docker socket fails at the first
# `docker exec`, with the sweep half-way through. Neither is a
# mysterious production incident if it is checked here.
#
# In rehearsal the check REPORTS rather than refuses, for the same
# reason the ownership assertion does: a rehearsal runs on a machine
# that is not the host, and refusing would make the decision logic
# untestable off it. A real install refuses.
if ! getent passwd "$SVC_USER" >/dev/null 2>&1; then
  if [ "$REHEARSAL" = "1" ]; then
    log "REHEARSAL: the service account '$SVC_USER' does NOT exist on this host -- a real install would REFUSE."
  else
    die "the service account '$SVC_USER' does not exist on this host.
  The unit declares User=$SVC_USER, so systemd would fail the unit at
  start. Create the account (it must be able to reach the Docker
  socket) or set GUSTALE_SWEEP_USER to the account the unit declares."
  fi
elif ! id -nG "$SVC_USER" 2>/dev/null | tr ' ' '\n' | grep -qx docker; then
  if [ "$REHEARSAL" = "1" ]; then
    log "REHEARSAL: the service account '$SVC_USER' is NOT in the docker group -- a real install would REFUSE."
  else
    die "the service account '$SVC_USER' cannot reach the Docker socket.
  The sweeper reaches MinIO and Postgres through \`docker exec\`, so the
  account has to be in the docker group -- which is root-equivalent, and
  is the reason the sweeper script is installed root-owned rather than
  writable by this account. Fix it with:
      usermod -aG docker $SVC_USER"
  fi
else
  log "service account: $SVC_USER exists and is in the docker group"
fi

# ── 3. privileges ───────────────────────────────────────────────────────
if [ "$REHEARSAL" = "1" ]; then
  log "REHEARSAL: no privileged write and no systemctl call will be made."
elif [ "$(id -u)" -ne 0 ]; then
  die "this installer writes root-owned system units. Run it as root, or
  set GUSTALE_SWEEP_REHEARSAL=1 to see what it would do without writing."
fi

# ── 4. the decision, per file ───────────────────────────────────────────
# Echoes what it decided; returns non-zero when it refuses.
#
# The two "is this ours?" predicates differ on purpose:
#
#   * a UNIT carries this installer's provenance MARKER, which is how the
#     installer knows it wrote it;
#   * the SWEEPER cannot. A marker line would change its bytes, and the
#     installer proves the deployed copy is the shipped one with `cmp`,
#     so the sweeper's provenance is read from its own identity: a file
#     that is not a sweeper -- no shebang, no live-database gate, no
#     summary marker -- is somebody else's file and is not this
#     installer's to replace.
is_our_unit() { grep -qF "$MARKER" "$1"; }

is_our_sweeper() {
  head -n 1 "$1" 2>/dev/null | grep -qxF '#!/usr/bin/env bash' \
    && grep -qF 'GUSTALE_LIVE_DB_ALLOW' "$1" \
    && grep -qF 'SWEEP_ORPHAN_MEDIA=' "$1"
}

decide() {
  local src="$1" dst="$2" what="$3" ours="$4" mode="$5"
  if [ ! -e "$dst" ]; then
    log "$what: not present -- will install -> $dst"
    return 0
  fi
  if cmp -s "$src" "$dst"; then
    log "$what: already installed and byte-identical -- nothing to rewrite ($dst).
  The copy is still re-installed, daemon-reload still runs and the timer
  is still enabled; over an unchanged tree all three are no-ops, so the
  end state is identical -- but they are not skipped."
    return 0
  fi
  if "$ours" "$dst"; then
    log "$what: an older copy this installer wrote -- will replace it ($dst)"
    return 0
  fi
  local owner
  owner="$(stat -c '%U:%G' "$dst" 2>/dev/null || echo 'unknown')"
  echo "[sweep-install] REFUSING to overwrite $dst" >&2
  echo "  It is not byte-identical to $src and it is not recognisably a file" >&2
  echo "  this installer wrote (a unit carries the marker:" >&2
  echo "      $MARKER" >&2
  echo "  a sweeper carries its own shebang, live-database gate and summary" >&2
  echo "  marker). So it is a file somebody else placed (it is owned by" >&2
  echo "  $owner). A system unit is parsed and executed as root, and the" >&2
  echo "  sweeper is the script a human later runs with --delete, so a file" >&2
  echo "  somebody else placed is not this installer's to replace." >&2
  echo "  What I would have done: install $src -> $dst," >&2
  echo "  mode $mode, owner root:root, then daemon-reload and enable the timer." >&2
  echo "  Read the file, then remove it by hand (or merge the two) and re-run." >&2
  return 1
}

decide "$SERVICE_SRC" "$SERVICE_DST" "service unit" is_our_unit 0644 || exit 1
decide "$TIMER_SRC" "$TIMER_DST" "timer unit" is_our_unit 0644 || exit 1
decide "$SWEEP_SRC" "$SWEEP_DST" "sweeper script" is_our_sweeper 0755 || exit 1

# ── 5. the writes ───────────────────────────────────────────────────────
install_unit() {
  local src="$1" dst="$2"
  if [ "$REHEARSAL" = "1" ]; then
    log "REHEARSAL: would run: install -m 0644 -o root -g root $src $dst"
    return 0
  fi
  install -m 0644 -o root -g root "$src" "$dst"
}

# The sweeper goes in ROOT-OWNED, mode 0755. The service needs only read
# and execute, and `ProtectSystem=full` already makes the filesystem
# read-only for the unit -- so a script the service account can WRITE
# buys the sweep nothing and hands anything that reaches that account
# the ability to change the very script a human later runs by hand with
# `--delete`.
#
# The DIRECTORY is root-owned for the same reason: a directory the
# service account owns lets that account unlink and replace the script
# inside it, which would defeat root:root on the file.
install_sweeper() {
  if [ "$REHEARSAL" = "1" ]; then
    log "REHEARSAL: would install the sweeper -> $SWEEP_DST (mode 0755, root:root)"
    return 0
  fi
  install -d -o root -g root -m 0755 "$SCRIPT_DIR"
  install -m 0755 -o root -g root "$SWEEP_SRC" "$SWEEP_DST"
  # PROVE THE COPY LANDED. The timer runs the DEPLOYED copy, not the
  # checkout, so "the installer succeeded" is not the same as "the
  # timer is running the new code". A byte comparison, not a timestamp:
  # a timestamp says when a file was written, not whether it is the
  # right one.
  cmp -s "$SWEEP_SRC" "$SWEEP_DST" \
    || die "the sweeper at $SWEEP_DST does NOT match its source ($SWEEP_SRC).
  The timer runs the deployed copy, so it would be running something
  other than what was just shipped."
  log "installed and verified the sweeper -> $SWEEP_DST"
}

install_sweeper
install_unit "$SERVICE_SRC" "$SERVICE_DST"
install_unit "$TIMER_SRC" "$TIMER_DST"

# ── 6. ASSERT the ownership; do not assume it ───────────────────────────
assert_root_owned() {
  local dst="$1" want_mode="$2" owner mode
  # READ THE OWNERSHIP BACK, always -- in rehearsal too. `install -o root`
  # is not proof on every filesystem that what landed is owned by root,
  # and the cost of being wrong here is total compromise: systemd reads
  # a unit as root and executes what it says, and the sweeper is the
  # script a human later runs with --delete.
  owner="$(stat -c '%U:%G' "$dst" 2>/dev/null || echo 'unknown')"
  mode="$(stat -c '%a' "$dst" 2>/dev/null || echo 'unknown')"
  if [ "$REHEARSAL" = "1" ]; then
    log "REHEARSAL: $dst is owned by $owner, mode $mode -- would assert root:root, mode $want_mode"
    return 0
  fi
  if [ "$owner" != "root:root" ]; then
    echo "[sweep-install] ERROR: $dst is owned by $owner, not root:root." >&2
    echo "  A file owned by a non-root user can be edited by that user, and" >&2
    echo "  this one is either executed as root or run by hand with --delete." >&2
    echo "  Fix it with:" >&2
    echo "      chown root:root $dst" >&2
    exit 1
  fi
  if [ "$mode" != "$want_mode" ]; then
    die "$dst has mode $mode, not $want_mode. A file the service account can
  write is a file the service account can change; fix it with:
      chmod $want_mode $dst"
  fi
  log "verified root:root $want_mode on $dst"
}

assert_root_owned "$SERVICE_DST" 644
assert_root_owned "$TIMER_DST" 644
assert_root_owned "$SWEEP_DST" 755

# The INSTALLED copies must still be the safe shape. A file can be
# replaced between the install and here, and the whole point of the
# checks above is that they are not assumed.
if [ "$REHEARSAL" != "1" ]; then
  if grep -v '^[[:space:]]*#' "$SERVICE_DST" | grep -q -- '--delete'; then
    die "the INSTALLED unit at $SERVICE_DST passes --delete. Refusing to enable it."
  fi
  if ! grep -qxF "User=$SVC_USER" "$SERVICE_DST"; then
    die "the INSTALLED unit at $SERVICE_DST does not declare User=$SVC_USER."
  fi
fi

# ── 7. enable the TIMER, never the service ──────────────────────────────
if [ "$REHEARSAL" = "1" ]; then
  log "REHEARSAL: would run: systemctl daemon-reload"
  log "REHEARSAL: would run: systemctl enable --now $TIMER_UNIT"
else
  systemctl daemon-reload
  systemctl enable --now "$TIMER_UNIT"

  # PROVE THE TIMER IS ARMED. A timer can be enabled, active and still
  # never fire again: if it is started while its oneshot service has not
  # just run, no activation happens, no next elapse is ever computed,
  # and systemd reports `active (elapsed)`, `Trigger: n/a`,
  # `NextElapseUSecMonotonic=infinity`. The unit LOOKS healthy and will
  # never fire again. A finite next elapse is the tell.
  #
  # `NextElapseUSecMonotonic` is a TIMESTAMP on the monotonic clock --
  # time since BOOT -- and not a delay. So it is printed as what it is,
  # never as "in <value>".
  #
  # It also reads `infinity` while a sweep is still running, because the
  # re-arm is computed from the unit going INACTIVE and the unit has not
  # gone inactive yet. A re-run mid-sweep therefore hits this branch,
  # and the message says so rather than sending an operator to restart a
  # timer that is working exactly as designed.
  next_elapse="$(systemctl show "$TIMER_UNIT" -p NextElapseUSecMonotonic --value)"
  if [ "$next_elapse" = "infinity" ] || [ -z "$next_elapse" ]; then
    die "the timer is NOT armed -- NextElapseUSecMonotonic=$next_elapse
  The unit is enabled and active but will never fire again. Check that
  it has BOTH OnActiveSec and OnUnitInactiveSec, then:
      systemctl restart $TIMER_UNIT
  If a sweep is running RIGHT NOW this reading is expected: the re-arm
  is computed from the service going inactive, so the next elapse is not
  computed until the current run finishes. Wait for it, then re-check:
      systemctl show $TIMER_UNIT -p NextElapseUSecMonotonic"
  fi
  log "timer armed: NextElapseUSecMonotonic=$next_elapse (a monotonic timestamp measured from boot, not a delay)"
fi

# ── 8. what happened, and what a person must do ─────────────────────────
echo ""
echo "=== what this installer did ==="
echo "  sweeper script : $SWEEP_DST   (root:root, 0755)"
echo "  service unit   : $SERVICE_DST   (root:root, 0644)"
echo "  timer unit     : $TIMER_DST   (root:root, 0644)"
if [ "$REHEARSAL" = "1" ]; then
  echo "  NOTHING WAS WRITTEN -- this was a rehearsal."
else
  echo "  enabled        : $TIMER_UNIT (weekly, report-only)"
fi
echo ""
echo "=== what it did NOT do, and never will ==="
echo "  It did not enable deletion. The scheduled sweep passes no --delete,"
echo "  writes no drop-in, and the installer refuses a unit that does."
echo ""
echo "=== what you must do by hand ==="
echo "  1. READ the report before deciding anything:"
echo "       journalctl -u gustale-sweep-orphan-media.service"
echo "  2. If -- and only if -- the list is genuinely orphans, delete them"
echo "     yourself, in an interactive session, with the live-database"
echo "     opt-in set for that one invocation:"
echo "       GUSTALE_LIVE_DB_ALLOW=1 $SWEEP_DST --delete"
echo "  3. Check the timer is armed (a finite next elapse, not infinity):"
echo "       systemctl show $TIMER_UNIT -p NextElapseUSecMonotonic"
