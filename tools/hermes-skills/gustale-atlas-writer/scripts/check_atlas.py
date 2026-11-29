#!/usr/bin/env python3
"""check_atlas.py: check a Gustale Atlas record (dish, family or lineage), The Working Record, Atlas 1.0.

Usage:
  python3 check_atlas.py RECORD.json [--schema atlas-record.schema.json] [--sources-dir DIR]
  python3 check_atlas.py RECORD.json --reference-dir DIR     (G6: originality against reference texts only)

Runs the JSON Schema (when jsonschema is installed), then the rules the schema
cannot express:
  - every dish sentence is anchored to a statement; every statement has a supporting citation
  - family and lineage sentences cite sources
  - wording follows the evidence (origin words need an origin claim; "Documented" needs S1/S2)
  - a family is a classification: no ancestry wording
  - resemblance connections carry no history; directional ones carry a source and a direction
  - word budgets, banned words, exclamation marks
  - originality against the sources' own text (--sources-dir)
  - the Wikipedia-independence gates of RESEARCH-SOURCES.md for a HIGH record: G3 (a source that Wikipedia does
    not cite) and G4 (at least 3 specifics, dish only)
  - --reference-dir: ONLY the originality check, against the Wikipedia article texts (G6, RESEARCH-SOURCES.md §9)
Exit code 0 = no errors (warnings allowed), 1 = errors, 2 = unreadable input.
"""
import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sameness_check import catalogue_report, check_sameness, load_catalogue  # noqa: E402

# ---------------------------------------------------------------- budgets (English words)
B = {
    "dish.intro": (35, 70), "dish.intro.sentences": (2, 3),
    "dish.about": (80, 250),
    "place.explanation": 25,
    "chapter.title": 8, "chapter.label": 45, "chapter.scope_note": 30,
    "movement.label": 20,
    "connection.reason": 20,
    "variant.explanation": 20,
    "family.description": (25, 60),
    "lineage.short": 30, "lineage.concept": (30, 70), "lineage.origin": (0, 70),
    "lineage.long": (120, 300), "lineage.uncertainty": 50, "lineage.cultural": 50,
    "member.explanation": 30,
    "excerpt": 25,
}

BANNED = [
    r"\bsimply\b", r"\bjust\b", r"\beas(y|ily)\b", r"\bdelicious\b", r"\btasty\b", r"\bamazing\b",
    r"\bmouth-?watering\b", r"\bperfect(ly)?\b", r"\bwonderful\b", r"\bbeautiful(ly)?\b",
    r"\bbest[- ]ever\b", r"\bthe best\b", r"\byour favou?rite\b", r"\belevat(e|es|ed|ing)\b",
    r"\bgame[- ]changer\b", r"\bto die for\b", r"\blet'?s dive in\b", r"\bwhether you'?re\b",
    r"\bnestled\b", r"\bsymphony\b", r"\bnext level\b",
    # Atlas: exoticising, ownership and folklore framing
    r"\bexotic\b", r"\bethnic\b", r"\bquintessential\b", r"\biconic\b", r"\bbeloved\b",
    r"\bworld[- ]famous\b", r"\bmost famous\b", r"\bsince time immemorial\b", r"\blegend has it\b",
    r"\bit is said\b", r"\bfor centuries\b", r"\bfor millennia\b", r"\bage-old\b",
]
ATTRIBUTE_ONLY = [r"\btraditional(ly)?\b", r"\bauthentic\b", r"\boriginal\b", r"\bhomemade\b",
                  r"\bnational dish\b", r"\bthe oldest\b", r"\bancient\b"]
ORIGIN_WORDS = re.compile(r"\b(originat\w*|invent\w*|birthplace|created by|first (made|created|cooked|recorded|appeared))\b", re.I)
HISTORY_WORDS = re.compile(r"\b(descend\w*|derived?|ancestor\w*|originat\w*|influenc\w*|spread|introduc\w*|"
                           r"brought|migrat\w*|evolved|invent\w*|birthplace|came from|predecessor)\b", re.I)
DIRECTION_WORDS = re.compile(r"\b(from|into|led to|gave rise|spread to|became|evolved)\b", re.I)
FAKE_HISTORY_IMAGE = re.compile(r"\b(historical photo\w*|period photo\w*|vintage photo\w*|engraving|manuscript|"
                                r"old document|archival|sepia|daguerreotype|woodcut|antique print)\b", re.I)
ORIGIN_PREDICATES = {"originated_in", "originated_at", "created_by"}
DIRECTIONAL = {"ancestor", "developed_from", "adapted_from", "influenced_by", "regional_variant_of", "diaspora"}
# Symmetric (undirected) relation types. `family` is a CLASSIFICATION, not a
# resemblance, but it carries no direction claim, so it is grouped with the
# undirected types here. The vocabulary spells itself two ways — two slugs use
# a hyphen where the rest use an underscore — and the live data uses both, so
# both are accepted (apps/web/src/lib/relationship-grammar.ts says the same).
RESEMBLANCE = {
    "similar_form", "similar_technique", "often_compared_with", "family",
    "shared-ingredient", "shared_ingredient", "similar-serving", "similar_serving",
    "regional-cousin", "shared-method",
}
TRANSMISSION_ROLES = {"ancestor", "descendant", "adaptation", "fusion", "diaspora_adaptation",
                      "trade_route_spread", "colonial_spread", "regional_variant"}
