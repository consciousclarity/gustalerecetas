#!/usr/bin/env python3
"""Take checked ingredient drawings from gustale-state into the site.

  python3 scripts/take-ingredient-drawings.py STATE_DIR --sheet sheet.jpg
      draws a contact sheet of every drawing the site does not have yet,
      or has in an older version

  python3 scripts/take-ingredient-drawings.py STATE_DIR --take garlic eggplant
      copies these sets into apps/web/src/assets/ingredients/

STATE_DIR is a checkout of the private repository. Look at the sheet, and at
each drawing in full size, before you take it: a merge puts it live.
"""

import argparse
import json
import re
import shutil
import sys
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent / "apps/web/src/assets/ingredients"
ENDINGS = ("-680.webp", "-1152.webp", ".json")


def site_note(source: Path, slug: str) -> str:
    """Only what the page needs. The rest of the note stays private."""
    note = json.loads((source / f"{slug}.json").read_text("utf-8"))
    # The model stands in brackets on the page, so it brings none of its own.
    model = re.sub(r"\s*\(.*\)$", "", note["model"])
    return json.dumps({"alt": note["alt"], "model": model}, ensure_ascii=False, indent=2) + "\n"


def is_new(source: Path, slug: str) -> bool:
    note = SITE / f"{slug}.json"
    if not note.exists() or note.read_text("utf-8") != site_note(source, slug):
        return True
    return any(
        not (SITE / f"{slug}{end}").exists()
        or (SITE / f"{slug}{end}").read_bytes() != (source / f"{slug}{end}").read_bytes()
        for end in ENDINGS[:2]
    )


def contact_sheet(source: Path, slugs: list[str], out: Path) -> None:
    from PIL import Image, ImageDraw, ImageFont

    columns, width, height, label = 4, 480, 360, 34
    rows = -(-len(slugs) // columns)
    sheet = Image.new("RGB", (columns * width, rows * (height + label)), "white")
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default(20)
    for n, slug in enumerate(slugs):
        x, y = n % columns * width, n // columns * (height + label)
        with Image.open(source / f"{slug}-680.webp") as picture:
            sheet.paste(picture.convert("RGB").resize((width, height)), (x, y))
        draw.text((x + 8, y + height + 5), f"{n + 1}. {slug}", "black", font)
    sheet.save(out, quality=85)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("state", type=Path)
    parser.add_argument("--sheet", type=Path)
    parser.add_argument("--take", nargs="+", default=[], metavar="SLUG")
    args = parser.parse_args()

    source = args.state / "drawings/ingredients"
    slugs = sorted(note.stem for note in source.glob("*.json"))
    broken = [s for s in slugs if not all((source / f"{s}{e}").exists() for e in ENDINGS)]
    if broken:
        print("not complete:", ", ".join(broken), file=sys.stderr)
        return 1
    missing = [s for s in args.take if s not in slugs]
    if missing:
        print("no such drawing:", ", ".join(missing), file=sys.stderr)
        return 1

    for slug in args.take:
        SITE.mkdir(parents=True, exist_ok=True)
        for end in ENDINGS[:2]:
            shutil.copyfile(source / f"{slug}{end}", SITE / f"{slug}{end}")
        (SITE / f"{slug}.json").write_text(site_note(source, slug), "utf-8")
        print("taken:", slug)

    new = [s for s in slugs if is_new(source, s)]
    print(f"{len(slugs)} drawings, {len(new)} new: {', '.join(new)}")
    if args.sheet and new:
        contact_sheet(source, new, args.sheet)
        print("sheet:", args.sheet)
    return 0


if __name__ == "__main__":
    sys.exit(main())
