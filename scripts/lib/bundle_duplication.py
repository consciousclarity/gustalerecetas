#!/usr/bin/env python3
"""The DUPLICATION check -- a claim that copies a published page's text.

This is NOT the sameness check. The sameness check
(`tools/hermes-skills/gustale-atlas-writer/scripts/sameness_check.py`)
finds pages that follow ONE TEMPLATE: it compares the SHAPE of a
sentence with the shape every published intro has, and it errors when a
frame recurs across three or more dishes.

The sameness check cannot see a claim that copies ONE published page's
text. A copied sentence produces a frame identical to that page's own
frame -- but that frame lives on exactly ONE dish, and the threshold is
THREE. So the copy passes: reproduced with the published `laksa` intro
placed verbatim in a bundle label, the sameness check reports "PASS
(sameness): 0 error(s), 0 warning(s), against 1438 published pages".

The sameness check's contract is documented and shared -- it is used by
the page-writing pipeline too -- so it is not changed here. This check
answers the other question, and it belongs to the importer.

HOW IT MATCHES
--------------
Normalise NFKC, casefold, strip punctuation, collapse whitespace. The
names and numbers are KEPT: they are what makes two sentences about
different dishes different, and the frame check's opposite rule (strip
the specifics to compare the shape) is not what this question needs.

  * EXACT: the normalised claim equals a published intro, or one
    contains the other. The contained span must clear the short-text
    cutoff, so a short legitimate intro inside a long claim cannot
    block.
  * CONTAINMENT: 5-word shingles, and the score is the fraction of the
    CLAIM's shingles that the page also has. Containment, not Jaccard:
    a published intro is longer than a claim, and Jaccard would dilute a
    copied sentence against all that extra text.

The thresholds are named constants because they are the ones the
standard states, and a test asserts them.

WHAT IT DOES NOT COVER
----------------------
The catalogue holds each published page's INTRO -- its first paragraph.
Body prose (a page's history, variants, connections) is NOT in the
catalogue, so a copy of THAT is not found. This check is an honest
partial gate, and the importer says so when it reports.

A blank or absent catalogue is a FAILURE, never a pass: an empty
catalogue makes every check pass vacuously.
"""

from __future__ import annotations

import re
import unicodedata
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path

# The shingle length, in words.
SHINGLE_WORDS = 5

# A claim shorter than this is compared by EXACT match only: a venue
# name is short, and short legitimate phrases match by accident.
MIN_CLAIM_WORDS = 8

# The containment score at which a near-copy is refused outright.
DUPLICATION_ERROR = 0.8

# The containment score at which a near-copy is reported as a warning.
DUPLICATION_WARN = 0.5

# Punctuation becomes a space, so two words never fuse into one. The
# digits are kept: `1.5` becomes `1 5`, and that is the price of not
# treating a decimal as a single token.
_PUNCT = re.compile(r"[^\w\s]", re.UNICODE)
_WS = re.compile(r"\s+", re.UNICODE)


def normalise(text: str) -> str:
    """The comparable form of a piece of text."""
    if not text:
        return ""
    folded = unicodedata.normalize("NFKC", text).casefold()
    stripped = _PUNCT.sub(" ", folded)
    return _WS.sub(" ", stripped).strip()


def words(text: str) -> list[str]:
    """The comparable words of a piece of text."""
    normalised = normalise(text)
    return normalised.split() if normalised else []


def shingles(text: str, size: int = SHINGLE_WORDS) -> set[str]:
    """The distinct word-shingles of a piece of text.

    DISTINCT, not a multiset: a phrase repeated three times in a
    paragraph is one piece of evidence, not three.
    """
    tokens = words(text)
    if len(tokens) < size:
        return set()
    return {
        " ".join(tokens[index:index + size])
        for index in range(len(tokens) - size + 1)
    }