RESEMBLANCE_ROLES = {"cousin", "technique_relative", "ingredient_relative", "parallel_evolution"}
QUALIFYING_TIERS = {"S1", "S2", "S3", "S4", "S5"}
PRIMARY_OR_SCHOLARLY = {"S1", "S2"}

# ---------------------------------------------------------------- rights (RESEARCH-SOURCES.md §7)
# The allowlist for an ARCHIVAL SCAN, as the owner ruled it on 2026-11-24: Public Domain Mark 1.0,
# CC0 1.0, and the two Creative Commons licences that permit redistribution, BY and BY-SA (any
# version). BY-SA is ALLOWED, and its share-alike obligation is a condition of use, not a bar:
# the scan must be shown unmodified, and the share-alike obligation travels with it.
#
# The three things that stay banned are the ones a share-alike licence cannot fix: NC (the point of
# a scan is to be reused), ND (no derivatives, and a resized or reformatted scan IS a derivative),
# and anything with no rights statement at all.
#
# Every licence is checked as a URI, because the media table stores a URI in `rights_statement` and
# a label in `license` — and the label cannot be matched reliably ("CC BY-SA 4.0" vs "CC BY-SA 3.0"
# vs "cc-by-sa"). The URI is the only form that can be checked mechanically.
RIGHTS_ALLOWED_URI = (
    "https://creativecommons.org/publicdomain/mark/1.0/",
    "https://creativecommons.org/publicdomain/zero/1.0/",
)
# The licence families the allowlist admits. "by-sa" is on it by the owner's ruling of 2026-11-24.
RIGHTS_ALLOWED_FAMILIES = {"pdm", "cc0", "by", "by-sa"}
# A version suffix is allowed on the CC licences (".../by/4.0/"), and the trailing slash is optional.
RIGHTS_REQUIRED_FIELDS = ("statement", "source_url", "institution", "credit")
# A BY-SA scan must be shown unmodified: resizing and format conversion are allowed, cropping,
# retouching and overlays are not. The record states which transformations were applied.
#
# The vocabulary names the two permitted operations (resize, format conversion) and their
# combination, so every truthful outcome has a value. A source that is already in the
# delivery format and is not resized is `none`; a source that is only re-encoded at the
# same dimensions is `format-conversion` -- NOT `none`, because the bytes did change.
#
# The values are relative to the AUTHORITATIVE SOURCE and the PUBLIC RENDITION: what was
# done to the source to produce what the site publishes. `resize` alone means the pixels
# were scaled but the encoding is unchanged; `format-conversion` alone means the encoding
# changed but the dimensions are unchanged.
RIGHTS_ALLOWED_TRANSFORMATIONS = (
    "none",
    "resize",
    "format-conversion",
    "resize-and-format-conversion",
)


# The language codes Creative Commons publishes deeds in.
#
# Mirrors CC_DEED_LANGUAGES in apps/api/src/lib/cc-licence.ts and
# apps/web/src/lib/licenceCredit.ts. All three parsers must agree on which
# licence URIs are real.
CC_DEED_LANGUAGES = frozenset({
    "ar", "ca", "cs", "da", "de", "el", "en", "es", "eu", "fi", "fr",
    "he", "hi", "hr", "hu", "id", "it", "ja", "ko", "lt", "lv", "mx",
    "nl", "no", "pl", "pt", "ro", "ru", "sk", "sl", "sv", "tr", "uk",
    "zh", "zh-hans", "zh-hant",
})


def _rights_licence_of(statement):
    """The licence family of a rights URI.

    Returns one of 'pdm', 'cc0', 'by', 'by-sa', 'by-nc', 'by-nd', 'by-nc-sa', 'by-nc-nd', 'by-sa-nc',
    'by-sa-nd' or None when the URI is not a Creative Commons or Public Domain licence at all.

    The Creative Commons path is ".../licenses/<the-licence>/<version>/", where <the-licence> is a
    hyphen-joined set of tokens: by, by-sa, by-nc, by-nd, by-nc-sa, by-nc-nd. Splitting on "-" and
    testing the token set is the only reliable way to see NC and ND, because "by-nc-sa" contains
    "nc" in the middle and a naive substring test would also fire on the harmless "nc" inside a
    licence NAME like "sinhalese".
    """
    if not statement:
        return None
    u = statement.strip().lower()

    # The HOST is checked, not just the path.
    #
    # The API publishes this URI as a link in the public credit line. A URI
    # that merely contains the right path fragment on the wrong host is not a
    # licence -- "https://evil.example/licenses/by-sa/3.0/" would otherwise
    # pass here and then be refused at publish time, which is exactly the
    # disagreement this checker exists to prevent.
    #
    # The API requires https and the creativecommons.org host. This checker
    # requires the same, so a record that passes here is publishable.
    if not u.startswith("https://"):
        return None
    m = re.match(r"^https://(?:www\.)?creativecommons\.org/", u)
    if not m:
        return None
    # The path keeps its leading slash, so the patterns below can start with
    # one. The hostname match above consumes the slash that follows the
    # host, so it is put back.
    rest = "/" + u[m.end():].rstrip("/")

    # The DEED form carries a language: ".../licenses/by-sa/3.0/deed.en".
    #
    # Creative Commons publishes deeds in a fixed set of languages, and the
    # deed form is what an operator copies when they take the licence link
    # from a Commons file page -- so refusing it would refuse the NORMAL
    # case.
    #
    # The language list is closed, not "any alphabetic suffix": an open rule
    # would accept "/licenses/by-sa/3.0/deed.evil", which is not a deed
    # Creative Commons published.
    #
    # There is NO bare language form ("/licenses/by-sa/3.0/de/"). The API's
    # parser does not accept it either, and a URI that one side accepts and
    # the other refuses fails at publish time.
    deed = re.fullmatch(r"(.*)/deed\.([a-z-]+)", rest)
    if deed:
        rest, deed_lang = deed.group(1), deed.group(2)
        if deed_lang not in CC_DEED_LANGUAGES:
            return None

    if re.fullmatch(r"/publicdomain/mark/1\.0", rest):
        return "pdm"
    if re.fullmatch(r"/publicdomain/zero/1\.0", rest):
        return "cc0"

    m = re.fullmatch(r"/licenses/([a-z-]+)/([0-9.]+)", rest)
    if not m:
        return None
    family, version = m.group(1), m.group(2)

    # The VERSION must be one Creative Commons actually publishes. Everything
    # else 404s, and a licence URI that resolves to nothing is a broken link
    # and a false fact.
    if not _CC_PUBLISHED_VERSIONS.get(family):
        return None
    if version not in _CC_PUBLISHED_VERSIONS[family]:
        return None

    tokens = set(family.split("-"))
    if not tokens <= {"by", "sa", "nc", "nd"}:
        return None
    # A licence with neither NC nor ND is freely redistributable; the rest keep their own name.
    if tokens <= {"by"}:
        return "by"
    if tokens <= {"by", "sa"}:
        return "by-sa"
    return "-".join(sorted(tokens))


