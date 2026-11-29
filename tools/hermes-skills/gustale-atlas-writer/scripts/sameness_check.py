#!/usr/bin/env python3
"""THE SAMENESS CHECK — pages that sound alike.

Two pages for the catalogue must not read as though one template were filled twice. This module
compares a record under construction against every PUBLISHED page and reports where the writing
repeats itself.

Three checks, and they are deliberately different in severity:

  1. INTRO SHAPE (WARN). The intro's first sentence, with the dish name swapped out, compared with
     every published intro's first sentence, with ITS dish name swapped out. If the shape matches more
     than 2% of published intros, the page warns. Two percent of 1,438 published pages is about 29
     pages, which is a real problem but a problem to fix by rewriting -- not a reason to block.

  2. SENTENCE FRAME (ERROR). A sentence with the names, places and numbers removed, so only its
     shape remains. If the frame recurs across 3 or more dishes, the page errors. Three is the
     threshold because three is a template, and a template is the banned thing.

  3. THE CATALOGUE REPORT. The most repeated frames across the whole catalogue, with the dishes they
     affect. This is how the EXISTING sameness gets found: the old pages with the same problem are
     located and rewritten one at a time, in their own deep pass. Never in bulk.

THE SHAPE OF A SHAPE

A "shape" here is the sentence with its variable parts removed. Names, places, dates and numbers are
the variable parts -- a writer chooses different ones for every dish, so they cannot be what makes two
sentences the same shape. What remains is the frame: the word order, the verbs, the clause
structure.

    "The <dish> is a <kind> dish that is <verb> in <place>."
      -> "The is a dish that is in ."

Both frames normalise to the same string, so the two sentences are the same shape. Two different
writers producing that shape independently is a coincidence; three is a template.

THE CATALOGUE

Published pages are read from a catalogue file: one JSON object per line, or a JSON array, of the
form:

    {"slug": "hamburger", "intro": "Layers of fried aubergine ...", "name": "Hamburger"}

`name` is optional and defaults to the slug. `intro` is the page's first paragraph -- enough for the
intro-shape check. The catalogue is NOT read from the database: the checker runs on a writer's
machine, often before the page is published, and a database read would make the check depend on
live state it has no business touching. The catalogue is built and cached by the pipeline that
publishes, and it is a snapshot.

COMMANDS

    python3 sameness_check.py --record <record.json> --catalogue <catalogue.jsonl>
    python3 sameness_check.py --catalogue <catalogue.jsonl> --report

The first compares one record against the catalogue. The second prints the catalogue report alone,
which is the weekly report of the most repeated frames across the catalogue.
"""

import argparse
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

# The intro-shape threshold: warn above this fraction of published intros.
INTRO_SHAPE_WARN_RATIO = 0.02

# The sentence-frame threshold: error at this many dishes or more.
FRAME_ERROR_DISHES = 3

# How many frames the catalogue report lists.
REPORT_TOP_FRAMES = 25

# The frame is compared on its words, so a frame must be at least this long to mean anything.
# A two-word frame ("of the") is shared by everything and tells nobody anything.
MIN_FRAME_WORDS = 5

# A name, place, date or number: the variable part of a sentence.
#
# The roman-numeral alternative MUST be case-SENSITIVE and must be the WHOLE
# word. With IGNORECASE it matched any run of i/v/x/l/c at a word boundary, so
# "Irish" became "rish", "combining" became "ombining" and "concentrating"
# became "oncentrating" -- which silently mangled every frame and made the
# catalogue look as if it had no sameness at all. A check that cannot see the
# thing it exists to find is worse than no check.
_VARIABLE = re.compile(
    r"""
      \b\d[\d,.]*                    # numbers: 12, 1908, 3.5
    | \b\d+(?:st|nd|rd|th)\b         # ordinals: 21st
    | \b(?:X{0,3}(?:IX|IV|V?I{0,3}|L|C|D|M)+)\b   # roman numerals: XIV, MCML
    """,
    re.VERBOSE,
)

# A capitalised word. The first word of a sentence is stripped separately, so anything still
# capitalised mid-sentence is a name, a place or an organisation.
_PROPER = re.compile(r"^[A-Z][\w'’-]*$")

# A word with the surrounding punctuation and any trailing possessive or plural 's' removed, so
# that "Kerala's" and "Cherries," are recognised as words.
_WORD_ONLY = re.compile(r"^[\W_]*(.*?)[\W_]*$", re.DOTALL)
_TRAILING_S = re.compile(r"'s$|s$")

_WORD = re.compile(r"[\w°½¼¾⅛⅓⅔]+(?:[-'’][\w]+)*")

# The stock phrases the standard bans. A frame built entirely out of these is worse than useless.
STOCK_PHRASES = (
    "is a popular",
    "is a traditional dish",
    "is often served",
    "is enjoyed",
    "is known for",
    "can be found in",
    "is served with",
    "is a staple",
    "is a favourite",
)


