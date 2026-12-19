#: READER TEXT -- the fields whose text a reader actually sees.
#:
#: The depth reader (`apps/web/src/components/DishDepthReader.tsx`)
#: states its own contract:
#:
#:     WHAT THE READER NEVER SEES
#:       * the method sentence ("Each line is what one source supports...")
#:       * the source's own bibliographic string
#:       * a research key, a locator, or a note about how a row was derived
#:       * a raw URL as link text
#:       * an internal word like "the record"
#:
#: The API omits `source_locator` and `sources.citation_text` from the
#: payload, so those cannot reach the page. But `scope_note` IS returned
#: and IS rendered -- `DishDepthReader.tsx` puts it in a
#: `<p class="depth-card__scope">`. So a scope note that carries a
#: research key, or a note about how the row was derived, reaches the
#: live site verbatim.
#:
#: This module is the guard on that. It is a PARSE-TIME check: a bundle
#: whose reader text carries research furniture is refused before the
#: importer plans anything, so the defect can never reach a database.
#:
#: What counts as research furniture:
#:
#:   * a research KEY -- `s19`, `s01-jkkn-laksa-penang`. The key is how
#:     the research names a capture; a reader has no way to resolve it.
#:   * an INTERNAL IDENTIFIER -- `gus-243`, `0073`, a migration name.
#:   * a FILE PATH -- `.sql`, `.py`, `.ts`.
#:   * META-COMMENTARY about the research apparatus -- "in the same
#:     paragraph", "the register does not say", "the source does not
#:     say", "the record". These describe how the row was derived, and
#:     the reader's contract says the reader never sees that.
#:
#: The check is deliberately about SHAPE, not about particular sources.
#: A row that names a year, a place, a cook or a technique is what the
#: reader wants. A row that explains its own provenance is furniture.

from __future__ import annotations

import re
from typing import Any, Iterable

#: The fields a reader sees, per row type. `label` and `scope_note` are
#: the two that carry prose; `place_label` and `period_label` are
#: headings the reader reads as a caption.
#:
#: `locator` is DELIBERATELY absent: it is the research's own pointer
#: into a capture, and the API omits it from the payload. It is not
#: reader text, so a key in it is not a leak.
#:
#: `source` is DELIBERATELY absent for the same reason: it IS the
#: citation, and it is a key by design.
READER_FIELDS: dict[str, tuple[str, ...]] = {
    "culture_items": ("label", "scope_note", "place_label", "period_label"),
    "venues": ("name", "scope_note", "place_label", "years_label", "note"),
    "journey_beats": ("label", "title", "scope_note", "place_name", "note"),
    "journey_movements": ("label", "scope_note", "note"),
    "lineages": ("name", "scope_note", "note"),
    "ingredients": ("name", "note"),
    "ingredient_categories": ("name", "note"),
    "practice_notes": (
        "label",
        "label_local",
        "what_changes",
        "how_achieved",
        "what_is_perceived",
        "sensory_text",
        "instruction_text",
        "question_text",
        "answer_text",
        "country",
        "region",
        "difference",
        "study_payload",
        "scope_caption",
        "alt_text",
        "scope_note",
    ),
}

#: A research KEY: `s19`, `s01-jkkn-laksa-penang`. A bare `sNN` or an
#: `sNN-slug`. Word-bounded so `s19` inside a longer word is not a hit,
#: and so a digit sequence that happens to follow an `s` is only a hit
#: when the whole token is `s` plus digits.
_KEY_RE = re.compile(r"\bs\d{2}\b")

#: An internal identifier: a migration number, a ticket, a migration
#: file stem. `gus-243`, `GUS-243`.
_INTERNAL_ID_RE = re.compile(r"\bgus-\d+\b", re.IGNORECASE)

#: A file path or extension. `.sql`, `.py`, `.ts`, `.md`, `.txt`, `.yaml`.
#: Explicit extensions so decimal numbers (`1.51%`, `13.54`) do not trip it.
_FILE_RE = re.compile(
    r"\.(?:sql|py|ts|tsx|js|jsx|md|txt|yaml|yml|json|csv|sh|html|css|log)\b",
    re.IGNORECASE,
)