# The licence versions Creative Commons actually publishes. Everything else
# 404s at creativecommons.org.
_CC_PUBLISHED_VERSIONS = {
    "by": {"1.0", "2.0", "2.5", "3.0", "4.0"},
    "by-sa": {"1.0", "2.0", "2.5", "3.0", "4.0"},
    "by-nc": {"1.0", "2.0", "2.5", "3.0", "4.0"},
    "by-nd": {"1.0", "2.0", "2.5", "3.0", "4.0"},
    "by-nc-sa": {"1.0", "2.0", "2.5", "3.0", "4.0"},
    "by-nc-nd": {"1.0", "2.0", "2.5", "3.0", "4.0"},
    "by-nd-nc": {"1.0", "2.0", "2.5", "3.0", "4.0"},
}


class Report:
    def __init__(self):
        self.errors, self.warnings = [], []

    def err(self, where, msg):
        self.errors.append(f"ERROR {where}: {msg}")

    def warn(self, where, msg):
        self.warnings.append(f"WARN  {where}: {msg}")


def words(text):
    return len(re.findall(r"[\w°½¼¾⅛⅓⅔]+(?:[-'’][\w]+)*", text or ""))


def sentences(text):
    t = re.sub(r"\b(e\.g|i\.e|c|ca|approx|no|St|Dr|Mr|Mrs)\.", "x", text or "")
    return max(1, len(re.findall(r"[.!?](?=\s|$)", t.strip())))


def dupes(lst):
    seen, out = set(), set()
    for x in lst:
        (out if x in seen else seen).add(x)
    return out


def span(rep, where, n, rng):
    lo, hi = rng if isinstance(rng, tuple) else (0, rng)
    if not lo <= n <= hi:
        rep.err(where, f"{n} words; budget {lo}-{hi}" if lo else f"{n} words; max {hi}")


# ---------------------------------------------------------------- shared
def check_rights(rec, rep):
    """RESEARCH-SOURCES.md §7, enforced. Every source that carries a `rights` object is an archival
    scan candidate: its licence must be on the allowlist, all four facts must be stored with it, and
    a BY-SA scan must declare that it is shown unmodified.

    A source with NO `rights` object is not a scan and is not checked here — a book, an article and a
    Wikipedia reference all carry no rights object and none of them is attached as an image.
    """
    for s in rec["sources"]:
        r = s.get("rights")
        where = f"sources.{s['id']}.rights"
        if r is None:
            continue
        # 1. the four facts §7 requires, stored with the scan
        #
        # A fact that is only WHITESPACE does not count. `if not r.get(f)`
        # accepted "   ", so a record could pass the checker with a blank
        # credit line and then be refused at publish time.
        for f in RIGHTS_REQUIRED_FIELDS:
            if not (r.get(f) or "").strip():
                rep.err(where, f"a scan must store '{f}' (rights_statement, source_url, institution, credit)")

        stmt = (r.get("statement") or "").strip()
        if not stmt:
            continue

        # 2. the licence must be on the allowlist, checked as a URI
        fam = _rights_licence_of(stmt)
        if fam is None:
            rep.err(where, f"'{stmt}' is not a rights statement this project recognises; store the licence URI "
                           "(a Public Domain Mark, a CC0, a CC BY or a CC BY-SA licence)")
            continue
        if fam not in RIGHTS_ALLOWED_FAMILIES:
            rep.err(where, f"'{stmt}' ({fam}) is not on the §7 allowlist; an archival scan may only be used under "
                           "Public Domain Mark 1.0, CC0 1.0, CC BY or CC BY-SA, any version")
            continue

        # 3. the declared transformations must be in the vocabulary.
        #
        # The vocabulary is checked for EVERY family, not only BY-SA. A CC BY
        # scan that declared "cropped" passed the checker here and was
        # refused by the API -- the same disagreement this checker exists to
        # prevent. The DECLARATION is also required for every family: a scan
        # whose transformation was not declared cannot be shown lawfully.
        tr = (r.get("transformations") or "").strip().lower()
        if not tr:
            allowed = ", ".join(f"'{t}'" for t in RIGHTS_ALLOWED_TRANSFORMATIONS)
            rep.err(where, f"a scan must declare its transformations ({allowed}); "
                           "an undeclared transformation cannot be shown")
        elif tr not in RIGHTS_ALLOWED_TRANSFORMATIONS:
            rep.err(where, f"transformations '{tr}' are not allowed on an archival scan: resizing and format "
                           "conversion are, cropping, retouching and overlays are not")

        # 4. a BY-SA scan must RECORD its share-alike obligation, so it can
        #    travel with the image. The transformation vocabulary was already
        #    checked above, for every family.
        if fam == "by-sa":
            if not (r.get("share_alike") or "").strip():
                rep.err(where, "a BY-SA scan must record its share-alike obligation ('share_alike')")


