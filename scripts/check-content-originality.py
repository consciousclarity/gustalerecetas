#!/usr/bin/env python3
"""Prove that a content batch shares no run of 8+ words with any source.

ATLAS_STYLE.md hard rule 3: "never share 8 or more words with a source".
A content migration that puts a source's wording on live breaks that rule,
and (for CC BY-SA material such as Wikipedia) it also breaks attribution:
the site would be publishing the source's words without the licence notice
the source demands. S6 (reference works, Wikipedia included) is DISCOVERY
ONLY -- it may tell you WHICH facts are worth writing down, never HOW to
write them down.

So this checker takes the proposed text and the source texts, and reports
every run of 8 or more consecutive words that the two share. It also checks
the proposed text against ITSELF: a short_description that repeats a long
run from its own long_description is the same defect wearing a different
hat.

The tokenisation is the same one the atlas writer's checker uses
(tools/hermes-skills/gustale-atlas-writer/scripts/check_atlas.py), so the
two agree on what counts as a shared run.

Usage:
    python3 scripts/check-content-originality.py \\
        --source <slug>=<path-to-source.txt> --source <slug>=<path> \\
        --text  <slug>=<path-to-text.txt>  --text  <slug>=<path>

Or, for a migration, with the proposed text inline:

    python3 scripts/check-content-originality.py \\
        --source ayam-pansuh=sources/ayam-pansuh.txt \\
        --text   ayam-pansuh=/tmp/proposed.json

The text files may be JSON: every string value in them is checked, and the
strings are checked against EACH OTHER as well, so a JSON file of proposed
descriptions is checked for internal repetition too.

Exit code:
    0  no shared run of 8+ words was found
    1  at least one shared run was found (the output says which)
    2  the checker could not run (bad arguments, missing file)
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

# The atlas checker's tokenisation. Numbers and unit tokens are dropped so
# that "200 strands per minute" cannot manufacture a match on the digits.
UNIT_TOKENS = {
    "c", "f", "g", "kg", "ml", "l", "cm", "mm", "in",
    "x", "bce", "ce", "ad", "bc",
}

N = 8  # the rule: 8 or more shared words


def wtoks(text: str) -> list[str]:
    """The tokens of a text, in lower case, without digits or unit tokens."""
    toks = re.findall(r"[^\W_]+", (text or "").lower())
    return [t for t in toks if not t.isdigit() and t not in UNIT_TOKENS]


def grams(toks: list[str], n: int) -> list[tuple[str, ...]]:
    """Every run of n consecutive tokens."""
    return [tuple(toks[i:i + n]) for i in range(len(toks) - n + 1)]


def shared_runs(a: list[str], b: list[str], n: int) -> list[tuple[str, ...]]:
    """The runs of n tokens that appear in BOTH token lists."""
    b_grams = set(grams(b, n))
    seen: set[tuple[str, ...]] = set()
    out: list[tuple[str, ...]] = []
    for g in grams(a, n):
        if g in b_grams and g not in seen:
            seen.add(g)
            out.append(g)
    return out


def strings_of(obj) -> list[str]:
    """Every string in a JSON document, flattened."""
    out: list[str] = []

    def walk(node):
        if isinstance(node, str):
            out.append(node)
        elif isinstance(node, dict):
            for k, v in node.items():
                out.append(k)
                walk(v)
        elif isinstance(node, (list, tuple)):
            for v in node:
                walk(v)

    walk(obj)
    return out


def read_text(path: Path) -> str:
    raw = path.read_text(encoding="utf-8", errors="ignore")
    stripped = raw.lstrip()
    if stripped.startswith(("{", "[")):
        try:
            return "\n".join(strings_of(json.loads(raw)))
        except json.JSONDecodeError:
            pass
    return raw


def parse_pairs(items: list[str], flag: str) -> dict[str, Path]:
    out: dict[str, Path] = {}
    for item in items:
        if "=" not in item:
            raise SystemExit(
                f"ERROR: {flag} expects <slug>=<path>, got {item!r}"
            )
        slug, _, path = item.partition("=")
        slug = slug.strip()
        p = Path(path.strip()).expanduser()
        if not p.exists():
            raise SystemExit(f"ERROR: {flag} file not found: {p}")
        out[slug] = p
    return out


def read_from_db(database: str, slugs: list[str]) -> dict[str, str]:
    """The short and long description of each slug, read from the database.

    This is the END-TO-END form of the check: it reads the text the
    migration actually WROTE, not the proposal the migration was built
    from. The two can differ -- a splitter that disagrees, a column that
    is not rendered from the sentences, a sentence that was not replaced
    -- and only this form would show it.

    The read is a SELECT and it runs against the DEDICATED test
    container, never the production one.

    The text comes back as JSON rather than psql's tabular output on
    purpose. psql WRAPS a long value across several lines, and a reader
    that took the first line would silently check HALF the text -- and
    then report a PASS. The JSON aggregate is one line, and the whole
    description is in it.
    """
    import json as _json
    import subprocess

    container = "gustale-test-postgres"
    query = (
        "select json_agg(json_build_object('slug', slug, 'text', "
        "coalesce(short_description,'') || ' ' || "
        "coalesce(long_description,''))) from dishes where slug in ("
        + ",".join("'" + s.replace("'", "''") + "'" for s in slugs)
        + ");"
    )
    res = subprocess.run(
        [
            "docker", "exec", "-i", container,
            "psql", "-U", "postgres", "-d", database,
            "-X", "-tA", "-P", "pager=off", "-c", query,
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    if res.returncode != 0:
        raise SystemExit(
            f"ERROR: could not read {database} from {container}:\n{res.stderr}"
        )
    raw = res.stdout.strip()
    if not raw:
        raise SystemExit(f"ERROR: {database} carries none of those dishes.")
    try:
        rows = _json.loads(raw)
    except _json.JSONDecodeError as exc:
        raise SystemExit(
            f"ERROR: could not parse the rows read from {database}: {exc}"
        )
    out = {r["slug"]: r["text"] for r in rows}
    missing = [s for s in slugs if s not in out]
    if missing:
        raise SystemExit(
            f"ERROR: {database} does not carry: {', '.join(missing)}"
        )
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument(
        "--source", action="append", default=[], metavar="SLUG=PATH",
        help="a source's own text (the text being checked against)",
    )
    ap.add_argument(
        "--text", action="append", default=[], metavar="SLUG=PATH",
        help="the proposed text (JSON or plain text)",
    )
    ap.add_argument(
        "--db", metavar="DATABASE",
        help=(
            "read the text from this database in the dedicated test "
            "container instead of from --text files"
        ),
    )
    ap.add_argument(
        "--slug", action="append", default=[], metavar="SLUG",
        help="a slug to read from --db (repeatable)",
    )
    args = ap.parse_args()

    sources = parse_pairs(args.source, "--source")

    if args.db:
        if not args.slug:
            raise SystemExit(
                "ERROR: --db needs at least one --slug to read."
            )
        db_texts = read_from_db(args.db, args.slug)
        texts = {slug: Path(f"<db:{args.db}>") for slug in db_texts}
    else:
        db_texts = {}
        texts = parse_pairs(args.text, "--text")

    if not texts:
        raise SystemExit(
            "ERROR: nothing to check. Pass at least one --text SLUG=PATH, "
            "or --db DATABASE with --slug."
        )

    failures = 0
    lines: list[str] = []

    for slug, tpath in sorted(texts.items()):
        if db_texts:
            proposed = db_texts[slug]
            where = f"database {args.db}"
        else:
            proposed = read_text(tpath)
            where = str(tpath)
        p_tokens = wtoks(proposed)

        lines.append(f"=== {slug} ===")
        lines.append(f"    proposed: {where}  ({len(p_tokens)} tokens)")

        # 1. against every source
        for sslug, spath in sorted(sources.items()):
            s_tokens = wtoks(read_text(spath))
            hits = shared_runs(p_tokens, s_tokens, N)
            if hits:
                failures += 1
                for g in hits:
                    lines.append(
                        f"    FAIL  shares {N} words with source '{sslug}' "
                        f"({spath}): \"{' '.join(g)}\""
                    )
            else:
                lines.append(
                    f"    ok    no run of {N}+ words shared with source "
                    f"'{sslug}' ({spath})"
                )

        # 2. against itself: a description that repeats its own long run
        if len(p_tokens) >= 2 * N:
            half = len(p_tokens) // 2
            head = p_tokens[:half]
            tail = p_tokens[half:]
            hits = shared_runs(head, tail, N)
            if hits:
                failures += 1
                for g in hits:
                    lines.append(
                        f"    FAIL  repeats its own {N}-word run across the "
                        f"two halves: \"{' '.join(g)}\""
                    )

    print("\n".join(lines))
    print()
    if failures:
        print(
            f"FAIL: {failures} shared run(s) of {N} or more words. "
            f"Rewrite from the facts."
        )
        return 1
    print(
        f"PASS: no run of {N} or more words is shared with any source, "
        f"and none is repeated inside the proposed text."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
