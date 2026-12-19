#!/usr/bin/env python3
"""Unit tests for scripts/check-bundle-locators.py.

Proves that every word in a locator clause must appear in its capture:
token-prefix shrinking cannot let typos ("por excellence" vs "por excelencia")
or fabricated trailing text pass silently, while legitimate normalisation
(mid-sentence case flip, markdown link flattening, trailing punctuation on a
truncated clause, ellipsis joins) still resolves.
"""

from __future__ import annotations

import importlib.util
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location(
    "check_bundle_locators", os.path.join(HERE, "check-bundle-locators.py")
)
assert spec is not None and spec.loader is not None
cbl = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cbl)

_failures: list[str] = []
_checks = 0


def check(ok: bool, label: str, detail: str = "") -> None:
    global _checks
    _checks += 1
    if ok:
        print(f"  ok   {label}")
    else:
        print(f"  FAIL {label}")
        if detail:
            print(f"       {detail}")
        _failures.append(label)


def main() -> int:
    print("LOCATOR CHECKER -- strict clause matching (no prefix bypass)")
    print("")

    # 1. Verbatim match
    ok, how = cbl.resolve(
        "La bandeja paisa es el plato típico por excelencia de Antioquia.",
        "En Colombia, La bandeja paisa es el plato típico por excelencia de Antioquia.",
    )
    check(ok, "verbatim locator resolves", how)

    # 2. The exact Batch 11 regression: "por excellence" vs "por excelencia"
    ok, how = cbl.resolve(
        "La bandeja paisa es el plato típico por excellence de Antioquia.",
        "En Colombia, La bandeja paisa es el plato típico por excelencia de Antioquia.",
    )
    check(not ok, "REFUSES word typo after valid prefix ('por excellence' vs 'por excelencia')", how)

    # 3. Fabricated trailing words after a valid leading phrase
    ok, how = cbl.resolve(
        "Simmered slowly and gently, the chickpeas take on a velvety, creamy consistency and a smoky finish.",
        "Simmered slowly and gently, the chickpeas take on a velvety, creamy consistency. We polish them off.",
    )
    check(not ok, "REFUSES fabricated tail appended to valid prefix", how)

    # 4. Single-character typo inside clause ("quipes" vs "quips")
    ok, how = cbl.resolve(
        "It is a classic dish, quipes food historian Pushpesh Pant.",
        "It is a classic dish, quips food historian Pushpesh Pant.",
    )
    check(not ok, "REFUSES single-character word typo ('quipes' vs 'quips')", how)

    # 5. Trailing period added to a mid-sentence quote (comma/colon in capture)
    ok, how = cbl.resolve(
        "para que todos los ingredientes puedan caber.",
        "es servida en una bandeja grande, para que todos los ingredientes puedan caber, pues sin duda es abundante.",
    )
    check(ok, "accepts trailing period on mid-sentence quote ending at comma", how)

    ok, how = cbl.resolve(
        "manuale scritto da Giovanni Felice Luraschi. … Ciò che possiamo notare nella ricetta ottocentesca.",
        "È il 1829, manuale scritto da Giovanni Felice Luraschi: fu lui a codificare. Ciò che possiamo notare nella ricetta ottocentesca è l'assenza del vino.",
    )
    check(ok, "accepts ellipsis join with trailing period replacing colon", how)

    # 6. Mid-sentence lower-case start against capitalised capture
    ok, how = cbl.resolve(
        "simmered slowly and gently, the chickpeas take on a velvety texture.",
        "Simmered slowly and gently, the chickpeas take on a velvety texture.",
    )
    check(ok, "accepts mid-sentence lower-case start against capitalised capture", how)

    # 7. Out-of-order clauses across ellipsis are refused
    ok, how = cbl.resolve(
        "The second sentence appears later in the capture. … The first sentence appears earlier in the capture.",
        "The first sentence appears earlier in the capture. Some middle text. The second sentence appears later in the capture.",
    )
    check(not ok, "REFUSES out-of-order clauses across ellipsis", how)

    print("")
    if _failures:
        print(f"LOCATOR CHECKER TESTS FAILED -- {len(_failures)} failure(s)")
        return 1
    print(f"LOCATOR CHECKER TESTS PASSED ({_checks} checks)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
