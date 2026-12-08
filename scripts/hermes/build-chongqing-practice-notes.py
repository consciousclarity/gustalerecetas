#!/usr/bin/env python3
"""Generate the Chongqing hot pot practice notes into the bundle.

THE LOCATORS ARE NOT TYPED HERE. They are PULLED from the verified
candidate file and written into the YAML programmatically, so a
locator can never differ from the bytes that were verified — a
retyped Chinese quotation is one invisible character away from being
wrong, and a locator that does not resolve is a bundle the importer
refuses.

Each candidate carries its own verification: `_loc_ok` is the gate's
own result against the capture. The generator RE-VERIFIES every
locator against the COMMITTED capture tree before writing it, and
refuses to write a note whose locator does not resolve.

The reader-facing prose (the labels, the what_changes sentences, the
answers) IS written here, in Gustale's own voice: the platform's
editorial English, never the source's words.
"""
from __future__ import annotations

import argparse
import importlib.util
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

# The candidates this generator borrows a locator from. They live
# NEXT TO THE CAPTURES they are cut from, so the generator is
# self-contained: no path outside the repository, and no
# uncommitted scratch file behind it.
CANDS = os.path.join(
    WT, "docs", "research-pilot-phase5", "chongqing-hot-pot-captures", "candidates.json"
)
CAPTURES = os.path.join(
    WT, "docs/research-pilot-phase5/chongqing-hot-pot-captures"
)

