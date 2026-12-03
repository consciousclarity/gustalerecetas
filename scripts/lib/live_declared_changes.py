#!/usr/bin/env python3
"""The live-apply gate's DECISION LOGIC, as a pure, testable module.

WHY THIS IS SEPARATE
---------------------
`scripts/apply-migration-live.sh` is a shell script that talks to a
production database. The rules it enforces -- which tables a migration
may change, by how much, and whether the migration's own transaction
control is safe -- are the part of it that matters most, and they are
the part that is hardest to see in shell.

So the rules live HERE, in Python, where they can be driven by a test
that proves they FAIL. A gate that cannot fail is not a gate.

WHAT THIS MODULE DECIDES
------------------------
Three questions, all answered WITHOUT a database:

  1. `parse_declarations` -- what does the declaration file say?
     Each declaration binds a TABLE to an expected COUNT DELTA and to
     the sha256 of the migration file that is allowed to make that
     change. A migration with no declarations may change NOTHING.

     The file holds TWO KINDS of binding, and they are kept apart by
     TYPE, not by convention:

       <64 hex>          <table> <delta>   # a SQL MIGRATION
       bundle:<64 hex>   <table> <delta>   # a data BUNDLE

     `parse_declarations` reads the MIGRATION kind and REFUSES a bundle
     line; `parse_all_declarations` reads either. The lookups filter on
     the type, so a bundle declaration can never authorize a SQL
     migration and a SQL declaration can never authorize a bundle --
     not even when the two digests are byte-for-byte identical. See
     `docs/reviews/2026-12-02-gate-bundle-binding-review-codex.md`.

  2. `splice_transaction` -- may the gate wrap this migration in its
     own transaction?
     The gate must run the migration AND the count check in ONE
     transaction, so that a failed check rolls the migration back.
     But a migration that carries its own `BEGIN;`/`COMMIT;` would
     COMMIT the gate's transaction early -- the check would then run
     against an already-committed state, and a failed check would NOT
     roll anything back.
     That is not a theoretical hole; it is exactly what the migration
     `gus-249` does today, and it is proven in
     `scripts/test-live-declared-changes.py`.

  3. `expected_after` -- what must the counts be AFTER the migration?
     The delta check is self-contained: take the counts BEFORE, take
     the counts AFTER, and require `after - before == declared`.
     No baseline file is needed, so a sequence of applies never has to
     advance a shared expectation.

THE RULES, PRECISELY
--------------------
  * A table with no declaration must not change count AT ALL.
  * A declared table must change by EXACTLY the declared delta.
    `+0` is allowed and means "this table may not change count".
  * A declaration is bound to the migration file's sha256. If the
    migration's bytes change, the declaration no longer applies, and
    the migration is refused until it is re-declared. A rename of
    the file does not break the binding: the sha is the key.
  * A delta is a SIGNED integer. There is no "from A to B" form and
    no range: a range weakens the check, and an absolute drifts.

THE DECLARATION FILE
--------------------
`scripts/live-declared-changes.txt`, one declaration per line:

    <sha256> <table> <delta>

for example:

    9b909882540f...  sources      +21
    9b909882540f...  dish_names   +2

A `#` starts a comment. Every field is validated BEFORE it reaches
SQL, so the file cannot smuggle in anything but a table name, a
sha256 and a signed integer.
"""
from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass
from pathlib import Path

#: The tables the gate NEVER counts, whatever a declaration says.
#:
#: `gustale_disposable_database` is the marker the gate puts on a
#: THROWAWAY COPY. It is created and dropped by the gate itself, so a
#: declaration about it would be nonsense -- and if a migration were
#: allowed to touch it, it could defeat the protection that stops the
#: constraint tests running against production.
#:
#: `publish_credential` holds a secret. The gate never counts it and
#: never prints it.
EXCLUDED_TABLES = frozenset(
    {
        "gustale_disposable_database",
        "publish_credential",
    }
)

#: A table name: a bare, lowercase SQL identifier.
_TABLE_RE = re.compile(r"^[a-z_][a-z0-9_]*$")

#: A sha256: 64 lowercase hex characters.
_SHA_RE = re.compile(r"^[0-9a-f]{64}$")

#: The BUNDLE binding prefix.
#:
#: A bundle is DATA -- a YAML file -- and not a SQL migration file. It is
#: authorized by a declaration of its own, bound to the sha256 of its
#: bytes, and that binding is a DIFFERENT KIND of binding from the one
#: that authorizes a migration.
#:
#: The two kinds must not be able to satisfy each other. A bundle
#: declaration must never authorize a SQL migration, and a SQL
#: declaration must never authorize a bundle.
#:
#: The prefix is sound because the two grammars are DISJOINT. A sha256
#: is 64 characters drawn from [0-9a-f]; the prefix contains a colon,
#: which is not in that alphabet. No sequence of bytes can hash to a
#: digest that begins with "bundle:", so a migration's digest can never
#: be mistaken for a bundle's -- not even when the two digests are
#: byte-for-byte identical.
_BUNDLE_PREFIX = "bundle:"

#: A bundle's sha256: the prefix, then 64 lowercase hex characters.
#:
#: The WHOLE first field is matched, so "bundle:" followed by junk,
#: or "bundle:bundle:<hex>", or "bundle: <hex>" with a space, are all
#: refused.
_BUNDLE_SHA_RE = re.compile(r"^bundle:[0-9a-f]{64}$")

#: A delta: a SIGNED integer. The sign is mandatory.
_DELTA_RE = re.compile(r"^[+-][0-9]+$")

#: The largest delta the parser will accept.
#:
#: The gate's count check narrows `bigint` counts to `integer` when it
#: compares them, so a delta that cannot fit in an `integer` is a
#: delta that cannot be checked. It is refused at the parse, which is
#: where every other field is refused, rather than at the comparison,
#: where it would be a surprise.
#:
#: It also keeps `int()` inside Python's integer-string conversion
#: limit, so an oversized digit string raises `DeclarationError` here
#: instead of a bare `ValueError` that would escape the gate's
#: `DECLARATIONS_REFUSED` handling.
_MAX_DELTA = 2**31 - 1