def check_sources(rec, rep):
    ids = [s["id"] for s in rec["sources"]]
    for d in dupes(ids):
        rep.err("sources", f"duplicate id '{d}'")
    for s in rec["sources"]:
        if not s.get("url") and not s.get("isbn"):
            rep.warn(f"sources.{s['id']}", "no url or isbn")
    check_rights(rec, rep)
    return {s["id"]: s for s in rec["sources"]}


def cite(rep, where, ids, src, required=True):
    if required and not ids:
        rep.err(where, "no source_ids")
    for i in ids or []:
        if i not in src:
            rep.err(where, f"unknown source '{i}'")


def qualifying(ids, src):
    return [i for i in ids if i in src and src[i]["tier"] in QUALIFYING_TIERS]


def prose_items(rec):
    """(where, text) for every piece of prose in the record."""
    k = rec["kind"]
    if k == "dish":
        for s in rec["intro"]:
            yield f"intro.{s['key']}", s["text"]
        for s in rec.get("about", []):
            yield f"about.{s['key']}", s["text"]
        for p in rec["places"]:
            yield f"places.{p['key']}", p["explanation"]
        for c in rec["history"]["chapters"]:
            for f in ("title", "label", "scope_note"):
                yield f"history.{c['key']}.{f}", c[f]
        for m in rec["history"]["movements"]:
            yield f"movements.{m['key']}", m["label"]
        for c in rec["connections"]:
            yield f"connections.{c['key']}", c["reason"]
        for v in rec["variants"]:
            yield f"variants.{v['key']}", v["explanation"]
    elif k == "family":
        for s in rec["description"]:
            yield f"description.{s['key']}", s["text"]
    else:
        yield "short_description", rec["short_description"]["text"]
        for f in ("concept_summary", "origin_summary", "long_description"):
            for s in rec[f]:
                yield f"{f}.{s['key']}", s["text"]
        for f in ("uncertainty_note", "cultural_practice_note"):
            if rec.get(f):
                yield f, rec[f]["text"]
        for m in rec["members"]:
            yield f"members.{m['key']}", m["explanation"]
    for i in rec.get("images", []):
        yield f"images.{i['key']}.alt", i["alt"]


def check_words(rec, rep):
    banned = [re.compile(p, re.I) for p in BANNED]
    attrib = [re.compile(p, re.I) for p in ATTRIBUTE_ONLY]
    for where, text in prose_items(rec):
        if "!" in text:
            rep.err(where, "exclamation mark")
        for rx in banned:
            m = rx.search(text)
            if m:
                rep.err(where, f"banned: '{m.group(0)}'")
        for rx in attrib:
            m = rx.search(text)
            if m:
                rep.warn(where, f"'{m.group(0)}' only when a cited source says so, and attributed")


def check_images(rec, rep, allowed_reuse=None):
    for i in rec.get("images", []):
        w = f"images.{i['key']}"
        if rec["kind"] == "dish":
            if not i["reuse"] and not i["prompt"]:
                rep.err(w, "needs a prompt unless an existing cover is reused")
        else:
            if i["prompt"]:
                rep.err(w, "families and lineages never get a generated image; reuse a representative dish's cover")
            if allowed_reuse is not None and i["reuse"] not in allowed_reuse:
                rep.err(w, "reuse must be one of the representative dishes")
        if i.get("prompt") and FAKE_HISTORY_IMAGE.search(i["prompt"]):
            rep.err(w, "never generate an image that looks like a historical record, period photograph or artefact")


