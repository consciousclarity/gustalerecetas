#!/usr/bin/env python3
"""
Phase D Single-Command Batch Gate & Stamper (`scripts/phase-d/stamp-and-verify.py`).

Validates a set of newly authored Phase D depth bundles end-to-end and, with
`--write`, idempotently stamps their exact sha256 bindings into:
  - `scripts/live-declared-changes.txt`
  - `scripts/test-bundle-practice-notes.py` (`NOT_PUBLISHED_BUNDLES`)
  - `docs/BUNDLE-RECEIPT-phase-d-batch<N>.md` (only if missing or `--overwrite-receipt`)

Then runs the complete Phase D verification suite so an autonomous agent gets a
single green/red gate before pushing its PR.

Usage:
  python3 scripts/phase-d/stamp-and-verify.py --batch 15 --slugs bubur-ayam,butter-chicken,cacio-e-pepe
  python3 scripts/phase-d/stamp-and-verify.py --batch 15 --slugs bubur-ayam,butter-chicken,cacio-e-pepe --write
"""

from __future__ import annotations

import argparse
import hashlib
import re
import subprocess
import sys
from collections import Counter
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "scripts"))

from lib.bundle import load_bundle  # noqa: E402

BANNED_CLASSES = frozenset({"S6", "S7"})
WIKIPEDIA_RE = re.compile(r"wikipedia\.org", re.IGNORECASE)


def inspect_bundle(slug: str, repo: Path = REPO) -> tuple[dict, list[str]]:
    errors: list[str] = []
    bundle_path = repo / "docs" / "bundles" / f"{slug}.depth.yaml"
    captures_dir = repo / "docs" / "research-pilot-phase5" / f"{slug}-captures"

    if not bundle_path.exists():
        return {}, [f"{slug}: missing bundle file {bundle_path.relative_to(repo)}"]
    if not captures_dir.exists():
        return {}, [
            f"{slug}: missing captures directory {captures_dir.relative_to(repo)}"
            " (captures are private, Rule 13: run `bash scripts/sync-captures.sh`)"
        ]

    try:
        bundle = load_bundle(str(bundle_path))
    except Exception as exc:
        return {}, [f"{slug}: bundle parse error: {exc}"]

    digest = hashlib.sha256(bundle_path.read_bytes()).hexdigest()
    sources = list(bundle.sources)
    notes = list(bundle.practice_notes)

    if not sources:
        errors.append(f"{slug}: declares zero sources")
    if not notes:
        errors.append(f"{slug}: declares zero practice_notes")

    declared_keys = {s.key for s in sources}
    cited_keys = {n.source for n in notes if n.source}
    uncited = sorted(declared_keys - cited_keys)
    if uncited:
        errors.append(f"{slug}: declared source(s) never cited by any note: {uncited}")

    for s in sources:
        sclass = (getattr(s, "source_class", None) or "").upper()
        if sclass in BANNED_CLASSES:
            errors.append(f"{slug}: source {s.key} has disallowed class {sclass}")
        url = getattr(s, "url", None) or ""
        if WIKIPEDIA_RE.search(url):
            errors.append(f"{slug}: source {s.key} points to Wikipedia ({url})")

    capture_files = {p.stem for p in captures_dir.glob("*.txt")}
    missing_captures = sorted(declared_keys - capture_files)
    orphan_captures = sorted(capture_files - declared_keys)
    if missing_captures:
        errors.append(f"{slug}: missing capture file(s) for declared sources: {missing_captures}")
    if orphan_captures:
        errors.append(f"{slug}: orphan capture file(s) not declared in bundle: {orphan_captures}")

    # Run the official verbatim locator & reader-leak checker
    loc_proc = subprocess.run(
        [
            sys.executable,
            str(repo / "scripts" / "check-bundle-locators.py"),
            "--bundle",
            str(bundle_path),
            "--research",
            str(captures_dir),
        ],
        capture_output=True,
        text=True,
    )
    if loc_proc.returncode != 0:
        errors.append(
            f"{slug}: locator/reader-leak check failed:\n"
            f"{(loc_proc.stdout + loc_proc.stderr).strip()}"
        )

    kinds = Counter(n.kind for n in notes)
    prep_dims = Counter(n.dimension for n in notes if n.kind == "preparation")
    single_dims = sorted(d for d, count in prep_dims.items() if count == 1)

    summary = {
        "slug": slug,
        "name": getattr(bundle, "dish_name", None) or slug,
        "bundle_rel": f"docs/bundles/{slug}.depth.yaml",
        "sha256": digest,
        "notes_count": len(notes),
        "sources_count": len(sources),
        "kinds": dict(kinds),
        "single_item_dimensions": single_dims,
        "source_classes": [getattr(s, "source_class", "") or "?" for s in sources],
        "source_titles": [s.title for s in sources],
        "source_languages": [getattr(s, "language", "") or "?" for s in sources],
    }
    return summary, errors


