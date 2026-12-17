#!/usr/bin/env python3
"""The tests for the orphan-media sweeper's systemd unit, timer and installer.

WHAT THESE TESTS PROVE
----------------------
The scheduled sweep is the one part of the orphan-media machinery that
runs WITHOUT a person watching it. Three properties decide whether that
is safe, and none of them is visible in the sweeper's own output:

  1. THE SCHEDULED UNIT NEVER DELETES.
     `--delete` removes MinIO objects that no `media` row references,
     and MinIO has no undo: a wrong decision destroys a file a
     published dish page is still serving. So the safe default has to
     live IN THE UNIT FILE, not in a flag somebody remembers to omit --
     and the installer must refuse to install a unit that carries one.

  2. THE TIMER ACTUALLY FIRES, WEEKLY.
     A systemd timer can be enabled, active, listed by `list-timers`,
     and still never fire again: if it is started while its oneshot
     service has not just run, no activation happens, no next elapse is
     ever computed, and systemd reports `NextElapseUSecMonotonic=infinity`.
     The unit LOOKS healthy and is permanently dead. The sibling rebuild
     timer sat in exactly that state for 7+ hours. The shape that
     cannot fail that way is `OnActiveSec` (the seed) plus
     `OnUnitInactiveSec` (the re-arm), so both are asserted here.

  3. THE UNITS ARE INSTALLED ROOT-OWNED, AND THE INSTALLER PROVES IT.
     systemd reads and parses a unit as root and then executes what it
     says, so a unit file a normal user can write is an escalation to
     root. `User=` does not protect the file: the file is read BEFORE
     the privilege drop. The installer must install root:root and then
     ASSERT it rather than trusting `install -o root`. The SWEEPER
     script gets the same treatment: the service needs only read and
     execute on it, and a script the service account can write is the
     script a human later runs by hand with `--delete`.

  4. THE SCHEDULED RUN CANNOT HANG FOREVER.
     `Type=oneshot` has NO start timeout by default, and the sweeper's
     `docker exec` calls carry none of their own. A hung MinIO or
     Postgres would leave the unit `activating` forever, and
     `OnUnitInactiveSec=` re-arms only from the unit going INACTIVE --
     so the timer would never fire again while still reporting itself
     enabled and active.

  5. THE COMMENTS DO NOT OVERCLAIM.
     A comment that states WHY a decision is what it is only helps if
     the reasoning is true. Four claims in these artefacts were wrong
     (`User=` as a privilege boundary; the file beating a drop-in; a
     start during a run being "refused"; a monotonic timestamp read as
     a delay), and each is pinned so it cannot come back.

AND THE INSTALLER MUST BE SAFE TO RUN TWICE
-------------------------------------------
Re-running the installer is how an updated unit reaches the host, so
"idempotent" here is not "writes the same bytes again" -- it is a
DECISION, and the decision that matters is the refusal: a unit that
this installer did not write is somebody's deliberate file, and
silently replacing it is how a root-executed unit ends up being
something nobody reviewed. The installer must refuse, say exactly what
it would have done, and leave the file alone. The sweeper's destination
gets the same check.

The installer also does NOT skip the work on an unchanged tree: it
re-installs, re-runs `daemon-reload` and re-enables the timer. All three
are no-ops over an unchanged tree, so the END STATE is identical -- but
the log says what ran, because "nothing to do" followed by a
daemon-reload leaves an operator with no idea what happened.

WHY THE INSTALLER HAS A REHEARSAL MODE
--------------------------------------
The installer's real work needs root and writes into systemd's system
unit directory, so a test that ran it for real would need the host --
and a test that needs the host is a test that stops being run. So
`GUSTALE_SWEEP_REHEARSAL=1` takes every DECISION the installer would
take (including the refusal above, the "--delete is forbidden" check
and the provenance-marker check) and performs no privileged write and
no `systemctl` call. These tests drive that mode against a scratch
source tree and a scratch unit directory: no host, no root, no
network, no database.

WHAT IS NEVER TOUCHED
---------------------
Nothing real. No systemd unit is written, no timer is enabled, no
`systemctl` call is made, and the sweeper itself is never run. The
tests read the unit, timer and installer files and run the installer in
rehearsal against directories created under a temporary directory.

    python3 scripts/hermes/test-orphan-media-sweeper-timer.py
"""
from __future__ import annotations

import grp
import os
import pwd
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent

SERVICE = HERE / "gustale-sweep-orphan-media.service"
TIMER = HERE / "gustale-sweep-orphan-media.timer"
INSTALLER = HERE / "install-orphan-media-sweeper-timer.sh"

#: The provenance marker every unit this installer writes carries. The
#: installer refuses to overwrite a unit that does not have it, so the
#: marker is what makes a re-run possible at all.
MARKER = "Installed-by: scripts/hermes/install-orphan-media-sweeper-timer.sh"

#: The service account the unit must run as. It is a ROLE name, not a
#: database name; the installer asserts the unit declares it.
SVC_USER = "gustale"

#: A week, in seconds. The timer's re-arm must be exactly this.
WEEK_SECONDS = 7 * 24 * 3600

#: The sweeper's own basename, which the unit's ExecStart must end in.
SWEEPER_BASENAME = "sweep-orphan-media.sh"


# ── reading a systemd unit ──────────────────────────────────────────────────


def parse_unit(path: Path) -> dict[str, dict[str, list[str]]]:
    """A systemd unit, as `{section: {key: [values]}}`.

    Written by hand rather than with `configparser` because a unit file
    is only INI-SHAPED: systemd allows a key to repeat (`Environment=`
    legitimately appears twice), allows an empty value, and treats a
    line's value as everything after the FIRST `=`. A parser that
    merged duplicates or split on `:` would silently change what the
    unit says -- and a test that reads a unit wrongly is a test that
    passes while the unit does something else.
    """
    sections: dict[str, dict[str, list[str]]] = {}
    current: dict[str, list[str]] | None = None
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or line.startswith(";"):
            continue
        if line.startswith("[") and line.endswith("]"):
            current = sections.setdefault(line[1:-1], {})
            continue
        if current is None:
            raise AssertionError(f"{path.name}: a directive before any [Section]: {raw!r}")
        key, sep, value = line.partition("=")
        if not sep:
            raise AssertionError(f"{path.name}: a line that is not a directive: {raw!r}")
        current.setdefault(key.strip(), []).append(value.strip())
    return sections