# ---------------------------------------------------------------- dish
def check_dish(rec, src, rep):
    st = {s["key"]: s for s in rec["statements"]}
    for d in dupes([s["key"] for s in rec["statements"]]):
        rep.err("statements", f"duplicate key '{d}'")
    for s in rec["statements"]:
        w = f"statements.{s['key']}"
        srcs = [c["source"] for c in s["citations"]]
        cite(rep, w, srcs, src)
        supports = [c["source"] for c in s["citations"] if c["stance"] == "supports"]
        if not supports:
            rep.err(w, "no citation with stance 'supports'")
        if s.get("dispute_state") == "disputed" and len(set(srcs)) < 2:
            rep.err(w, "a disputed claim shows at least two sources' accounts")
        for c in s["citations"]:
            if c.get("excerpt") and words(c["excerpt"]) > B["excerpt"]:
                rep.err(w, f"excerpt {words(c['excerpt'])} words; max {B['excerpt']}")
        if s["value"]["kind"] == "entity" and not s["value"].get("ref"):
            rep.err(w, "entity value needs ref")
        if s["value"]["kind"] == "literal" and not s["value"].get("literal"):
            rep.err(w, "literal value needs literal")

    def anchored(where, sent):
        # A sentence is anchored to a statement where a predicate exists for what it says
        # (origin, naming, creator, dates); every other sentence cites its sources directly.
        if not sent.get("claims") and not sent.get("source_ids"):
            rep.err(where, "every dish sentence needs a statement (claims) or a source (source_ids)")
            return
        for k in sent.get("claims", []):
            if k not in st:
                rep.err(where, f"unknown statement '{k}'")
        if ORIGIN_WORDS.search(sent["text"]) and not any(
                st.get(k, {}).get("predicate") in ORIGIN_PREDICATES for k in sent.get("claims", [])):
            rep.err(where, "origin wording needs an anchored originated_in / originated_at / created_by claim; "
                           "otherwise write 'is associated with'")
        cite(rep, where, sent.get("source_ids", []), src, required=False)

    intro = rec["intro"]
    lo, hi = B["dish.intro.sentences"]
    if not lo <= len(intro) <= hi:
        rep.err("intro", f"{len(intro)} sentences; need {lo}-{hi}")
    span(rep, "intro", sum(words(s["text"]) for s in intro), B["dish.intro"])
    first = rec["slug"].split("-")[0]
    if intro and intro[0]["text"].lower().startswith(first):
        rep.warn("intro", "opens with the dish name; open with the thing itself")
    for s in intro:
        anchored(f"intro.{s['key']}", s)
        if sentences(s["text"]) > 1:
            rep.warn(f"intro.{s['key']}", "one sentence per entry (description_sentences are stored one by one)")
    if rec.get("about"):
        span(rep, "about", sum(words(s["text"]) for s in rec["about"]), B["dish.about"])
        for s in rec["about"]:
            anchored(f"about.{s['key']}", s)

    names = {n["key"]: n for n in rec["names"]}
    for n in rec["names"]:
        cite(rep, f"names.{n['key']}", n["source_ids"], src, required=False)
        if not n["source_ids"]:
            rep.warn(f"names.{n['key']}", "no source for this name")
    places = {p["key"]: p for p in rec["places"]}
    for p in rec["places"]:
        w = f"places.{p['key']}"
        span(rep, w, words(p["explanation"]), B["place.explanation"])
        cite(rep, w, p["source_ids"], src)
        if ORIGIN_WORDS.search(p["explanation"]) and "origin" not in p["relationship_type"]:
            rep.err(w, "an association is not a birthplace claim; say what the source establishes")

    f = rec["facts"]
    for k in f["associated_with"]:
        if k not in places:
            rep.err("facts.associated_with", f"unknown place '{k}'")
    for k in f["also_called"]:
        if k not in names:
            rep.err("facts.also_called", f"unknown name '{k}'")
    for row in ("associated_with", "family", "served_as", "technique", "also_called"):
        if not f[row]:
            rep.warn(f"facts.{row}", "empty: the page shows 'No evidence' for this row")

    ch = rec["history"]["chapters"]
    seqs = [c["sequence"] for c in ch]
    for d in dupes(seqs):
        rep.err("history", f"duplicate sequence {d}")
    if ch and sorted(seqs) != list(range(1, len(seqs) + 1)):
        rep.warn("history", "sequences should run 1..n without gaps")
    chk = {c["key"] for c in ch}
    for c in ch:
        w = f"history.{c['key']}"
        span(rep, f"{w}.title", words(c["title"]), B["chapter.title"])
        span(rep, f"{w}.label", words(c["label"]), B["chapter.label"])
        span(rep, f"{w}.scope_note", words(c["scope_note"]), B["chapter.scope_note"])
        cite(rep, w, [c["source"]], src)
        if not c.get("locator"):
            rep.warn(w, "no locator (page, recipe number or section)")
        if c["confidence"] == "documented" and src.get(c["source"], {}).get("tier") not in PRIMARY_OR_SCHOLARLY:
            rep.err(w, "'documented' needs a primary or scholarly source (S1 or S2)")
        if ORIGIN_WORDS.search(c["label"]) and c["place_role"] != "attestation":
            rep.warn(w, "origin wording in a chapter that is not an attestation")
    for m in rec["history"]["movements"]:
        w = f"movements.{m['key']}"
        if m["from"] not in chk or m["to"] not in chk:
            rep.err(w, "from/to must be chapter keys")
        if m["from"] == m["to"]:
            rep.err(w, "from and to are the same chapter")
        span(rep, w, words(m["label"]), B["movement.label"])
        cite(rep, w, [m["source"]], src)

    seen = set()
    for c in rec["connections"]:
        w = f"connections.{c['key']}"
        if c["target"] == rec["slug"]:
            rep.err(w, "a dish cannot connect to itself")
        if (c["type"], c["target"]) in seen:
            rep.err(w, "duplicate connection")
        seen.add((c["type"], c["target"]))
        span(rep, w, words(c["reason"]), B["connection.reason"])
        cite(rep, w, c["source_ids"], src, required=False)
        if c["type"] in DIRECTIONAL:
            if not c["source_ids"]:
                rep.err(w, f"'{c['type']}' asserts history: it needs at least one source")
            if "this_dish_is" not in c:
                rep.err(w, "directional type needs this_dish_is (source = predecessor/broader, target = derived/variant)")
            if not c["direction_known"]:
                rep.err(w, f"'{c['type']}' is directional; use connection_proposed when the direction is unknown")
        elif c["type"] == "connection_proposed":
            if c["direction_known"] and "this_dish_is" not in c:
                rep.err(w, "direction_known is true: say which end this dish is")
            if not c["direction_known"]:
                if "this_dish_is" in c:
                    rep.err(w, "direction unknown: no this_dish_is, and no arrow anywhere")
                m = DIRECTION_WORDS.search(c["reason"])
                if m:
                    rep.warn(w, f"'{m.group(0)}' may imply a direction the data does not have")
        else:
            if "this_dish_is" in c:
                rep.err(w, f"'{c['type']}' has no direction")
            m = HISTORY_WORDS.search(c["reason"])
            if m:
                rep.err(w, f"'{c['type']}' states a resemblance, not history: remove '{m.group(0)}'")
    for v in rec["variants"]:
        w = f"variants.{v['key']}"
        if v["target"] == rec["slug"]:
            rep.err(w, "a dish cannot be its own variant")
        span(rep, w, words(v["explanation"]), B["variant.explanation"])
        cite(rep, w, v["source_ids"], src)
        if not v["changed_elements"]:
            rep.warn(w, "name what changes (changed_elements)")
    check_images(rec, rep)

    if rec["agent"]["confidence"] == "HIGH":
        for s in rec["statements"]:
            if not qualifying([c["source"] for c in s["citations"] if c["stance"] == "supports"], src):
                rep.err("agent.confidence", f"HIGH, but statement '{s['key']}' has no S1-S5 supporting source")
        for s in rec["intro"] + rec.get("about", []):
            if not s.get("claims") and not qualifying(s.get("source_ids", []), src):
                rep.err("agent.confidence", f"HIGH, but sentence '{s['key']}' cites no S1-S5 source")
        if not f["family"]:
            rep.err("agent.confidence", "HIGH needs a family")


