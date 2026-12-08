#!/usr/bin/env python3
"""Generate the tom yum practice notes into the bundle.

THE LOCATORS ARE NOT TYPED HERE.
------------------------------
Each note names a CAPTURE and a TEXT ANCHOR — a short, distinctive
run of bytes that the builder uses to find the passage in that
capture. The passage the anchor finds is then verified with the
gate's own resolver against that capture, and only then is it written
into the YAML.

So a locator is never retyped by a human and never retyped by a model:
it is COPIED from the capture by a program, and a program that cannot
find the anchor refuses to write the note. Thai text in particular
carries a PDF encoding artefact in this tree — vowel and tone-mark
ordering is scrambled in the Thai half of the bilingual knowledge
book — so a hand-typed Thai quotation would be wrong in a way no
reviewer would catch by eye. The English parallel text on the facing
pages is clean, and where a note can rest on the English it does.

THE READER-FACING PROSE IS OURS.
-------------------------------
The labels, the what_changes sentences, the answers and the study
steps are Gustale's own English. The source's words appear only in
the locator, which is provenance, not prose.
"""
from __future__ import annotations

import argparse
import importlib.util
import io
import json
import os
import sys

import yaml

WT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(WT, "scripts"))
_spec = importlib.util.spec_from_file_location(
    "gate", os.path.join(WT, "scripts/check-bundle-locators.py")
)
gate = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(gate)

CAPTURES = os.path.join(WT, "docs/research-pilot-phase5/tomyum-captures")