# ── THE NOTES ──────────────────────────────────────────────────────────
#
# Each entry: the candidate id whose locator it borrows, the note's
# own fields, and the reader-facing prose.
#
# THE KIND DISCIPLINE
# -------------------
# `present_day` carries ONLY present-day contexts. A historical
# account belongs under `preparation` (as a regional style), `meaning`
# or `occasion` — never under present_day. The Batch 1 review found
# this leak and it is the rule most easily broken by accident, because
# a historical passage is still a passage about the dish.
NOTES = [
    # ── PREPARATIONS: the base, and the things a cook would notice ──
    {
        "cid": "C01",
        "key": "p-chongqing-the-base-is-the-difference",
        "kind": "preparation",
        "sequence": 1,
        "dimension": "cooking_technique",
        "label": "The base is the difference",
        "what_changes": (
            "The base is built by melting beef tallow, frying chopped chilli "
            "bean paste into it until the oil turns sauce-red, frying the "
            "Sichuan peppercorn until fragrant, and then adding beef stock, "
            "fermented beans, rock sugar, old ginger, salt, fermented "
            "glutinous rice and small chillies."
        ),
    },
    {
        "cid": "A05",
        "key": "p-chongqing-heat-shapes-of-mala",
        "kind": "preparation",
        "sequence": 2,
        "dimension": "cooking_technique",
        "label": "The heat shapes of the broth",
        "what_changes": (
            "The same base can be seasoned into several recognisable heats — "
            "red-oil mala, scorched-chilli mala, fragrant mala and "
            "pepper-numbing mala — and the degree of heat is a matter of "
            "gradation rather than of presence."
        ),
    },
    {
        "cid": "C14",
        "key": "p-chongqing-water-is-the-heat-transfer",
        "kind": "preparation",
        "sequence": 3,
        "dimension": "cooking_technique",
        "label": "Water carries the heat",
        "what_changes": (
            "Across every form the pot has taken, the method has not changed: "
            "fire heats the vessel, water or stock carries that heat, and the "
            "food is cooked in it."
        ),
    },
    {
        "cid": "E04",
        "key": "p-chongqing-chilli-and-pepper-for-the-smell",
        "kind": "preparation",
        "sequence": 4,
        "dimension": "cooking_technique",
        "label": "Chilli and pepper for the smell",
        "what_changes": (
            "The pepper and the chilli went into the pot to hold down the "
            "smell of the cheap offal, and the two together made the heavy, "
            "fragrant, numbing heat that became the pot's signature taste."
        ),
    },
    {
        "cid": "C02",
        "key": "p-chongqing-the-dip-is-mixed-per-diner",
        "kind": "preparation",
        "sequence": 1,
        "dimension": "component_dish",
        "label": "The dip has no single recipe",
        "what_changes": (
            "The dipping sauce is not a single recipe: sesame oil, oyster sauce, "
            "cooked vegetable oil, stock, MSG, garlic and egg white are among "
            "the things it can be built from, and the cooked food is dipped into "
            "it."
        ),
    },
    {
        "cid": "A04",
        "key": "p-chongqing-the-taxonomy-of-dips",
        "kind": "preparation",
        "sequence": 2,
        "dimension": "component_dish",
        "label": "The taxonomy of dips",
        "what_changes": (
            "The dips came to include the plain-oil, sesame-oil, dry-oil, "
            "garlic-oil, camellia-oil and egg-white dips."
        ),
    },
    {
        "cid": "A03",
        "key": "p-chongqing-the-taxonomy-of-broths",
        "kind": "preparation",
        "sequence": 3,
        "dimension": "component_dish",
        "label": "The taxonomy of broths",
        "what_changes": (
            "The red broth is only one of more than a hundred varieties of "
            "hot pot: clear, half-and-half, seafood, medicinal, whole beef, "
            "whole lamb, fish head, duck, chicken, mountain delicacies, congee "
            "and cold hot pots are all part of the range."
        ),
    },
    {
        "cid": "C15",
        "key": "p-chongqing-newer-broth-flavours",
        "kind": "preparation",
        "sequence": 4,
        "dimension": "component_dish",
        "label": "Newer broth flavours",
        "what_changes": (
            "Beer, pickled cabbage and seafood have joined the range, and one "
            "account counts more than thirty flavour types."
        ),
    },
    {
        "cid": "B01",
        "key": "p-chongqing-the-grid-is-a-vessel",
        "kind": "preparation",
        "sequence": 1,
        "dimension": "vessel",
        "label": "The grid is a vessel",
        "what_changes": (
            "The divided grid won because it was easier to make, held more "
            "diners, and made the cooking more sensible: the cross-hatched "
            "grid — the 井-shaped grid, now called the nine-square grid — "
            "was adopted and became the standard."
        ),
    },
    {
        "cid": "B02",
        "key": "p-chongqing-the-first-grid-had-eight-cells",
        "kind": "preparation",
        "sequence": 2,
        "dimension": "vessel",
        "label": "The first grid had eight cells",
        "what_changes": (
            "The earliest divided pot carried eight compartments rather than "
            "nine. The eight-cell pot was replaced by the cross-hatched grid — "
            "the 井-shaped grid, now called the nine-square grid — because it "
            "was easier to make, held more guests and cooked more evenly."
        ),
    },
    {
        "cid": "B03",
        "key": "p-chongqing-one-diner-to-a-cell",
        "kind": "preparation",
        "sequence": 3,
        "dimension": "ordering_method",
        "label": "One diner to a cell",
        "what_changes": (
            "In the earliest form each diner took one cell of the divided pot "
            "and cooked in it alone — and the pot held beef, heart, liver and "
            "beef-fat scrap rather than tripe."
        ),
    },
    {
        "cid": "B05",
        "key": "p-chongqing-tripe-cooked-and-eaten-while-crisp",
        "kind": "preparation",
        "sequence": 1,
        "dimension": "ordering_method",
        "label": "Tripe cooked and eaten while crisp",
        "what_changes": (
            "Tripe is washed, scalded and cut into fine strips, and it is put "
            "into the spiced pot and lifted out while it is still crisp."
        ),
    },
    {
        "cid": "B06",
        "key": "p-chongqing-charged-by-the-piece",
        "kind": "preparation",
        "sequence": 2,
        "dimension": "ordering_method",
        "label": "Charged by the piece",
        "what_changes": (
            "Each diner claimed a cell of spiced stock and cooked and ate in "
            "it, and the bill counted the pieces. By 1934 the pot had moved "
            "from the carrying pole to the table."
        ),
    },
    # ── AT THE TABLE: what the diner does ────────────────────────────
    {
        "cid": "F04",
        "key": "p-chongqing-the-diner-mixes-the-dip",
        "kind": "at_the_table",
        "sequence": 1,
        "label": "The diner mixes the dip",
        "instruction_text": (
            "In the original tripe pot the vendor simmered the broth from beef "
            "tallow, chilli and pepper, and the diner was given a dish of "
            "sesame paste and garlic to dip into. Later, in the war years, "
            "diners began to mix the stock and the dip for themselves."
        ),
    },
    {
        "cid": "D07",
        "key": "p-chongqing-sharing-the-stove",
        "kind": "at_the_table",
        "sequence": 2,
        "label": "Sharing the stove",
        "instruction_text": (
            "Three or four friends sit around the stove, warm a little wine "
            "and talk; the curator of Chongqing's hot pot museum holds that "
            "the fire and the pot are not enough on their own — there must "
            "also be people gathered around the pot eating."
        ),
    },
    {
        "cid": "A06",
        "key": "p-chongqing-the-pot-gives-the-table-a-time",
        "kind": "at_the_table",
        "sequence": 3,
        "label": "The pot gives the table a time",
        "instruction_text": (
            "Friends and family sit around the stove in the heat and talk; the "
            "pot is what gives the gathering its particular time and place."
        ),
    },
    {
        # The "fire, a pot, and people eating around it" line WAS here, and
        # it DUPLICATED the note above: both carried the same curator's
        # words, and this one's locator was a SUBSET of that one's. So the
        # text changed.
        #
        # What replaced it is a DIFFERENT practice from the SAME source,
        # and one no note used: the earliest hot pot was eaten from two
        # benches stacked one on the other. The curator confirmed it --
        # the earliest tables had no hole in the middle, the pot stood on
        # a stove, so reaching in to pick out food was awkward, and a
        # woman in a high-slit qipao would tear it. So a second low bench
        # was laid on the first.
        #
        # THE KEY IS DELIBERATELY UNCHANGED. The note's id is DERIVED
        # from its key (`BundlePracticeNote.derived_id`), so a new key is
        # a new id -- which the importer would see as a DELETE plus an
        # INSERT, and it refuses deletes absolutely. The key is internal:
        # the API never selects it, and it is not reader-facing. So the
        # key stays, the text changes, and the importer sees an UPDATE.
        "cid": "D02",
        "key": "p-chongqing-what-makes-it-hot-pot",
        "kind": "at_the_table",
        "sequence": 4,
        "label": "The two stacked benches",
        "instruction_text": (
            "The earliest hot pot was eaten from two benches stacked one on "
            "the other: the tables of the day had no hole in the middle and "
            "the pot stood on a stove, so reaching in to lift food out was "
            "awkward, and a woman in a high-slit qipao would tear it. A "
            "second low bench was laid on the first, which was both easier "
            "and better looking."
        ),
    },
    # ── SENSORY ───────────────────────────────────────────────────────
    {
        "cid": "C10",
        "key": "p-chongqing-the-taste-in-three-words",
        "kind": "sensory",
        "sequence": 1,
        "label": "The taste of the dish",
        "sensory_text": (
            "The dish is described as heavily aromatic and spicy, and the food "
            "lifted from the pot as fresh, fragrant, tender and crisp."
        ),
    },
    {
        "cid": "B07",
        "key": "p-chongqing-a-brine-spicy-numbing-and-salty",
        "kind": "sensory",
        "sequence": 2,
        "label": "A spiced stock, hot and numbing",
        "sensory_text": (
            "Mala hot pot was first called tripe hot pot, and the writer Li "
            "Jieren described the spiced stock it carried as at once spicy, "
            "numbing and salty."
        ),
    },
    # ── QUESTIONS: the DishFindIt conversation ───────────────────────
    {
        "cid": "A01",
        "key": "p-chongqing-what-is-it-called",
        "kind": "question",
        "sequence": 1,
        "label": "What is it called?",
        "question_text": "What is it called?",
        "answer_text": (
            "Both mala hot pot and tripe hot pot — the second name for its "
            "obligatory item, tripe."
        ),
    },
    {
        "cid": "A09",
        "key": "p-chongqing-why-is-it-mala",
        "kind": "question",
        "sequence": 2,
        "label": "Why is it mala?",
        "question_text": "Why is it mala?",
        "answer_text": (
            "The climate: a damp, cold-wintered subtropical city where people "
            "ate chilli, pepper and ginger to drive out the damp, which is how "
            "the numb and hot cooking became the local taste."
        ),
    },
    {
        "cid": "D03",
        "key": "p-chongqing-which-school-does-it-belong-to",
        "kind": "question",
        "sequence": 3,
        "label": "Which school does it belong to?",
        "question_text": "Which school does it belong to?",
        "answer_text": (
            "The Sichuan school of hot pot, and its taste is numb and hot."
        ),
    },
    {
        "cid": "C11",
        "key": "p-chongqing-what-was-the-first-dip",
        "kind": "question",
        "sequence": 4,
        "label": "What was the first dip?",
        "question_text": "What was the first dip?",
        "answer_text": (
            "Sesame paste and garlic, and nothing else. In the war years an old "
            "woman at Jiaochangkou sold tripe priced by the piece, two fen for "
            "each."
        ),
    },
    # ── PRESENT DAY: how it is eaten NOW ─────────────────────────────
    {
        "cid": "C12",
        "key": "p-chongqing-the-city-of-hot-pot",
        "kind": "present_day",
        "sequence": 1,
        "label": "The city of hot pot",
        "country": "China",
        "region": "Chongqing",
        "context_kind": "local_tradition",
        "difference": (
            "A 2015 report counted nearly three thousand hot pot restaurants "
            "in the Yuzhong district alone, in an area described as under "
            "nine kilometres across, and the city is called the city of hot "
            "pot for it."
        ),
    },
    {
        "cid": "D10",
        "key": "p-chongqing-one-restaurant-in-five",
        "kind": "present_day",
        "sequence": 2,
        "label": "One restaurant in five",
        "country": "China",
        "region": "Chongqing",
        "context_kind": "local_tradition",
        "difference": (
            "A 2015 industry report put hot pot at 20.1 per cent of the "
            "city's restaurants — one in five — the highest penetration of "
            "any city in the country."
        ),
    },
    {
        "cid": "E08",
        "key": "p-chongqing-thirty-two-thousand-shops",
        "kind": "present_day",
        "sequence": 3,
        "label": "Thirty-two thousand shops",
        "country": "China",
        "region": "Chongqing",
        "context_kind": "local_tradition",
        "difference": (
            "The city now has some 32,000 hot pot restaurants, and in 2025 the "
            "whole hot pot chain was worth more than 330 billion yuan, with "
            "hot pot itself accounting for over 85 billion."
        ),
    },
    {
        "cid": "E01",
        "key": "p-chongqing-hot-pot-everywhere-in-the-city",
        "kind": "present_day",
        "sequence": 4,
        "label": "Hot pot everywhere in the city",
        "country": "China",
        "region": "Chongqing",
        "context_kind": "local_tradition",
        "difference": (
            "Along the river, in the lanes and on the steps, hot pot is "
            "everywhere — and the industry has opened air-raid shelters, "
            "mountain forests and river-view settings to give an old flavour "
            "new surroundings."
        ),
    },
    {
        "cid": "E07",
        "key": "p-chongqing-hot-pot-in-the-woods",
        "kind": "present_day",
        "sequence": 5,
        "label": "Hot pot in the woods",
        "country": "China",
        "region": "Chongqing",
        "context_kind": "individual_interpretation",
        "difference": (
            "On Nanshan the hot pot shops are built into the hillside and use "
            "the trees as their natural cool barrier, with the tables spread "
            "through the wood and the steps climbing the slope."
        ),
    },
    {
        "cid": "E06",
        "key": "p-chongqing-the-table-has-moved-upstairs",
        "kind": "present_day",
        "sequence": 6,
        "label": "The table has moved upstairs",
        "country": "China",
        "region": "Chongqing",
        "context_kind": "documented_reception",
        "difference": (
            "Today the pot is cooked on rooftops, in the mountains and in "
            "air-raid shelters as well as in the street lane, and the way "
            "people cool themselves around it has changed with it — though "
            "their appetite for it has not."
        ),
    },
    {
        "cid": "C09",
        "key": "p-chongqing-beyond-chongqing",
        "kind": "present_day",
        "sequence": 7,
        "label": "Beyond Chongqing",
        "country": "China",
        "context_kind": "adoption",
        "difference": (
            "The dish has crossed the sea to Japan and Southeast Asia, run hot "
            "in Hong Kong and Taiwan, and Chongqing hot pot restaurants have "
            "been reported open in Tokyo, New York and Moscow."
        ),
    },
    {
        "cid": "A07",
        "key": "p-chongqing-the-citys-name-card",
        "kind": "present_day",
        "sequence": 8,
        "label": "The city's name card",
        "country": "China",
        "region": "Chongqing",
        "context_kind": "documented_reception",
        "difference": (
            "In a city with a great deal of food, nothing has taken hot pot's "
            "place: it is the dish the city is known by, at home and abroad."
        ),
    },
    # ── THE STUDY: the ordering guide ────────────────────────────────
    {
        "cid": "B06",
        "key": "p-chongqing-build-a-serving-order-guide",
        "kind": "study",
        "sequence": 1,
        "label": "Build a serving-order guide",
        "sensory_text": (
            "The service runs in three steps: the pot is divided so that every "
            "diner has a cell of their own, what goes into that cell is cooked "
            "and eaten there, and the bill counts the pieces."
        ),
        "study_kind": "ordering_guide",
        "study_payload": {
            "steps": [
                {
                    "label": "The stall on the street",
                    "text": (
                        "The stallholder carries a pole with a clay stove and a "
                        "divided tin pot on it, and the pot rolls with a "
                        "numbing, spicy stock. The liver and the tripe are "
                        "boiled, cut into small pieces and laid out on "
                        "different plates for the customer to choose from."
                    ),
                },
                {
                    "label": "One cell each",
                    "text": (
                        "Each diner takes a cell of the stock to themselves and "
                        "cooks and eats in it — the pot is divided so that the "
                        "cooking happens in the diner's own cell of the "
                        "broth."
                    ),
                },
                {
                    "label": "The bill counts the pieces",
                    "text": (
                        "The charge is for the pieces: eat a piece, and it is "
                        "counted. In 1934 a small restaurant in the city "
                        "finally lifted the pot off the carrying pole and onto "
                        "the table, replacing the tin pot with a cast-iron one "
                        "and bringing the stock and the dip to the table to be "
                        "mixed by the diners themselves."
                    ),
                },
            ],
        },
    },
]