# ---------------------------------------------------------------- family
def check_family(rec, src, rep):
    d = rec["description"]
    span(rep, "description", sum(words(s["text"]) for s in d), B["family.description"])
    for s in d:
        w = f"description.{s['key']}"
        cite(rep, w, s["source_ids"], src)
        m = HISTORY_WORDS.search(s["text"])
        if m:
            rep.err(w, f"a family is a classification, not ancestry: remove '{m.group(0)}' (history belongs in a lineage)")
        if s.get("claims"):
            rep.err(w, "family prose cites sources, not statements")
    if rec["nearest_family"] and rec["nearest_family"] == rec["slug"]:
        rep.err("nearest_family", "cannot be the family itself")
    check_images(rec, rep, set(rec["representative_dishes"]))
    if rec["agent"]["confidence"] == "HIGH":
        for s in d:
            if not qualifying(s["source_ids"], src):
                rep.err("agent.confidence", f"HIGH, but '{s['key']}' cites no S1-S5 source")


# ---------------------------------------------------------------- lineage
def check_lineage(rec, src, rep):
    L = rec["lineage"]
    sd = rec["short_description"]
    span(rep, "short_description", words(sd["text"]), B["lineage.short"])
    if sentences(sd["text"]) != 1:
        rep.err("short_description", "one sentence")
    span(rep, "concept_summary", sum(words(s["text"]) for s in rec["concept_summary"]), B["lineage.concept"])
    span(rep, "origin_summary", sum(words(s["text"]) for s in rec["origin_summary"]), B["lineage.origin"])
    span(rep, "long_description", sum(words(s["text"]) for s in rec["long_description"]), B["lineage.long"])
    paras = {s.get("paragraph", 1) for s in rec["long_description"]}
    if not 2 <= len(paras) <= 4:
        rep.warn("long_description", f"{len(paras)} paragraph(s); 2-4 reads best")
    all_sents = [("short_description", sd)] + [
        (f"{f}.{s['key']}", s) for f in ("concept_summary", "origin_summary", "long_description") for s in rec[f]]
    for f in ("uncertainty_note", "cultural_practice_note"):
        if rec.get(f):
            all_sents.append((f, rec[f]))
            span(rep, f, words(rec[f]["text"]), B["lineage.uncertainty" if f == "uncertainty_note" else "lineage.cultural"])
    for where, s in all_sents:
        cite(rep, where, s["source_ids"], src)
    if L["confidence_level"] != "documented" and not rec.get("uncertainty_note"):
        rep.err("uncertainty_note", f"required when confidence is '{L['confidence_level']}': say what is not known")
    if L["confidence_level"] == "documented" and not any(s["tier"] in PRIMARY_OR_SCHOLARLY for s in src.values()):
        rep.err("lineage.confidence_level", "'documented' needs at least one primary or scholarly source (S1 or S2)")
    if "parallel_evolution" in L["historical_forces"] and L["confidence_level"] == "documented":
        rep.warn("lineage", "parallel evolution with 'documented' confidence: check the wording")

    for dd in dupes([m["dish"] for m in rec["members"]]):
        rep.err("members", f"dish '{dd}' listed twice (one row per dish and lineage)")
    for m in rec["members"]:
        w = f"members.{m['key']}"
        span(rep, w, words(m["explanation"]), B["member.explanation"])
        cite(rep, w, m["source_ids"], src, required=False)
        if m["role"] in TRANSMISSION_ROLES and not m["source_ids"]:
            rep.err(w, f"role '{m['role']}' claims transmission: it needs a source")
        if m["role"] in RESEMBLANCE_ROLES:
            h = HISTORY_WORDS.search(m["explanation"])
            if h:
                rep.err(w, f"role '{m['role']}' is resemblance, not transmission: remove '{h.group(0)}'")
        if m["role"] in ("possible_influence", "uncertain") and m["confidence_level"] in ("documented", "likely"):
            rep.err(w, f"role '{m['role']}' cannot carry confidence '{m['confidence_level']}'")
        if m["role"] in (TRANSMISSION_ROLES - {"ancestor"}) | {"cousin"} and not m["changed_elements"]:
            rep.warn(w, "name what changed (changed_elements)")
    reps = set(L["representative_dishes"])
    for d in reps - {m["dish"] for m in rec["members"]}:
        rep.warn("lineage.representative_dishes", f"'{d}' is not a member")
    check_images(rec, rep, reps)
    if rec["agent"]["confidence"] == "HIGH":
        for where, s in all_sents:
            if not qualifying(s["source_ids"], src):
                rep.err("agent.confidence", f"HIGH, but {where} cites no S1-S5 source")