def directive_lines(path: Path) -> list[str]:
    """Every line that systemd would ACT on -- comments excluded.

    The distinction matters: the service file explains in prose how an
    operator deletes by hand, so `--delete` legitimately appears in its
    COMMENTS. A check that could not tell prose from a directive would
    refuse the unit for documenting itself.
    """
    out: list[str] = []
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or line.startswith(";"):
            continue
        out.append(line)
    return out


def comment_lines(path: Path) -> list[str]:
    return [
        raw.strip()
        for raw in path.read_text(encoding="utf-8").splitlines()
        if raw.strip().startswith("#") or raw.strip().startswith(";")
    ]


_DURATION = re.compile(r"(?i)(\d+(?:\.\d+)?)\s*(us|ms|s|min|h|d|w)?")
_UNIT_SECONDS = {
    "us": 1e-6,
    "ms": 1e-3,
    "s": 1,
    "": 1,
    "min": 60,
    "h": 3600,
    "d": 86400,
    "w": 604800,
}


def parse_duration(text: str) -> float:
    """A systemd duration (`1w`, `15min`, `30s`, `1h30min`) in seconds.

    systemd accepts several spellings of the same interval, so a test
    that pinned the STRING would fail on a spelling change that means
    the same thing -- and a test that pinned nothing would pass on a
    change that means something else. Converting to seconds pins the
    meaning.
    """
    value = text.strip()
    if not value:
        raise AssertionError("an empty duration")
    total = 0.0
    consumed = 0
    for match in _DURATION.finditer(value):
        if match.start() != consumed:
            raise AssertionError(f"could not parse the duration {text!r}")
        total += float(match.group(1)) * _UNIT_SECONDS[(match.group(2) or "").lower()]
        consumed = match.end()
    if consumed != len(value) or total <= 0:
        raise AssertionError(f"could not parse the duration {text!r}")
    return total


# ── the harness ─────────────────────────────────────────────────────────────


class SweeperTimerTestCase(unittest.TestCase):
    """Shared setup: a scratch source tree and a scratch unit directory."""

    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory(prefix="sweep-timer-")
        self.addCleanup(self._tmp.cleanup)
        self.root = Path(self._tmp.name)

        self.src = self.root / "src"
        (self.src / "scripts" / "hermes").mkdir(parents=True)
        self.unit_dir = self.root / "units"
        self.unit_dir.mkdir()
        # The directory the sweeper is installed into. It is a SEAM, not
        # a deployment override -- the unit hardcodes the path it runs and
        # the installer refuses a unit that names anything else -- so
        # aiming it at a scratch directory keeps the rehearsal hermetic
        # without changing what a real install would do.
        self.script_dir = self.root / "lib"
        self.script_dir.mkdir()

        # The sweeper the installer copies. The real one when the test
        # runs inside the repository, and a stub carrying the same
        # live-database gate when the test file has been copied
        # somewhere else -- the installer only checks for that gate.
        real_sweeper = HERE.parent / SWEEPER_BASENAME
        if real_sweeper.is_file():
            shutil.copyfile(real_sweeper, self.src / "scripts" / SWEEPER_BASENAME)
        else:
            (self.src / "scripts" / SWEEPER_BASENAME).write_text(
                "#!/usr/bin/env bash\n"
                "# A stand-in for the sweeper, carrying only what the\n"
                "# installer asserts: the live-database gate.\n"
                '[ "${GUSTALE_LIVE_DB_ALLOW:-}" != "1" ] && exit 1\n'
                'echo "SWEEP_ORPHAN_MEDIA=report orphans=0 kept=0 candidates=0"\n',
                encoding="utf-8",
            )

        self.service_src = self.src / "scripts" / "hermes" / SERVICE.name
        self.timer_src = self.src / "scripts" / "hermes" / TIMER.name
        shutil.copyfile(SERVICE, self.service_src)
        shutil.copyfile(TIMER, self.timer_src)

        # The installer REFUSES a unit whose `ExecStart` names anything
        # other than the path it is about to install -- which is exactly
        # what makes GUSTALE_SWEEP_SCRIPT_DIR a seam rather than a
        # deployment override. So the scratch copy of the unit is
        # pointed at the scratch script directory, the same edit an
        # operator would make to the reviewed artefact.
        self.service_src.write_text(
            re.sub(
                r"^ExecStart=.*$",
                f"ExecStart={self.script_dir / SWEEPER_BASENAME}",
                self.service_src.read_text(encoding="utf-8"),
                count=1,
                flags=re.MULTILINE,
            ),
            encoding="utf-8",
        )

    def run_installer(self, **overrides: str) -> subprocess.CompletedProcess[str]:
        """The REAL installer, in REHEARSAL, against the scratch tree.

        A deliberately minimal environment: nothing is inherited except
        `PATH`, so a stray export in the operator's shell cannot change
        what the installer decides.
        """
        env = {
            "PATH": os.environ.get("PATH", ""),
            "HOME": str(self.root),
            "TMPDIR": str(self.root),
            "LC_ALL": "C",
            "TZ": "UTC",
            "GUSTALE_SRC_DIR": str(self.src),
            "GUSTALE_SWEEP_UNIT_DIR": str(self.unit_dir),
            "GUSTALE_SWEEP_SCRIPT_DIR": str(self.script_dir),
            "GUSTALE_SWEEP_REHEARSAL": "1",
        }
        env.update(overrides)
        return subprocess.run(
            ["bash", str(INSTALLER)],
            capture_output=True,
            text=True,
            env=env,
            timeout=120,
            check=False,
        )

    def write_units(self, service: str | None = None, timer: str | None = None) -> None:
        """Tamper with the SOURCE units the installer is handed."""
        if service is not None:
            self.service_src.write_text(service, encoding="utf-8")
        if timer is not None:
            self.timer_src.write_text(timer, encoding="utf-8")