def split_sentences(text):
    """The sentences of a text, in order. Mirrors check_atlas.py's `sentences()` count.

    An abbreviation's dot is NOT a sentence end. "A Southwestern U.S. casserole" is ONE
    sentence; splitting it after "U.S." leaves a three-word fragment that the frame check then
    throws away -- which is how a page silently stops being checked at all.
    """
    t = re.sub(r"\b(e\.g|i\.e|c|ca|approx|no|St|Dr|Mr|Mrs|Ms|vs)\.", "x", text or "")
    # A dotted abbreviation: one or more single capital letters each followed by a dot
    # ("U.S.", "U.K.", "U.S.A."), and the initials form ("J. R. R. Tolkien").
    t = re.sub(r"\b(?:[A-Z]\.){2,}", "x", t)
    # A single capital letter followed by a dot ("A.西南 ...") is an initial, not a sentence end.
    t = re.sub(r"(?<![.!?])\b([A-Z])\.", r"\1x", t)
    # ...but a single capital letter that ENDS the text is a sentence end.
    t = re.sub(r"\b([A-Z])x(?=$|\n)", r"\1.", t)
    parts = re.split(r"(?<=[.!?])\s+", t.strip())
    return [p.strip() for p in parts if p.strip()]


def _is_proper(word):
    """Is this word a proper noun -- a name, a place, an organisation?

    The word is taken without its surrounding punctuation, and a trailing possessive or plural 's' is
    taken off, so "Kerala's" and "Cherries," are both recognised.
    """
    bare = _WORD_ONLY.match(word)
    if bare is None:
        return False
    bare = bare.group(1)
    if not bare:
        return False
    bare = _TRAILING_S.sub("", bare)
    if not bare:
        return False
    return bool(_PROPER.match(bare))


