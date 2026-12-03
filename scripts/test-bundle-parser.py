#!/usr/bin/env python3
"""The bundle parser's own tests."""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent / "lib"))  # noqa: E402

from bundle import BundleError, SOURCE_UUID_NAMESPACE, parse_bundle, uuid5  # noqa: E402

FAILS = []
def check(name, cond, detail=""):
    if cond:
        print(f"  OK    {name}")
    else:
        print(f"  FAIL  {name}  {detail}")
        FAILS.append(name)

def good(**over):
    src_id = uuid5(SOURCE_UUID_NAMESPACE, "s01-difangzhi")
    doc = {
        "format_version": 1,
        "bundle_key": "dish.chongqing-hot-pot",
        "dish": {"slug": "chongqing-hot-pot", "name": "Chongqing hot pot"},
        "sources": [{"key": "s01-difangzhi", "id": src_id,
                     "source_type": "web", "title": "T"}],
        "culture_items": [{"key": "ci-01", "kind": "serving", "label": "L",
                           "source": "s01-difangzhi", "locator": "para 2"}],
        "venues": [],
    }
    doc.update(over)
    import yaml
    return yaml.safe_dump(doc, allow_unicode=True, sort_keys=False).encode("utf-8")

print("=== 1. a good bundle parses ===")
b = parse_bundle(good())
check("parses", b.dish_slug == "chongqing-hot-pot")
check("the sha256 is of the raw bytes", len(b.sha256) == 64)
check("one culture item", len(b.culture_items) == 1)

print("=== 2. a DUPLICATE key is refused ===")
raw = b"""format_version: 1
bundle_key: k
dish: {slug: x}
sources: []
culture_items:
  - key: a
    kind: serving
    label: FIRST
    label: SECOND
    source: s
    locator: p
venues: []
"""
try:
    parse_bundle(raw)
    check("refuses a duplicate key", False, "it parsed")
except BundleError as e:
    check("refuses a duplicate key", "more than once" in str(e), str(e))

print("=== 3. YAML 1.1 coercions are OFF ===")
import yaml
raw = b"""format_version: 1
bundle_key: k
dish: {slug: x}
sources:
  - key: s
    id: 20b82644-34e4-51cf-b86c-33f564606804
    source_type: web
    title: T
culture_items:
  - key: a
    kind: serving
    label: "no"
    source: s
    locator: p
venues: []
"""
b3 = parse_bundle(raw)
check("the string 'no' stays a string", b3.culture_items[0].label == "no", repr(b3.culture_items[0].label))

print("=== 4. a date-like value does not become a datetime ===")
import datetime
raw = b"""format_version: 1
bundle_key: k
dish: {slug: x}
sources:
  - key: s
    id: 20b82644-34e4-51cf-b86c-33f564606804
    source_type: web
    title: T
culture_items:
  - key: a
    kind: serving
    label: L
    source: s
    locator: p
    translations:
      - locale: en
        label: L
venues:
  - key: v
    name: N
    place_label: P
    role: credited_with
    source: s
    locator: p
    status_checked_at: 2015-01-01T00:00:00Z
"""
b4 = parse_bundle(raw)
sc = b4.venues[0].status_checked_at
check("'2015-01-01T00:00:00Z' is not a datetime", not isinstance(sc, datetime.datetime), repr(sc))
check("'2015-01-01T00:00:00Z' is a string", isinstance(sc, str), repr(sc))

# The timestamp resolver is removed so that a bundle means the same
# thing whatever YAML library reads it. PyYAML 6 implements the YAML
# 1.2 core schema and has NO timestamp resolver, so this is
# defence-in-depth against a different PyYAML rather than a fix for
# this one. The check below therefore asserts the PROPERTY, not the
# default loader's behaviour.
_iso = b"2015-01-01T09:00:00Z"
_strict = __import__("bundle")._load_yaml(b"k: " + _iso)
check("an ISO timestamp stays a string", not isinstance(_strict["k"], datetime.datetime), repr(_strict["k"]))
check("an ISO timestamp is still the text that was written",
      _strict["k"] == "2015-01-01T09:00:00Z", repr(_strict["k"]))
# And the loader really does refuse a timestamp resolver if one is
# present -- proved by installing one and checking it is not used.
import yaml as _y
import re as _re
from yaml.resolver import Resolver

Resolver.yaml_implicit_resolvers = dict(Resolver.yaml_implicit_resolvers)
Resolver.yaml_implicit_resolvers.setdefault("2", []).append(
    ("tag:yaml.org,2002:timestamp", _re.compile(r"^(?:[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9].*)$"))
)
_trapped = __import__("bundle")._load_yaml(b"k: " + _iso)
check("even with a timestamp resolver installed, it is not used",
      not isinstance(_trapped["k"], datetime.datetime), repr(_trapped["k"]))

# A malformed timestamp is refused with a sentence about the bundle.
raw_bad = raw.replace(b"status_checked_at: 2015-01-01T00:00:00Z", b"status_checked_at: not-a-date")
try:
    parse_bundle(raw_bad)
    check("refuses a malformed timestamp", False, "it parsed")