# ── THE NOTES ──────────────────────────────────────────────────────────
#
# Each entry names the capture it draws on and an ANCHOR: a run of
# bytes that appears in that capture and is long enough to be
# unambiguous. The builder finds the anchor, then takes the passage
# around it, and verifies the result.
#
# `span` is how many characters of the capture, starting at the
# anchor, the locator covers.
NOTES = [
    # ── PREPARATION: what the pot is made of ─────────────────────────
    {
        "capture": "s01-ich-thailand-tomyum-kung",
        "anchor": "ต้มยำกุ้ง เป็นแกงร้อนประเภทหนึ่ง ใช้น้ำเดือดจัดปรุงกับเครื่อง",
        "span": 230,
        "key": "p-tomyum-the-three-parts",
        "kind": "preparation",
        "sequence": 1,
        "dimension": "regional_style",
        "label": "Three parts and one method",
        "what_changes": (
            "Tom yum is a hot curry built by boiling, and the build has "
            "three parts: the aromatics, crushed and bruised before they go "
            "in — coriander root, lemongrass cut into lengths and bruised, "
            "kaffir lime leaf torn — the meat, whether prawn, fish or "
            "chicken, and the seasonings that do the balancing, which are "
            "lime, fish sauce and bird's eye chilli."
        ),
    },
    {
        "capture": "s01-ich-thailand-tomyum-kung",
        "anchor": "ต้มยำกุ้ง แบ่งเป็น 2 ประเภท",
        "span": 172,
        "key": "p-tomyum-clear-and-creamy",
        "kind": "preparation",
        "sequence": 2,
        "dimension": "regional_style",
        "label": "Clear and creamy",
        "what_changes": (
            "There are two types: the clear broth, which is the original and "
            "carries no coconut milk, and the creamy broth, which is the "
            "same dish with coconut milk in it."
        ),
    },
    {
        "capture": "s01-ich-thailand-tomyum-kung",
        "anchor": "นอกจากนี้เครื่องปรุงต้มยำยังแบ่งได้เป็น",
        "span": 128,
        "key": "p-tomyum-fresh-and-toasted",
        "kind": "preparation",
        "sequence": 3,
        "dimension": "regional_style",
        "label": "Fresh and toasted",
        "what_changes": (
            "The seasonings themselves divide in two: the fresh ones, which "
            "go in as they are — coriander root, lemongrass, kaffir lime "
            "leaf — and the toasted ones, which are charred before they are "
            "used: Asian pear, garlic and dried chilli."
        ),
    },
    {
        "capture": "s01-ich-thailand-tomyum-kung",
        "anchor": "ต้มยำกุ้ง เป็นอาหารไทยที่ปรุงรสและดัดแปลงง่าย",
        "span": 327,
        "key": "p-tomyum-how-it-bends",
        "kind": "preparation",
        "sequence": 4,
        "dimension": "modern_adaptation",
        "label": "How the dish bends",
        "what_changes": (
            "Tom yum is a dish that is seasoned and adapted easily, which is "
            "why it is a staple: when there is little meat, straw mushrooms "
            "stand in for protein, and when limes are out of season, "
            "tamarind juice, bilimbi or madan fruit brings the sourness "
            "that leads the salty and the hot."
        ),
    },
    {
        "capture": "s19-michelin-thai-soups-explained-tom-yum",
        "anchor": "“ต้ม” คือการทำให้น้ำเดือด",
        "span": 420,
        "key": "p-tomyum-the-four-seasons",
        "kind": "preparation",
        "sequence": 5,
        "dimension": "regional_style",
        "label": "The four seasons of the bowl",
        "what_changes": (
            "To boil is to bring water to the boil, and to yam is to mix in "
            "the ingredients and season them so the four tastes are all "
            "present at once — sour, sweet, hot and salty — and the "
            "seasoning that delivers them is a fixed set: galangal, "
            "lemongrass and kaffir lime for the fragrance, chilli for the "
            "heat, lime or tamarind for the sour, rock sugar for the sweet, "
            "and fish sauce for the salt."
        ),
    },
    {
        "capture": "s19-michelin-thai-soups-explained-tom-yum",
        "anchor": "เชฟชุมพล แจ้งไพรจากร้าน",
        "span": 315,
        "key": "p-tomyum-what-makes-the-clear-broth",
        "kind": "preparation",
        "sequence": 6,
        "dimension": "cooking_technique",
        "label": "What makes the clear broth",
        "what_changes": (
            "The original is the clear broth: once the prawns go in, the "
            "flesh and the fat from the heads give it body. The creamy broth "
            "that is familiar today is made by adding roasted chilli paste "
            "and evaporated milk or coconut milk."
        ),
    },
    {
        "capture": "v01-ich-tomyum-knowledgebook",
        "anchor": "Today, there are two versions of tomyum kung: clear broth",
        "span": 320,
        "key": "p-tomyum-two-versions-one-name",
        "kind": "preparation",
        "sequence": 7,
        "dimension": "regional_style",
        "label": "Two versions, one name",
        "what_changes": (
            "Two versions of tom yum kung are cooked: the clear broth, the "
            "original, made without coconut or fresh milk, and the creamy "
            "broth, with coconut milk or fresh milk added to thicken it. "
            "What goes into either can be varied to taste, which is why the "
            "dish is at home in Thai and foreign kitchens alike."
        ),
    },
    {
        "capture": "v01-ich-tomyum-knowledgebook",
        "anchor": "Peel the prawn shells. Thoroughly rinse them.",
        "span": 260,
        "key": "p-tomyum-the-royal-broth",
        "kind": "preparation",
        "sequence": 8,
        "dimension": "cooking_technique",
        "label": "The broth starts with the shells",
        "what_changes": (
            "In the royal kitchen's 1962 recipe the prawns are peeled, washed "
            "clean, split along the back and deveined, and it is the shells "
            "and the heads that are boiled for the broth."
        ),
    },
    # ── AT THE TABLE ──────────────────────────────────────────────────
    {
        "capture": "v10-michelin-akkee-tomyum",
        "anchor": "วิธีทำต้มยำ:",
        "span": 330,
        "key": "p-tomyum-lime-goes-in-the-bowl-first",
        "kind": "at_the_table",
        "sequence": 1,
        "label": "The lime goes in the bowl first",
        "instruction_text": (
            "In chef Akkee's method the bowl is seasoned before the soup "
            "reaches it: lime juice is squeezed into the bowl that will be "
            "served, the hot broth is then poured over it, the taste is "
            "checked for sourness, and only then are the prawns and the "
            "mushrooms lifted into the bowl."
        ),
    },
    {
        "capture": "v10-michelin-akkee-tomyum",
        "anchor": "เคล็ดลับของต้มยำกุ้งคือการนำมันของกุ้งไปผัด",
        "span": 300,
        "key": "p-tomyum-the-lime-never-meets-the-heat",
        "kind": "at_the_table",
        "sequence": 2,
        "label": "The lime never meets the heat",
        "instruction_text": (
            "When seasoning with lime, do not let the lime juice sit in the "
            "heat for long: that is what keeps the fragrance of the lime "
            "alive in the bowl."
        ),
    },
    {
        "capture": "s24-timeout-tomyum-goong-banglamphu",
        "anchor": "มาร้านนี้ถ้าคิดไม่ออกว่าจะสั่งอะไร",
        "span": 592,
        "key": "p-tomyum-what-to-order",
        "kind": "at_the_table",
        "sequence": 3,
        "label": "What to order",
        "instruction_text": (
            "If you cannot decide what to order, order the tom yum — at this "
            "shop it is the standout dish. One Time Out reviewer filled the "
            "table with a spicy cockle salad and stir-fried squid, and wrote "
            "that the spread would look incomplete without them."
        ),
    },
    # ── SENSORY ───────────────────────────────────────────────────────
    {
        "capture": "s01-ich-thailand-tomyum-kung",
        "anchor": "ปัจจุบันต้มยำกุ้งเป็นอาหารประเภทแกงประจำชาติไทย",
        "span": 196,
        "key": "p-tomyum-aromatic-not-fiery",
        "kind": "sensory",
        "sequence": 1,
        "label": "Aromatic rather than fiery",
        "sensory_text": (
            "The dish is not very hot. What it offers is the fragrance of "
            "the herbs, and the old texts claim the herbs carry a health "
            "of their own."
        ),
    },
    {
        "capture": "s23-ich-thailand-ebook-tomyam",
        "anchor": "เครื่องปรุงรส = มี 3 รสหลัก",
        "span": 220,
        "key": "p-tomyum-three-principal-flavours",
        "kind": "sensory",
        "sequence": 2,
        "label": "Three principal flavours",
        "sensory_text": (
            "Three principal flavours: sour from the lime, salty from the "
            "fish sauce and hot from the chilli — which was originally "
            "large red chilli rather than the bird's-eye chilli used now. "
            "There is no sweetness from sugar: the sweet comes only from the "
            "broth the prawns made."
        ),
    },
    {
        "capture": "s23-ich-thailand-ebook-tomyam",
        "anchor": "คาดกันว่า ต้มยำกุ้ง เป็นอาหารไทยภาคกลาง",
        "span": 240,
        "key": "p-tomyum-the-prawn-varies-by-region",
        "kind": "sensory",
        "sequence": 3,
        "label": "The prawn varies by region",
        "sensory_text": (
            "The dish is held to be a central Thai food of the provinces "
            "whose lowlands meet the sea, and the prawn changes to suit the "
            "place: white shrimp, river shrimp, tiger prawns and freshwater "
            "shrimp all appear, and the variety is a reading of the "
            "country's own abundance."
        ),
    },
    # ── QUESTIONS ─────────────────────────────────────────────────────
    {
        "capture": "s23-ich-thailand-ebook-tomyam",
        "anchor": "“ต้มยำกุ้ง” คือ การนำคำมูล (คำโดด) 3 คำ มารวมกัน",
        "span": 260,
        "key": "p-tomyum-what-does-the-name-say",
        "kind": "question",
        "sequence": 1,
        "label": "What does the name say?",
        "question_text": "What does the name say?",
        "answer_text": (
            "Three words put together. Tom is to boil water with herbs, "
            "kung is the prawn, and yam is to season it with lime, fish "
            "sauce and chilli."
        ),
    },
    {
        "capture": "s01-ich-thailand-tomyum-kung",
        "anchor": "ต้มยำกุ้งเป็นอาหารไทยภาคกลางที่เพิ่งนิยมไม่นานเกิน 50 ปี",
        "span": 423,
        "key": "p-tomyum-when-did-it-appear",
        "kind": "question",
        "sequence": 2,
        "label": "When did it appear?",
        "question_text": "When did it appear?",
        "answer_text": (
            "The heritage page describes it as a central Thai dish that had "
            "only recently become popular, and the oldest surviving evidence "
            "for it is a 1964 cookbook that calls it fresh tom yum prawn and "
            "explains that sea prawn was substituted for river prawn to make "
            "a dish fit for the royal table."
        ),
    },
    # ── PRESENT DAY ───────────────────────────────────────────────────
    {
        "capture": "s01-ich-thailand-tomyum-kung",
        "anchor": "ต้มยำกุ้ง ได้รับการขึ้นทะเบียนเป็นมรดกภูมิปัญญาทางวัฒนธรรมของชาติ",
        "span": 189,
        "key": "p-tomyum-inscribed-and-listed",
        "kind": "present_day",
        "sequence": 1,
        "label": "Inscribed and listed",
        "country": "Thailand",
        "region": "Central Thailand",
        "context_kind": "documented_reception",
        "difference": (
            "Tom yum prawn is registered as a national intangible cultural "
            "heritage, and it is inscribed on UNESCO's Representative List "
            "of the Intangible Cultural Heritage of Humanity."
        ),
    },
    {
        "capture": "s20-mfa-th-unesco-tomyum",
        "anchor": "เมื่อวันที่ 3 ธันวาคม 2567 ที่ประชุมคณะกรรมการระหว่างรัฐบาลว่าด้วยการสงวนรักษามรดกทางวัฒนธรรม",
        "span": 900,
        "key": "p-tomyum-inscribed-in-2024",
        "kind": "present_day",
        "sequence": 2,
        "label": "Inscribed in 2024",
        "country": "Thailand",
        "region": "Central Thailand",
        "context_kind": "documented_reception",
        "difference": (
            "On 3 December 2024, at the nineteenth session of the "
            "Intergovernmental Committee for the Safeguarding of the "
            "Intangible Cultural Heritage in Asuncion, the committee resolved "
            "to inscribe tom yum kung on the Representative List of the "
            "Intangible Cultural Heritage of Humanity under the 2003 "
            "Convention."
        ),
    },
    {
        "capture": "v25-blueelephant-aboutus",
        "anchor": "now available in 45 countries, on 5 continents",
        "span": 160,
        "key": "p-tomyum-thai-cuisine-abroad",
        "kind": "present_day",
        "sequence": 3,
        "label": "Thai cooking abroad",
        "country": "Thailand",
        "context_kind": "adoption",
        "difference": (
            "The Blue Elephant group says its Thai ingredients and recipes are "
            "now available in forty-five countries, on five continents."
        ),
    },
    {
        "capture": "v22-thairath-jayfai-retraction",
        "anchor": "ล่าสุดวันที่ 29 ต.ค.2567 เจ๊ไฝ เปิดเผยถึงประเด็นดังกล่าวว่า",
        "span": 400,
        "key": "p-tomyum-the-street-stall-still-standing",
        "kind": "present_day",
        "sequence": 4,
        "label": "The street stall still standing",
        "country": "Thailand",
        "region": "Bangkok",
        "context_kind": "local_tradition",
        "difference": (
            "The story of the cook who spent seven consecutive years at a "
            "one-Michelin-star street stall went around the world, along with "
            "a report that she would close in 2025. On 29 October 2024 she "
            "said that was not true: the stall is open four days a week and "
            "she has no plan to stop."
        ),
    },
    # ── THE STUDY ─────────────────────────────────────────────────────
    {
        "capture": "v10-michelin-akkee-tomyum",
        "anchor": "**วิธีทำน้ำเชื้อต้มยำกุ้ง:**",
        "span": 700,
        "key": "p-tomyum-build-the-bowl",
        "kind": "study",
        "sequence": 1,
        "label": "Build the bowl",
        "sensory_text": (
            "The bowl is built in three passes: first the broth, then the "
            "seasoned prawn fat, then the soup itself and the seasoning in "
            "the bowl."
        ),
        "study_kind": "ordering_guide",
        "study_payload": {
            "steps": [
                {
                    "label": "The broth",
                    "text": (
                        "Peel the prawns and set the prawn fat, the flesh "
                        "and the shells apart. Heat the pork fat in the pot, "
                        "sweat the shallot, add the shells and fry them "
                        "until cooked, season with salt, then add the "
                        "lemongrass, the torn kaffir lime leaf and the "
                        "coriander root, add the water and simmer for about "
                        "an hour, and strain everything out."
                    ),
                },
                {
                    "label": "The seasoned prawn",
                    "text": (
                        "Heat the pork fat in a pan, fry the chopped "
                        "lemongrass and the torn kaffir lime leaf until they "
                        "are fragrant, add the prawn fat, season with salt "
                        "and fry until done, then strain the herbs away and "
                        "keep the fat, because it goes into the soup."
                    ),
                },
                {
                    "label": "The bowl",
                    "text": (
                        "Put the broth in the pot and season it with fish "
                        "sauce and salt, add the kaffir lime leaf and poach "
                        "the prawns until cooked, add the bird's eye chilli "
                        "and the straw mushrooms. Squeeze the lime into the "
                        "serving bowl before the soup is poured over it, "
                        "taste for sourness, lift the prawns and the "
                        "mushrooms into the bowl, and finish with the "
                        "chopped lemongrass and the coriander — with the "
                        "seasoned prawn fat added to the soup at the end."
                    ),
                },
            ],
        },
    },
]