# ---------------------------------------------------------------- originality
UNIT_TOKENS = {"c", "f", "g", "kg", "ml", "l", "cm", "mm", "in", "x", "bce", "ce", "ad", "bc"}
STOP = {"the", "a", "an", "and", "or", "of", "to", "in", "on", "for", "with", "it", "is", "was", "were",
        "as", "by", "from", "at", "its", "this", "that", "which", "are", "be"}


def wtoks(text):
    toks = re.findall(r"[^\W_]+", (text or "").lower())
    return [t for t in toks if not t.isdigit() and t not in UNIT_TOKENS]


def grams(toks, n):
    return {tuple(toks[i:i + n]) for i in range(len(toks) - n + 1)}


def check_originality(rec, d, rep, label="source", required=False):
    """8+ shared words = ERROR, 6+ = WARN, against every *.txt in d.

    label names the folder's role in messages ("source" or "reference"). required=True (the G6 reference check)
    turns a missing or empty folder into an ERROR: a distance check that read nothing must not pass.
    """
    files = sorted(Path(d).glob("*.txt")) if Path(d).is_dir() else []
    if not files:
        msg = f"no .txt {label} texts in {d}; originality not checked"
        (rep.err if required else rep.warn)("originality", msg)
        return
    i8, i6 = {}, {}
    for f in files:
        t = wtoks(f.read_text(encoding="utf-8", errors="ignore"))
        for g in grams(t, 8):
            i8.setdefault(g, f.stem)
        for g in grams(t, 6):
            i6.setdefault(g, f.stem)
    for where, text in prose_items(rec):
        t = wtoks(text)
        hit = next((g for g in grams(t, 8) if g in i8), None)
        if hit:
            rep.err(where, f"copies wording from {label} '{i8[hit]}': \"{' '.join(hit)}\"; rewrite from the facts")
            continue
        hit = next((g for g in grams(t, 6) if g in i6 and sum(x not in STOP for x in g) >= 3), None)
        if hit:
            rep.warn(where, f"close to {label} '{i6[hit]}': \"{' '.join(hit)}\"")


# ---------------------------------------------------------------- Wikipedia independence (G3, G4)
def specific_items(rec, src):
    """(where, [source ids that back it]) for every item the writer flagged `specific: true` (dish)."""
    st = {s["key"]: s for s in rec.get("statements", [])}
    for sec in ("intro", "about"):
        for s in rec.get(sec, []):
            if s.get("specific"):
                ids = list(s.get("source_ids", []))
                for k in s.get("claims", []):
                    ids += [c["source"] for c in st.get(k, {}).get("citations", []) if c["stance"] == "supports"]
                yield f"{sec}.{s['key']}", ids
    for p in rec.get("places", []):
        if p.get("specific"):
            yield f"places.{p['key']}", list(p["source_ids"])
    for c in rec.get("history", {}).get("chapters", []):
        if c.get("specific"):
            yield f"history.{c['key']}", [c["source"]]


def check_independence(rec, src, rep):
    """G3 and G4 of RESEARCH-SOURCES.md. Applies to dishes and lineages (A12); a family is not in scope.

    G3 (HIGH, dish and lineage): at least one independent S1-S5 source has in_wikipedia_refs == false. A source
       with no in_wikipedia_refs value never counts: the field has to be set, or the gate fails.
    G4 (HIGH, dish only): at least 3 items flagged `specific: true`, each backed by an S1-S5 source.
       A flagged item with no S1-S5 source is an ERROR at any confidence: a specific needs a qualifying source.
    The flags are the writer's claim; the verifier confirms them against source-sheet.md (SKILL.md, stage 3).
    The checker proves the flags exist and are source-backed, not that the fact is true.
    """
    kind, high = rec["kind"], rec["agent"]["confidence"] == "HIGH"
    if kind == "family":
        return
    if high:
        indep = [s for s in rec["sources"] if s["independent"] and s["tier"] in QUALIFYING_TIERS]
        if not any(s.get("in_wikipedia_refs") is False for s in indep):
            unset = [s["id"] for s in indep if "in_wikipedia_refs" not in s]
            rep.err("agent.confidence",
                    "HIGH needs at least one independent S1-S5 source that Wikipedia does not cite "
                    "(in_wikipedia_refs: false, G3)" + (f"; not yet marked: {', '.join(unset)}" if unset else ""))
    if kind != "dish":
        return
    good = 0
    for where, ids in specific_items(rec, src):
        if qualifying(ids, src):
            good += 1
        else:
            rep.err(where, "marked specific, but no S1-S5 source backs it (a specific needs a qualifying source)")
    if high and good < 3:
        rep.err("agent.confidence",
                f"HIGH needs at least 3 specifics from S1-S5 sources (G4); {good} marked. Fewer is allowed, but "
                "then the record is not HIGH and agent.gaps says where Hermes looked")
    if not any(s.get("specific") for s in rec["intro"]):
        rep.warn("intro", "no intro sentence is marked specific; the intro carries at least one (style section 7, rule 1)")