except BundleError as e:
    check("refuses a malformed timestamp", "ISO-8601" in str(e), str(e))

print("=== 5. a real integer still parses as an integer ===")
raw = b"""format_version: 1
bundle_key: k
dish: {slug: x}
sources: []
culture_items:
  - key: a
    kind: serving
    label: L
    source: s
    locator: p
venues: []
"""
# year is the integer case
raw2 = good()
import yaml as y
d = y.safe_load(raw2.decode())
d["sources"][0]["year"] = 2024
raw3 = y.safe_dump(d, allow_unicode=True, sort_keys=False).encode("utf-8")
b5 = parse_bundle(raw3)
check("a year stays an int", b5.sources[0].year == 2024, repr(b5.sources[0].year))

print("=== 6. an UNKNOWN key is refused (a typo) ===")
# Built structurally, not by string surgery on the dumped YAML: the
# dump's indentation is not part of the format's contract.
import yaml as _y2
_d = _y2.safe_load(good().decode())
_d["culture_items"][0]["place_lable"] = "typo"
raw = _y2.safe_dump(_d, allow_unicode=True, sort_keys=False).encode("utf-8")
try:
    parse_bundle(raw)
    check("refuses an unknown key", False, "it parsed")
except BundleError as e:
    check("refuses an unknown key", "unknown key" in str(e), str(e))

print("=== 7. a hand-edited source id is refused ===")
raw = good().replace(b"id: ", b"id: 99999999-2222-4333-8444-555555555555  # ")
try:
    parse_bundle(raw)
    check("refuses a mismatched id", False, "it parsed")
except BundleError as e:
    check("refuses a mismatched id", "derived id" in str(e), str(e))

print("=== 8. a blank locator is refused ===")
raw = good().replace(b"locator: para 2", b"locator: '   '")
try:
    parse_bundle(raw)
    check("refuses a blank locator", False, "it parsed")
except BundleError as e:
    check("refuses a blank locator", "blank" in str(e), str(e))

print("=== 9. a claim citing an undeclared source is refused ===")
raw = good().replace(b"source: s01-difangzhi", b"source: s99-nope")
try:
    parse_bundle(raw)
    check("refuses an undeclared source", False, "it parsed")
except BundleError as e:
    check("refuses an undeclared source", "does not declare" in str(e), str(e))

print("=== 10. the uuidv5 derivation matches the live ids ===")
check("s01-difangzhi", uuid5(SOURCE_UUID_NAMESPACE, "s01-difangzhi") == "1c8032bc-a727-50d1-b00e-ecabfd53b7a7")
check("s07-3gmuseum-huoguo", uuid5(SOURCE_UUID_NAMESPACE, "s07-3gmuseum-huoguo") == "3540a885-9ec0-52ff-9f86-20310a5fb002")

print("=== 11. the hash and the parse see the SAME bytes ===")
raw = good()
b1 = parse_bundle(raw)
b2 = parse_bundle(raw)
check("the sha256 is stable", b1.sha256 == b2.sha256)
check("it is the sha of the raw bytes", b1.sha256 == __import__("hashlib").sha256(raw).hexdigest())

print("=== 12. reader-facing text may not carry research furniture ===")
# The depth reader renders `scope_note`, so a research key or a note about
# how a row was derived would reach the live page.  Each of these must be
# REFUSED at parse time.
LEAKS = [
    ("a research key in a scope note", {"scope_note": "the date in s19"}, "research key"),
    ("an internal identifier in a scope note", {"scope_note": "added in gus-243"}, "internal identifier"),
    ("a file extension in a scope note", {"scope_note": "see the .sql file"}, "file extension"),
    ("a derivation note in a scope note", {"scope_note": "in the same paragraph the register says"}, "meta-commentary"),
    ("a research key in a label", {"label": "The s19 account"}, "research key"),
    ("a derivation note in a label", {"label": "What the record says"}, "meta-commentary"),
    ("a derivation note in a place label", {"place_label": "the source's own framing"}, "meta-commentary"),
]
for name, item_over, expected in LEAKS:
    raw = good(culture_items=[{"key": "ci-01", "kind": "serving", "label": "L",
                                "source": "s01-difangzhi", "locator": "para 2", **item_over}])
    try:
        parse_bundle(raw)
        check(name, False, "it parsed")
    except BundleError as e:
        check(name, expected in str(e), str(e)[:160])

print("=== 13. the reader-text check is not over-eager ===")
# The locator and the source KEY are research furniture, but they are NOT
# reader text: the API omits the locator from the payload, and the source
# key IS the citation.  A bundle must still be able to use them.
raw = good()
try:
    b = parse_bundle(raw)
    check("a locator is still allowed", b.culture_items[0].locator is not None)
    check("a source key is still allowed", b.culture_items[0].source is not None)
except BundleError as e:
    check("a locator is still allowed", False, str(e)[:160])
    check("a source key is still allowed", False, str(e)[:160])

print()
if FAILS:
    print(f"FAILED: {len(FAILS)} -> {FAILS}")
    sys.exit(1)
print("ALL PASS")