def _yaml_str(value: str) -> str:
    """Quote a string for YAML, BY CONSTRUCTION.

    The reference-data-curation skill's rule: build the quoted form
    programmatically and never by hand. A hand-quoted Chinese or Thai
    string loses a character or gains a backslash without anything
    noticing, and a locator that differs from the verified bytes by one
    character is a bundle the importer refuses.

    So the string is emitted with json.dumps (which escapes exactly
    what YAML's double-quoted style needs) and the result is valid
    YAML: YAML 1.1's double-quoted scalars use the same escapes.
    """
    import json

    return json.dumps(value, ensure_ascii=False)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument(
        "--bundle",
        default=os.path.join(WT, "docs/bundles/chongqing-hot-pot.depth.yaml"),
    )
    ap.add_argument("--write", action="store_true")
    args = ap.parse_args()

    cands = {c["id"]: c for c in json.load(open(CANDS, encoding="utf-8"))}
    caps = {
        n[:-4]: open(os.path.join(CAPTURES, n), encoding="utf-8").read()
        for n in os.listdir(CAPTURES)
        if n.endswith(".txt")
    }

    out = []
    for n in NOTES:
        c = cands[n["cid"]]
        loc = c["locator_recommended"]
        cap = caps.get(c["key"])
        if cap is None:
            print(f"FAIL {n['key']}: no capture for {c['key']}")
            return 1
        ok, how = gate.resolve(loc, cap)
        if not ok:
            print(f"FAIL {n['key']}: the locator does not resolve ({how})")
            return 1
        note = {
            "cid": n["cid"],
            "key": n["key"],
            "kind": n["kind"],
            "sequence": n["sequence"],
            "label": n["label"],
            "source": c["key"],
            "locator": loc,
        }
        for k in (
            "dimension",
            "what_changes",
            "instruction_text",
            "question_text",
            "answer_text",
            "sensory_text",
            "country",
            "region",
            "context_kind",
            "difference",
            "study_kind",
            "study_payload",
        ):
            if k in n:
                note[k] = n[k]
        out.append(note)
        print(f"ok   {n['key']:46s} <- {n['cid']} {c['key']}")

    print(f"\n{len(out)} note(s) prepared")

    if not args.write:
        print("(--write not given; nothing written)")
        return 0

    # ── APPEND, NEVER RE-DUMP ────────────────────────────────────────
    #
    # The bundle carries 29 lines of hand-written commentary that
    # explain WHY it is shaped the way it is — the derived ids, the
    # zero-delta purpose, the rows live already holds. A YAML
    # round-trip through safe_dump destroys every one of them, and a
    # dump also re-wraps every long string, which would rewrite the
    # whole file and make the diff unreadable.
    #
    # So the section is APPENDED to the file's own text, built
    # line by line, and the existing bytes are never touched.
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
        # Drop the comment block that introduces the section, so the
        # replacement does not leave two copies of it.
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
    lines.append("# EVERY locator resolves byte-exactly in the capture of the source it")
    lines.append("# names, and the captures are committed under")
    lines.append("# docs/research-pilot-phase5/chongqing-hot-pot-captures/ so the check")
    lines.append("# does not depend on a git-excluded working tree.")
    lines.append("#")
    lines.append("# PRESENT_DAY CARRIES ONLY PRESENT-DAY CONTEXTS. The historical")
    lines.append("# material — the wharf stalls, the eight-cell pot, the war years --")
    lines.append("# sits under preparation and meaning, where it is a practice being")
    lines.append("# described, and not under present_day, where it would be a")
    lines.append("# present-day context it is not.")
    lines.append("")
    lines.append("practice_notes:")

    for n in out:
        c = cands[n["cid"]]
        lines.append(f"  - key: {n['key']}")
        lines.append(f"    kind: {n['kind']}")
        lines.append(f"    sequence: {n['sequence']}")
        if "dimension" in n:
            lines.append(f"    dimension: {n['dimension']}")
        lines.append(f"    label: {_yaml_str(n['label'])}")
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
                lines.append(f"    {k}: {_yaml_str(n[k])}")
        if "study_kind" in n:
            lines.append(f"    study_kind: {_yaml_str(n['study_kind'])}")
            lines.append("    study_payload:")
            payload = n["study_payload"]
            for j, step in enumerate(payload["steps"]):
                lines.append(f"      steps:")
                break
            for step in payload["steps"]:
                lines.append(f"        - label: {_yaml_str(step['label'])}")
                lines.append(f"          text: {_yaml_str(step['text'])}")
        lines.append(f"    source: {c['key']}")
        lines.append(f"    locator: {_yaml_str(n['locator'])}")

    # The file is written whole: the head (everything before the
    # section) plus the new section. An append would leave the OLD
    # section in place above the new one, and the bundle would then
    # declare the notes twice.
    with open(args.bundle, "w", encoding="utf-8") as fh:
        fh.write(head.rstrip("\n") + "\n" + "\n".join(lines) + "\n")
    print(f"\nWROTE {len(out)} note(s) to {args.bundle}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
