#!/usr/bin/env python3
"""Build the catalogue the sameness check compares against.

The catalogue is the PUBLISHED pages: their slug, their name, and their intro. It is what
`sameness_check.py` compares a page under construction against, and what the weekly catalogue
report is built from.

THE CATALOGUE IS A SNAPSHOT, AND THAT IS DELIBERATE

The checker runs on a writer's machine, usually before the page is published. If the catalogue were
read live from the database, the check would depend on live state it has no business touching, and
two writers would get two different answers from the same page. So the catalogue is BUILT, cached,
and versioned like any other artefact.

TWO SOURCES, IN ORDER OF PREFERENCE

1. `--origin https://gustale.com` -- fetch the published pages over HTTP. This is what the catalogue
   is built from in production, because it is exactly what a reader sees.
2. `--dir <path>` -- read the built web output (`apps/web/dist/...`), for a local build.

With neither, the script says so and writes an empty catalogue. **An empty catalogue makes the
sameness check silent**, which is the worst outcome: a page that sounds like the others would pass.
So the script refuses to write an empty catalogue without `--allow-empty`, and `sameness_check.py`
warns when the catalogue it is given has no pages.

    python3 build_atlas_catalogue.py --origin https://gustale.com --out .hermes/catalogue.jsonl
    python3 build_atlas_catalogue.py --origin https://gustale.com --report

THE INTRO

The intro is the page's first paragraph, which is what the intro-shape rule compares. It is taken
from the page's own metadata where the page carries it, and from the rendered body otherwise. Only
the FIRST paragraph is taken: the intro-shape rule is about how the page opens.

    python3 build_atlas_catalogue.py --origin https://gustale.com --report

The report is the weekly thing: how many pages the catalogue holds, and the most repeated frames
across it. It is the list of existing pages that need rewriting, one at a time.
"""

import argparse
import json
import re
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sameness_check import catalogue_report, split_sentences  # noqa: E402

USER_AGENT = "gustale-catalogue-builder/1.0 (+https://gustale.com)"

# How many pages to fetch at once.
CONCURRENCY = 8

# The timeout for one page.
TIMEOUT = 20


class _FirstParagraph(HTMLParser):
    """The page's intro, and nothing else.

    The intro is the first paragraph of the dish's own description -- the element the web app marks
    `dish-first__desc`. It is NOT simply the first <p> on the page: the nav and the search box come
    before it, and a naive "first paragraph" reads the masthead and calls it the intro.

    The fallback, when the class is not found, is the first paragraph with real prose in it, which
    skips the short nav strings.
    """

    INTRO_CLASS = "dish-first__desc"

    def __init__(self):
        super().__init__()
        self._in_p = False
        self._parts = []
        self._text = []
        self._title = ""
        self._in_title = False
        self._canonical = ""

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "p":
            classes = (attrs.get("class") or "").split()
            if self.INTRO_CLASS in classes:
                self._in_p = True
                self._in_class = True
            elif not self._parts:
                self._in_p = True
                self._in_class = False
        elif tag == "title":
            self._in_title = True
        elif tag == "link" and attrs.get("rel") == "canonical":
            self._canonical = attrs.get("href", "")

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False
        elif tag == "p" and self._in_p:
            self._in_p = False
            text = " ".join(self._text).strip()
            self._text = []
            # The fallback keeps only paragraphs with real prose, so the nav's short strings are
            # skipped. The classed intro is kept whatever its length.
            if self._in_class or len(text) > 40:
                self._parts.append(text)

    def handle_data(self, data):
        if self._in_title:
            self._title += data
        if self._in_p:
            self._text.append(data)

    @property
    def intro(self):
        return self._parts[0].strip() if self._parts else ""


def fetch(url):
    """One page, as (intro, name) or None on failure."""
    try:
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
            body = resp.read().decode("utf-8", "replace")
    except Exception:  # noqa: BLE001
        return None

    parser = _FirstParagraph()
    try:
        parser.feed(body)
    except Exception:  # noqa: BLE001
        return None

    intro = parser.intro
    if not intro:
        return None

    name = parser._title.strip()
    # The title is "X | Gustale" or "X - Gustale" or just "X".
    name = re.split(r"\s*[|\-–—]\s*", name)[0].strip()
    return intro, name or None


def dish_slugs_from_sitemap(origin):
    """The dish slugs, from the English sitemap.

    The sitemap is the list of published pages. It is the right source: it is what the site itself
    publishes as its dish list.
    """
    url = origin.rstrip("/") + "/sitemap-en.xml"
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=60) as resp:
        xml = resp.read().decode("utf-8", "replace")
    return sorted(set(re.findall(r"<loc>[^<]*/dishes/([a-z0-9-]+)/?</loc>", xml)))


def build(origin, out_path, allow_empty=False, limit=None):
    """Build the catalogue and write it."""
    slugs = dish_slugs_from_sitemap(origin)
    if limit:
        slugs = slugs[:limit]
    if not slugs:
        print(f"ERROR no dish slugs found in {origin}/sitemap-en.xml")
        return 1

    pages = []
    failures = []

    def one(slug):
        got = fetch(f"{origin.rstrip('/')}/dishes/{slug}")
        if got is None:
            return slug, None
        intro, name = got
        return slug, {"slug": slug, "name": name or slug, "intro": intro}

    with ThreadPoolExecutor(max_workers=CONCURRENCY) as pool:
        for slug, page in pool.map(one, slugs):
            if page is None:
                failures.append(slug)
            else:
                pages.append(page)

    if not pages and not allow_empty:
        print(
            f"ERROR every page failed to fetch ({len(failures)} of {len(slugs)}). "
            "An empty catalogue makes the sameness check SILENT, which is worse than no check."
        )
        return 1

    out_path = Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", encoding="utf-8") as fh:
        for page in pages:
            fh.write(json.dumps(page, ensure_ascii=False) + "\n")

    print(f"wrote {len(pages)} pages to {out_path}")
    if failures:
        print(f"  {len(failures)} page(s) could not be fetched: {', '.join(failures[:10])}")
    return 0


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--origin", default="https://gustale.com", help="the published site")
    ap.add_argument("--out", default=".hermes/catalogue.jsonl", help="where to write the catalogue")
    ap.add_argument("--report", action="store_true", help="print the catalogue report and exit")
    ap.add_argument("--limit", type=int, help="only the first N slugs (for a quick check)")
    ap.add_argument("--allow-empty", action="store_true", help="write an empty catalogue (for testing)")
    a = ap.parse_args()

    if a.report:
        path = Path(a.out)
        if not path.exists():
            print(f"ERROR no catalogue at {path}. Build it first with --origin")
            return 1
        pages = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
        print(catalogue_report(pages))
        return 0

    return build(a.origin, a.out, a.allow_empty, a.limit)


if __name__ == "__main__":
    sys.exit(main())