def yaml_quote(value: str) -> str:
    """Quote a string for YAML, BY CONSTRUCTION."""
    import json

    return json.dumps(value, ensure_ascii=False)


def find_passage(capture_text: str, anchor: str, span: int) -> str | None:
    """Find the passage in the capture that the anchor points at.

    The passage is the anchor, extended forward to `span` characters
    and then trimmed back to the end of a sentence, so the locator is a
    whole thought rather than a fragment that stops mid-clause.

    The search runs over the NORMALISED capture, because the captures
    carry a PDF artefact in the Thai half of the bilingual book and a
    locator that differs from those bytes would not resolve. The
    returned passage is then verified against the RAW capture with the
    gate's own resolver, which is the only test that counts.
    """
    flat = gate.normalise(capture_text)
    pos = flat.find(gate.normalise(anchor))
    if pos < 0:
        return None
    passage = flat[pos : pos + span]
    # Trim back to the end of a sentence where there is one.
    for mark in (". ", ".\n", "…"):
        idx = passage.rfind(mark)
        if idx > len(passage) * 0.4:
            passage = passage[: idx + 1]
            break
    return passage.strip()


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument(
        "--bundle", default=os.path.join(WT, "docs/bundles/tom-yum.depth.yaml")
    )
    ap.add_argument("--write", action="store_true")
    args = ap.parse_args()

    caps = {
        n[:-4]: open(os.path.join(CAPTURES, n), encoding="utf-8", errors="replace").read()
        for n in os.listdir(CAPTURES)
        if n.endswith(".txt")
    }

    prepared = []
    for n in NOTES:
        cap_name = n["capture"]
        raw = caps.get(cap_name)
        if raw is None:
            print(f"FAIL {n['key']}: no capture {cap_name}")
            return 1
        passage = find_passage(raw, n["anchor"], n["span"])
        if passage is None:
            print(f"FAIL {n['key']}: the anchor is not in {cap_name}")
            return 1
        # The gate's own test, against the RAW capture.
        ok, how = gate.resolve(passage, raw)
        if not ok:
            print(f"FAIL {n['key']}: the passage does not resolve ({how})")
            return 1
        note = {k: v for k, v in n.items() if k not in ("capture", "anchor", "span")}
        note["source"] = cap_name
        note["locator"] = passage
        prepared.append(note)
        print(f"ok   {n['key']:44s} <- {cap_name}  [{how}]  {len(passage)} chars")

    print(f"\n{len(prepared)} note(s) prepared")
    if not args.write:
        print("(--write not given; nothing written)")
        return 0

    raw = open(args.bundle, encoding="utf-8").read()

    # An EXISTING practice_notes section is REPLACED, not refused.
    #
    # The section is the last thing in the file, so replacing it is a
    # matter of cutting the file at the section's header and writing the
    # new one there. That keeps the builder idempotent: running it
    # twice produces the same file, and running it after an edit to a
    # note's wording produces the note's new wording rather than two
    # copies of the section.
    #
    # It is cut at the LAST occurrence of a top-level "practice_notes:"
    # -- a line that starts at column zero -- so a mention of the
    # section inside a comment cannot be mistaken for the section
    # itself.
    head = raw
    marker = "\npractice_notes:\n"
    cut = raw.rfind(marker)
    if cut >= 0:
        head = raw[:cut]
        intro = head.rfind("\n# ── the practice notes")
        if intro >= 0:
            head = head[:intro]
        print(f"replacing the existing practice_notes section "
              f"({len(raw) - len(head)} bytes)")

    lines = ["", "# ── the practice notes ────────────────────────────────────────────"]
    lines.append("#")
    lines.append("# The Field Guide's Phase D module for this dish: the comparisons a")
    lines.append("# cook would actually make, what the diner does at the table, the")
    lines.append("# sensory portrait, the questions the DishFindIt conversation asks,")
    lines.append("# the present-day contexts, and one ordering guide.")
    lines.append("#")
    lines.append("# EVERY locator was COPIED from its capture by the builder and then")
    lines.append("# verified with the locator gate's own resolver against that same")
    lines.append("# capture. No locator in this file was typed by hand.")
    lines.append("#")
    lines.append("# PRESENT_DAY CARRIES ONLY PRESENT-DAY CONTEXTS. The oldest evidence")
    lines.append("# for the dish — the 1964 royal cookbook, the nineteenth-century")
    lines.append("# naming of it — sits under preparation and question, where it is a")
    lines.append("# fact being told, and not under present_day, where it would be a")
    lines.append("# present-day context it is not.")
    lines.append("")
    lines.append("practice_notes:")

    for n in prepared:
        lines.append(f"  - key: {n['key']}")
        lines.append(f"    kind: {n['kind']}")
        lines.append(f"    sequence: {n['sequence']}")
        if "dimension" in n:
            lines.append(f"    dimension: {n['dimension']}")
        lines.append(f"    label: {yaml_quote(n['label'])}")
        for k in (
            "what_changes",
            "instruction_text",
            "question_text",
            "answer_text",
            "sensory_text",
            "country",
            "region",
            "context_kind",
            "difference",
        ):
            if k in n:
                lines.append(f"    {k}: {yaml_quote(n[k])}")
        if "study_kind" in n:
            lines.append(f"    study_kind: {yaml_quote(n['study_kind'])}")
            lines.append("    study_payload:")
            lines.append("      steps:")
            for step in n["study_payload"]["steps"]:
                lines.append(f"        - label: {yaml_quote(step['label'])}")
                lines.append(f"          text: {yaml_quote(step['text'])}")
        lines.append(f"    source: {n['source']}")
        lines.append(f"    locator: {yaml_quote(n['locator'])}")

    # The file is written whole: the head (everything before the
    # section) plus the new section. An append would leave the OLD
    # section in place above the new one, and the bundle would then
    # declare the notes twice.
    with open(args.bundle, "w", encoding="utf-8") as fh:
        fh.write(head.rstrip("\n") + "\n" + "\n".join(lines) + "\n")
    print(f"\nWROTE {len(prepared)} note(s) to {args.bundle}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
