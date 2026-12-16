#!/usr/bin/env python3
"""Tests for the v3 rules in check_recipe.py (the Gustale method).

Run: python3 test_check_recipe.py
Each case takes the worked example, breaks one rule, and expects the checker
to report it. The unbroken example must PASS.
"""
import copy
import json
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
CHECK = HERE / "check_recipe.py"
EXAMPLE = json.loads((HERE.parent / "examples" / "joulutorttu-pinwheel.json").read_text(encoding="utf-8"))


def run(rec):
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as f:
        json.dump(rec, f, ensure_ascii=False)
        path = f.name
    out = subprocess.run([sys.executable, str(CHECK), path, "--only-locale", "en"],
                         capture_output=True, text=True)
    Path(path).unlink()
    return out.returncode, out.stdout


def case(name, mutate, expect_code, expect_text):
    rec = copy.deepcopy(EXAMPLE)
    mutate(rec)
    code, out = run(rec)
    ok = code == expect_code and (expect_text is None or expect_text in out)
    print(("ok   " if ok else "FAIL ") + name)
    if not ok:
        print(f"     expected exit {expect_code} with {expect_text!r}; got exit {code}:\n" + out[-800:])
    return ok


def only_two_qualified(r):
    for s in r["sources"][2:]:
        s["role"] = "reference"


def one_source_recipe(r):
    for d in r["method_decisions"]:
        d["source_ids"] = ["src-worldfood"]
        d.pop("alternatives", None)
        d["basis"] = "consensus"


def safety_by_consensus(r):
    r["method_decisions"].append({"key": "d-safety", "topic": "safety", "choice": "Cook to 75 °C inside",
                                  "basis": "consensus", "source_ids": ["src-worldfood"],
                                  "reason": "Most sources say so."})


def cooked_by_agent(r):
    r["kitchen_tested"] = {"status": "cooked", "cooked_by": "hermes", "cooked_on": "2026-12-16"}


def cooked_without_who(r):
    r["kitchen_tested"] = {"status": "cooked"}


def high_with_two_sources(r):
    only_two_qualified(r)
    r["agent"]["confidence"] = "HIGH"


def consensus_outvoted(r):
    d = r["method_decisions"][4]  # d-oven: 2 sources, 1 alternative
    d["alternatives"][0]["source_ids"] = ["src-valio", "src-taras", "src-curious"]


def unknown_step(r):
    r["method_decisions"][0]["applies_to"]["steps"] = ["s99"]


def no_decision_log(r):
    del r["method_decisions"]


def old_base_field(r):
    r["base_source_id"] = "src-worldfood"


results = [
    case("the worked example passes", lambda r: None, 0, "PASS"),
    case("fewer than 3 independent qualified sources", only_two_qualified, 1, "at least 3 independent qualified sources"),
    case("one source's recipe in new words", one_source_recipe, 1, "that is that source's recipe"),
    case("safety decided by consensus", safety_by_consensus, 1, "food-safety authority"),
    case("'cooked' set by an agent", cooked_by_agent, 1, "only a person"),
    case("'cooked' without who and when", cooked_without_who, 1, "needs cooked_by and cooked_on"),
    case("HIGH with two sources", high_with_two_sources, 1, "HIGH needs at least 3"),
    case("consensus that the sources outvote", consensus_outvoted, 1, "basis consensus"),
    case("decision on an unknown step", unknown_step, 1, "unknown step"),
    case("no decision log", no_decision_log, 1, "method_decisions"),
    case("the retired base_source_id", old_base_field, 1, "base_source_id"),
]
print(f"\n{sum(results)}/{len(results)} passed")
sys.exit(0 if all(results) else 1)