def update_declared_changes(summaries: list[dict], repo: Path = REPO) -> None:
    decl_path = repo / "scripts" / "live-declared-changes.txt"
    text = decl_path.read_text(encoding="utf-8")

    for item in summaries:
        slug = item["slug"]
        digest = item["sha256"]
        n_notes = item["notes_count"]
        n_sources = item["sources_count"]

        block = (
            f"# ── {slug}: the Phase D depth bundle {'─' * max(4, 38 - len(slug))}\n"
            f"#\n"
            f"# `{item['bundle_rel']}`.\n"
            f"#\n"
            f"# Inserts {n_notes} practice-note rows and {n_sources} source rows, and updates\n"
            f"# nothing: every row is new, so the per-action counts are inserts alone.\n"
            f"bundle:{digest}  dish_practice_notes +{n_notes} +0 +0\n"
            f"bundle:{digest}  sources +{n_sources} +0 +0\n"
        )

        # Replace existing block for this slug if present (idempotent re-stamp after review edits)
        pattern = re.compile(
            rf"# ── {re.escape(slug)}: the Phase D depth bundle.*?(?=\n# ── |\Z)",
            re.DOTALL,
        )
        if pattern.search(text):
            text = pattern.sub(block.rstrip("\n"), text, count=1)
        else:
            if not text.endswith("\n"):
                text += "\n"
            text += "\n" + block

    decl_path.write_text(text, encoding="utf-8")


def update_not_published_bundles(batch_num: int, slugs: list[str], repo: Path = REPO) -> None:
    test_path = repo / "scripts" / "test-bundle-practice-notes.py"
    text = test_path.read_text(encoding="utf-8")

    m = re.search(r"NOT_PUBLISHED_BUNDLES\s*=\s*frozenset\(\s*\{(.*?)\}\s*\)", text, re.DOTALL)
    if not m:
        raise RuntimeError("Could not locate NOT_PUBLISHED_BUNDLES in test-bundle-practice-notes.py")

    inner = m.group(1)
    missing = [f"{s}.depth.yaml" for s in slugs if f'"{s}.depth.yaml"' not in inner]
    if not missing:
        return

    addition = f"        # ── Batch {batch_num}: bound before its apply, published after it ────────\n"
    for fname in missing:
        addition += f'        "{fname}",\n'

    new_inner = inner.rstrip() + "\n" + addition + "    "
    updated = text[: m.start(1)] + new_inner + text[m.end(1) :]
    test_path.write_text(updated, encoding="utf-8")


def write_receipt(batch_num: int, summaries: list[dict], repo: Path = REPO, overwrite: bool = False) -> Path:
    receipt_path = repo / "docs" / f"BUNDLE-RECEIPT-phase-d-batch{batch_num}.md"
    if receipt_path.exists() and not overwrite:
        return receipt_path

    slugs_str = ", ".join(s["slug"] for s in summaries)
    cols = " | ".join(s["slug"] for s in summaries)
    sep = "|".join(["---"] * (len(summaries) + 1))
    artefacts = " | ".join(f"`{s['bundle_rel']}`" for s in summaries)
    digests = " | ".join(f"`{s['sha256']}`" for s in summaries)
    effects = " | ".join(
        f"`dish_practice_notes` **+{s['notes_count']}**, `sources` **+{s['sources_count']}**"
        for s in summaries
    )
    zeros = " | ".join("0 / 0" for _ in summaries)
    kinds_row = " | ".join(
        f"{s['kinds'].get('preparation', 0)} prep · "
        f"{s['kinds'].get('sensory', 0)} sensory · "
        f"{s['kinds'].get('at_the_table', 0)} table · "
        f"{s['kinds'].get('question', 0)} question · "
        f"{s['kinds'].get('present_day', 0)} present-day · "
        f"{s['kinds'].get('study', 0)} study"
        for s in summaries
    )
    caps_row = " | ".join(str(s["sources_count"]) for s in summaries)

    source_rows = "\n".join(
        f"| {s['slug']} | {', '.join(s['source_titles'])} | {', '.join(s['source_classes'])} | {', '.join(s['source_languages'])} |"
        for s in summaries
    )

    body = f"""# BUNDLE RECEIPT — phase-d-batch{batch_num}: {slugs_str}

**NOT APPLIED TO LIVE.** This receipt records {len(summaries)} Phase D depth bundle(s) —
Batch {batch_num} — validated by `scripts/phase-d/stamp-and-verify.py` and bound in
`scripts/live-declared-changes.txt`. **Live was not written to.** The bundles are
listed in `NOT_PUBLISHED_BUNDLES` in `scripts/test-bundle-practice-notes.py`
until applied and graduated by production ops.

## THE ARTEFACTS

| | {cols} |
|{sep}|
| Artefact | {artefacts} |
| sha256 | {digests} |
| Effect | {effects} |
| Updates / deletes | {zeros} |
| Notes by kind | {kinds_row} |
| Captures | {caps_row} |

## THE SOURCES

| bundle | sources | classes | languages |
|---|---|---|---|
{source_rows}

Zero Wikipedia (S6) or unverified (S7) sources. Every declared source is cited by
at least one note and matches its capture file 1:1.
"""
    receipt_path.write_text(body, encoding="utf-8")
    return receipt_path


