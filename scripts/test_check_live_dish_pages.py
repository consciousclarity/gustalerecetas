#!/usr/bin/env python3
"""The post-deploy dish-page check's own tests.

WHAT THIS PROVES
----------------
`scripts/check-live-dish-pages.sh` is the gate that stops a deploy from
being reported as clean when the site is serving not-found pages in
place of dish pages.

A gate that can pass on ABSENCE is worse than no gate, so each test
below runs the check against a controlled stub server and asserts it
FAILS when it should. In particular:

- a dish page serving the baked not-found page FAILS -- and this is the
  case that matters most, because the not-found page is served with
  HTTP 200 (the static file exists), so a status-code-only check would
  pass it;
- a dish page that is MISSING FAILS (the absence case);
- a dish page that is TRUNCATED FAILS;
- a dish page with no dish title FAILS;
- a site whose sitemap is missing FAILS (the sample cannot be drawn);
- every sampled page renders → PASSES.

THE POSITIVE CONTROL MATTERS AS MUCH AS THE NEGATIVE ONE
--------------------------------------------------------
A check that fails everything is not a check either. The stub serves a
mix of good and broken pages, and the tests assert that the check
fails ONLY on the broken ones -- so the gate cannot pass by refusing
everything.

USAGE
-----
    python3 scripts/test_check_live_dish_pages.py
"""

from __future__ import annotations

import http.server
import os
import socketserver
import subprocess
import sys
import threading
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
CHECK = REPO / "scripts" / "check-live-dish-pages.sh"

PASSED: list[str] = []
FAILED: list[str] = []


def check(name: str, condition: bool, detail: str = "") -> None:
    if condition:
        PASSED.append(name)
        print(f"  PASS: {name}")
    else:
        FAILED.append(f"{name}{(' — ' + detail) if detail else ''}")
        print(f"  FAIL: {name}{(' — ' + detail) if detail else ''}")


# ── the stub server ─────────────────────────────────────────────────────
# It serves the shapes a dish page can take:
#
#   good-dish     a real dish page
#   broken-dish   the page Astro bakes when the API fetch failed:
#                 HTTP 200, but the body is the not-found page
#   missing-dish  nothing at all (404)
#   truncated     a page whose body was cut short
#   untitled      a page with no dish title
#
# The stub's mode is a class attribute, so a test can switch the whole
# site's behaviour between cases.

NOT_FOUND_BODY = (
    "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\">"
    "<title>Dish not found &mdash; Gustale</title></head><body>"
    "<h1 class=\"page-header\">Dish not found</h1>"
    "<p>That dish is not in the archive yet.</p></body></html>"
)

GOOD_BODY = (
    "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\">"
    "<title>Good Dish &mdash; Gustale</title></head><body>"
    "<h1 class=\"page-header\">Good Dish</h1>"
    + "<p>Filler text for the body of a dish page.</p>" * 400
    + "</body></html>"
)

TRUNCATED_BODY = (
    "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\">"
    "<title>Good Dish &mdash; Gustale</title></head><body><p>cut off"
)

UNTITLED_BODY = (
    "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\">"
    "<title>Gustale</title></head><body>"
    + "<p>Filler text for the body of a dish page.</p>" * 400
    + "</body></html>"
)


class StubHandler(http.server.BaseHTTPRequestHandler):
    #: slugs whose page is the baked not-found page
    broken: set[str] = {"broken-dish"}
    #: slugs that 404
    missing: set[str] = set()
    #: slugs whose page is truncated
    truncated: set[str] = set()
    #: slugs whose page has no dish title
    untitled: set[str] = set()
    #: when False, the sitemap 404s
    serve_sitemap: bool = True
    #: the dish slugs the sitemap lists
    slugs: list[str] = [
        "good-dish", "broken-dish", "missing-dish", "truncated", "untitled",
    ]

    def log_message(self, format: str, *args) -> None:  # noqa: A002, D102
        pass

    def _send(self, code: int, body: str, ctype: str = "text/html; charset=utf-8") -> None:
        raw = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:  # noqa: N802
        path = self.path.split("?")[0]
        if path == "/sitemap-en.xml":
            if not self.serve_sitemap:
                return self._send(404, "no sitemap")
            urls = "".join(f"  <url><loc>/dishes/{s}/</loc></url>\n" for s in self.slugs)
            return self._send(
                200,
                '<?xml version="1.0" encoding="UTF-8"?>\n'
                '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
                f"{urls}</urlset>\n",
                "application/xml",
            )
        if path == "/api/dishes":
            return self._send(
                200,
                '{"dishes":[],"total":%d,"limit":1,"offset":0}' % len(self.slugs),
                "application/json",
            )
        if path.startswith("/api/dishes/"):
            slug = path.rsplit("/", 1)[-1]
            return self._send(
                200,
                '{"dish":{"slug":"%s"},"cover":{"publicUrl":"/media/x.webp"}}' % slug,
                "application/json",
            )
        if path.startswith("/dishes/"):
            slug = path.strip("/").split("/")[-1]
            if slug in self.missing:
                return self._send(404, "not found")
            if slug in self.broken:
                # HTTP 200 -- the static file exists. Only the BODY says
                # the page is broken. This is the shape a status-code
                # check cannot see.
                return self._send(200, NOT_FOUND_BODY)
            if slug in self.truncated:
                return self._send(200, TRUNCATED_BODY)
            if slug in self.untitled:
                return self._send(200, UNTITLED_BODY)
            return self._send(200, GOOD_BODY)
        return self._send(404, "not found")