def strip_variables(sentence):
    """Remove the variable parts of a sentence: names, places, dates and numbers.

    The result is the sentence's SHAPE -- what is left when the writer's choices are taken away.
    """
    s = sentence
    # Numbers first, so "1908" does not leave "19" and "08" behind.
    s = _VARIABLE.sub(" ", s)
    # Proper nouns: a capitalised word that is not the first word of the sentence.
    words = s.split()
    out = []
    for i, w in enumerate(words):
        if i > 0 and _is_proper(w):
            out.append(" ")
            continue
        out.append(w)
    s = " ".join(out)
    # Lowercase, so casing differences are not a difference.
    s = s.lower()
    # Collapse punctuation and whitespace to single spaces.
    s = re.sub(r"[^\w\s]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def frame_of(sentence):
    """The frame of a sentence, or None when it is too short to mean anything."""
    shape = strip_variables(sentence)
    if len(shape.split()) < MIN_FRAME_WORDS:
        return None
    return shape


def intro_shape(intro, name=None):
    """The shape of a page's intro: its first sentence, with the dish's own name swapped out.

    The dish's name is removed FIRST, so that two pages whose first sentences differ only in the
    dish they are about are the same shape.
    """
    sentences = split_sentences(intro or "")
    if not sentences:
        return None
    first = sentences[0]
    if name:
        # The name may appear with different capitalisation or in a different form ("hamburger" /
        # "Hamburger"). Remove it case-insensitively, word boundaries included.
        first = re.sub(rf"\b{re.escape(name)}\b", " ", first, flags=re.IGNORECASE)
    return frame_of(first)


def load_catalogue(path):
    """The published pages: a list of {"slug", "name", "intro"}.

    Accepts a JSON array, or one JSON object per line (JSONL).
    """
    text = Path(path).read_text(encoding="utf-8")
    stripped = text.strip()
    if not stripped:
        return []
    if stripped.startswith("["):
        records = json.loads(stripped)
    else:
        records = []
        for line in stripped.splitlines():
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            records.append(json.loads(line))
    pages = []
    for r in records:
        slug = r.get("slug")
        if not slug:
            continue
        pages.append(
            {
                "slug": slug,
                "name": r.get("name") or slug,
                "intro": r.get("intro") or "",
            }
        )
    return pages


def check_sameness(rec, catalogue, rep):
    """The checks, on one record against the catalogue.

    `rep` is a check_atlas.py Report, so the messages land in the same place as every other check.
    """
    if rec.get("kind") != "dish":
        # The sameness check is about a DISH page. Families and lineages have their own shapes and
        # their own pages; comparing them to dish intros would be a false positive.
        return

    name = rec.get("name") or rec.get("slug", "")
    slug = rec.get("slug", "")

    intro_sentences = rec.get("intro") or []
    intro_text = " ".join(s.get("text", "") for s in intro_sentences)
    own_shape = intro_shape(intro_text, name)
    if own_shape is None:
        rep.warn("intro", "no intro sentence to compare; the sameness check did not run")
        return

    # ── Check 1: the intro shape ──────────────────────────────────────────────────────────────
    published_shapes = Counter()
    for page in catalogue:
        if page["slug"] == slug:
            continue
        shape = intro_shape(page["intro"], page["name"])
        if shape is None:
            continue
        published_shapes[shape] += 1

    total = sum(published_shapes.values())
    if total:
        matching = published_shapes.get(own_shape, 0)
        ratio = matching / total
        if ratio > INTRO_SHAPE_WARN_RATIO:
            rep.warn(
                "intro",
                f"the first sentence has the same shape as {matching} of {total} published intros "
                f"({ratio:.1%}, over the {INTRO_SHAPE_WARN_RATIO:.0%} threshold). "
                "Rewrite the opening so it does not follow the catalogue's habit.",
            )

    # ── Check 2: the sentence frames ─────────────────────────────────────────────────────────
    # Every published sentence, by frame, and the dishes it appears in.
    frame_dishes = defaultdict(set)
    for page in catalogue:
        for sentence in split_sentences(page["intro"]):
            frame = frame_of(sentence)
            if frame:
                frame_dishes[frame].add(page["slug"])

    # The record's own sentences, and the frames they use.
    own_frames = {}
    for where, text in _record_prose(rec):
        for sentence in split_sentences(text):
            frame = frame_of(sentence)
            if not frame:
                continue
            own_frames.setdefault(frame, []).append(where)

    for frame, wheres in own_frames.items():
        dishes = frame_dishes.get(frame, set())
        if len(dishes) >= FRAME_ERROR_DISHES:
            rep.err(
                wheres[0],
                f"this sentence frame occurs across {len(dishes)} other dishes "
                f"({', '.join(sorted(dishes)[:6])}{'...' if len(dishes) > 6 else ''}), "
                f"at or above the {FRAME_ERROR_DISHES}-dish threshold. "
                "Rewrite it with the specifics of this dish.",
            )


def _record_prose(rec):
    """(where, text) for the record's own prose, reusing check_atlas.py's prose_items."""
    try:
        from check_atlas import prose_items
    except ImportError:
        return
    for where, text in prose_items(rec):
        yield where, text


def catalogue_report(catalogue, top=REPORT_TOP_FRAMES):
    """The most repeated frames across the catalogue, with the dishes they affect.

    This is the weekly report: it is how the EXISTING sameness gets found and fixed, one page at a
    time.
    """
    frame_dishes = defaultdict(set)
    frame_count = Counter()
    for page in catalogue:
        for sentence in split_sentences(page["intro"]):
            frame = frame_of(sentence)
            if not frame:
                continue
            frame_dishes[frame].add(page["slug"])
            frame_count[frame] += 1

    # A frame that appears in only one dish is not sameness -- it is that dish's own wording.
    repeated = [
        (frame, count, frame_dishes[frame])
        for frame, count in frame_count.items()
        if len(frame_dishes[frame]) >= 2
    ]
    repeated.sort(key=lambda t: (-len(t[2]), -t[1], t[0]))

    lines = []
    lines.append(f"SAMENESS REPORT: {len(catalogue)} published pages")
    lines.append("")
    if not repeated:
        lines.append("No frame occurs across 2 or more dishes.")
        return "\n".join(lines)
    lines.append(f"Frames occurring across 2 or more dishes: {len(repeated)}")
    lines.append("")
    for frame, count, dishes in repeated[:top]:
        ordered = ", ".join(sorted(dishes))
        lines.append(f"  [{len(dishes)} dishes, {count} uses] {frame}")
        lines.append(f"      {ordered}")
    if len(repeated) > top:
        lines.append("")
        lines.append(f"  ... and {len(repeated) - top} more.")
    return "\n".join(lines)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--record", help="the record under construction")
    ap.add_argument("--catalogue", help="the published pages (JSON array or JSONL)")
    ap.add_argument("--report", action="store_true", help="print the catalogue report and exit")
    ap.add_argument("--top", type=int, default=REPORT_TOP_FRAMES, help="how many frames the report lists")
    a = ap.parse_args()

    if not a.catalogue:
        print("ERROR --catalogue is required")
        return 2
    if not Path(a.catalogue).exists():
        print(f"ERROR catalogue not found: {a.catalogue}")
        return 2

    catalogue = load_catalogue(a.catalogue)

    if a.report:
        print(catalogue_report(catalogue, a.top))
        return 0

    if not a.record:
        print("ERROR --record is required unless --report is given")
        return 2

    try:
        rec = json.loads(Path(a.record).read_text(encoding="utf-8"))
    except Exception as e:  # noqa: BLE001
        print(f"ERROR cannot read {a.record}: {e}")
        return 2

    # The Report class lives in check_atlas.py. Importing it keeps one format for every message.
    try:
        from check_atlas import Report
    except ImportError:
        sys.path.insert(0, str(Path(__file__).parent))
        from check_atlas import Report

    rep = Report()
    check_sameness(rec, catalogue, rep)
    for line in rep.errors + rep.warnings:
        print(line)
    print(
        f"\n{'FAIL' if rep.errors else 'PASS'} (sameness): {len(rep.errors)} error(s), "
        f"{len(rep.warnings)} warning(s), against {len(catalogue)} published pages"
    )
    return 1 if rep.errors else 0


if __name__ == "__main__":
    sys.exit(main())