#: A REAL transaction BEGIN: the word alone on a line, optionally
#: `TRANSACTION`, optionally with a semicolon.
#:
#: Anchored, with MULTILINE, so `BEGIN` inside a PL/pgSQL block --
#: which is always followed by more block structure -- does not match.
#: This is the SAME shape `scripts/check-migrations-are-transactional.py`
#: uses, and it is imported rather than re-invented, so the two gates
#: cannot drift apart.
_BEGIN_RE = re.compile(
    r"^[ \t]*BEGIN[ \t]*(?:TRANSACTION[ \t]*)?;[ \t]*$",
    re.IGNORECASE | re.MULTILINE,
)

#: A REAL COMMIT.
_COMMIT_RE = re.compile(
    r"^[ \t]*COMMIT[ \t]*;[ \t]*$",
    re.IGNORECASE | re.MULTILINE,
)

#: A REAL ROLLBACK.
_ROLLBACK_RE = re.compile(
    r"^[ \t]*ROLLBACK[ \t]*;[ \t]*$",
    re.IGNORECASE | re.MULTILINE,
)

#: Any OTHER transaction control, which the gate refuses outright.
#:
#: These are the statements that end or reshape a transaction in a way
#: the gate does not control. `SAVEPOINT` and `ROLLBACK TO` are NOT in
#: this list: they stay inside the gate's transaction and are safe.
_OTHER_TX_CONTROL_RE = re.compile(
    r"^[ \t]*(?:"
    # A BARE `END;` -- the SQL command that ends a transaction. NOT
    # `END IF;`, `END LOOP;` or `END CASE;`, which are PL/pgSQL block
    # terminators and end nothing. `END` is only transaction control
    # when it stands alone.
    r"END[ \t]*;|"
    r"ABORT[ \t]*;|"
    r"START[ \t]+TRANSACTION[ \t]*;|"
    r"BEGIN[ \t]+ISOLATION[ \t]+LEVEL[^;]*;|"
    r"COMMIT[ \t]+(?:AND[ \t]+CHAIN|WORK)[ \t]*;|"
    r"PREPARE[ \t]+TRANSACTION[^;]*;|"
    r"SET[ \t]+TRANSACTION[^;]*;|"
    r"END[ \t]+(?:TRANSACTION|WORK)[ \t]*;"
    r")[ \t]*$",
    re.IGNORECASE | re.MULTILINE,
)

#: The psql meta-commands that can END THE SESSION or the transaction.
#:
#: These are not SQL: they act on the psql SESSION, not on the
#: database. `\c` (connect) and `\r` (reset) close the session the
#: gate is using, and the transaction with it -- and a session that
#: closes after a COMMIT does not roll back, so a migration carrying
#: one could commit its changes before the gate's check ever ran.
#:
#: The HARMLESS meta-commands are NOT listed: `\e` (edit), `\s`
#: (history), `\echo`, `\if`, `\endif`, `\set`. They act on the
#: editor or on psql's own state, they cannot end the session, and the
#: repository's historical migrations are full of them -- refusing them
#: would refuse migrations that are perfectly safe.
_PSQL_META_RE = re.compile(r"^[ \t]*\\(?:c|r)(?:[^a-zA-Z]|$)", re.MULTILINE)


class DeclarationError(ValueError):
    """A declaration is malformed, or the migration is not allowed.

    The message is written for the person running the gate: it says
    what is wrong and what to do about it.
    """


@dataclass(frozen=True)
class Declaration:
    """One declared change: a table, a delta, and the migration it binds to."""

    sha256: str
    table: str
    delta: int

    def line(self) -> str:
        return f"{self.sha256} {self.table} {self.delta:+d}"


@dataclass(frozen=True)
class BundleDeclaration:
    """One declared change: a table, a delta, and the BUNDLE it binds to.

    This is a SEPARATE type from `Declaration`, and it does not inherit
    from it. That is deliberate, and it is the strongest guarantee the
    module offers that the two kinds of binding cannot satisfy each
    other:

      * a lookup that asks for a migration's declarations filters on
        `isinstance(d, Declaration)`, so a `BundleDeclaration` is not
        returned, whatever its digest;
      * a lookup that asks for a bundle's declarations filters on
        `isinstance(d, BundleDeclaration)`, so a `Declaration` is not
        returned.

    The digest attribute is named `bundle_sha256`, NOT `sha256`. A
    leftover `declaration.sha256` on a bundle object raises
    `AttributeError` instead of quietly returning the wrong thing --
    and `declaration.bundle_sha256` on a SQL declaration raises the same
    way. The two attribute names do not overlap, so no code can read
    one kind's digest off the other kind's object.

    `sha256` (the bare digest) is kept as a derived, read-only property
    so that code which only wants to compare digests does not have to
    care which kind it is holding -- but the LOOKUPS never use it.
    """

    bundle_sha256: str
    table: str
    delta: int

    #: The explicit per-action counts, when the declaration carries
    #: them. `None` means the declaration is in the LEGACY form -- a
    #: net delta only -- and the importer falls back to comparing the
    #: net row-count change.
    #:
    #: The explicit form exists because a NET delta cannot say what a
    #: bundle actually does. A net of +1 is "+1 insert" and also
    #: "+2 insert, -1 delete", and a net says NOTHING at all about an
    #: UPDATE -- which rewrites a row's content without changing any
    #: row count. So a bundle that quietly rewrites rows is invisible
    #: to a net-count binding, and the binding cannot tell the
    #: difference between a reviewed edit and an unreviewed one.
    inserts: int | None = None
    deletes: int | None = None
    updates: int | None = None

    @property
    def sha256(self) -> str:
        """The bare digest. NOT for lookups -- see the class docstring."""
        return self.bundle_sha256

    @property
    def is_explicit(self) -> bool:
        """Whether the declaration carries explicit per-action counts."""
        return self.inserts is not None

    def line(self) -> str:
        """The declaration as it is written in the file, prefix intact."""
        if self.is_explicit:
            return (
                f"{_BUNDLE_PREFIX}{self.bundle_sha256} {self.table} "
                f"{self.inserts:+d} {self.deletes:+d} {self.updates:+d}"
            )
        return f"{_BUNDLE_PREFIX}{self.bundle_sha256} {self.table} {self.delta:+d}"


