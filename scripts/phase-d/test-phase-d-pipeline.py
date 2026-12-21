#!/usr/bin/env python3
"""Self-tests for the Phase D autonomous batch pipeline (`scripts/phase-d/`)."""

from __future__ import annotations

import importlib.util
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
NEXT_BATCH = REPO / "scripts" / "phase-d" / "next-batch.py"
STAMP_VERIFY = REPO / "scripts" / "phase-d" / "stamp-and-verify.py"

spec = importlib.util.spec_from_file_location("stamp_and_verify", STAMP_VERIFY)
assert spec and spec.loader
sv = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sv)

checks = 0
failures: list[str] = []


def check(cond: bool, name: str, detail: str = "") -> None:
    global checks
    checks += 1
    if cond:
        print(f"  ok   {name}")
    else:
        print(f"  FAIL {name}: {detail}")
        failures.append(name)


def main() -> int:
    # 1. next-batch.py --json runs cleanly and picks 3 unbundled dishes
    proc = subprocess.run(
        [sys.executable, str(NEXT_BATCH), "--size", "3", "--json"],
        capture_output=True,
        text=True,
    )
    check(proc.returncode == 0, "next-batch.py exits 0", proc.stderr)
    data = json.loads(proc.stdout)
    check(len(data["slugs"]) == 3, "next-batch.py returns 3 slugs", str(data.get("slugs")))
    check(data["batch_number"] >= 14, "next-batch.py computes batch number >= 14", str(data))
    check(
        all(not (REPO / "docs" / "bundles" / f"{s}.depth.yaml").exists() for s in data["slugs"]),
        "none of the picked slugs already have a bundle",
    )

    # 2. inspect_bundle passes on real Batch 13 bundles
    summary, errs = sv.inspect_bundle("baba-ganoush", repo=REPO)
    check(not errs, "inspect_bundle passes on real baba-ganoush bundle", str(errs))
    check(summary.get("notes_count") == 19, "baba-ganoush note count is 19", str(summary))
    check(summary.get("sources_count") == 3, "baba-ganoush source count is 3", str(summary))

    # 3. inspect_bundle refuses orphan capture files
    with tempfile.TemporaryDirectory() as tmp:
        tmp_repo = Path(tmp)
        (tmp_repo / "docs" / "bundles").mkdir(parents=True)
        (tmp_repo / "docs" / "research-pilot-phase5" / "baba-ganoush-captures").mkdir(parents=True)
        (tmp_repo / "scripts").mkdir(parents=True)
        shutil.copy(REPO / "docs" / "bundles" / "baba-ganoush.depth.yaml", tmp_repo / "docs" / "bundles")
        for f in (REPO / "docs" / "research-pilot-phase5" / "baba-ganoush-captures").glob("*.txt"):
            shutil.copy(f, tmp_repo / "docs" / "research-pilot-phase5" / "baba-ganoush-captures")
        shutil.copy(REPO / "scripts" / "check-bundle-locators.py", tmp_repo / "scripts")
        shutil.copytree(REPO / "scripts" / "lib", tmp_repo / "scripts" / "lib")

        # Add an orphan capture
        (tmp_repo / "docs" / "research-pilot-phase5" / "baba-ganoush-captures" / "s99-orphan.txt").write_text("unused\n")
        _, errs_orphan = sv.inspect_bundle("baba-ganoush", repo=tmp_repo)
        check(
            any("orphan capture" in e for e in errs_orphan),
            "inspect_bundle refuses orphan capture file",
            str(errs_orphan),
        )

        # Remove orphan, inject Wikipedia URL into bundle, verify refusal
        (tmp_repo / "docs" / "research-pilot-phase5" / "baba-ganoush-captures" / "s99-orphan.txt").unlink()
        bpath = tmp_repo / "docs" / "bundles" / "baba-ganoush.depth.yaml"
        btext = bpath.read_text(encoding="utf-8").replace(
            "https://grammarphobia.com/blog/2012/03/baba-ganoush.html",
            "https://en.wikipedia.org/wiki/Baba_ghanoush",
        )
        bpath.write_text(btext, encoding="utf-8")
        _, errs_wiki = sv.inspect_bundle("baba-ganoush", repo=tmp_repo)
        check(
            any("Wikipedia" in e for e in errs_wiki),
            "inspect_bundle refuses Wikipedia source URL",
            str(errs_wiki),
        )

    if failures:
        print(f"\nFAILED ({len(failures)}/{checks})")
        return 1
    print(f"\nALL PHASE D PIPELINE TESTS PASSED ({checks} checks)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