# ---------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("record")
    ap.add_argument("--schema", default=str(Path(__file__).with_name("atlas-record.schema.json")))
    grp = ap.add_mutually_exclusive_group()
    grp.add_argument("--sources-dir", help="folder of <source-id>.txt (the sources' own text, never published)")
    grp.add_argument("--reference-dir", help="folder of *.txt reference texts (the Wikipedia article, English and the "
                     "dish's own language; never sources, never cited). Runs ONLY the originality check (G6); an "
                     "empty or missing folder is an ERROR")
    ap.add_argument("--catalogue", help="the published pages (JSON array or JSONL) for the sameness check. "
                     "Without it the sameness check does not run and the checker says so")
    ap.add_argument("--sameness-report", action="store_true", help="print the catalogue's most repeated sentence "
                     "frames and exit. This is how the existing sameness gets found")
    a = ap.parse_args()
    try:
        rec = json.loads(Path(a.record).read_text(encoding="utf-8"))
    except Exception as e:  # noqa: BLE001
        print(f"ERROR cannot read {a.record}: {e}")
        return 2
    rep = Report()
    try:
        import jsonschema
        schema = json.loads(Path(a.schema).read_text(encoding="utf-8"))
        v = jsonschema.Draft202012Validator(schema, format_checker=jsonschema.FormatChecker())
        errs = sorted(v.iter_errors(rec), key=lambda e: list(e.absolute_path))
        if errs:
            for e in errs:
                path = ".".join(str(p) for p in e.absolute_path) or "(root)"
                msg = e.message
                if e.validator == "oneOf" and e.context:
                    best = sorted(e.context, key=lambda c: len(list(c.absolute_path)))[-1]
                    msg = f"{best.message} (at {'.'.join(str(p) for p in best.absolute_path) or 'root'})"
                print(f"ERROR schema {path}: {msg}")
            print(f"\n{len(errs)} schema error(s); fix these before the cross-field checks run.")
            return 1
    except ImportError:
        rep.warn("schema", "jsonschema not installed; schema not checked")
    except FileNotFoundError:
        rep.warn("schema", f"schema file not found: {a.schema}")

    if a.reference_dir:
        # G6, RESEARCH-SOURCES.md section 9, step 2: the same originality check and thresholds, only the folder
        # and the wording of the messages differ. Nothing else runs.
        check_originality(rec, a.reference_dir, rep, label="reference", required=True)
        for line in rep.errors + rep.warnings:
            print(line)
        print(f"\n{'FAIL' if rep.errors else 'PASS'} (reference originality only): {len(rep.errors)} error(s), "
              f"{len(rep.warnings)} warning(s), {rec['kind']} '{rec['slug']}'")
        return 1 if rep.errors else 0

    src = check_sources(rec, rep)
    {"dish": check_dish, "family": check_family, "lineage": check_lineage}[rec["kind"]](rec, src, rep)
    check_words(rec, rep)
    if a.sources_dir:
        check_originality(rec, a.sources_dir, rep)
    else:
        rep.warn("originality", "run with --sources-dir to check wording against the sources")
    if a.catalogue:
        # The sameness check: this page against every published page. See sameness_check.py and
        # ATLAS-STYLE.md "No two pages sound alike".
        check_sameness(rec, load_catalogue(a.catalogue), rep)
    elif a.sameness_report:
        print(catalogue_report(load_catalogue(a.catalogue)))
        return 0
    else:
        rep.warn("sameness", "run with --catalogue to check this page against the published pages for "
                 "sameness. A page that sounds like the others is the failure this check exists to catch")
    independent = {s["id"] for s in rec["sources"] if s["independent"] and s["tier"] in QUALIFYING_TIERS}
    if rec["agent"]["confidence"] == "HIGH" and len(independent) < 2:
        rep.err("agent.confidence", "HIGH needs at least 2 independent S1-S5 sources")
    check_independence(rec, src, rep)
    if rec["agent"]["confidence"] == "HIGH" and rec["kind"] != "family":
        rep.warn("agent.confidence", "HIGH also needs G6 (the Wikipedia distance check): run this checker with "
                 "--reference-dir, then the fact comparison in RESEARCH-SOURCES.md section 9, and record both in "
                 "verify-report.md")

    for line in rep.errors + rep.warnings:
        print(line)
    print(f"\n{'FAIL' if rep.errors else 'PASS'}: {len(rep.errors)} error(s), {len(rep.warnings)} warning(s), "
          f"{rec['kind']} '{rec['slug']}', confidence proposed {rec['agent']['confidence']}")
    return 1 if rep.errors else 0


if __name__ == "__main__":
    sys.exit(main())