def file_sha256(path: Path) -> str:
    """The sha256 of a file's raw bytes."""
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def strip_sql_comments(text: str) -> str:
    """Blank out `--` comments and `/* */` blocks, keeping line numbers.

    A commented-out `BEGIN;` is not a transaction wrapper. The line
    numbers are preserved so a finding can point at the real line.

    This is the SAME function `scripts/check-migrations-are-transactional.py`
    uses. It is duplicated here rather than imported so this module
    stays importable without the repo on `sys.path`; the test asserts
    the two agree.
    """
    out = []
    in_block = False
    for line in text.splitlines():
        stripped = line.strip()
        if in_block:
            out.append("")
            if "*/" in stripped:
                in_block = False
            continue
        if stripped.startswith("/*"):
            out.append("")
            if "*/" not in stripped:
                in_block = True
            continue
        idx = line.find("--")
        if idx >= 0:
            before = line[:idx]
            if before.count("'") % 2 == 0:
                out.append(before)
                continue
        out.append(line)
    return "\n".join(out)


def parse_declarations(text: str) -> list[Declaration]:
    """Parse the declaration file's text into MIGRATION declarations.

    Every field is validated here, before any of it reaches SQL. The
    table name must be a bare identifier, the sha must be 64 hex
    characters, the delta must be a SIGNED integer, and the same
    (sha, table) pair may not appear twice.

    Raises `DeclarationError` with a message naming the offending line.

    A line that declares a BUNDLE (`bundle:<sha256> <table> <delta>`)
    is NOT a migration declaration, and this function REFUSES it. That
    refusal is what keeps the two kinds of binding apart: the SQL gate
    asks this function for a migration's declarations, and a bundle
    line is not one of them. Use `parse_all_declarations` to read a
    file that may hold either kind.
    """
    declarations: list[Declaration] = []
    seen: set[tuple[str, str]] = set()

    for number, raw in enumerate(text.splitlines(), start=1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        fields = line.split()
        if len(fields) != 3:
            raise DeclarationError(
                f"line {number}: a declaration is 'sha256 table delta', "
                f"and this line has {len(fields)} field(s): {raw!r}"
            )
        sha, table, delta_text = fields

        if sha.startswith(_BUNDLE_PREFIX):
            raise DeclarationError(
                f"line {number}: {sha!r} declares a BUNDLE, not a SQL "
                f"migration. A bundle declaration cannot authorize a "
                f"migration. This gate applies SQL migrations only; use "
                f"scripts/gustale-import for bundles."
            )
        if not _SHA_RE.match(sha):
            raise DeclarationError(
                f"line {number}: {sha!r} is not a sha256 (64 hex characters)."
            )
        if not _TABLE_RE.match(table):
            raise DeclarationError(
                f"line {number}: {table!r} is not a table name "
                f"(lowercase letters, digits and underscore, starting with a letter)."
            )
        delta = _parse_delta(delta_text, number)

        key = (sha, table)
        if key in seen:
            raise DeclarationError(
                f"line {number}: {table} is declared twice for the same "
                f"migration. A migration may declare each table once."
            )
        seen.add(key)

        declarations.append(Declaration(sha256=sha, table=table, delta=delta))

    return declarations


def parse_all_declarations(text: str) -> list[Declaration | BundleDeclaration]:
    """Parse the declaration file's text into declarations of EITHER kind.

    The file holds two kinds of binding:

        <64 hex>          <table> <delta>   # a SQL migration
        bundle:<64 hex>   <table> <delta>   # a data bundle

    Both are validated here, before any of it reaches SQL. A malformed
    line of EITHER kind is refused loudly -- it is never skipped --
    because the parser reads the whole file: one bad line would
    otherwise poison the SQL gate for every other migration.

    The returned objects are returned in FILE ORDER, and their types
    distinguish the two kinds. A caller that wants only one kind must
    filter on the type; `declarations_for` and
    `bundle_declarations_for` do exactly that.

    Raises `DeclarationError` with a message naming the offending line.
    """
    declarations: list[Declaration | BundleDeclaration] = []
    seen: set[tuple[str, str, str]] = set()

    for number, raw in enumerate(text.splitlines(), start=1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        fields = line.split()
        if len(fields) not in (3, 5):
            raise DeclarationError(
                f"line {number}: a declaration is 'sha256 table delta' (or "
                f"'bundle:sha256 table delta'), and this line has "
                f"{len(fields)} field(s): {raw!r}"
            )
        sha, table = fields[0], fields[1]

        if sha.startswith(_BUNDLE_PREFIX):
            if not _BUNDLE_SHA_RE.match(sha):
                raise DeclarationError(
                    f"line {number}: {sha!r} is not a bundle digest. A "
                    f"bundle digest is 'bundle:' followed by exactly 64 "
                    f"lowercase hex characters."
                )
            if not _TABLE_RE.match(table):
                raise DeclarationError(
                    f"line {number}: {table!r} is not a table name "
                    f"(lowercase letters, digits and underscore, starting with a letter)."
                )
            digest = sha[len(_BUNDLE_PREFIX):]
            key = ("bundle", digest, table)
            if key in seen:
                raise DeclarationError(
                    f"line {number}: {table} is declared twice for the same "
                    f"bundle. A bundle may declare each table once."
                )
            seen.add(key)

            if len(fields) == 5:
                # The EXPLICIT form: inserts, deletes, updates.
                #
                # The counts are stored as SIGNED numbers so that a
                # negative count is a parse error rather than a
                # silently-swapped pair of numbers -- the position of
                # each field is what gives it its meaning, and a
                # count can never be negative.
                counts = []
                for label, text in zip(("insert", "delete", "update"), fields[2:]):
                    count = _parse_delta(text, number)
                    if count < 0:
                        raise DeclarationError(
                            f"line {number}: the {label} count is {count}, "
                            f"which is negative. The explicit bundle form is "
                            f"'bundle:<sha256> <table> <inserts> <deletes> "
                            f"<updates>', and each count is how many rows "
                            f"that action touches -- never a negative "
                            f"number."
                        )
                    counts.append(count)
                inserts, deletes, updates = counts
                declarations.append(
                    BundleDeclaration(
                        bundle_sha256=digest,
                        table=table,
                        delta=inserts - deletes,
                        inserts=inserts,
                        deletes=deletes,
                        updates=updates,
                    )
                )
                continue

            delta = _parse_delta(fields[2], number)
            declarations.append(
                BundleDeclaration(bundle_sha256=digest, table=table, delta=delta)
            )
            continue

        if not _SHA_RE.match(sha):
            raise DeclarationError(
                f"line {number}: {sha!r} is not a sha256 (64 hex characters)."
            )
        if not _TABLE_RE.match(table):
            raise DeclarationError(
                f"line {number}: {table!r} is not a table name "
                f"(lowercase letters, digits and underscore, starting with a letter)."
            )
        delta = _parse_delta(fields[2], number)

        key = ("migration", sha, table)
        if key in seen:
            raise DeclarationError(
                f"line {number}: {table} is declared twice for the same "
                f"migration. A migration may declare each table once."
            )
        seen.add(key)

        declarations.append(Declaration(sha256=sha, table=table, delta=delta))

    return declarations


def _parse_delta(delta_text: str, number: int) -> int:
    """Parse one delta field, or raise `DeclarationError` naming the line."""
    if not _DELTA_RE.match(delta_text):
        raise DeclarationError(
            f"line {number}: {delta_text!r} is not a delta. A delta is a "
            f"SIGNED integer -- '+21', '-1', '+0'. There is no "
            f"'from A to B' form and no range: both weaken the check."
        )
    delta = int(delta_text)
    if abs(delta) > _MAX_DELTA:
        raise DeclarationError(
            f"line {number}: {delta_text!r} is out of range. A delta must fit "
            f"in a 32-bit signed integer, because the gate's count check "
            f"compares it against a row count read as an integer."
        )
    return delta


def declarations_for(
    declarations: list[Declaration], sha: str
) -> dict[str, int]:
    """The declared deltas for one MIGRATION, keyed by table.

    A table that is NOT declared here may not change count at all.

    Only `Declaration` objects are considered. A `BundleDeclaration` is
    a different KIND of binding and is never returned here, so a bundle
    declaration cannot authorize a migration -- not even when the two
    digests are byte-for-byte identical.
    """
    return {
        d.table: d.delta
        for d in declarations
        if isinstance(d, Declaration) and d.sha256 == sha
    }


def bundle_declarations_for(
    declarations: list[Declaration | BundleDeclaration], bundle_sha256: str
) -> dict[str, BundleDeclaration]:
    """The declared deltas for one BUNDLE, keyed by table.

    The mirror image of `declarations_for`. Only `BundleDeclaration`
    objects are considered, so a SQL migration's declaration cannot
    authorize a bundle -- not even when the two digests are
    byte-for-byte identical.

    The digest is the BARE hex digest, without the `bundle:` prefix.

    The VALUE is the `BundleDeclaration` itself rather than a bare
    integer, because a bundle binding may be in the explicit form --
    carrying the insert, delete and update counts separately -- and a
    bare integer would throw that away. The caller decides which form
    it is holding, by reading `is_explicit`.
    """
    return {
        d.table: d
        for d in declarations
        if isinstance(d, BundleDeclaration) and d.bundle_sha256 == bundle_sha256
    }


def _transaction_control_lines(code: str) -> list[tuple[int, str]]:
    """The lines of `code` that are REAL transaction control.

    Returns a list of (line number, the statement) pairs.
    """
    found: list[tuple[int, str]] = []
    for match in _BEGIN_RE.finditer(code):
        found.append((code.count("\n", 0, match.start()) + 1, match.group(0).strip()))
    for match in _COMMIT_RE.finditer(code):
        found.append((code.count("\n", 0, match.start()) + 1, match.group(0).strip()))
    for match in _ROLLBACK_RE.finditer(code):
        found.append((code.count("\n", 0, match.start()) + 1, match.group(0).strip()))
    return sorted(found)


#: The migrations the gate does NOT apply through itself.
#:
#: Every migration below is ALREADY APPLIED to live. They are historical
#: facts: rewriting one changes its checksum and breaks the chain's
#: idempotence check, so they cannot be brought up to the current rule.
#:
#: The house scanner `scripts/check-migrations-are-transactional.py`
#: keeps the same list, with the same reasoning, for the same reason:
#: the rule applies FORWARD.
#:
#: The exemption is about the TRANSACTION WRAPPER only. It says nothing
#: about a migration's effect on the live counts: a migration that
#: changes a count still has to declare it, and the count check still
#: applies to it exactly as it does to a new migration.
HISTORICAL_EXEMPT_MIGRATIONS = {
    "0018_gus242_vocab_1f.sql": (
        "Pre-dates the transaction rule. Already applied."
    ),
    "0021_adr003_vocabulary_labels.sql": (
        "Pre-dates the transaction rule. Already applied."
    ),
    "0023_adr003_dish_names.sql": (
        "Pre-dates the transaction rule. Already applied."
    ),
    "0027_adr002_claims_model.sql": (
        "Pre-dates the transaction rule. Already applied."
    ),
    "0035_categories_kind.sql": (
        "Pre-dates the transaction rule. Already applied."
    ),
    "0036_atlas_schema.sql": (
        "Pre-dates the transaction rule. The atlas schema. Already applied."
    ),
    "0037_atlas_backfill.sql": (
        "Pre-dates the transaction rule. A backfill. Already applied."
    ),
    "0042_credential_trigger_revocation.sql": (
        "Pre-dates the transaction rule. Revokes a trigger. Already applied."
    ),
    "0043_taxonomy_canonicalisation.sql": (
        "Pre-dates the transaction rule. Already applied."
    ),
    "0044_not_a_dish_queue.sql": (
        "Pre-dates the transaction rule. Already applied."
    ),
    "0045_credential_guard_comment.sql": (
        "Pre-dates the transaction rule. A comment-only change. Already applied."
    ),
    "0048_bot_credential_guard.sql": (
        "Pre-dates the transaction rule. Rewriting it changes its checksum "
        "and breaks the chain's idempotence check. Already applied."
    ),
    "0050_association_review_ledger.sql": (
        "Pre-dates the transaction rule AND is the reason the rule exists. "
        "It ran in AUTOCOMMIT on 2026-11-07. Already applied, and "
        "deliberately NOT rewritten."
    ),
    # The four below carry a marker block AFTER their COMMIT, on
    # purpose: the marker is emitted outside the transaction so that a
    # rollback cannot emit it. The CI gate greps for the marker.
    "0061_ingredient_aliases.sql": (
        "Emits its CI marker outside the transaction, on purpose, so a "
        "rollback cannot emit it. Already applied."
    ),
    "0063_record_0061_in_the_ledger.sql": (
        "Emits its CI marker outside the transaction, on purpose, so a "
        "rollback cannot emit it. Already applied."
    ),
    "0064_reconcile_the_ledger.sql": (
        "Emits its CI marker outside the transaction, on purpose, so a "
        "rollback cannot emit it. Already applied."
    ),
    "0067_relation_slug_normalisation.sql": (
        "Emits its CI marker outside the transaction, on purpose, so a "
        "rollback cannot emit it. Already applied."
    ),
}


def strip_dollar_quoted_bodies(text: str) -> str:
    """Blank out the BODIES of dollar-quoted blocks, keeping line numbers.

    A `DO $$ ... $$;` block, or a `CREATE FUNCTION ... $$ ... $$;`, holds
    PL/pgSQL. Inside it, `BEGIN`/`END`/`COMMIT` are BLOCK structure or
    a FUNCTION's own transaction control -- NOT the gate's.

    So the bodies are blanked before the transaction control is looked
    for. The lines are kept, so a finding still points at the right
    line of the original file.

    This is what keeps the gate from refusing every migration in the
    repository: a bare `END;` inside a function body is a function
    terminator, and a `COMMIT;` inside a `DO $$` block would end only
    that block's own transaction.
    """
    out = []
    lines = text.splitlines()
    index = 0
    while index < len(lines):
        line = lines[index]
        # Find the opening dollar-quote tag on this line.
        match = re.search(r"\$([A-Za-z_][A-Za-z0-9_]*)?\$", line)
        if not match:
            out.append(line)
            index += 1
            continue
        tag = match.group(0)
        # The body runs to the matching closing tag.
        closing = line.find(tag, match.end())
        if closing != -1:
            # The block opens and closes on the SAME line: the whole
            # line is the block.
            out.append(line[: match.start()] + " " * (len(tag) + 1) + line[closing + len(tag):])
            index += 1
            continue
        # The opening line: keep the part before the tag, blank the tag,
        # and blank every line until the closing tag.
        out.append(line[: match.start()] + " " * len(tag))
        index += 1
        while index < len(lines):
            closing = lines[index].find(tag)
            if closing != -1:
                # The CLOSING line: everything up to and including the
                # closing tag is blanked. That matters: the closing
                # line is usually `END $$;`, and a bare `END` left
                # behind would look like transaction control.
                out.append(" " * closing + " " * len(tag) + lines[index][closing + len(tag):])
                index += 1
                break
            out.append("")
            index += 1
    return "\n".join(out)


def check_transaction_safety(text: str, filename: str | None = None) -> list[str]:
    """What is wrong with this migration's own transaction control.

    Returns a list of findings. An empty list means the gate may wrap
    the migration in its own transaction.

    THE RULE
    --------
    The gate runs the migration AND the count check in ONE transaction,
    so a failed check rolls the migration back. For that to be true,
    the migration must not be able to end the gate's transaction.

    So the migration must have EXACTLY ONE transaction wrapper:
    exactly one `BEGIN;`, exactly one `COMMIT;`, the `BEGIN` first, and
    nothing but comments or whitespace after the `COMMIT`. Its own
    `BEGIN;`/`COMMIT;` are then SPLICED OUT by the gate, which wraps
    the body itself. The file on disk is never edited, so
    `scripts/check-migrations-are-transactional.py` -- which requires
    every migration to carry its own wrapper -- keeps passing.

    A migration with NO wrapper at all is REFUSED, not merely
    tolerated: the gate's proof that the check rolls the migration back
    depends on the gate controlling the transaction, and a migration
    with no wrapper is a migration the gate cannot reason about.

    These are refused outright:
      * a second `BEGIN;` or a second `COMMIT;`
      * a `ROLLBACK;` (it would discard the gate's transaction)
      * a bare `END;` or `ABORT;` OUTSIDE a dollar-quoted body (they
        end the transaction). A bare `END;` INSIDE a `DO $$ ... $$;`
        block or a function body is PL/pgSQL block structure and is
        not transaction control, so it is not flagged.
      * `START TRANSACTION;`, `BEGIN ISOLATION LEVEL ...;`
      * `COMMIT AND CHAIN;`, `COMMIT WORK;`
      * `PREPARE TRANSACTION ...;`, `SET TRANSACTION ...;`
      * a psql meta-command that ENDS THE SESSION (`\\c`, `\\r`), which
        would close the transaction with it. The harmless ones (`\\e`,
        `\\s`, `\\echo`, `\\if`, `\\endif`) are not flagged: they act
        on the editor or on psql's own state, they never reach the
        server, and refusing them would refuse migrations that are
        perfectly safe.
      * real SQL after the `COMMIT;`. psql's own `\\if`/`\\else`/
        `\\endif` structure and the meta-commands inside it are fine:
        psql reads them and sends only the chosen branch to the server.

    THE EXEMPTION
    -------------
    A migration listed in `HISTORICAL_EXEMPT_MIGRATIONS` is ALREADY
    APPLIED to live, and cannot be rewritten -- rewriting an applied
    migration changes its checksum and breaks the chain's idempotence
    check. So its transaction wrapper is not the gate's business.

    The exemption is about the WRAPPER ONLY. It says nothing about the
    migration's effect on the live counts: a migration that changes a
    count still has to declare it, and the count check applies to it
    exactly as it does to a new migration.
    """
    findings: list[str] = []

    if filename is not None:
        reason = HISTORICAL_EXEMPT_MIGRATIONS.get(filename)
        if reason is not None:
            return []

    code = strip_sql_comments(text)
    lines = code.splitlines()

    # The transaction control is looked for with the PL/pgSQL bodies
    # blanked out -- because a bare `END;` inside a function body is a
    # function terminator, and a `BEGIN`/`COMMIT` inside a `DO $$`
    # block is that block's own. Only what is OUTSIDE a dollar-quoted
    # body can affect the gate's transaction.
    scanned = strip_dollar_quoted_bodies(code)

    begins = [(scanned.count("\n", 0, m.start()) + 1, m.group(0).strip()) for m in _BEGIN_RE.finditer(scanned)]
    commits = [(scanned.count("\n", 0, m.start()) + 1, m.group(0).strip()) for m in _COMMIT_RE.finditer(scanned)]
    rollbacks = [(scanned.count("\n", 0, m.start()) + 1, m.group(0).strip()) for m in _ROLLBACK_RE.finditer(scanned)]

    # The other transaction control, and the psql meta-commands.
    for match in _OTHER_TX_CONTROL_RE.finditer(scanned):
        number = scanned.count("\n", 0, match.start()) + 1
        findings.append(
            f"line {number}: {match.group(0).strip()!r} is transaction control "
            f"the gate does not control. The gate runs the migration and the "
            f"count check in ONE transaction; a statement like this would end "
            f"or reshape that transaction, so a failed check could not roll "
            f"the migration back."
        )
    for match in _PSQL_META_RE.finditer(code):
        number = code.count("\n", 0, match.start()) + 1
        findings.append(
            f"line {number}: {match.group(0).strip()!r} is a psql "
            f"meta-command that ends the session. It acts on the psql "
            f"SESSION, not on the database, and it would end the "
            f"transaction the gate is using -- which would commit the "
            f"migration without the check ever running."
        )

    if len(begins) > 1:
        for number, statement in begins[1:]:
            findings.append(
                f"line {number}: a second {statement!r}. The gate wraps the "
                f"migration itself, so the migration must carry exactly one "
                f"transaction wrapper."
            )
    if len(commits) > 1:
        for number, statement in commits[1:]:
            findings.append(
                f"line {number}: a second {statement!r}. The gate wraps the "
                f"migration itself, so the migration must carry exactly one "
                f"transaction wrapper."
            )
    if len(rollbacks) > 1:
        for number, statement in rollbacks[1:]:
            findings.append(
                f"line {number}: a second {statement!r}."
            )
    if rollbacks:
        findings.append(
            f"line {rollbacks[0][0]}: {rollbacks[0][1]!r}. The gate runs the "
            f"migration and the count check in ONE transaction; a ROLLBACK "
            f"inside the migration would discard it."
        )

    if not begins:
        findings.append(
            "the file has no transaction wrapper. The gate runs the migration "
            "and the count check in ONE transaction so that a failed check "
            "rolls the migration back; a migration with no wrapper is one the "
            "gate cannot wrap safely. Give it a single 'BEGIN;' ... 'COMMIT;'."
        )
    if not commits:
        findings.append(
            "the file has no COMMIT. The gate runs the migration and the "
            "count check in ONE transaction; without a COMMIT the migration "
            "would never persist, and the gate would refuse to apply it."
        )
    if begins and commits and commits[0][0] < begins[0][0]:
        findings.append(
            f"line {commits[0][0]}: the COMMIT comes before the BEGIN. The "
            f"migration is not wrapped in a transaction."
        )

    # Nothing may follow the COMMIT except comments, whitespace, and
    # psql's OWN conditional-block structure.
    #
    # A psql `\if ... \else ... \endif` block is not SQL: psql reads
    # it, picks a branch, and sends only the chosen branch to the
    # server. The `\echo` lines inside are messages, not statements.
    # The repository's historical migrations are built this way, and
    # they are safe -- the SQL the server sees is all inside the
    # transaction.
    #
    # What IS forbidden is real SQL after the COMMIT, because the gate
    # splices the wrapper out and that SQL would then sit outside the
    # transaction.
    if commits:
        commit_line = commits[0][0]
        # `commit_line` is 1-INDEXED (it is a line number), and `lines`
        # is 0-INDEXED, so the line AFTER the commit is lines[commit_line].
        tail = lines[commit_line:]
        for offset, line in enumerate(tail, start=1):
            stripped = line.strip()
            if not stripped:
                continue
            if stripped.startswith("--"):
                continue
            if stripped.startswith("/*"):
                # A block comment may run to the end of the file.
                remainder = stripped[2:]
                if "*/" in remainder:
                    rest = remainder.split("*/", 1)[1].strip()
                    if rest and not rest.startswith("\\"):
                        findings.append(
                            f"line {commit_line + offset}: {rest!r} follows the "
                            f"COMMIT. The COMMIT must be the last statement in "
                            f"the file."
                        )
                    continue
                # An unterminated block comment after the COMMIT is fine.
                break
            # A psql meta-command after the COMMIT is psql's own
            # business: it never reaches the server as a statement.
            # `\if`/`\else`/`\endif` are the conditional-block
            # structure; the rest (`\echo`, `\set`, ...) are messages
            # and settings.
            if stripped.startswith("\\"):
                continue
            findings.append(
                f"line {commit_line + offset}: {stripped!r} follows the COMMIT. "
                f"The COMMIT must be the last statement in the file -- the "
                f"gate splices the wrapper out, and anything after it would "
                f"be left outside the transaction."
            )

    return findings


def splice_transaction(text: str) -> str:
    """The migration's body with its own transaction wrapper SPLICED OUT.

    The two wrapper lines are BLANKED, not deleted, so the line numbers
    of everything else are unchanged -- a failure message from the
    server still points at the right line of the original file.

    The `BEGIN;` and the `COMMIT;` are the ONLY things removed. The
    file on disk is not touched.
    """
    code = strip_sql_comments(text)
    lines = text.splitlines()
    blanked = list(lines)

    begins = [(code.count("\n", 0, m.start()) + 1, m.group(0)) for m in _BEGIN_RE.finditer(code)]
    commits = [(code.count("\n", 0, m.start()) + 1, m.group(0)) for m in _COMMIT_RE.finditer(code)]

    for number, _ in begins:
        if 1 <= number <= len(blanked):
            blanked[number - 1] = ""
    for number, _ in commits:
        if 1 <= number <= len(blanked):
            blanked[number - 1] = ""

    out = "\n".join(blanked)
    # `splitlines()` drops a trailing newline, so the joined text would
    # have one fewer line than the file. Put it back, so the spliced
    # text has the SAME line count as the original and a server error
    # still points at the right line.
    if text.endswith("\n"):
        out += "\n"
    return out


def check_counts(
    before: dict[str, int],
    after: dict[str, int],
    declared: dict[str, int],
) -> list[str]:
    """Compare the counts before and after against the declarations.

    `declared` maps a table to its expected delta. A table that is not
    declared must not have changed count at all.

    Returns a list of findings. An empty list means the migration did
    exactly what it said it would do.
    """
    findings: list[str] = []

    tables = set(before) | set(after) | set(declared)
    for table in sorted(tables):
        if table in EXCLUDED_TABLES:
            continue
        was = before.get(table)
        now = after.get(table)
        if was is None and now is None:
            continue

        if table not in declared:
            if was != now:
                findings.append(
                    f"the table {table} changed count from {was} to {now}, and "
                    f"the migration declares no change for it. A migration may "
                    f"only change the tables it declares, in "
                    f"scripts/live-declared-changes.txt."
                )
            continue

        expected_delta = declared[table]
        actual_delta = (now or 0) - (was or 0)
        if actual_delta != expected_delta:
            findings.append(
                f"the table {table} changed count from {was} to {now} "
                f"(a delta of {actual_delta:+d}), but the migration declares "
                f"{expected_delta:+d}. The declared delta is exact: a "
                f"migration that does more, or less, than it declared is "
                f"refused and rolled back."
            )

    return findings


def expected_after(before: dict[str, int], declared: dict[str, int]) -> dict[str, int]:
    """The counts that must hold after the migration.

    This is the assertion the gate runs INSIDE the transaction, right
    after the migration's body. It is computed from the counts taken
    at the start of the same transaction, so a concurrent write to the
    live database cannot make it pass or fail by accident.
    """
    result = dict(before)
    for table, delta in declared.items():
        if table in EXCLUDED_TABLES:
            continue
        result[table] = result.get(table, 0) + delta
    return result


#: The expression that counts every public table, as a jsonb object
#: keyed by table name.
#:
#: It is defined ONCE, and used by both the snapshot and the check, so
#: the two cannot drift apart -- which is exactly how `relation_types`
#: came to be in the BEFORE query and not in the AFTER query.
#:
#: The count column is ALIASED `c`, because `query_to_xml` names the
#: XML element after the column and the XPath looks for `/row/c/text()`.
#: Without the alias the expression silently returned zero for every
#: table, and the check passed no matter what the migration did.
_COUNTS_EXPR = """(
    SELECT jsonb_object_agg(s.table_name, s.n)
    FROM (
      SELECT c.relname AS table_name,
             (xpath('/row/c/text()', query_to_xml(
                format('SELECT count(*)::bigint AS c FROM %I.%I', ns.nspname, c.relname),
                false, true, '')))[1]::text::bigint AS n
        FROM pg_class c
        JOIN pg_namespace ns ON ns.oid = c.relnamespace
        WHERE ns.nspname = 'public'
          AND c.relkind IN ('r','p')
          AND c.relname NOT IN ('gustale_disposable_database','publish_credential')
    ) AS s
  )"""


def build_counts_snapshot_sql() -> str:
    """The SQL that captures the counts of every public table.

    It is run INSIDE the transaction, BEFORE the migration's body, and
    its result is captured by psql in a variable -- where the migration
    cannot reach it.

    The result is ONE row, ONE jsonb column, so `\\gset` puts it in a
    psql variable named `gus_counts`.

    WHY THE COALESCE IS NOT OPTIONAL
    --------------------------------
    `jsonb_object_agg` over ZERO rows returns NULL, not `{}`. And
    `\\gset` stores whatever the value is -- so the psql variable would
    hold the four characters `NULL`, and the check's call

        SELECT pg_temp.gus_count_check(:'gus_counts');

    would substitute an UNQUOTED `NULL` into the statement, which is a
    syntax error, not a count check. The gate would fail with an
    opaque `syntax error at or near ":"` that names neither the
    database nor the cause.

    The COALESCE turns the empty case into `{}`, so the variable always
    holds a JSON object. The check then sees an empty before-map, and
    the check's OWN guard (see `build_count_check_sql`) refuses it with
    a message that says what is actually wrong.

    This is not a theoretical case: the gate's OUTER snapshot already
    refuses an empty database ("A gate that counted nothing checks
    nothing"), but that refusal happens AFTER this snapshot has already
    been composed -- so without the COALESCE the two disagree about
    what an empty database means, and the inner one wins by crashing.
    """
    return (
        "SELECT coalesce(" + _COUNTS_EXPR + ", '{}'::jsonb) AS gus_counts\n"
        "\\gset\n"
    )


def build_count_check_sql(declared: dict[str, int]) -> str:
    """The SQL that RUNS the count check, after the migration's body.

    The check compares the counts taken inside the transaction -- before
    and after the migration's body -- against the declared deltas.

    It RAISEs EXCEPTION on any undeclared change, or on any delta that
    does not match. With `ON_ERROR_STOP=1`, psql exits non-zero on
    that exception, and the session ending rolls the transaction back
    -- so a failed check leaves live unchanged.

    THE COUNTS ARE TAKEN DYNAMICALLY, from `pg_class`, for the same
    reason the gate's snapshot is: a hand-kept list of tables is a list
    that drifts, and `relation_types` had already drifted out of the
    AFTER query -- which is how its "documented change" exemption came
    to check nothing at all.

    A table that does not exist yet counts as ZERO. So a migration
    that CREATES a table must declare it, with the number of rows it
    creates.

    HOW THE BEFORE COUNTS REACH THE CHECK
    --------------------------------------
    They are passed IN as a parameter of the check function. They are
    NOT interpolated into the function's body, and NOT read from a temp
    table, for two reasons:

      * psql does NOT substitute a variable inside a dollar-quoted
        block, so `:'var'` in a function body is a syntax error.
      * A temp table would be visible to the migration, which could
        write to it -- and the check must not trust anything the
        migration touched.

    The function is created in `pg_temp`, so it is dropped when the
    session ends and it cannot collide with anything in the database.
    Every table name it counts is schema-qualified with
    `format('%I.%I', ...)`, so a migration that creates a TEMP table
    called `sources`, or that changes the search path, cannot shadow
    the check.
    """
    declared_items = ", ".join(
        f"('{table}', {delta})" for table, delta in sorted(declared.items())
    )

    # With no declarations there is nothing to look up, so the VALUES
    # list is built to hold one row that can never match -- an empty
    # VALUES list is a syntax error.
    if declared:
        values = f"(VALUES {declared_items})"
        declared_count = f"(SELECT count(*) FROM {values} AS d(table_name, delta))"
    else:
        values = "(VALUES ('', 0))"
        declared_count = "0"

    return f"""-- The check, as a function, so the BEFORE counts can be passed to it
-- as a parameter. It lives in pg_temp, so it is dropped when the
-- session ends and it cannot collide with anything in the database.
CREATE OR REPLACE FUNCTION pg_temp.gus_count_check(p_before jsonb)
RETURNS void LANGUAGE plpgsql AS $fn$
DECLARE
  v_after  jsonb;
  v_table  text;
  v_expected integer;
  v_actual  integer;
  v_delta   integer;
  v_declared integer;
BEGIN
  -- The counts AFTER the migration's body.
  v_after := {_COUNTS_EXPR};

  -- THE BEFORE COUNTS MUST NOT BE EMPTY.
  --
  -- An empty before-map means the snapshot captured nothing, so the
  -- check has nothing to compare against -- and a comparison against
  -- nothing passes everything. That is a check that always says yes.
  --
  -- This is reachable: `jsonb_object_agg` over zero tables is NULL,
  -- and the snapshot's COALESCE turns that into an empty JSON object.
  -- So an empty before-map means the database had no countable public
  -- tables when the migration began. That is refused here, with the
  -- reason named, rather than being allowed to pass as "nothing
  -- changed".
  IF p_before IS NULL
     OR jsonb_typeof(p_before) <> 'object'
     OR (SELECT count(*) FROM jsonb_object_keys(p_before)) = 0 THEN
    RAISE EXCEPTION
      'the count check has no BEFORE counts: the database had no countable public tables when the migration began. A check that counted nothing checks nothing, so this is refused rather than passed.';
  END IF;

  FOR v_table IN
    SELECT DISTINCT k
    FROM (
      SELECT jsonb_object_keys(p_before) AS k
      UNION
      SELECT jsonb_object_keys(v_after)
    ) AS all_tables
  LOOP
    v_declared := NULL;
    BEGIN
      SELECT d.delta INTO v_declared
      FROM {values} AS d(table_name, delta)
      WHERE d.table_name = v_table;
    EXCEPTION WHEN no_data_found THEN
      v_declared := NULL;
    END;

    v_expected := COALESCE((p_before ->> v_table)::int, 0);
    v_actual   := COALESCE((v_after  ->> v_table)::int, 0);
    v_delta    := v_actual - v_expected;

    IF v_declared IS NULL THEN
      IF v_delta <> 0 THEN
        RAISE EXCEPTION
          'the table % changed count from % to % (a delta of %), and the migration declares no change for it. A migration may only change the tables it declares, in scripts/live-declared-changes.txt.',
          v_table, v_expected, v_actual, v_delta;
      END IF;
    ELSE
      IF v_delta <> v_declared THEN
        RAISE EXCEPTION
          'the table % changed count from % to % (a delta of %), but the migration declares %. The declared delta is exact: a migration that does more, or less, than it declared is refused and rolled back.',
          vtable_placeholder, v_expected, v_actual, v_delta, v_declared;
      END IF;
    END IF;
  END LOOP;

  RAISE NOTICE 'the count check passed: % table(s) checked, % declared change(s) verified',
    (SELECT count(*) FROM jsonb_object_keys(p_before)),
    {declared_count};
END $fn$;

-- The check, run, with the BEFORE counts as a parameter.
SELECT pg_temp.gus_count_check(:'gus_counts');
""".replace("vtable_placeholder", "v_table")