@dataclass(frozen=True)
class DuplicateHit:
    """One claim that collides with one published page."""

    slug: str
    claim_key: str
    claim_field: str
    match_kind: str      # "exact" | "contains" | "contained-in"
    score: float
    detail: str

    def describe(self) -> str:
        return (
            f"the claim '{self.claim_key}' ({self.claim_field}) "
            f"{self.match_kind} the published page '{self.slug}' "
            f"({self.detail})"
        )


class DuplicationChecker:
    """The catalogue, loaded once, indexed once."""

    def __init__(self, pages: list[dict]) -> None:
        self.pages = pages
        self._normalised: list[tuple[str, str, str]] = []   # slug, name, normalised
        self._index: dict[str, set[int]] = defaultdict(set)
        self._usable = 0
        for position, page in enumerate(pages):
            slug = page.get("slug") or ""
            name = page.get("name") or slug
            intro = page.get("intro") or ""
            normalised = normalise(intro)
            if not normalised:
                continue
            self._usable += 1
            self._normalised.append((slug, name, normalised))
            for shingle in shingles(intro):
                self._index[shingle].add(position)

    @property
    def usable_pages(self) -> int:
        """The pages with an intro to compare against."""
        return self._usable

    def _candidates(self, claim: str) -> set[int]:
        """The pages sharing at least two shingles with the claim.

        The hit count is derived from the claim's own distinct shingle
        count, so a short claim is not judged on one accidental hit.
        """
        claim_shingles = shingles(claim)
        if not claim_shingles:
            return set()
        needed = max(2, -(-len(claim_shingles) * DUPLICATION_WARN // 1))
        hits: dict[int, int] = defaultdict(int)
        for shingle in claim_shingles:
            for position in self._index.get(shingle, ()):  # noqa: B007
                hits[position] += 1
        return {position for position, count in hits.items() if count >= needed}

    def check(self, claim_key: str, claim_field: str, text: str,
              own_slug: str = "") -> list[DuplicateHit]:
        """Every published page this claim collides with."""
        hits: list[DuplicateHit] = []
        normalised = normalise(text)
        if not normalised:
            return hits
        claim_words = words(text)

        # Tier 1: exact, and containment in either direction.
        for position, (slug, _name, page_text) in enumerate(self._normalised):
            if own_slug and slug == own_slug:
                continue
            if normalised == page_text:
                hits.append(DuplicateHit(
                    slug, claim_key, claim_field, "exact", 1.0,
                    "the claim is the published page's text word for word"))
                continue
            if len(claim_words) >= MIN_CLAIM_WORDS:
                if normalised in page_text:
                    hits.append(DuplicateHit(
                        slug, claim_key, claim_field, "contains", 1.0,
                        "the claim's whole text appears in the published page"))
                elif page_text in normalised and \
                        len(page_text.split()) >= MIN_CLAIM_WORDS:
                    hits.append(DuplicateHit(
                        slug, claim_key, claim_field, "contained-in", 1.0,
                        "the published page's whole text appears in the claim"))

        # Tier 2: shingle containment.
        claim_shingles = shingles(text)
        if claim_shingles and len(claim_words) >= MIN_CLAIM_WORDS:
            for position in self._candidates(text):
                slug, _name, page_text = self._normalised[position]
                if own_slug and slug == own_slug:
                    continue
                page_shingles = shingles(page_text)
                if not page_shingles:
                    continue
                score = len(claim_shingles & page_shingles) / len(claim_shingles)
                if score >= DUPLICATION_WARN:
                    hits.append(DuplicateHit(
                        slug, claim_key, claim_field, "containment", score,
                        f"{score:.0%} of the claim's wording is shared with "
                        f"the published page"))

        return hits


def load_pages(path: Path) -> list[dict]:
    """The published pages, from a JSONL or JSON-array catalogue."""
    import json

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
    for record in records:
        slug = record.get("slug")
        if not slug:
            continue
        pages.append({
            "slug": slug,
            "name": record.get("name") or slug,
            "intro": record.get("intro") or "",
        })
    return pages