class UnitFileTest(SweeperTimerTestCase):
    """The unit file itself: what it may and may not say."""

    def test_the_service_and_timer_files_parse(self) -> None:
        """Both files must be unit files, not prose with a `.service` name.

        A file that does not parse is not "a unit that does nothing" --
        systemd refuses to load it, and a timer pointing at a service
        that cannot be loaded fails silently at every trigger.
        """
        service = parse_unit(SERVICE)
        timer = parse_unit(TIMER)

        self.assertIn("Unit", service)
        self.assertIn("Service", service)
        self.assertIn("Unit", timer)
        self.assertIn("Timer", timer)
        self.assertIn("Install", timer)

    def test_the_service_carries_the_required_keys(self) -> None:
        """`User=`, an `ExecStart`, and a place the report can be read.

        `User=` is the privilege boundary: the sweep must never run as
        root. The journal is where the report goes, and it is what an
        operator reads BEFORE deciding to delete anything.
        """
        service = parse_unit(SERVICE)["Service"]

        self.assertEqual(service.get("User"), [SVC_USER], "the unit must run as an unprivileged account")
        self.assertNotIn("root", service.get("User", []), "the sweep must never run as root")
        self.assertEqual(service.get("Type"), ["oneshot"])
        self.assertEqual(len(service.get("ExecStart", [])), 1, "exactly one ExecStart")

        exec_start = service["ExecStart"][0]
        self.assertTrue(exec_start.startswith("/"), f"ExecStart is not absolute: {exec_start!r}")
        self.assertTrue(
            exec_start.endswith(SWEEPER_BASENAME),
            f"ExecStart does not name the sweeper: {exec_start!r}",
        )

        self.assertEqual(service.get("StandardOutput"), ["journal"])
        self.assertEqual(service.get("StandardError"), ["journal"])
        self.assertEqual(service.get("SyslogIdentifier"), ["gustale-sweep-orphan-media"])

    def test_the_service_never_passes_delete(self) -> None:
        """No DIRECTIVE may carry `--delete`.

        The unit explains in prose how an operator deletes by hand, so
        `--delete` legitimately appears in its comments; the assertion
        is on the lines systemd would act on. The rule is that the safe
        default lives in the file: a flag that is merely absent is one
        `systemctl edit` away from being present, and the person making
        that edit is not the person who read the report.
        """
        directives = directive_lines(SERVICE)
        offenders = [line for line in directives if "--delete" in line]
        self.assertEqual(offenders, [], "a directive passes --delete")

        # And the documentation of how to delete really is a comment.
        mentioning = [
            raw
            for raw in SERVICE.read_text(encoding="utf-8").splitlines()
            if "--delete" in raw
        ]
        self.assertTrue(mentioning, "the unit should say how an operator opts in")
        for raw in mentioning:
            self.assertTrue(
                raw.strip().startswith("#"),
                f"--delete appears outside a comment: {raw!r}",
            )

    def test_the_units_carry_the_installers_provenance_marker(self) -> None:
        """Both units must carry the line the installer recognises.

        Without it, the FIRST install writes a unit that the SECOND run
        refuses to overwrite -- the installer would make itself
        un-runnable, which is the opposite of idempotent.
        """
        for path in (SERVICE, TIMER):
            self.assertIn(
                MARKER,
                path.read_text(encoding="utf-8"),
                f"{path.name} does not carry the installer's marker",
            )

    def test_the_service_carries_a_start_timeout(self) -> None:
        """A oneshot unit has NO start timeout by default, and needs one.

        systemd.service(5): `TimeoutStartSec=` defaults to
        `DefaultTimeoutStartSec=` except for `Type=oneshot`, where it
        defaults to INFINITY. The sweeper's `docker exec` calls carry no
        timeout of their own, so a hung MinIO or a hung Postgres leaves
        the unit `activating` forever -- and the timer re-arms with
        `OnUnitInactiveSec=`, which measures from the unit going
        INACTIVE. A unit stuck in `activating` never goes inactive, so
        the timer never fires again while still reporting itself enabled
        and active. That is the silent permanent stop, not a slow run.

        The value is asserted to be FINITE and positive: a timeout of
        `infinity` would be the default this test exists to prevent.
        """
        service = parse_unit(SERVICE)["Service"]
        self.assertEqual(
            len(service.get("TimeoutStartSec", [])),
            1,
            "the service sets no TimeoutStartSec",
        )
        timeout = parse_duration(service["TimeoutStartSec"][0])
        self.assertGreater(timeout, 0, "the start timeout must be a positive interval")
        self.assertLess(
            timeout,
            WEEK_SECONDS,
            "a start timeout longer than the cadence is no timeout at all",
        )

    def test_the_unit_holds_the_live_database_opt_in_and_still_never_deletes(self) -> None:
        """The two must never be confused with each other.

        `Environment=GUSTALE_LIVE_DB_ALLOW=1` turns the sweeper's
        per-invocation opt-in into a STANDING scheduled one. It has to
        be there -- the sweep's whole job is to read the live
        `public.media` table, and without the opt-in the script refuses
        to run at all -- but a READ is not a DELETE, and the unit that
        carries the first must never carry the second.

        Both halves are asserted here so a future edit that "tidies up"
        the environment line cannot quietly take the read-only property
        with it, and so a unit that gains `--delete` fails a test that
        names the difference.
        """
        service = parse_unit(SERVICE)["Service"]
        self.assertEqual(
            service.get("Environment"),
            ["GUSTALE_LIVE_DB_ALLOW=1"],
            "the unit does not carry the live-database opt-in, so the sweep "
            "would refuse to run at all",
        )
        self.assertEqual(
            [line for line in directive_lines(SERVICE) if "--delete" in line],
            [],
            "the unit that permits a READ also passes --delete",
        )

        # The opt-in is documented as an owner decision, not as something
        # the unit decides for itself.
        text = SERVICE.read_text(encoding="utf-8")
        self.assertIn("OWNER DECISION", text)

    def test_the_units_carry_no_host_path_address_or_credential(self) -> None:
        """The repository is PUBLIC.

        Nothing committed may carry a host address, an internal
        filesystem path, an `.env` path or a credential. The installer
        therefore asks systemd where its unit directory is instead of
        writing one down, and this test is what stops a path creeping
        back into a unit file.
        """
        # The three path patterns are written with a character class so that
        # THIS FILE does not itself contain the literal path it forbids: a
        # mechanical hygiene grep over the diff must not report this test
        # as a leak. The pattern still matches the real path -- the class
        # is one character, so the regex means exactly what it says.
        forbidden = [
            (re.compile(r"/[h]ome/"), "a home directory path"),
            (re.compile(r"/[s]rv/"), "a service data path"),
            (re.compile(r"/[e]tc/"), "a system configuration path"),
            (re.compile(r"\b\d{1,3}(?:\.\d{1,3}){3}\b"), "an IP address"),
            (re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+"), "an email address"),
            (re.compile(r"(?i)postgres(?:ql)?://"), "a connection string"),
            (re.compile(r"(?i)\b(?:password|secret|token|api[_-]?key)\s*="), "a credential"),
        ]
        for path in (SERVICE, TIMER, INSTALLER):
            text = path.read_text(encoding="utf-8")
            for pattern, what in forbidden:
                match = pattern.search(text)
                self.assertIsNone(
                    match,
                    f"{path.name} carries {what}: {match.group(0) if match else ''!r}",
                )


class TimerFileTest(SweeperTimerTestCase):
    """The timer: it must actually fire, and it must be weekly."""

    def test_the_timer_carries_the_required_keys(self) -> None:
        """`OnActiveSec` seeds, `OnUnitInactiveSec` re-arms, `WantedBy` enables.

        `OnUnitActiveSec` alone never arms for a oneshot service, and
        `OnBootSec` alone provides no trigger on a host that booted days
        ago -- the two failure modes the sibling rebuild timer already
        hit. `WantedBy=timers.target` is what makes `systemctl enable`
        do anything at all.

        `Persistent=` is asserted PRESENT but is NOT what makes the
        timer fire: it has no effect on a monotonic timer (see the test
        below), and the installer deliberately does not require it.
        """
        timer = parse_unit(TIMER)["Timer"]
        install = parse_unit(TIMER)["Install"]

        for key in ("OnActiveSec", "OnUnitInactiveSec", "Persistent"):
            self.assertIn(key, timer, f"the timer has no {key}=")
            self.assertEqual(len(timer[key]), 1, f"{key} must be set once")

        self.assertEqual(install.get("WantedBy"), ["timers.target"])

        # The shape that silently never fires must not come back.
        self.assertNotIn(
            "OnUnitActiveSec",
            timer,
            "OnUnitActiveSec alone never arms for a oneshot service",
        )

    def test_the_timer_does_not_claim_a_catch_up_it_does_not_perform(self) -> None:
        """`Persistent=` does nothing for a monotonic timer, and the file says so.

        systemd.timer(5): `Persistent=` "only has an effect on timers
        configured with OnCalendar=". This timer has no `OnCalendar=`,
        so a run missed while the host was down is simply missed. The
        directive is carried for parity with the sibling and so that
        adding an `OnCalendar=` trigger later cannot silently lose the
        catch-up -- but the file must not claim a catch-up it does not
        perform, and the installer must not DEMAND a key that does
        nothing.
        """
        text = TIMER.read_text(encoding="utf-8")
        self.assertNotIn(
            "Persistent across reboots (catch up if missed)",
            text,
            "the timer claims a catch-up that Persistent= does not give a "
            "monotonic timer",
        )
        self.assertIn("only has an effect on timers", text)

        # And the installer must not refuse a monotonic timer for lacking it.
        stripped = "\n".join(
            line
            for line in self.timer_src.read_text(encoding="utf-8").splitlines()
            if not line.startswith("Persistent=")
        )
        self.write_units(timer=stripped)
        result = self.run_installer()
        self.assertEqual(
            result.returncode,
            0,
            f"the installer refused a monotonic timer for lacking a key that "
            f"does nothing for it:\n{result.stdout}\n{result.stderr}",
        )

    def test_the_timers_verification_evidence_is_attributed_to_the_sibling(self) -> None:
        """A comment must not claim a verification the repository does not record.

        The "Verified on systemd 255 ... with controlled test timers"
        lines are copied verbatim from the sibling rebuild timer, which
        records a run of ITS OWN intervals against a rebuild service.
        Nothing in this repository records a run of this timer's values
        (15min / 1w), so this file must say whose evidence it is rather
        than presenting it as its own.
        """
        text = TIMER.read_text(encoding="utf-8")
        self.assertIn("gustale-rebuild-web.timer", text)
        self.assertIn("SIBLING", text)

    def test_the_timer_is_weekly(self) -> None:
        """The re-arm is one week, and the seed is not the cadence.

        The seed answers "when does the FIRST report happen": an
        operator who has just installed a report-only job wants to read
        a report now, not in seven days. The CADENCE is the re-arm, and
        that is what must be a week. Asserted in SECONDS, so a spelling
        change that means the same thing still passes and one that means
        something else does not.
        """
        timer = parse_unit(TIMER)["Timer"]

        rearm = parse_duration(timer["OnUnitInactiveSec"][0])
        self.assertEqual(rearm, WEEK_SECONDS, "the re-arm is not one week")

        seed = parse_duration(timer["OnActiveSec"][0])
        self.assertGreater(seed, 0, "the seed must be a positive interval")
        self.assertLess(
            seed,
            rearm,
            "the first report must not be delayed past a full cadence",
        )


class InstallerStaticTest(SweeperTimerTestCase):
    """What the installer says it will do, read from the installer itself."""

    def setUp(self) -> None:
        super().setUp()
        self.installer_text = INSTALLER.read_text(encoding="utf-8")
        self.installer_code = [
            line
            for line in self.installer_text.splitlines()
            if line.strip() and not line.strip().startswith("#")
        ]

    def test_the_installer_installs_both_units_root_owned(self) -> None:
        """The units are installed `-o root -g root`, mode 0644.

        systemd reads and parses a unit as root and then executes what
        it says, so a unit a normal user can write is an escalation to
        root. `User=` does not protect the file: it is read BEFORE the
        privilege drop.
        """
        unit_installs = [
            line
            for line in self.installer_code
            if re.match(r"^\s*install\s", line) and "-m 0644" in line
        ]
        self.assertTrue(unit_installs, "no unit is installed mode 0644")
        for line in unit_installs:
            self.assertIn("-o root -g root", line, f"a unit is not installed root:root: {line!r}")
            self.assertNotIn(
                "SVC_USER",
                line,
                f"a unit is installed as the service account: {line!r}",
            )

        # BOTH units go through that path -- a timer installed and a
        # service left behind would be a unit systemd cannot load.
        self.assertIn('install_unit "$SERVICE_SRC" "$SERVICE_DST"', self.installer_code)
        self.assertIn('install_unit "$TIMER_SRC" "$TIMER_DST"', self.installer_code)

        # And the ownership is ASSERTED afterwards, not assumed: `install
        # -o root` is not proof on every filesystem that what landed is
        # owned by root, and the cost of being wrong here is total
        # compromise.
        self.assertIn("stat -c '%U:%G'", self.installer_text)
        self.assertIn('"root:root"', self.installer_text)
        self.assertIn('assert_root_owned "$SERVICE_DST" 644', self.installer_code)
        self.assertIn('assert_root_owned "$TIMER_DST" 644', self.installer_code)

    def test_the_installer_installs_the_sweeper_root_owned(self) -> None:
        """The sweeper script is installed root:root 0755, and ASSERTED.

        The service needs only READ and EXECUTE on the script, and
        `ProtectSystem=full` already makes the filesystem read-only for
        the unit -- so handing the service account WRITE on it buys the
        sweep nothing and hands anything that reaches that account the
        ability to change the very script a human later runs by hand
        with `--delete`.

        The DIRECTORY is asserted too: a directory the service account
        owns lets that account unlink and replace the script inside it,
        which would defeat root:root on the file.
        """
        sweeper_installs = [
            line
            for line in self.installer_code
            if re.match(r"^\s*install\s", line) and "-m 0755" in line
        ]
        self.assertTrue(sweeper_installs, "the sweeper is not installed mode 0755")
        for line in sweeper_installs:
            self.assertIn("-o root -g root", line, f"the sweeper is not root:root: {line!r}")
            self.assertNotIn(
                "SVC_USER",
                line,
                f"the sweeper is installed writable by the service account: {line!r}",
            )

        # The assertion covers the sweeper, with the mode it must have.
        self.assertIn('assert_root_owned "$SWEEP_DST" 755', self.installer_code)
        # And the ownership assertion is READ BACK, not assumed.
        self.assertIn("stat -c '%a'", self.installer_text)

        # The rehearsal says the same thing it would do.
        result = self.run_installer()
        self.assertEqual(result.returncode, 0, f"{result.stdout}\n{result.stderr}")
        combined = result.stdout + result.stderr
        self.assertIn("(mode 0755, root:root)", combined)
        self.assertIn("would assert root:root, mode 755", combined)

    def test_the_installer_never_passes_delete_on_its_own_command_line(self) -> None:
        """No command the installer RUNS may carry `--delete`.

        The flag legitimately appears in the installer three ways, and
        none of them executes it: as a CHECK (`grep -q -- '--delete'`,
        which is what makes the refusal of a deleting unit possible),
        inside a refusal message, and in the closing text that tells an
        operator to run the delete BY HAND. What it must never appear in
        is a command that installs, enables or starts something.
        """
        runnable = re.compile(r"^\s*(install|systemctl)\b")
        offenders = [
            line
            for line in self.installer_code
            if "--delete" in line and runnable.match(line)
        ]
        self.assertEqual(offenders, [], "an installer command carries --delete")

        # And the manual opt-in is documented, visibly, rather than
        # being something an operator has to know.
        self.assertRegex(
            self.installer_text,
            r"GUSTALE_LIVE_DB_ALLOW=1\s+\S+\s+--delete",
            "the installer never tells the operator how to delete by hand",
        )

    def test_the_installer_enables_the_timer_and_never_the_service(self) -> None:
        """`systemctl enable --now` names the TIMER.

        Enabling the SERVICE would run the sweep once at boot and never
        again; enabling the timer is what makes it weekly. Nothing may
        start the service with a flag, and the installer writes no
        drop-in -- a drop-in is a unit fragment systemd executes as
        root, and it is exactly where a `--delete` would be smuggled in.
        """
        enabled = [
            line
            for line in self.installer_code
            if "systemctl enable" in line
        ]
        self.assertTrue(enabled, "the installer never enables anything")
        # The name may be written literally or held in a variable; the
        # variable's VALUE is asserted too, so neither spelling can hide
        # a wrong target.
        self.assertIn(
            'TIMER_UNIT="gustale-sweep-orphan-media.timer"',
            self.installer_code,
            "the timer's unit name is not what the installer enables",
        )
        for line in enabled:
            self.assertTrue(
                "gustale-sweep-orphan-media.timer" in line or "$TIMER_UNIT" in line,
                f"the enable line names something else: {line!r}",
            )
            self.assertNotIn(".service", line)

        self.assertNotIn(".conf", self.installer_text, "the installer must not write a drop-in fragment")


class InstallerBehaviourTest(SweeperTimerTestCase):
    """What the installer DECIDES, exercised in rehearsal."""

    def test_the_installer_names_the_permissions_it_asserts(self) -> None:
        """A rehearsal must say what it would assert, not stay silent.

        The assertion is on the installer's OUTPUT, so it is behaviour
        rather than a string in the source: an installer that stopped
        checking ownership would stop announcing the check. The phrase
        is pinned exactly, because the summary also mentions `root:root`
        and `0644` -- an assertion loose enough to be satisfied by the
        summary would pass on an installer that checks nothing.
        """
        result = self.run_installer()
        self.assertEqual(result.returncode, 0, f"{result.stdout}\n{result.stderr}")

        combined = result.stdout + result.stderr
        self.assertIn("would assert root:root, mode 644", combined)
        self.assertIn("install -m 0644 -o root -g root", combined)
        # Nothing was written: a rehearsal that wrote would be a
        # rehearsal that is not one.
        self.assertEqual(list(self.unit_dir.iterdir()), [], "a rehearsal wrote a unit")

    def test_the_installer_reads_the_installed_ownership_back(self) -> None:
        """The ownership must be READ, not assumed.

        `install -o root` is not proof on every filesystem that what
        landed is owned by root, so the installer reads the installed
        file's owner and mode back and compares them. In rehearsal it
        cannot change anything, so it REPORTS what it read -- and this
        test compares that report against the real file, which is what
        stops an installer that hardcodes the answer.

        The report is matched for the file this test planted, because
        the installer now asserts three destinations and the first match
        in the output is not necessarily the one under test.
        """
        shutil.copyfile(self.service_src, self.unit_dir / SERVICE.name)
        installed = self.unit_dir / SERVICE.name
        status = installed.stat()
        expected_owner = "%s:%s" % (
            pwd.getpwuid(status.st_uid).pw_name,
            grp.getgrgid(status.st_gid).gr_name,
        )
        expected_mode = format(status.st_mode & 0o777, "o")

        result = self.run_installer()
        self.assertEqual(result.returncode, 0, f"{result.stdout}\n{result.stderr}")

        match = re.search(
            re.escape(str(installed)) + r" is owned by (\S+), mode (\S+)",
            result.stdout + result.stderr,
        )
        if match is None:
            self.fail("the installer never reported the ownership it read for the service unit")
        self.assertEqual(match.group(1), expected_owner)
        self.assertEqual(match.group(2), expected_mode)

    def test_the_installer_refuses_to_overwrite_a_unit_it_did_not_write(self) -> None:
        """The decision that makes a re-run safe.

        A unit that this installer did not write is somebody's
        deliberate file -- a hand-edited unit, another tool's unit, a
        root-owned file placed for a reason -- and silently replacing it
        is how a root-executed unit ends up being something nobody
        reviewed. The installer must refuse, name the file, say what it
        would have done, and leave the file alone.
        """
        foreign = "[Unit]\nDescription=somebody else's unit\n"
        (self.unit_dir / SERVICE.name).write_text(foreign, encoding="utf-8")

        result = self.run_installer()

        self.assertNotEqual(result.returncode, 0, "it overwrote a unit it did not write")
        self.assertIn("REFUSING to overwrite", result.stderr)
        self.assertIn("What I would have done", result.stderr)
        self.assertIn(SERVICE.name, result.stderr)
        self.assertEqual(
            (self.unit_dir / SERVICE.name).read_text(encoding="utf-8"),
            foreign,
            "the foreign unit was modified",
        )

    def test_the_installer_refuses_to_overwrite_a_sweeper_it_did_not_write(self) -> None:
        """The sweeper destination gets the SAME foreign-file check.

        The units had this check and the sweeper did not, so a file
        somebody placed at the sweeper's path was silently replaced --
        and that file is the script a human later runs by hand with
        `--delete`. The sweeper cannot carry the installer's marker (it
        would change its bytes, and the installer proves the deployed
        copy is the shipped one with `cmp`), so its provenance is read
        from its own identity: a file that is not a sweeper is somebody
        else's file.
        """
        foreign = "#!/bin/sh\n# somebody else's script\nexit 0\n"
        target = self.script_dir / SWEEPER_BASENAME
        target.write_text(foreign, encoding="utf-8")

        result = self.run_installer()

        self.assertNotEqual(result.returncode, 0, "it overwrote a sweeper it did not write")
        self.assertIn("REFUSING to overwrite", result.stderr)
        self.assertIn(SWEEPER_BASENAME, result.stderr)
        self.assertIn("What I would have done", result.stderr)
        self.assertEqual(
            target.read_text(encoding="utf-8"),
            foreign,
            "the foreign sweeper was modified",
        )

    def test_the_installer_replaces_its_own_older_sweeper(self) -> None:
        """An updated sweeper must actually reach the host.

        The counterpart of the refusal above: a destination that differs
        AND is recognisably a sweeper is ours, and is replaced. Without
        this the foreign-file check would freeze the deployed script at
        whatever version was installed first.
        """
        stale = "#!/usr/bin/env bash\n# an older sweeper\n" 'GUSTALE_LIVE_DB_ALLOW=1\n' 'echo "SWEEP_ORPHAN_MEDIA=report"\n'
        target = self.script_dir / SWEEPER_BASENAME
        target.write_text(stale, encoding="utf-8")

        result = self.run_installer()

        self.assertEqual(result.returncode, 0, f"{result.stdout}\n{result.stderr}")
        self.assertIn("an older copy this installer wrote", result.stdout + result.stderr)

    def test_the_installer_is_idempotent_when_the_units_are_already_installed(self) -> None:
        """A second run over an unchanged install ends in the SAME state.

        The installer does NOT skip the work: it re-installs the files,
        re-runs `daemon-reload` and re-enables the timer. Over an
        unchanged tree all three are no-ops, so the END STATE is
        identical -- which is what idempotent means here -- but the log
        has to say what actually ran. An installer that printed "nothing
        to do" and then ran a daemon-reload would leave an operator
        reading the journal with no idea what happened.

        Asserted as BEHAVIOUR, not as wording: two runs over the same
        tree make the same decisions, write nothing in rehearsal, and
        leave the installed files untouched.
        """
        shutil.copyfile(self.service_src, self.unit_dir / SERVICE.name)
        shutil.copyfile(self.timer_src, self.unit_dir / TIMER.name)
        shutil.copyfile(self.src / "scripts" / SWEEPER_BASENAME, self.script_dir / SWEEPER_BASENAME)

        first = self.run_installer()
        second = self.run_installer()

        for result in (first, second):
            self.assertEqual(result.returncode, 0, f"{result.stdout}\n{result.stderr}")

        # The same end state: the installed files are exactly what was
        # shipped, and nothing was written over them.
        self.assertEqual(
            (self.unit_dir / SERVICE.name).read_text(encoding="utf-8"),
            self.service_src.read_text(encoding="utf-8"),
        )
        self.assertEqual(
            (self.unit_dir / TIMER.name).read_text(encoding="utf-8"),
            self.timer_src.read_text(encoding="utf-8"),
        )
        self.assertEqual(
            (self.script_dir / SWEEPER_BASENAME).read_text(encoding="utf-8"),
            (self.src / "scripts" / SWEEPER_BASENAME).read_text(encoding="utf-8"),
        )
        # Two runs over the same tree make the SAME decisions.
        self.assertEqual(first.stdout, second.stdout)

        combined = second.stdout + second.stderr
        self.assertIn("already installed and byte-identical", combined)
        self.assertIn("nothing to rewrite", combined)
        self.assertNotIn("will install", combined)
        self.assertNotIn("will replace", combined)
        # ... and the report tells the truth about what it did anyway.
        self.assertIn("would run: systemctl daemon-reload", combined)
        self.assertIn("would run: systemctl enable --now", combined)
        self.assertNotIn("nothing to do at all", combined)

    def test_the_installer_replaces_its_own_older_copy(self) -> None:
        """An updated unit must actually reach the host.

        If every differing file were refused, no unit could ever be
        updated -- so a destination that differs AND carries this
        installer's marker is ours, and is replaced.
        """
        stale = self.service_src.read_text(encoding="utf-8") + "# an older copy\n"
        (self.unit_dir / SERVICE.name).write_text(stale, encoding="utf-8")

        result = self.run_installer()

        self.assertEqual(result.returncode, 0, f"{result.stdout}\n{result.stderr}")
        self.assertIn("an older copy this installer wrote", result.stdout + result.stderr)

    def test_the_installer_refuses_a_unit_that_passes_delete(self) -> None:
        """A unit whose ExecStart deletes is refused, not installed.

        This is the property the whole file exists for: the scheduled
        sweep deletes nothing, and the installer is the last gate before
        a root-owned, systemd-executed unit says otherwise.
        """
        tampered = re.sub(
            r"^(ExecStart=.*)$",
            r"\1 --delete",
            self.service_src.read_text(encoding="utf-8"),
            count=1,
            flags=re.MULTILINE,
        )
        self.assertTrue(
            any(
                "--delete" in line and not line.strip().startswith("#")
                for line in tampered.splitlines()
            ),
            "the tampering did not put --delete into a directive",
        )
        self.write_units(service=tampered)

        result = self.run_installer()

        self.assertNotEqual(result.returncode, 0, "it installed a unit that deletes")
        self.assertIn("--delete", result.stderr)
        self.assertEqual(list(self.unit_dir.iterdir()), [], "it wrote a deleting unit")

    def test_the_installer_refuses_a_unit_without_the_provenance_marker(self) -> None:
        """Installing a markerless unit would brick the next run.

        The first install would write a unit the second run refuses to
        overwrite, so the installer refuses the source instead of
        creating that trap.
        """
        stripped = "\n".join(
            line
            for line in self.service_src.read_text(encoding="utf-8").splitlines()
            if MARKER not in line
        )
        self.write_units(service=stripped)

        result = self.run_installer()

        self.assertNotEqual(result.returncode, 0, "it accepted a unit with no marker")
        self.assertIn("marker", result.stderr)

    def test_the_installer_refuses_a_unit_that_does_not_run_as_the_service_account(
        self,
    ) -> None:
        """The service must run as the ordinary account the unit names.

        Two shapes are refused here, and BOTH are refused by the FIRST
        check -- `grep -qxF "User=$SVC_USER"` -- because the expected
        account is `gustale`: `User=root`, and any OTHER account. A unit
        that runs the sweep as an account nobody chose is a unit whose
        permissions nobody has reasoned about, and the installer is the
        last gate before it becomes root-owned and systemd-executed.

        The SECOND check (`grep -qxF 'User=root'`) is unreachable from
        here: with the default expected account the first check already
        refuses `User=root` before it ever runs. The test that covers it
        is `test_the_installer_refuses_a_root_unit_when_root_is_the_expected_account`
        below, which reaches it through the override it depends on.
        """
        original = self.service_src.read_text(encoding="utf-8")
        for replacement, why in ((("root"), "root"), ("somebody-else", "another account")):
            self.write_units(
                service=re.sub(
                    r"^User=.*$",
                    f"User={replacement}",
                    original,
                    count=1,
                    flags=re.MULTILINE,
                )
            )
            result = self.run_installer()
            self.assertNotEqual(
                result.returncode,
                0,
                f"it accepted a unit that runs as {why}",
            )
            self.assertIn("User=", result.stderr)
            self.assertEqual(list(self.unit_dir.iterdir()), [], "it wrote the unit anyway")

    def test_the_installer_refuses_a_root_unit_when_root_is_the_expected_account(
        self,
    ) -> None:
        """The `User=root` guard, reached through the override it depends on.

        With the default expected account the `User=$SVC_USER` check
        refuses a root unit first, so the dedicated root guard can only
        fire when the OPERATOR asks for root -- which is exactly the
        host where "the unit declares the account I asked for" must not
        be enough to let a root-run sweep through.

        Asserting it here, rather than deleting the guard, is the choice
        this test makes: the guard is reachable, and this is the only
        path to it.
        """
        original = self.service_src.read_text(encoding="utf-8")
        self.write_units(
            service=re.sub(
                r"^User=.*$",
                "User=root",
                original,
                count=1,
                flags=re.MULTILINE,
            )
        )

        result = self.run_installer(GUSTALE_SWEEP_USER="root")

        self.assertNotEqual(
            result.returncode,
            0,
            "it accepted a unit that runs the sweep as root",
        )
        self.assertIn("runs the sweep as root", result.stderr)
        self.assertEqual(list(self.unit_dir.iterdir()), [], "it wrote the unit anyway")

    def test_the_installer_checks_the_service_account_exists_and_reaches_docker(
        self,
    ) -> None:
        """A unit naming an account that does not exist fails at start.

        So does one whose account cannot reach the Docker socket -- at
        the first `docker exec`, with the sweep half-way through.
        Neither should be a mysterious production incident, so the
        installer checks both rather than assuming them.

        In rehearsal the check REPORTS instead of refusing, for the same
        reason the ownership assertion does: a rehearsal runs on a
        machine that is not the host. What is asserted here is that the
        check RUNS and names the account -- an installer that dropped it
        would drop the line below and turn this red.
        """
        result = self.run_installer()
        self.assertEqual(result.returncode, 0, f"{result.stdout}\n{result.stderr}")

        combined = result.stdout + result.stderr
        # Either outcome is a PASSING rehearsal -- the account exists, or
        # the rehearsal reports that a real install would refuse. What
        # must not happen is silence: an installer that dropped the check
        # would drop this line and turn the test red.
        self.assertRegex(combined, rf"service account.*{re.escape(SVC_USER)}")

        # The check is a real one: it asks the account database and the
        # group list, not a hardcoded answer.
        installer_text = INSTALLER.read_text(encoding="utf-8")
        self.assertIn('getent passwd "$SVC_USER"', installer_text)
        self.assertIn("id -nG", installer_text)
        self.assertIn("docker", installer_text)

    def test_the_installer_refuses_a_timer_that_is_not_weekly(self) -> None:
        """A daily or hourly sweep is a decision nobody made.

        The cadence is a property of the artefact, so the installer
        refuses to install a timer whose re-arm is not one week rather
        than quietly changing the schedule on the host.
        """
        daily = re.sub(
            r"^OnUnitInactiveSec=.*$",
            "OnUnitInactiveSec=1d",
            self.timer_src.read_text(encoding="utf-8"),
            count=1,
            flags=re.MULTILINE,
        )
        self.write_units(timer=daily)

        result = self.run_installer()

        self.assertNotEqual(result.returncode, 0, "it accepted a timer that is not weekly")
        self.assertIn("weekly", result.stderr)


class CommentAccuracyTest(SweeperTimerTestCase):
    """A comment must not claim something that is not true.

    The house rule is that a comment states WHY a decision is what it
    is, with the reasoning and the evidence -- which only works if the
    reasoning is accurate. Four claims in these artefacts were wrong,
    and each is pinned here so a future edit cannot quietly reintroduce
    one:

      * `User=` is NOT a privilege boundary. The account is in the
        docker group, which is root-equivalent, because `docker exec`
        reaches the container holding the database superuser and the
        MinIO root credentials. The hardening directives restrict the
        filesystem, not the socket.
      * "the safe default has to live IN THIS FILE, because a flag is
        one `systemctl edit` away" does not distinguish the file from a
        drop-in: a drop-in overrides `ExecStart=` just as easily. What
        the file is, is the reviewed DEFAULT; what prevents a scheduled
        delete is that default PLUS the installer's refusal.
      * a manual `systemctl start` during a run is NOT refused: a start
        on an activating unit JOINS the existing job.
      * `NextElapseUSecMonotonic` is a timestamp on the monotonic clock
        -- time since BOOT -- and not a delay, so it is never printed as
        "next elapse in <value>".
    """

    def test_the_service_does_not_call_user_the_privilege_boundary(self) -> None:
        text = SERVICE.read_text(encoding="utf-8")
        self.assertNotIn(
            "is the privilege boundary",
            text,
            "the service claims a boundary that the docker group does not give",
        )
        self.assertIn("root-equivalent", text)

    def test_the_service_does_not_argue_the_file_beats_a_drop_in(self) -> None:
        text = SERVICE.read_text(encoding="utf-8")
        self.assertNotIn(
            "one `systemctl edit` away from being present",
            text,
            "a drop-in overrides ExecStart= just as easily, so this argument "
            "does not distinguish the two",
        )
        self.assertIn("drop-in can override", text)

    def test_the_service_does_not_claim_a_start_during_a_run_is_refused(self) -> None:
        text = SERVICE.read_text(encoding="utf-8")
        self.assertNotIn(
            "is refused rather than doubling the work",
            text,
            "a start on an activating unit JOINS the job; it is not refused",
        )
        self.assertIn("JOINS the existing job", text)

    def test_the_installer_does_not_report_a_monotonic_timestamp_as_a_delay(self) -> None:
        text = INSTALLER.read_text(encoding="utf-8")
        self.assertNotIn(
            "next elapse in",
            text,
            "NextElapseUSecMonotonic is a timestamp since boot, not a delay",
        )
        self.assertIn("NextElapseUSecMonotonic=", text)
        # And a re-run mid-sweep reads infinity, which the message says.
        self.assertIn("If a sweep is running RIGHT NOW", text)


if __name__ == "__main__":
    unittest.main(verbosity=2)
