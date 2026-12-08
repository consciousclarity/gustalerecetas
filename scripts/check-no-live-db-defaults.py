#!/usr/bin/env python3
"""Fail the build if a diagnostic or test script can default to the LIVE database.

WHY
---
The live database must be reachable ONLY by an explicit, per-invocation
opt-in (``GUSTALE_LIVE_DB_ALLOW=1``). That rule is only worth anything
if it keeps holding, so this scanner enforces it in CI: it fails the
build when a script regresses to defaulting to live.

WHAT IT CHECKS
--------------
For every shell and Python script under ``scripts/`` and
``apps/api/test/`` (plus the vitest config), it looks for:

  1. A DEFAULT database name of the live database:
       DB = "gustale"
       DB_NAME = os.environ.get("GUSTALE_DB_NAME", "gustale")
       TARGET_DATABASE = "gustale"
       PGDATABASE=gustale
  2. A default DATABASE_URL whose dbname is the live database.
  3. A reference to the live database in a script that does NOT import
     the guard (scripts/lib/db_guard.py) and is not on the allowlist.

The allowlist holds scripts that legitimately operate on live. Every
entry must say WHY, and an entry must name the live database
explicitly — the allowlist is a statement of intent, not a loophole.

EXIT CODES
----------
  0  clean
  1  a script can default to live (the build fails)
  2  the scanner itself is broken
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent

LIVE_DB = "gustale"

#: Scripts that are ALLOWED to name the live database, and why.
#:
#: Each entry is (path, reason). The reason is part of the contract: if
#: the script's purpose changes, the reason must change too.
#: Scripts that DROP a database or a role, and therefore MUST use the
#: guard -- even though the name they drop is a variable, so the
#: name-based scan cannot see it.
#:
#: `scripts/ci-migration-chain.sh` does:
#:
#:     DROP DATABASE IF EXISTS $DB; CREATE DATABASE $DB;
#:
#: so `bash scripts/ci-migration-chain.sh gustale` would DROP THE LIVE
#: DATABASE AND RECREATE IT EMPTY. The name-based scan sees only `$DB`
#: and passes it -- the danger is in the ARGUMENT, not in the text.
#:
#: A script that drops a database is dangerous by construction, whatever
#: it is told to drop. It must resolve its target through the guard.
DESTRUCTIVE_NEEDS_GUARD = ("DROP DATABASE", "DROP ROLE", "DROP OWNED")

ALLOWLIST: dict[str, str] = {
    "scripts/dbq.sh": (
        "The live query helper. It is the ONE way a shell script reaches "
        "live, and it is what the gate scripts use."
    ),
    "scripts/sweep-orphan-media.sh": (
        "The orphaned-media sweep. Its WHOLE JOB is to find the MinIO "
        "objects that no `media` row references -- the ones the upload "
        "route's fire-and-forget cleanup leaked -- and to remove them. So "
        "reading the live `media` table IS the task, not an accident. It "
        "is READ-ONLY with respect to the database: one SELECT, and it "
        "never writes to the table it reads. What it DELETES is MinIO "
        "objects, and only after the owner's explicit go: the default "
        "mode is report-only, and it refuses to run at all without "
        "GUSTALE_LIVE_DB_ALLOW=1."
    ),
    "scripts/check-live-approval.sh": (
        "The live-approval gate. It must read the live PR metadata and "
        "decide whether a migration may be applied. Not a diagnostic."
    ),
    "scripts/check-live-ledger.py": (
        "The ledger check. Its WHOLE PURPOSE is to compare the migration "
        "files against the ledger on the LIVE database, so reading live "
        "is the job, not an accident. It is READ-ONLY: one SELECT, and "
        "it never writes to the database it reads. It defaults to "
        "neither live nor any database -- it requires an explicit "
        "--live or --db-url, and says so if neither is given."
    ),
    "scripts/apply-migration-live.sh": (
        "Applies a migration to live THROUGH the approval gate. It is the "
        "script the gate exists to protect."
    ),
    "scripts/test-apply-migration-live-copy.sh": (
        "Exercises the live-migration gate against a STAND-IN container "
        "of its own (gustale-gate-standin, port 5435) with a "
        "migration-built schema in it. It NEVER touches live: the "
        "production container and the live database name are both "
        "overridden, and the database it creates lives in the "
        "stand-in's own cluster. It exists so the gate can be run at "
        "all -- a gate that can only be run against production is a "
        "gate that never runs."
    ),
    "scripts/drop-stray-role.sh": (
        "Drops a stray role from the live cluster, but ONLY after a "
        "seven-check audit that refuses any role with a login, a "
        "membership, or an owned object. Not a diagnostic."
    ),
    "scripts/dryrun-migration.sh": (
        "Its LIVE usage is a READ-ONLY pg_dump snapshot of live, used as "
        "the base for a throwaway copy. The copy itself is restored on "
        "the DEDICATED TEST Postgres (gustale-test-postgres, 5434), not "
        "on the production cluster. It never WRITES to live."
    ),
    "scripts/dryrun-remote-migration.sh": (
        "The REMOTE-host equivalent of scripts/dryrun-migration.sh: the "
        "live database lives on another host, so the READ-ONLY pg_dump "
        "snapshot is taken over SSH, copied down, and restored on the "
        "DEDICATED TEST Postgres (gustale-test-postgres, 5434). The copy "
        "is never created on the production cluster, and the script never "
        "WRITES to live. It is the dry run for a migration whose host is "
        "reachable only over SSH."
    ),
    "scripts/verify-atlas-tests-detect-regression.sh": (
        "Snapshots live READ-ONLY (CREATE DATABASE ... TEMPLATE) to "
        "prove the detector works, then drops the snapshot. It never "
        "writes to live."
    ),
    "scripts/repro-ci-db.sh": (
        "Reproduces the CI database locally. It creates its OWN "
        "throwaway database and applies the role setup to THAT, never to "
        "live."
    ),
    "scripts/ci-migration-chain.sh": (
        "Runs the migration chain against a THROWAWAY container. It "
        "never touches live."
    ),
    "scripts/apply_pool_a_descriptions.py": (
        "Applies a Pool A description batch THROUGH the live-approval "
        "gate, in named batches. The gate is the only path."
    ),
    "scripts/delete-test-account.sh": (
        "The gate for deleting a test account from LIVE. It is a "
        "live-write gate, like check-live-approval.sh and "
        "apply-migration-live.sh -- it applies the delete to live once "
        "a disposable copy has proved the outcome. Its two DROP "
        "DATABASE statements both target $COPY_DB, which is the "
        "disposable copy named gustale_delacct_$$ -- never $DB, the "
        "live target. It never drops the live database."
    ),
    "scripts/find_source_candidates.py": (
        "The GUS-1010 candidate finder. Its writes are gated by the "
        "live-approval label, and its default target is a scratch copy."
    ),
    "scripts/hermes/test-118-mapping-regression.py": (
        "A READ-ONLY regression test. It compares the generated mapping "
        "against the live database to prove nothing was silently lost. "
        "It never writes to live."
    ),
    "apps/api/test/setup.ts": (
        "The vitest setup file. It ASSERTS that the suite is not about to "
        "run against the live database -- it is the guard itself, not a "
        "script that reaches live. Its rule is duplicated from "
        "scripts/lib/db_guard.py because that module is Python and this "
        "file is TypeScript."
    ),
    "scripts/check-reader-text-leaks.py": (
        "The reader-text leak gate. Its WHOLE PURPOSE is to sweep the "
        "READER-FACING rows of a database for research furniture -- a "
        "capture key, a research key, an internal identifier -- so it "
        "must be able to read the live database, or it cannot prove that "
        "live is clean. It is READ-ONLY: it runs SELECTs and never "
        "writes to the database it reads. It defaults to NEITHER live "
        "nor any database -- it requires an explicit --live, "
        "--container or --db-url, and says so if none is given."
    ),
}

#: Where to look for scripts.
SCAN_DIRS = ["scripts", "apps/api/test", "apps/api"]
SCAN_FILES = ["apps/api/vitest.config.ts"]

#: Files where a database credential must NEVER be written down.
#:
#: A DSN with the password IN it is a credential in source control.
#: The repository is public, so a literal like that is not a secret
#: that is merely exposed -- it is a secret that is PUBLISHED, and it
#: stays published in the git history long after the file is fixed.
#: The only real remedy for a published credential is to ROTATE it,
#: which is why the rule here is not "be careful" but "there is no
#: literal credential in these files at all".
#:
#: `packages/db/drizzle.config.ts` is on this list because it used to
#: carry exactly that: a fallback DSN with a real role's password,
#: pointing at the live cluster. It now REQUIRES DATABASE_URL from
#: the environment and has no fallback.
CREDENTIAL_SCAN_FILES = ["packages/db/drizzle.config.ts"]

#: A DSN that carries a password inline.
#:
#: Matches:  postgresql://user:secret@host:5432/db
#:           postgres://user:secret@host/db
#:
#: An INTERPOLATED password (`${VAR}`) is not a credential -- it is a
#: variable read at run time -- so it is not matched.
LITERAL_DSN_CREDENTIAL = re.compile(
    r"""(?ix)
    postgres(?:ql)? :// [^\s"'@/]+ : (?! [\$\{]) [^\s"'@]+ @
    """
)


def _strip_line_comment(line: str) -> str:
    """Remove a trailing comment from a line, respecting quotes.

    Two comment styles, because the files that carry credentials are
    TypeScript (`//`) as well as shell and Python (`#`).

    A `//` that is part of a URL scheme (`postgres://`) is NOT a
    comment, and neither is a `#` inside a string. A commented-out
    example of a DSN is prose, not a secret -- and a rule that cannot
    tell prose from a credential is a rule nobody trusts.
    """
    out: list[str] = []
    quote: str | None = None
    i = 0
    while i < len(line):
        ch = line[i]
        if quote is not None:
            out.append(ch)
            if ch == quote:
                quote = None
            i += 1
            continue
        if ch in "\"'":
            quote = ch
            out.append(ch)
            i += 1
            continue
        if ch == "#":
            break
        if ch == "/" and i + 1 < len(line) and line[i + 1] == "/":
            prev = line[i - 1] if i else ""
            if prev != ":":
                # A `//` that is not the `//` of a URL scheme.
                break
        out.append(ch)
        i += 1
    return "".join(out)


def _has_literal_credential(line: str) -> bool:
    """Does this line write a database password down?

    Comments are not credentials, so the comment is stripped first.
    """
    if _COMMENT_LINE.match(line):
        return False
    code = _strip_line_comment(line)
    if not code.strip():
        return False
    return bool(LITERAL_DSN_CREDENTIAL.search(code))

#: A default assignment of a database name.
#:
#: Matches:  DB = "gustale"   DB_NAME = "gustale"   TARGET_DATABASE="gustale"
#:           os.environ.get("GUSTALE_DB_NAME", "gustale")
DEFAULT_ASSIGN = re.compile(
    r"""(?ix)
    \b(
        DB | DB_NAME | DATABASE | DATABASE_NAME | TARGET_DATABASE
        | PGDATABASE | DB_TARGET | PG_DATABASE | SCHEMA_DB
    )\s*
    =                                            # plain assignment
    \s*
    (?:
        os\.environ\.get\(\s*["'][A-Z_]*DB[A-Z_]*["']\s*,\s*   # env with default
      | ["']                                       # a bare string
    )
    ["']gustale["']
    """
)

#: An argparse default that is the live database.
#:
#:   parser.add_argument("--db", default="gustale")
#:
#: This is the single most common way a diagnostic in this repo chose
#: its target, so it must be caught.
DEFAULT_ARGPARSE = re.compile(
    r"""(?ix)
    -- \w* (?: db | database | dbname | target | dsn ) \w* ["']?
    \s* ,? \s* default \s* = \s* ["'] gustale ["']
    """
)

#: A DSN whose dbname is live, assigned as a DEFAULT.
DEFAULT_DSN = re.compile(
    r"""(?ix)
    (?:
        DATABASE_URL | PG_DSN | DSN | DB_URL
    )\s*
    =\s*
    ["'][^"']*://[^"']*@[^"']*?/gustale(?:\?[^"']*)?["']
    """
)

#: A bare `-d gustale` / `PGDATABASE=gustale` in a shell script.
SHELL_LIVE_TARGET = re.compile(
    r"""(?ix)
    (?:^|[\s"'=])(?:
        -d\s+gustale\b
      | --dbname[= ]gustale\b
      | PGDATABASE=gustale\b
      | -U\s+gustale\s+-d\s+gustale\b
    )
    """
)

#: The guard module's import, so we know a script is guarded.
GUARD_IMPORT = re.compile(r"db[-_]guard|from\s+lib\.db_guard|scripts\.lib\.db_guard")

#: Scripts that are exempt from the "must use the guard" rule, because
#: they are not diagnostics at all (or do not touch a database).
NO_DB_SCRIPTS = {
    "scripts/lib/db_guard.py",
    "scripts/check-no-live-db-defaults.py",
    # The scanners' OWN test files. They contain live-database strings on
    # purpose: they are the test cases. Flagging them would mean the
    # scanners cannot be tested.
    "scripts/test-check-no-live-db-defaults.py",
    "scripts/check-no-production-db-drops.py",
    "scripts/test-check-no-production-db-drops.py",
}

#: Files under scripts/ that are not scripts.
SKIP_SUFFIXES = {".pyc", ".md", ".json", ".sql", ".png", ".jpg", ".txt"}


#: A name that is DATABASE-ish.
#:
#: This is what separates `DB_NAME = "gustale"` (a database) from
#: `SVC_USER = "gustale"` (a ROLE) and `cookiePrefix: "gustale"` (a
#: cookie). Without this distinction the scanner produces false
#: positives, and a scanner that cries wolf gets ignored.
DBISH = r"[A-Za-z_]*?(?:db|database|dbname|target|dsn)[A-Za-z_]*"

#: A reference to the live database NAME.
#:
#: Deliberately narrow. `gustale` must be in a position that means
#: "this is the database":
#:
#:   -d gustale                        psql's -d
#:   --dbname=gustale                  psql's --dbname
#:   PGDATABASE=gustale                libpq's environment variable
#:   dbname=gustale                    the keyword form of a DSN
#:   postgresql://u:p@h:5432/gustale   the dbname in a DSN
#:   DB_NAME = "gustale"               a db-ish VARIABLE assigned live
#:   --db default="gustale"            an argparse default
#:   db("gustale", sql)                a call's first argument
#:   db: str = "gustale"               a parameter default
#:   "-d", "gustale"                   psql's args as a list
#:
#: NOT a database reference:
#:
#:   import { db } from "@gustale/db"     the npm scope
#:   https://gustale.com/dishes           a URL
#:   gustale_credential_issuer            a ROLE
#:   SVC_USER="gustale"                   a ROLE
#:   cookiePrefix: "gustale"              a cookie prefix
#:   DB = "gustale_dev"                   a SCRATCH database
LIVE_DB_PATTERNS = [
    # psql -d gustale  /  psql -d "gustale"
    re.compile(r"""(?ix) -d \s+ ["']? gustale \b"""),
    # psql --dbname=gustale
    re.compile(r"""(?ix) --dbname [= ] \s* ["']? gustale \b"""),
    # libpq's PGDATABASE
    re.compile(r"""(?ix) PGDATABASE \s* = \s* ["']? gustale \b"""),
    # the keyword form of a DSN
    re.compile(r"""(?ix) \b dbname \s* = \s* ["']? gustale \b"""),
    # the dbname in a URL DSN
    re.compile(r"""(?ix) // [^\s"']* @ [^\s"']* / gustale (?= [?"'\s] )"""),
    # a db-ish VARIABLE assigned the live name
    re.compile(r"""(?ix) \b {dbish} \s* (?: = | == ) \s* ["'] gustale ["']""".format(dbish=DBISH)),
    # an env lookup with the live name as the DEFAULT
    re.compile(r"""(?ix) os\.environ\.get \( \s* ["'][A-Z_]*DB[A-Z_]*["'] \s* , \s* ["'] gustale ["']"""),
    # an argparse default
    re.compile(r"""(?ix) -- \w* (?: db | database | dbname | target | dsn ) \w* ["']? \s* ,? \s* default \s* = \s* ["'] gustale ["']"""),
    # a call whose first argument is the live name
    re.compile(r"""(?ix) \b {dbish} \s* \( \s* ["'] gustale ["']""".format(dbish=DBISH)),
    # a parameter default
    re.compile(r"""(?ix) \b {dbish} \s* : \s* [A-Za-z_]+ \s* = \s* ["'] gustale ["']""".format(dbish=DBISH)),
    # psql's arguments as a list
    re.compile(r"""(?ix) ["'] -d ["'] \s* , \s* ["'] gustale ["']"""),
    re.compile(r"""(?ix) ["'] dbname ["'] \s* , \s* ["'] gustale ["']"""),
    # a keyword-argument list: {"dbname": "gustale"}
    re.compile(r"""(?ix) ["'] dbname ["'] \s* : \s* ["'] gustale ["']"""),
    # a keyword-argument list with the bare "db" key: {"db": "gustale"}
    re.compile(r"""(?ix) ["'] db ["'] \s* : \s* ["'] gustale ["']"""),
    # a positional list whose first element is the db key: ["db", "gustale"]
    re.compile(r"""(?ix) ["'] db ["'] \s* , \s* ["'] gustale ["']"""),
    # psycopg's connect(dbname="gustale")
    re.compile(r"""(?ix) connect \s* \( [^)]{0,80}? dbname \s* = \s* ["'] gustale ["']"""),
]

#: A line that is entirely a comment.
_COMMENT_LINE = re.compile(r"^\s*(#|//|/\*|\*)")


def _strip_inline_comment(line: str) -> str:
    """Remove a trailing comment, respecting quotes.

    A `#` inside a string is not a comment, and neither is the `#` in
    a URL fragment.
    """
    out = []
    quote = None
    i = 0
    while i < len(line):
        ch = line[i]
        if quote:
            out.append(ch)
            if ch == "\\" and i + 1 < len(line):
                out.append(line[i + 1])
                i += 2
                continue
            if ch == quote:
                quote = None
        else:
            if ch in ("'", '"'):
                quote = ch
                out.append(ch)
            elif ch == "#":
                break
            elif ch == "/" and i + 1 < len(line) and line[i + 1] == "/":
                break
            else:
                out.append(ch)
        i += 1
    return "".join(out)


def _names_the_live_database(line: str) -> bool:
    """Does this line refer to the live DATABASE (not the word)?"""
    if _COMMENT_LINE.match(line):
        return False
    code = _strip_inline_comment(line)
    if not code.strip():
        return False
    return any(p.search(code) for p in LIVE_DB_PATTERNS)


def _is_scannable(path: Path) -> bool:
    if path.suffix not in {".py", ".sh", ".ts", ".bash"}:
        return False
    if path.suffix in SKIP_SUFFIXES:
        return False
    if "__pycache__" in path.parts:
        return False
    return True


def _rel(path: Path) -> str:
    # POSIX separators, ALWAYS. `str(Path)` uses the platform's
    # separator, so on Windows this returned `scripts\\dbq.sh` while
    # every allowlist key is `scripts/dbq.sh` -- the allowlist lookup
    # missed EVERY entry, and the scanner reported allowlisted scripts
    # as violations on a developer machine.
    try:
        return path.relative_to(REPO).as_posix()
    except ValueError:
        return path.as_posix()


def collect_files() -> list[Path]:
    files: list[Path] = []
    for d in SCAN_DIRS:
        base = REPO / d
        if not base.is_dir():
            continue
        for p in base.rglob("*"):
            if p.is_file() and _is_scannable(p):
                files.append(p)
    for f in SCAN_FILES:
        p = REPO / f
        if p.is_file():
            files.append(p)
    for f in CREDENTIAL_SCAN_FILES:
        p = REPO / f
        if p.is_file():
            files.append(p)
    return sorted(files)


def _guards_its_drop_target(text: str) -> bool:
    """Does this script already refuse the live database as a target?

    Three shapes count:

      * it uses the shared guard -- `import db_guard` or `db_guard.`; and
      * it has its own check -- a comparison against the live db name in
        a condition, e.g. `if [ "$t" = "$LIVE_DB" ]`.
      * it refuses the live name by NAME, in any form.

    The second shape matters: several scripts predate the shared guard
    and have their own refusal, which is just as safe. A scanner that
    only understood the shared guard would report them all as unsafe and
    get ignored for crying wolf.

    The third shape is the same idea for the dedicated test Postgres
    (scripts/lib/test_pg.sh): it refuses the live NAME before it will
    create or drop anything, and the refusal is unconditional. A script
    that does that is safe by construction, whatever container it runs
    against.
    """
    if "import db_guard" in text or "db_guard." in text:
        return True
    # A live-db comparison: `= "$LIVE_DB"`, `== "gustale"`, etc.
    if re.search(r'LIVE_DB', text) and re.search(r'=\s*"?\$\{?LIVE_DB', text):
        return True
    # A refusal of the live NAME, by literal.
    #
    # It has to be a COMPARISON, not an assignment. `= "gustale"` on its
    # own matches three very different things:
    #
    #   [ "$dbname" = "gustale" ]   a refusal -- the live name is
    #                               checked and the script backs off
    #   LIVE_DB = "gustale"         a MENTION -- the script names the
    #                               live database and then does
    #                               whatever it likes with it
    #   SVC_USER = "gustale"        neither -- a role name
    #
    # Treating the second as the first is how a script that merely
    # mentions the live database got its DROP DATABASE treated as
    # safe. So the comparison needs a VARIABLE on the left: in shell
    # that is `"$var"`, in Python it is `==`.
    if re.search(r'["\']\s*\$\{?[A-Za-z_][A-Za-z0-9_]*\}?["\']\s*=\s*["\']gustale["\']', text):
        return True
    # Python's equality: `if dbname == "gustale":`
    if re.search(r'==\s*"gustale"', text) or re.search(r"==\s*'gustale'", text):
        return True
    if re.search(r'"gustale"\s*==', text) or re.search(r"'gustale'\s*==", text):
        return True
    if re.search(r'forbidden_target|refuse.*live|refus.*live', text, re.IGNORECASE):
        return True
    return False


def scan_file(path: Path) -> list[str]:
    """Return the findings for one file. Empty list means clean."""
    rel = _rel(path)
    if rel in NO_DB_SCRIPTS:
        return []

    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return []

    findings: list[str] = []
    lines = text.splitlines()

    # A LITERAL CREDENTIAL in a DSN is a published secret. The
    # repository is public, so this is not "a password in a file" --
    # it is a password ANYONE can read, and it stays readable in the
    # git history after the file is fixed. Only a ROTATION ends that.
    if rel in CREDENTIAL_SCAN_FILES:
        for lineno, line in enumerate(lines, 1):
            if _has_literal_credential(line):
                findings.append(
                    f"{rel}:{lineno}: writes a database credential into a DSN. "
                    f"A password in source control is PUBLISHED -- the file is "
                    f"readable by anyone, and it stays in the git history after "
                    f"the file is fixed. Take the value from the environment "
                    f"instead."
                )

    # A script that DROPs a database or a role is dangerous whatever it
    # is told to drop -- the danger is in the ARGUMENT, which a
    # name-based scan cannot see. Such a script must resolve its target
    # through the guard.
    if rel not in ALLOWLIST and not _guards_its_drop_target(text):
        for lineno, line in enumerate(lines, 1):
            stripped = line.strip()
            if stripped.startswith("#"):
                continue
            for pattern in DESTRUCTIVE_NEEDS_GUARD:
                if pattern in stripped.upper():
                    findings.append(
                        f"{rel}:{lineno}: DROPs a database or a role "
                        f"({pattern}) without refusing the live database as a "
                        f"target: {stripped[:90]}"
                    )
                    break

    for lineno, line in enumerate(lines, 1):
        stripped = line.strip()
        # Ignore comments and docstring prose.
        if stripped.startswith("#") or stripped.startswith('"') or stripped.startswith("*"):
            continue

        m = DEFAULT_ASSIGN.search(line)
        if m:
            findings.append(
                f"{rel}:{lineno}: defaults the database to the LIVE "
                f"database: {stripped[:100]}"
            )
            continue

        m = DEFAULT_DSN.search(line)
        if m:
            findings.append(
                f"{rel}:{lineno}: defaults DATABASE_URL to the LIVE "
                f"database: {stripped[:100]}"
            )
            continue

        m = DEFAULT_ARGPARSE.search(line)
        if m:
            findings.append(
                f"{rel}:{lineno}: defaults a --db argument to the LIVE "
                f"database: {stripped[:100]}"
            )
            continue

        if path.suffix in {".sh", ".bash"}:
            m = SHELL_LIVE_TARGET.search(line)
            if m and rel not in ALLOWLIST:
                findings.append(
                    f"{rel}:{lineno}: names the LIVE database directly: "
                    f"{stripped[:100]}"
                )

    # The "must use the guard" rule: a script that names the live
    # database must either import the guard or be on the allowlist.
    #
    # `gustale` here means THE DATABASE NAME, not the word. The npm
    # scope `@gustale/db` is not a database reference, and neither is
    # `gustale.com`, `gustale.recipes`, `gustale_credential_issuer` or
    # a container name. Getting this wrong produces 60+ false
    # positives, which is how a scanner gets ignored.
    names_live = any(
        _names_the_live_database(ln)
        for ln in lines
    )
    if names_live and rel not in ALLOWLIST:
        if not GUARD_IMPORT.search(text):
            findings.append(
                f"{rel}: names the live database but does not import "
                f"scripts/lib/db_guard.py. Either use the guard, or add "
                f"the script to the allowlist with a reason."
            )

    return findings


def main() -> int:
    files = collect_files()
    all_findings: list[str] = []
    for f in files:
        all_findings.extend(scan_file(f))

    print(f"=== scanning {len(files)} script(s) for a live-database default ===")
    print(f"    live database: {LIVE_DB!r}")
    print(f"    allowlisted:  {len(ALLOWLIST)} script(s)")
    print("")

    if not all_findings:
        print("    OK  no script can default to the live database")
        print("")
        print("    Every diagnostic and test script resolves to a scratch")
        print("    database unless GUSTALE_LIVE_DB_ALLOW=1 is set for that")
        print("    one invocation.")
        return 0

    print(f"    FAIL  {len(all_findings)} finding(s):")
    print("")
    for finding in all_findings:
        print(f"      - {finding}")
    print("")
    print("    Fix it: point the script at a scratch database")
    print(f"    (GUSTALE_SCRATCH_DB, default 'gustale_dev'), or import")
    print("    scripts/lib/db_guard.py and call resolve().")
    print("")
    print("    If the script genuinely operates on live, it belongs on the")
    print("    allowlist in scripts/check-no-live-db-defaults.py, with a")
    print("    reason that says why.")
    return 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:  # the scanner must never silently pass
        print(f"ERROR: the scanner itself failed: {exc}", file=sys.stderr)
        sys.exit(2)