def run_repo_validators(repo: Path = REPO) -> list[str]:
    scripts = [
        "scripts/test-bundle-parser.py",
        "scripts/test-bundle-practice-notes.py",
        "scripts/test-bundle-declarations.py",
        "scripts/check-declared-changes-bind-to-files.py",
        "scripts/validate-migration-manifest.py",
        "scripts/test-check-bundle-locators.py",
    ]
    failures: list[str] = []
    for rel in scripts:
        proc = subprocess.run([sys.executable, str(repo / rel)], capture_output=True, text=True)
        if proc.returncode != 0:
            failures.append(f"{rel} FAILED:\n{(proc.stdout + proc.stderr).strip()}")
        else:
            print(f"  ok   {rel}")
    return failures


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate and optionally stamp a Phase D batch.")
    parser.add_argument("--batch", type=int, required=True, help="Batch number (e.g. 15)")
    parser.add_argument("--slugs", type=str, required=True, help="Comma-separated dish slugs in this batch")
    parser.add_argument("--write", action="store_true", help="Stamp declarations, NOT_PUBLISHED_BUNDLES, and receipt")
    parser.add_argument("--overwrite-receipt", action="store_true", help="Overwrite existing batch receipt")
    parser.add_argument("--skip-suite", action="store_true", help="Skip full repo Python validator suite")
    args = parser.parse_args(argv)

    slugs = [s.strip() for s in args.slugs.split(",") if s.strip()]
    if not slugs:
        print("FAIL: --slugs must list at least one dish slug", file=sys.stderr)
        return 1

    all_errors: list[str] = []
    summaries: list[dict] = []

    print(f"=== PHASE D BATCH {args.batch}: INSPECTING {len(slugs)} BUNDLE(S) ===")
    for slug in slugs:
        summary, errs = inspect_bundle(slug)
        if errs:
            all_errors.extend(errs)
        else:
            summaries.append(summary)
            print(
                f"  ok   {slug}: +{summary['notes_count']} notes, "
                f"+{summary['sources_count']} sources, sha256={summary['sha256'][:12]}…"
            )
            if summary["single_item_dimensions"]:
                print(
                    f"  note {slug}: single-item preparation dimension(s) "
                    f"(renders as list, not comparison): {summary['single_item_dimensions']}"
                )

    if all_errors:
        print("\nFAIL — bundle inspection errors:")
        for e in all_errors:
            print(f"  - {e}")
        return 1

    if args.write:
        print("\n=== STAMPING DECLARATIONS, NOT_PUBLISHED_BUNDLES & RECEIPT ===")
        update_declared_changes(summaries)
        update_not_published_bundles(args.batch, slugs)
        receipt = write_receipt(args.batch, summaries, overwrite=args.overwrite_receipt)
        print(f"  ok   updated scripts/live-declared-changes.txt")
        print(f"  ok   updated scripts/test-bundle-practice-notes.py")
        print(f"  ok   receipt at {receipt.relative_to(REPO)}")

    if not args.skip_suite:
        print("\n=== RUNNING REPO PHASE D VALIDATORS ===")
        suite_failures = run_repo_validators()
        if suite_failures:
            print("\nFAIL — repo validator failures:")
            for f in suite_failures:
                print(f)
            return 1

    print(f"\nALL PHASE D BATCH {args.batch} CHECKS PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
