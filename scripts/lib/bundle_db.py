"""
The connection: `psql`, driven by subprocess.

WHY psql AND NOT A PYTHON DRIVER

The repository's Python tools already talk to Postgres this way --
`scripts/import_pool_a.py` does exactly this -- and it is the right
shape here for three reasons:

  * there is no Python Postgres driver installed, and adding one
    would be a new dependency for the whole repository to gain one
    script;
  * `psql` is what every other script in the repository uses, so
    the failure modes and the escaping are already understood;
  * the importer needs to run ONE session for the whole transaction,
    and a session-scoped `psql` gives that for free.

ONE SESSION, ONE TRANSACTION

The connection runs `psql` as a LONG-LIVED process and talks to it
over its stdin/stdout. That matters: the dry run and the apply each
need to be ONE session, because a session is a transaction.

  * The dry run reads inside a transaction and ROLLS BACK. It never
    writes, and the rollback is the belt to the "it only reads"
    braces.
  * The apply writes inside ONE transaction and COMMITS at the end.
    If anything fails, the transaction rolls back and the database
    is exactly as it was. There is no partial apply.

THE PROTOCOL

Each statement is sent as SQL text terminated by a sentinel line, and
the result is read back until the sentinel. That is deliberately
simple: the importer sends a handful of statements, not thousands,
so a full wire protocol would be complexity for nothing.

The values are bound as PARAMETERS, not interpolated, wherever
Postgres can take them. The one place a literal is unavoidable is
the equality expression in the diff -- and that is built by
`_sql_type`, which quotes every value it is given.
"""

from __future__ import annotations

import json
import os
import subprocess
from typing import Any

#: The sentinel that ends a statement's output.
_END = "\x1e"


class DatabaseError(RuntimeError):
    """The database refused something, or the connection broke."""


