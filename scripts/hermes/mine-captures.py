#!/usr/bin/env python3
"""Mine the tom-yum captures for practice-note locator candidates.

This is the AUTHORING aid, not the gate. It slices each capture into
sentences and reports the ones that look practice-relevant, so a
candidate can be chosen by MEANING rather than by trusting a summary.

Every candidate it prints is VERIFIED byte-exactly against its capture
as it is printed, and the verification is the same fold the gate uses.
So a candidate that this prints is a candidate the gate will accept --
provided it still says what the note needs it to say.

Usage:
    python3 scripts/hermes/mine-captures.py --research <dir> [--grep TERM]
"""
from __future__ import annotations

import argparse
import importlib.util
import os
import re
import sys

_GATE = os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "..", "check-bundle-locators.py"
)
# The gate imports `lib.bundle`, which lives beside it under `scripts/`.
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
_spec = importlib.util.spec_from_file_location("_gustale_locator_gate", _GATE)
assert _spec and _spec.loader
_gate = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_gate)
normalise = _gate.normalise

# The practice-relevant vocabulary, in Thai and English. A sentence
# that contains none of these is a candidate for the HISTORY module, not
# for a practice note.
TERMS_TH = [
    "ต้มยำ", "กุ้ง", "น้ำปลา", "มะนาว", "พริก", "ตะไคร้", "ข่า", "ใบมะกรูด",
    "ผักชี", "ปรุง", "รส", "เครื่องปรุง", "ต้ม", "ใส่", "โรย", "น้ำข้น", "น้ำใส",
    "ชิม", "ปรุงรส", "ร้าน", "เมนู", "สั่ง", "จาน", "ชาม", "ทาน", "อร่อย",
    "ปาก", "�อม", "เผ็ด", "เปรี้ยว", "หวาน", "เค็ม", "กลิ่น", "สี", "เนื้อ",
    "ปรุงถัง", "พริกเผา", "น้ำพริก", "กะทิ", "มะขามเปียก", "มะม่วง", "มะดัน",
]
TERMS_EN = [
    "tom yum", "prawn", "shrimp", "fish sauce", "lime", "chilli", "chili",
    "lemongrass", "galangal", "kaffir", "coriander", "season", "broth",
    "stew", "serve", "order", "bowl", "taste", "aroma", "spicy", "sour",
    "sweet", "salty", "hot", "restaurant", "menu", "banana", "mango",
    "chicken", "mushroom", "noodle", "street", "tourist", "chillies",
]


def split_sentences(text: str) -> list[str]:
    """Split a capture into sentence-ish chunks, keeping the text intact."""
    # A Thai text has no spaces between sentences, so a naive split on
    # "." would break "พ.ศ. 2554" and the URLs. Split on a period that is
    # followed by a space and a capital/Thai letter, or on a newline.
    parts = re.split(r"(?<=[.!?])\s+|\n+", text)
    out = []
    for p in parts:
        p = p.strip()
        if len(p) >= 25:
            out.append(p)
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--research", required=True)
    ap.add_argument("--grep", default=None, help="only lines matching this")
    ap.add_argument("--max-chars", type=int, default=400)
    ap.add_argument("--min-chars", type=int, default=25)
    args = ap.parse_args()

    total = 0
    for name in sorted(os.listdir(args.research)):
        if not name.endswith(".txt"):
            continue
        path = os.path.join(args.research, name)
        raw = open(path, encoding="utf-8", errors="replace").read()
        # The capture's own header is not the source's text.
        if "=== END HEADER ===" in raw:
            raw = raw.split("=== END HEADER ===", 1)[1]
        print(f"\n{'=' * 100}\n### {name[:-4]}")
        for chunk in split_sentences(raw):
            if not (args.min_chars <= len(chunk) <= args.max_chars):
                continue
            low = chunk.lower()
            hits = [t for t in TERMS_TH if t in chunk]
            hits += [t for t in TERMS_EN if t in low]
            if not hits:
                continue
            if args.grep and args.grep.lower() not in low:
                continue
            # VERIFY: the chunk must be findable in its own capture.
            ok, how = _gate.resolve(chunk, open(path, encoding="utf-8").read())
            flag = "ok  " if ok else "FAIL"
            total += 1
            print(f"  {flag} [{','.join(sorted(set(hits))[:6])}] {chunk}")
    print(f"\n\n{total} candidate(s) printed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
