#!/usr/bin/env python3
"""test-check-atlas-rights.py: prove the §7 rights gate in check_atlas.py.

The owner's ruling of 2026-11-24 extended the archival-scan allowlist to CC BY-SA (any
version), for scans shown unmodified only. That ruling is only real if the gate REJECTS
the licences that are still banned, and ACCEPTS the ones that are now allowed. A gate
that only accepts is not a gate.

Each case builds a minimal record with ONE source carrying a `rights` object and runs the
real `check_rights` against it. No schema validation, no network, no database.

Usage:  python3 test-check-atlas-rights.py
Exit 0 = all cases behave as specified, 1 = a case failed.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from check_atlas import Report, check_rights  # noqa: E402

CC_BY = "https://creativecommons.org/licenses/by/4.0/"
CC_BY_SA = "https://creativecommons.org/licenses/by-sa/3.0/"
CC_BY_SA_4 = "https://creativecommons.org/licenses/by-sa/4.0/"
CC_BY_NC = "https://creativecommons.org/licenses/by-nc/4.0/"
CC_BY_ND = "https://creativecommons.org/licenses/by-nd/4.0/"
CC_BY_NC_SA = "https://creativecommons.org/licenses/by-nc-sa/4.0/"
PDM = "https://creativecommons.org/publicdomain/mark/1.0/"
CC0 = "https://creativecommons.org/publicdomain/zero/1.0/"


def source(rights):
    return {
        "id": "s01-test",
        "title": "A test item",
        "publisher": "A test institution",
        "tier": "S1",
        "source_type": "archive",
        "accessed": "2026-11-24",
        "independent": True,
        "rights": rights,
    }


def full_rights(**over):
    r = {
        "statement": CC_BY,
        "source_url": "https://example.org/item/1",
        "institution": "A test institution",
        "credit": "Photograph by A. Photographer, 1969, A test institution, CC BY 4.0",
    }
    r.update(over)
    return r


def record(rights):
    return {
        "schema_version": "atlas-1.0",
        "kind": "dish",
        "slug": "test-dish",
        "locale": "en",
        "sources": [source(rights)],
        "agent": {"confidence": "LOW", "gaps": [], "disputes": []},
    }


def run(rights):
    rep = Report()
    check_rights(record(rights), rep)
    return rep.errors, rep.warnings


# (name, rights, expect_error_substring or None, expect_clean)
CASES = [
    # ---- the allowlist accepts ------------------------------------------------
    ("PDM is allowed", full_rights(statement=PDM), None, True),
    ("CC0 is allowed", full_rights(statement=CC0), None, True),
    ("CC BY 4.0 is allowed", full_rights(statement=CC_BY), None, True),
    ("CC BY-SA 3.0 is allowed (the owner's ruling)",
     full_rights(statement=CC_BY_SA, transformations="none", share_alike="CC BY-SA 3.0"), None, True),
    ("CC BY-SA 4.0 is allowed",
     full_rights(statement=CC_BY_SA_4, transformations="resize", share_alike="CC BY-SA 4.0"), None, True),
    ("a BY-SA scan may be resized",
     full_rights(statement=CC_BY_SA, transformations="resize", share_alike="SA"), None, True),
    ("a BY-SA scan may be resized and converted",
     full_rights(statement=CC_BY_SA, transformations="resize-and-format-conversion", share_alike="SA"), None, True),
    # A BY-SA URI with a trailing slash is the same licence; it must be recognised as by-sa,
    # so it is held to the BY-SA conditions (and fails here for want of a transformation).
    ("a trailing slash on the URI is still recognised as BY-SA",
     full_rights(statement="https://creativecommons.org/licenses/by-sa/3.0/"), "transformations", False),
    ("a trailing slash on the URI is accepted when the conditions are met",
     full_rights(statement="https://creativecommons.org/licenses/by-sa/3.0/", transformations="none",
                 share_alike="CC BY-SA 3.0"), None, True),

    # ---- the banlist rejects ---------------------------------------------------
    ("CC BY-NC is rejected", full_rights(statement=CC_BY_NC), "allowlist", False),
    ("CC BY-ND is rejected", full_rights(statement=CC_BY_ND), "allowlist", False),
    ("CC BY-NC-SA is rejected", full_rights(statement=CC_BY_NC_SA), "allowlist", False),
    ("a non-licence rights statement is rejected", full_rights(statement="in copyright"), "recognises", False),
    ("no known copyright is rejected", full_rights(statement="no known copyright"), "recognises", False),
    ("a date is not a licence", full_rights(statement="1900"), "recognises", False),

    # ---- the four facts --------------------------------------------------------
    ("a scan without source_url is rejected", full_rights(source_url=""), "source_url", False),
    ("a scan without institution is rejected", full_rights(institution=""), "institution", False),
    ("a scan without credit is rejected", full_rights(credit=""), "credit", False),
    ("a scan without a statement is rejected", full_rights(statement=""), "statement", False),

    # ---- BY-SA conditions ------------------------------------------------------
    ("a BY-SA scan without transformations is rejected",
     full_rights(statement=CC_BY_SA, share_alike="SA"), "transformations", False),
    ("a BY-SA scan that was cropped is rejected",
     full_rights(statement=CC_BY_SA, transformations="crop", share_alike="SA"), "not allowed", False),
    ("a BY-SA scan that was retouched is rejected",
     full_rights(statement=CC_BY_SA, transformations="retouch", share_alike="SA"), "not allowed", False),
    ("a BY-SA scan with an overlay is rejected",
     full_rights(statement=CC_BY_SA, transformations="overlay", share_alike="SA"), "not allowed", False),
    ("a BY-SA scan without a share-alike obligation is rejected",
     full_rights(statement=CC_BY_SA, transformations="none"), "share-alike", False),
]


def main():
    failed = []
    for name, rights, needle, clean in CASES:
        errors, _ = run(rights)
        msgs = " | ".join(errors)
        if clean:
            if errors:
                failed.append(f"{name}: expected no error, got {msgs}")
                continue
        else:
            if not errors:
                failed.append(f"{name}: expected an error, got none")
                continue
            if needle and needle not in msgs:
                failed.append(f"{name}: expected an error containing {needle!r}, got {msgs}")
                continue
        print(f"  ok  {name}")

    # A source with NO rights object is not a scan: it must not be checked at all.
    rec = record(None)
    rec["sources"][0].pop("rights")
    rep = Report()
    check_rights(rec, rep)
    if rep.errors:
        failed.append(f"a source with no rights object must not be checked: {rep.errors}")
    else:
        print("  ok  a source with no rights object is not checked")

    print()
    if failed:
        print(f"FAIL: {len(failed)} case(s) failed")
        for f in failed:
            print(f"  - {f}")
        return 1
    print(f"PASS: {len(CASES) + 1} case(s)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