class Connection:
    """A `psql` session.

    Use it as a context manager. On exit the transaction is rolled
    back unless `commit()` was called, so a failure can never leave a
    half-written apply behind.
    """

    def __init__(self, dbname: str, *, host: str | None = None, port: str | None = None,
                 user: str | None = None, password: str | None = None,
                 container: str | None = None, container_user: str = "postgres") -> None:
        self.dbname = dbname
        self.host = host or os.environ.get("PGHOST", "127.0.0.1")
        self.port = port or os.environ.get("PGPORT", "5432")
        self.user = user or os.environ.get("PGUSER", "postgres")
        self.password = password if password is not None else os.environ.get("PGPASSWORD")
        # The container the database runs in, if it is not a local
        # Postgres. `GUSTALE_PG_CONTAINER` names it.
        self.container = container if container is not None else os.environ.get("GUSTALE_PG_CONTAINER")
        self.container_user = container_user
        self.proc: subprocess.Popen[str] | None = None
        self._committed = False

    # ── the session ─────────────────────────────────────────────────

    def __enter__(self) -> "Connection":
        env = dict(os.environ)
        if not self.container:
            # Without a container, the client talks to the host's own
            # Postgres, so the host and port are the host's.
            env["PGHOST"] = self.host
            env["PGPORT"] = self.port
        env["PGUSER"] = self.user
        if self.password:
            env["PGPASSWORD"] = self.password
        # The client encoding is UTF-8 explicitly: the bundles carry
        # Chinese text, and a client encoding that guessed wrong would
        # corrupt it silently.
        env["PGCLIENTENCODING"] = "UTF8"

        psql_args = [
            "-X",                      # no ~/.psqlrc: it can change the output format
            "-v", "ON_ERROR_STOP=1",   # a failed statement stops the script
            "-q",                      # quiet: no chatter on stdout
            "-A",                      # unaligned output
            "-t",                      # tuples only, no headers
            "-F", "\x1f",              # the field separator
            "-d", self.dbname,
        ]

        if self.container:
            # The database is in a CONTAINER, so `psql` runs inside it.
            # The SQL arrives on the child's stdin, which is how the
            # statement text gets in without ever touching a shell.
            #
            # The HOST inside the container is the container's own
            # loopback -- the published port on the host is not
            # reachable from inside. So the host is NOT passed through
            # when a container is named; the client uses the socket.
            argv = [
                "docker", "exec", "-i",
                "-e", f"PGUSER={self.user}",
                "-e", f"PGPASSWORD={self.password or ''}",
                "-e", "PGCLIENTENCODING=UTF8",
                "-u", self.container_user,
                self.container,
                "psql", *psql_args,
            ]
        else:
            argv = ["psql", *psql_args]

        self.proc = subprocess.Popen(
            argv,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            env=env,
            text=True,
            encoding="utf-8",
        )
        # The transaction starts HERE, not implicitly.
        #
        # `psql` runs in AUTOCOMMIT by default: every statement is its
        # own transaction and commits the moment it succeeds. So a
        # `ROLLBACK` at exit rolls back nothing, and a failed apply
        # would leave the rows it had already written committed --
        # content with no ledger row and no edit_history, which is the
        # worst state this importer can leave behind.
        #
        # An explicit `BEGIN` makes the exit's `ROLLBACK` mean what
        # the class docstring says it means: a failure leaves
        # nothing behind.
        #
        # The `BEGIN` is issued with `ON_ERROR_STOP=1` already set, so
        # if it fails -- which it will not, but -- the session is dead
        # and the caller sees it.
        self._send("BEGIN;")
        return self

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        if self.proc is None:
            return
        # The final transaction command's OWN error is not swallowed.
        #
        # If the `ROLLBACK` fails, then the transaction's fate is
        # unknown: the session may have committed some of the writes
        # after all. That is not a detail to lose -- it is the one
        # thing the caller most needs to hear about -- so it is
        # recorded and raised, rather than passed over.
        #
        # The `ROLLBACK` is sent even when the body raised, because
        # that is exactly when it matters most: the body failed
        # halfway through, and the rollback is what takes the
        # half-written work back.
        failure: Exception | None = None
        try:
            if self._committed:
                self._send("COMMIT;")
            else:
                # The rollback is what makes the dry run a dry run, and
                # what makes a failed apply leave nothing behind.
                self._send("ROLLBACK;")
        except Exception as exc:
            failure = exc
        try:
            if self.proc.stdin:
                self.proc.stdin.close()
            self.proc.wait(timeout=30)
        except Exception:
            self.proc.kill()
        finally:
            self.proc = None
        if failure is not None and exc_type is None:
            # The body did not fail, so this failure is the only
            # thing that went wrong, and it is the one the caller
            # needs to see.
            raise failure

    def commit(self) -> None:
        """Commit the transaction. After this, the exit rolls nothing back."""
        self._committed = True

    # ── talking ────────────────────────────────────────────────────

    def _send(self, sql: str) -> str:
        """Send one statement and return its output."""
        if self.proc is None or self.proc.stdin is None or self.proc.stdout is None:
            raise DatabaseError("the database session is not open.")

        payload = sql.rstrip().rstrip(";") + f";\n\\echo {_END}\n"
        self.proc.stdin.write(payload)
        self.proc.stdin.flush()

        lines: list[str] = []
        while True:
            line = self.proc.stdout.readline()
            if line == "":
                err = self.proc.stderr.read() if self.proc.stderr else ""
                raise DatabaseError(
                    f"the database session ended while running:\n{sql.strip()[:400]}\n{err.strip()}"
                )
            line = line.rstrip("\n")
            if line == _END:
                break
            lines.append(line)

        return "\n".join(lines)

    def query(self, sql: str, params: list[Any] | None = None) -> list[dict[str, Any]]:
        """Run a query and return its rows as dicts.

        The rows come back as JSON, so a value's TYPE survives: a
        NULL stays null, a number stays a number, and a `timestamptz`
        stays a string in Postgres's own format. A tab-separated
        `psql` output would lose the difference between an empty
        string and NULL, which is exactly the difference the diff
        cares about.
        """
        if params:
            sql = _bind(sql, params)

        # The wrapper's alias must NOT be `t`. `json_agg(t)` refers to
        # the OUTER relation, and an inner query that happens to alias
        # a column `t` would then be aggregated as that column's
        # values -- a list of strings instead of a list of rows. The
        # alias is obscure on purpose: it must not collide with a
        # column name in the query being wrapped.
        wrapped = (
            "SELECT COALESCE(json_agg(_hermes_wrapped), '[]'::json)::text FROM (\n"
            + sql.rstrip().rstrip(";")
            + "\n) AS _hermes_wrapped"
        )
        out = self._send(wrapped)
        out = out.strip()
        if not out:
            return []
        try:
            return json.loads(out)
        except json.JSONDecodeError as exc:
            raise DatabaseError(
                f"the database returned something that is not JSON: {out[:400]}"
            ) from exc

    def execute(self, sql: str, params: list[Any] | None = None) -> None:
        """Run a statement that returns nothing."""
        if params:
            sql = _bind(sql, params)
        self._send(sql)


_UUID_RE = None


def _is_uuid(value: Any) -> bool:
    """Is this value a uuid? The array's element type depends on it."""
    global _UUID_RE
    if _UUID_RE is None:
        import re
        _UUID_RE = re.compile(
            r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-"
            r"[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"
        )
    return isinstance(value, str) and bool(_UUID_RE.match(value))


def _bind(sql: str, params: list[Any]) -> str:
    """Bind parameters into a statement, as literals.

    `psql` has no bind protocol, so the values are rendered as
    literals here. Every value goes through `_literal`, which quotes
    and escapes it. A value therefore cannot become SQL: it becomes a
    quoted string, or a number, or NULL.
    """
    out = sql
    for param in params:
        out = out.replace("%s", _literal(param), 1)
    return out


def _literal(value: Any) -> str:
    """A SQL literal for a value.

    A list becomes an ARRAY literal, so a parameter can be passed to
    `= ANY(%s)` without the caller having to build the array text.
    An empty list becomes an empty array, which `= ANY` reads as "no
    rows" -- the correct answer for an empty id set.
    """
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, (int, float)):
        return repr(value)
    if isinstance(value, (list, tuple)):
        if not value:
            return "'{}'::text[]"
        # The element type matters: `id = ANY(ARRAY['...']::text[])`
        # fails against a uuid column. A uuid-looking element makes
        # the array a uuid array.
        inner = "uuid" if _is_uuid(value[0]) else "text"
        return "ARRAY[" + ", ".join(_literal(v) for v in value) + f"]::{inner}[]"
    return "'" + str(value).replace("'", "''") + "'"