def run_check(port: int, sample: int = 5) -> tuple[str, int]:
    env = dict(os.environ)
    env["DISH_PAGE_ORIGIN"] = f"http://127.0.0.1:{port}"
    env["DISH_PAGE_API_BASE"] = f"http://127.0.0.1:{port}"
    env["DISH_PAGE_SAMPLE"] = str(sample)
    env["DISH_PAGE_BUDGET"] = "30"
    r = subprocess.run(
        ["bash", str(CHECK), "abc1234"], capture_output=True, text=True, env=env,
    )
    return r.stdout + r.stderr, r.returncode


def reset() -> None:
    StubHandler.broken = {"broken-dish"}
    StubHandler.missing = set()
    StubHandler.truncated = set()
    StubHandler.untitled = set()
    StubHandler.serve_sitemap = True
    StubHandler.slugs = [
        "good-dish", "broken-dish", "missing-dish", "truncated", "untitled",
    ]


def main() -> int:
    if not CHECK.exists():
        print(f"  FAIL: {CHECK} does not exist")
        return 1

    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.TCPServer(("127.0.0.1", 0), StubHandler)
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()

    try:
        print("=== the post-deploy dish-page check's tests ===")

        # 1. The mixed site → FAIL, and it must name the broken page.
        reset()
        out, rc = run_check(port)
        check(
            "a baked not-found page FAILS the check",
            "the post-deploy dish-page check: FAILED" in out,
            "the check passed a broken page",
        )
        check(
            "the check exits non-zero on failure",
            rc != 0,
            f"the exit code was {rc}",
        )
        check(
            "the broken page is named in the failure",
            "broken-dish" in out,
            "the failure does not name the broken page",
        )
        check(
            "the failure says the page is the baked not-found page",
            "baked not-found page" in out,
            "the failure does not explain what is wrong",
        )
        check(
            "the good pages are not reported as broken",
            "good-dish/ is not a real dish page" not in out,
            "a good page was reported as broken",
        )
        check(
            "the failure says there is no automatic rollback",
            "no automatic rollback" in out,
            "the operator is not told the deploy has already swapped",
        )

        # 2. EVERY page good → PASS. A gate that fails everything is
        #    not a gate.
        reset()
        StubHandler.broken = set()
        StubHandler.missing = set()
        StubHandler.truncated = set()
        StubHandler.untitled = set()
        out, rc = run_check(port)
        check(
            "every sampled page rendering PASSES the check",
            "the post-deploy dish-page check: PASSED" in out,
            out.strip().splitlines()[-1] if out.strip() else "no output",
        )
        check(
            "the check exits zero on success",
            rc == 0,
            f"the exit code was {rc}",
        )

        # 3. A MISSING page → FAIL. The absence case.
        reset()
        StubHandler.broken = set()
        StubHandler.missing = {"missing-dish"}
        out, rc = run_check(port)
        check(
            "a missing dish page FAILS the check",
            "the post-deploy dish-page check: FAILED" in out,
            "the check passed a missing page",
        )
        check(
            "the missing page is named in the failure",
            "missing-dish" in out,
            "the failure does not name the missing page",
        )

        # 4. A TRUNCATED page → FAIL.
        reset()
        StubHandler.broken = set()
        StubHandler.missing = set()
        StubHandler.truncated = {"truncated"}
        out, rc = run_check(port)
        check(
            "a truncated dish page FAILS the check",
            "the post-deploy dish-page check: FAILED" in out,
            "the check passed a truncated page",
        )

        # 5. A page with NO DISH TITLE → FAIL.
        reset()
        StubHandler.broken = set()
        StubHandler.missing = set()
        StubHandler.truncated = set()
        StubHandler.untitled = {"untitled"}
        out, rc = run_check(port)
        check(
            "a dish page with no title FAILS the check",
            "the post-deploy dish-page check: FAILED" in out,
            "the check passed an untitled page",
        )

        # 6. NO SITEMAP → FAIL. The sample cannot be drawn, so the check
        #    cannot pass on absence.
        reset()
        StubHandler.serve_sitemap = False
        out, rc = run_check(port)
        check(
            "a site with no sitemap FAILS the check",
            "the post-deploy dish-page check: FAILED" in out or "could not fetch" in out,
            "the check passed an absent sitemap",
        )
        check(
            "the check exits non-zero when the sample cannot be drawn",
            rc != 0,
            f"the exit code was {rc}",
        )

        # 7. A dish list too small to sample → FAIL.
        reset()
        StubHandler.broken = set()
        StubHandler.slugs = ["only-one"]
        out, rc = run_check(port, sample=5)
        check(
            "a dish list too small to sample FAILS the check",
            "the post-deploy dish-page check: FAILED" in out or "only" in out,
            "the check passed with too few dishes",
        )
        check(
            "the check exits non-zero when there is too little to sample",
            rc != 0,
            f"the exit code was {rc}",
        )

        # 8. Exactly one result marker, so a CI step that greps for it
        #    cannot match a partial or doubled run.
        reset()
        StubHandler.broken = set()
        StubHandler.missing = set()
        StubHandler.truncated = set()
        StubHandler.untitled = set()
        out, _ = run_check(port)
        markers = out.count("the post-deploy dish-page check:")
        check(
            "the check prints exactly one result marker",
            markers == 1,
            f"found {markers}",
        )

    finally:
        srv.shutdown()

    print()
    print(f"=== the post-deploy dish-page check's tests: {len(PASSED)} passed, {len(FAILED)} failed")
    for f in FAILED:
        print(f"    !! {f}")
    return 1 if FAILED else 0


if __name__ == "__main__":
    sys.exit(main())