#: Meta-commentary about the research apparatus. Each of these names
#: the RESEARCH, not the dish -- a reader has no "paragraph", no
#: "register", no "source" and no "record" to refer to.
_META_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("the same paragraph", re.compile(r"\bin the same paragraph\b", re.IGNORECASE)),
    ("the same passage", re.compile(r"\bin the same passage\b", re.IGNORECASE)),
    ("the same section", re.compile(r"\bin the same section\b", re.IGNORECASE)),
    ("the register does not say", re.compile(r"\bthe register does not say\b", re.IGNORECASE)),
    ("the register does not date", re.compile(r"\bthe register does not date\b", re.IGNORECASE)),
    ("the register cites no", re.compile(r"\bthe register cites no\b", re.IGNORECASE)),
    ("the source does not say", re.compile(r"\bthe source does not say\b", re.IGNORECASE)),
    ("the source does not explain", re.compile(r"\bthe source does not explain\b", re.IGNORECASE)),
    ("the record", re.compile(r"\bthe record\b", re.IGNORECASE)),
    ("this record", re.compile(r"\bthis record\b", re.IGNORECASE)),
    ("the study does not", re.compile(r"\bthe study does not\b", re.IGNORECASE)),
    ("the article cites", re.compile(r"\bthe article cites\b", re.IGNORECASE)),
    ("the report names neither", re.compile(r"\bthe report names neither\b", re.IGNORECASE)),
    ("the report notes", re.compile(r"\bthe report notes\b", re.IGNORECASE)),
    ("the entry's start date", re.compile(r"\bthe entry'?s start date\b", re.IGNORECASE)),
    # The POSSESSIVE form of any research noun: "the source's framing",
    # "the report's own account", "the register's scope".  The noun names
    # the RESEARCH APPARATUS, which the reader has no way to resolve.
    ("a possessive research noun",
     re.compile(r"\bthe (?:source|report|register|record|article|study|ledger)'?s\b", re.IGNORECASE)),
    ("was not read", re.compile(r"\bwas not read\b", re.IGNORECASE)),
    ("was not retrieved", re.compile(r"\bwas not retrieved\b", re.IGNORECASE)),
    ("was not verified", re.compile(r"\bwas not verified\b", re.IGNORECASE)),
    ("was not independently verified", re.compile(r"\bwas not independently verified\b", re.IGNORECASE)),
)


class ReaderTextError(Exception):
    """A reader-facing field carries research furniture.

    Raised as its own type so the importer can report the field and
    the offending text, rather than a bare "invalid bundle".
    """

    def __init__(self, findings: list[str]) -> None:
        self.findings = findings
        detail = "\n".join(f"  - {f}" for f in findings)
        super().__init__(
            "reader-facing text carries research furniture:\n" + detail
        )


def _scan(text: str) -> list[str]:
    """The furniture found in one piece of reader text."""
    hits: list[str] = []
    m = _KEY_RE.search(text)
    if m:
        hits.append(f"a research key ({m.group(0)!r})")
    m = _INTERNAL_ID_RE.search(text)
    if m:
        hits.append(f"an internal identifier ({m.group(0)!r})")
    m = _FILE_RE.search(text)
    if m:
        hits.append(f"a file extension ({m.group(0)!r})")
    for name, pattern in _META_PATTERNS:
        if pattern.search(text):
            hits.append(f"research meta-commentary ({name!r})")
    return hits


#: Narrow, sha256-pinned grandfather allowlist for ALREADY-PUBLISHED
#: practice_notes rows that predate practice_notes scanning.
#:
#: Keyed by (bundle_sha256, note_key, field_path). Any edit to the
#: bundle changes its sha256 and immediately re-enables the gate.
#: Remove these entries when poutine.depth.yaml is next updated on live.
_PUBLISHED_PRACTICE_NOTE_ALLOWLIST: frozenset[tuple[str, str, str]] = frozenset(
    {
        (
            "e4ed17890f3d7f5828d5f9a6ca33c66adf31a9e2ca4573e9d25a6822963455e9",
            "p-poutine-build-the-bowl",
            "study_payload.steps[0].text",
        ),
        (
            "e4ed17890f3d7f5828d5f9a6ca33c66adf31a9e2ca4573e9d25a6822963455e9",
            "p-poutine-build-the-bowl",
            "study_payload.steps[3].text",
        ),
    }
)


def _iter_strings(value: Any, path: str) -> Iterable[tuple[str, str]]:
    """Yield every (field_path, text) pair in a string or nested structure."""
    if isinstance(value, str):
        if value:
            yield path, value
    elif isinstance(value, dict):
        for k, v in value.items():
            yield from _iter_strings(v, f"{path}.{k}")
    elif isinstance(value, (list, tuple)):
        for i, v in enumerate(value):
            yield from _iter_strings(v, f"{path}[{i}]")


def find_reader_leaks(bundle: Any) -> list[str]:
    """Every reader-facing leak in a parsed bundle.

    Takes any object carrying the row sections (the parsed bundle
    itself, or a probe built from the parser's local lists), so it
    works on exactly the text the importer would write.
    """
    findings: list[str] = []

    def rows(name: str) -> Iterable[Any]:
        section = getattr(bundle, name, None)
        return section if section else []

    bundle_sha256 = getattr(bundle, "sha256", None)

    for section_name, fields in READER_FIELDS.items():
        for row in rows(section_name):
            key = getattr(row, "key", None) or getattr(row, "name", "?")
            for field in fields:
                raw_value = getattr(row, field, None)
                if not raw_value:
                    continue
                for field_path, value in _iter_strings(raw_value, field):
                    if (
                        section_name == "practice_notes"
                        and bundle_sha256
                        and (bundle_sha256, key, field_path)
                        in _PUBLISHED_PRACTICE_NOTE_ALLOWLIST
                    ):
                        continue
                    hits = _scan(value)
                    if hits:
                        findings.append(
                            f"{section_name} {key!r} field {field_path!r}: "
                            f"{'; '.join(hits)} -- {value[:120]!r}"
                        )
    return findings


def assert_reader_text_clean(bundle: Any) -> None:
    """Raise `ReaderTextError` if any reader-facing field leaks."""
    findings = find_reader_leaks(bundle)
    if findings:
        raise ReaderTextError(findings)
