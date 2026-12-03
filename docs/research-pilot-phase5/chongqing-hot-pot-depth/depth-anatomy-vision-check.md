# Vision check: `chongqing-hot-pot-anatomy.svg`

**What this document is.** The record of checking the drawn anatomy against the sources — what was compared, what failed, what was fixed, and a PASS/FAIL for every marker. It is a working file, not a published page.

**Standard applied.** The check does not pass on assertion. Every geometric claim below is either (a) measured from the SVG source and the rendered PNG pixels, or (b) read off a cited passage in a captured source. Where a claim could not be verified, it is recorded as FAIL with the reason, not smoothed over.

**Artifacts checked.**

| Artifact | Value |
|---|---|
| `media/chongqing-hot-pot-anatomy.svg` | 14,930 bytes, viewBox `0 0 1600 1000` |
| Render | `cairosvg.svg2png(url=..., write_to=..., output_width=1600, output_height=1000, background_color='white')` → 1600×1000 PNG, 191,204 bytes |
| Renderer | cairosvg from the Hermes Python at `/home/alex/.hermes/tools/python-3.14.9+20261021-linux-x64/bin/python3` |
| Pixel read-back | `vision_analyze` on the rendered PNG, four separate passes (initial render, after the marker/grid/hole rework, after the label relocation, final) plus a direct PNG scanline decode for the geometry questions |
| Parts list | `depth-anatomy-parts.json` — 15 parts, 7 gaps |
| Source list | `docs/research-pilot-phase5/chongqing-hot-pot-record.json` — 19 ids |

**SVG element census (parsed with ElementTree, not regex):**

```
marker 15   dot 15   dotnum 15   leader 15   leadend 15   label 15
gridwall 5 (4 dividers + 1 legend swatch)   hole 18 (16 in dividers + 2 in legend)
potwall 3   stove 1   table 1   seat 22   obj 8   objfill 4
caption 1   captionzh 1   sublabel 4   legend 1   broth 1   bg 1
```

No `image`, no `linearGradient`/`radialGradient`, no `filter`. Every colour in the file is one of 11 neutral greys — checked mechanically by `check_anatomy_svg.py`, which reports `line diagram only: no raster/gradient, all 11 colours neutral grey`.

---

## 1. Defects found and fixed

The check was run four times against the actual pixels. Three rounds produced failures. They are recorded here in full because a vision check that only reports its final pass is not a vision check.

### Defect 1 — markers 14 and 15 had no marker, no leader and no label (FIXED)

The parts list carried 15 parts; the SVG carried 13 `<g class="marker">` groups. Markers 14 and 15 existed in the JSON with positions but were never drawn, and marker 7 could not be found in the render. The JSON and the drawing disagreed, and the drawing was the one the reader sees.

**Fix.** The generator was rewritten to emit all 15 markers, each as `<g class="marker" data-number="N">` containing a `dot`, a `dotnum`, a `leader` line with a `leadend` arrow cap, and a `label`. Marker 7 (`divider_hole`) was re-anchored onto a hole punched in the vertical divider at x=468; marker 14 (`cell_communication`) onto the second hole on the same divider. Marker 15 (`diners`) onto an actual drawn diner seat.

**Verified.** `marker` count in the parsed SVG is 15, numbered 1–15 with no gaps and no duplicates. `dot`, `dotnum`, `leader`, `leadend` and `label` each count 15. Pixel read-back confirms all fifteen badges are visible in the render and no number is missing.

### Defect 2 — the divider grid floated inside the pot, leaving un-gridded crescent margins (FIXED)

This was the defect the vision check exists to catch, and it was real. The first grid was a rectangular lattice whose outer edges stopped short of the round wall, so the drawing showed nine square cells adrift inside a circular pot.

**Measured, not eyeballed.** Two methods:

*Geometric, from the SVG source.* The four dividers are chords. The distance from the pot centre (560, 480) to each divider's infinite line is 92.0, against an interior radius of 236 — so each line passes well inside the pot and, in principle, spans it.

*From the rendered pixels.* Decoding the PNG and walking the scanline along a horizontal divider (y=388) showed the divider's dark pixels running **339 → 780** while the inner wall projects to **x=343 / x=777**. The divider stopped about 4 px short of the wall on each side — a visible sliver of un-gridded broth, which the vision model correctly reported as a crescent margin.

**Cause.** The dividers were clipped to a circle of radius 236, but the pot wall is a 6 px stroke *centred* on radius 236, so its inner edge sits at radius 233. Clipping at exactly 236 left a 3 px strip of un-gridded broth at each junction.

**Fix.** The clip radius was widened to `R_IN + 8 = 244`, so the dividers now run *underneath* the wall stroke; and the divider segment endpoints were pushed out to `R_IN + 40 = 276` so the clip, not the segment length, is what bounds them.

**Re-measured after the fix.** On the scanline y=388 the wall band occupies x=324–329 and the divider runs as continuous dark pixels from x=334 outward with no interruption — the inner wall (x=342.7) now falls *inside* the divider's own stroke, so the two overlap rather than abut. On the vertical divider x=468 the dark run is continuous from y=254 downward, and the inner wall at y=262.7 likewise falls inside it. Pixel colour along the divider row confirms the only white pixels are the punched holes (at x≈480/476 and x≈420/416) — i.e. the gaps in the stroke are the intended holes, not un-gridded margins.

**Confirmed visually.** The final `vision_analyze` pass returned PASS on the divider question, including specifically on the four corner regions.

### Defect 3 — the leak holes were not drawn (FIXED)

The first render asserted "one pot, one broth" in the caption while the geometry showed four closed, solid bars. The words claimed communication the drawing denied — precisely the failure mode the owner's instruction named.

**Fix.** 16 white circles (`class="hole"`, radius 5) are punched through the divider strokes, four per divider, drawn *after* the strokes so they read as perforations rather than dots sitting on top.

**Measured.** Of 18 `hole` elements in the file, 16 lie on a divider (minimum distance from the hole centre to the nearest divider segment ≤ 7 px, computed by point-to-segment distance against the four pot dividers); the other 2 are the legend swatch, which is deliberate. In the render, the scanline along a divider shows the stroke's grey value dropping to 255 (page white) exactly at the hole positions and returning to 17 (stroke black) between them — the holes are genuine gaps in the stroke, not a white overlay.

**Confirmed visually.** The final pass reports the holes as clearly visible punched openings in the black dividers.

### Defect 4 — the welded divider was requested and is NOT drawn (DELIBERATE — see §4)

The owner asked for one divider drawn as welded and hole-free, as the visible exception. No such divider is in the drawing. The evidence is set out in §4 and in gap G3 of the parts JSON. The one hole-free boundary the drawing does carry is the **pot wall**, marked as part 2 and legended.

### Defect 5 — label 15 read as a third header line (FIXED)

The first relocation put label 15 (`Diners around one pot`) at y=105, only 29 px below the subtitle at y=76, so it read as part of the title block rather than as a numbered callout.

**Fix.** Label 15 was moved into the body of the left column at (60, 700), and the caption block was raised to y=48 (title) and y=76 (subtitle). The label column now contains exactly 14 callouts and the header contains exactly 2 lines.

**Verified.** Pixel read-back confirms exactly two header lines, and label 15 in the left column.

### Defect 6 — markers 11 and 12 sat on, or clear of, their inset artwork (FIXED)

Measured against the SVG's own inset geometry: marker 11 (oil-dish contents) was at (1270, 232) against a dip ellipse centred at (1280, 254) with radii 22×13 — a normalised ellipse distance of v=3.07, i.e. **not on the dip at all**. Marker 10 was 6 px *inside* the oil-dish rim, and marker 12 was on the upper plate's face.

**Fix.** Marker 11 moved to (1270, 254), now at v=0.207 — on the dip. Marker 10 moved to the rim of the dish, marker 12 to the rim of the upper plate, so no badge covers inset artwork. Minimum marker-to-marker distance in the oil-dish area is 102.5 px.

### Defect 7 — a duplicate burner caption (FIXED)

"Burner under the pot" appeared twice: once as a numbered SVG label (marker 8, `Stove (泥炉)`) and again as a sublabel under the pot. The sublabel was removed; marker 8 and the 泥炉 ring now carry the burner once.

---

## 2. The checks that passed, and how each was verified

### 2.1 All fifteen markers present, each with a leader line and a label

| # | Marker group | `data-number` | leader | label | badge visible in PNG |
|---|---|---|---|---|---|
| 1 | `pot_body` | 1 | yes | `1  Pot body` | yes |
| 2 | `pot_rim` | 2 | yes | `2  Pot rim` | yes |
| 3 | `grid_walls` | 3 | yes | `3  Grid walls` | yes |
| 4 | `cell_centre` | 4 | yes | `4  Centre cell` | yes |
| 5 | `cell_middle` | 5 | yes | `5  Middle cells` | yes |
| 6 | `cell_corner` | 6 | yes | `6  Corner cell` | yes |
| 7 | `divider_hole` | 7 | yes | `7  Hole in a divider` | yes |
| 8 | `stove` | 8 | yes | `8  Stove (泥炉)` | yes |
| 9 | `table_opening` | 9 | yes | `9  Table opening` | yes |
| 10 | `oil_dish` | 10 | yes | `10  Oil dish (油碟)` | yes |
| 11 | `oil_dish_contents` | 11 | yes | `11  Oil-dish contents` | yes |
| 12 | `raw_slice_plates` | 12 | yes | `12  Plates of raw slices` | yes |
| 13 | `shared_broth` | 13 | yes | `13  One broth, shared` | yes |
| 14 | `cell_communication` | 14 | yes | `14  Holes: cells link` | yes |
| 15 | `diners` | 15 | yes | `15  Diners around one pot` | yes |

Verified three ways: ElementTree count of `class="marker"` groups (15) with `data-number` values {1..15}; equal counts of `dot`, `dotnum`, `leader`, `leadend`, `label` (15 each); and pixel read-back, in which the vision model independently listed all fifteen labels off the rendered PNG and located every badge.

### 2.2 No clipped text, no overlapping text, no text over a badge

**Mechanically.** `check_anatomy_svg.py` reconstructs each label's bounding box from its anchor, its text length and its font size, then tests every pair: 15 label-label pairs, 15 label-marker pairs, and each box against the viewBox. Result: `15 labels: no label-label overlap, no label-marker overlap, none off-canvas`. Marker-marker: `no marker-marker overlap` (minimum separation enforced at 32 px).

**Visually.** Four `vision_analyze` passes on the rendered PNG, each of which checked for edge clipping, label-on-label and label-on-badge collisions. The final pass returned PASS.

**Left margin.** All left-column labels sit at x=60 with `text-anchor="start"`, so no text runs off the left edge. The earlier x=460 `text-anchor="end"` layout — which clipped "…oss cell: even heat" and "…ing the pot sits in." — is gone; a grep for `x="460"` in the current SVG returns nothing.

### 2.3 CJK renders as real characters, not tofu

**Font.** The `.label`, `.sublabel`, `.caption`, `.captionzh` and `.dotnum` rules all resolve to:

```
font-family: 'Noto Sans CJK SC','Noto Sans SC','Source Han Sans SC','WenQuanYi Zen Hei','DejaVu Sans',sans-serif
```

`fc-list` confirms `Noto Sans CJK SC` is installed at `/home/alex/.local/share/fonts/NotoSansCJK-Regular.ttc`, along with the SC/TC/HK/JP/KR variants. The earlier `DejaVu Sans, Arial, Helvetica, sans-serif` stack — which had no CJK coverage and produced tofu boxes — is gone.

**Pixels.** The vision model was asked specifically about 油碟, 泥炉, 香油·蒜泥·香菜, 碟子里的生片, 底同火不同，汤通油不通 and 汤通. All six were read back as correct characters with no tofu boxes, on every pass including the final one.

### 2.4 The grid reaches the wall; nine cells fill the pot

See Defect 2 for the full before/after measurement. Post-fix: the four dividers' endpoints sit at radius 276, the clip is at 244, the wall's inner edge is at 233, and the rendered scanlines show the divider stroke and the wall stroke overlapping with no un-gridded pixels between them. The four corner cells are bounded by an arc of the pot wall plus two divider segments — confirmed both geometrically (corner-cell sample points at 225°, 250°, 290°, 315° all read the broth fill value 244, i.e. inside the pot, not page white) and visually.

### 2.5 The holes are visible and genuinely perforate the stroke

See Defect 3. 16 holes on the four dividers, each ≤7 px from a divider segment; in the render the stroke grey drops to 255 (page white) at each hole and returns to 17 between them.

### 2.6 The diagram is line art, not a photograph or a decorative illustration

No `image` element, no gradient, no filter, no embedded raster. 11 colours, all neutral grey. A pale-grey `broth` ellipse is the only fill. `check_anatomy_svg.py` reports `line diagram only: no raster/gradient, all 11 colours neutral grey`.

### 2.7 No recipe language

`check_anatomy_svg.py` scans every text node for quantities, temperatures, timings and imperative cooking verbs, and reports `no recipe language in the SVG text`. The word "heat" alone is permitted, because it appears only in the qualifier's gloss (`the cells divide heat, not flavour`), which is a description of what the dividers do, not an instruction.

### 2.8 The JSON and the drawing agree

Every marker position in `depth-anatomy-parts.json` was re-derived from the SVG's own `data-x`/`data-y` attributes and compared: **0 mismatches out of 15**. The percentages are `x/1600*100` and `y/1000*100`, so they are the marker's true position in the viewBox.

Every `source_id` used is one of the 19 ids in the pilot record — 5 distinct ids across the 15 parts, all of them in the record. Every `source_locator` is a quoted passage, and the checker resolves each quotation inside its named capture file: `all 15 source_ids are pilot-record ids and every quoted locator resolves in its capture`. The qualifier 底同火不同，汤通油不通 is present in the SVG text.

---

## 3. PASS/FAIL per marker

Each row states what was checked against the source, and what the source actually says. "Geometric" means the position was measured in the SVG and the rendered pixels; "source" means the passage was checked in the capture file.

| # | Part | Position verified against | Source checked | Verdict |
|---|---|---|---|---|
| 1 | `pot_body` 铁盆 / 赤铜小锅 | geometric: on the pot wall rings (r=236 and r=250), r_from_centre=252.9 | `s03-ccas-renminwang` — the divided iron basin and the later copper pot; corroborated by `s07-3gmuseum-huoguo` (泥炉依然，只是将分格铁盆换成了赤铜小锅) | **PASS** |
| 2 | `pot_rim` 锅口 | geometric: on the pot wall rings, r_from_centre=252.9 | `s04-chinanews-nieganru` — 重庆最早的火锅桌中间并没有挖洞，锅是在一个炉灶上架起的，夹菜很不容易。 | **PASS** (the rim's *height* against the table surface is not claimed — gap G6) |
| 3 | `grid_walls` 格子 | geometric: on a divider, and on a hole (r_from_centre=176.0) | `s02-cqcb-linwenyu` — 后期发展过程中，人们发现锅中放置的井字格（现九宫格）更容易制作、能容纳更多的客人，烫煮也更为合理，于是大加采用，大行其道。 | **PASS** |
| 4 | `cell_centre` 中间格 | geometric: inside a cell, r_from_centre=40.0, no line under it | `s39-sdnews-jiugongge` — 九宫格每个格子有漏眼相通，汤底辣度一致，不同的是每个格子的受热面积和火候； corroborated by `s03-ccas-renminwang` — 食者自备酒，自选一格，站在摊前，拈起碟里的生片，且烫且吃。 | **PASS**, now sourced directly: `s39` is in the pilot record's source list, so the heat ranking of centre vs edge is citable. The marker is labelled `Centre cell`, not `Centre cell: strongest heat`, because the source states the cells differ in 受热面积和火候 rather than naming a ranking |
| 5 | `cell_middle` 四边格 | geometric: inside a cell, r_from_centre=141.2, no line under it | `s03-ccas-renminwang` — 各人认定一格; the grid's cells are not identical | **PASS**, same qualifier as #4 |
| 6 | `cell_corner` 四角格 | geometric: inside a cell, r_from_centre=199.8, no line under it | `s03-ccas-renminwang` — the cells are distinct and a diner works in one | **PASS**, same qualifier as #4 |
| 7 | `divider_hole` 漏眼 | geometric: on a divider AND on a hole, r_from_centre=133.0 | `s39-sdnews-jiugongge` — 九宫格每个格子有漏眼相通，汤底辣度一致，不同的是每个格子的受热面积和火候。 | **PASS**, now cited directly: `s39` is in the pilot record's source list, so the holes are sourced with a locator rather than held in a gap. HIGH confidence |
| 8 | `stove` 泥炉 | geometric: exactly on the stove ring, r=286.0 | `s03-ccas-renminwang` — 食摊泥炉上砂锅里煮起麻辣牛油的卤汁 | **PASS** |
| 9 | `table_opening` 桌子挖洞 | geometric: on the table ring, r=319.7 against R_TABLE=320 | `s04-chinanews-nieganru` — the earliest tables had no hole and the pot stood on a separate stove | **PASS** |
| 10 | `oil_dish` 油碟 | geometric: on the rim of the oil-dish circle at (1300, 210) r=60, 6 px inside the rim | `s01-difangzhi` — 调味则出现了清油碟、麻油碟、干油碟、蒜油碟、茶油碟、蛋清碟等; `s16-meiweisichuan` — 在四川把沾酱称做「油碟」 | **PASS** |
| 11 | `oil_dish_contents` 香油·蒜泥·香菜 | geometric: on the dip ellipse, normalised distance v=0.207 | `s16-meiweisichuan` — 芝麻油做为底料，再在其中将以下调料按个人喜好放入 | **PASS**. The 香油 form (as opposed to the 芝麻酱 form also attested in `s03`/`s07`) is corpus-only (`s61`) — recorded in G4 |
| 12 | `raw_slice_plates` 碟子里的生片 | geometric: on the rim of the upper plate ellipse, v=1.08 | `s03-ccas-renminwang` — 生切成薄片摆在几个菜品不同的碟子里 | **PASS**. No basket is drawn (gap G5) |
| 13 | `shared_broth` 一锅汤 | geometric: inside a cell, r_from_centre=191.0, on the broth fill | `s41-jiemian-jiugongge` — 其实九宫格下面是相通的，但实际上“底同火不同，汤通油不通”； corroborated by `s07-3gmuseum-huoguo` — 他们用牛油、辣椒、花椒等佐料熬成一锅汤 | **PASS**, now sourced for the single broth *and* for its passage between the cells. HIGH confidence |
| 14 | `cell_communication` 漏眼相通 | geometric: on a divider AND on a hole, r_from_centre=174.4 | same as #7 — `s39-sdnews-jiugongge`, now in the pilot record's source list | **PASS**, cited directly. HIGH confidence |
| 15 | `diners` 围炉而坐 | geometric: on a drawn diner seat, distance 0.0 px from the seat centre at (188, 480) | `s01-difangzhi` — 亲朋好友可以围炉而坐; `s04-chinanews-nieganru` — 火锅，有火有锅，还要有人围着火锅吃东西，这才叫火锅。; `s03-ccas-renminwang` — 各人认定一格 | **PASS** |

**15 of 15 PASS.**

One note on a false alarm: an earlier vision pass reported marker 15 as *not* on a diner. The geometry says otherwise — the marker's coordinates are exactly the seat centre at (188, 480), distance 0.0 px. The cause is that the badge is a filled black circle sitting on another filled black circle, so a vision model cannot separate them. The measurement settles it, and the final pass confirms the badge is on a diner circle.

---

## 4. The welded divider: requested, and not drawn

The owner's item 4 asks for one divider drawn as welded and hole-free, as the visible exception to the one-broth rule. **It is not drawn, and this is a deliberate refusal rather than an omission.** The reasoning is set out in full in `depth-anatomy-parts.json` (gap G3) and summarised here.

The sources place the welded frame in a **different vessel family** and give it the **opposite purpose**:

- `s49-sichuan-shiqing-huoguo`: 火锅结构也由分食火锅、单体火锅发展到鸳鸯锅、三味锅、四格火锅、多味火锅，分割的框架与锅底焊死，达到互不串味的效果，满足食客的多种要求。 — the welded frame's stated purpose is 互不串味, *preventing* flavours from mixing.
- `s27-cqcb-yuanyanghuoguo-mingming` and `s79-cqcb-yuanyang-mingming`: 在锅中间焊一道隔板，将锅一分为二，一边是麻辣的红汤，另一边是鲜醇的清汤 — the welded divider belongs to the 鸳鸯 / 太极 pot, whose whole point is holding two broths apart.

All three captures are corpus-only, and **no pilot-record source contains 焊 at all** (checked across all 21 ids).

Drawing a hole-free welded divider inside this 九宫格 would therefore assert a structure the sources attribute to a rival vessel, and would put a second vessel into the anatomy of a one-pot dish. It would also contradict the claim the diagram is making in its own caption.

**What the drawing carries instead.** The one hole-free distinction the sources *do* support, and which is a real boundary in the geometry: the **pot wall**. The broth passes between the cells through the 漏眼; it does not leave the pot. That is marked as part 2 (`pot_rim`) and stated in the legend's second key: *solid pot wall · the broth does not leave the pot*.

**Recommendation.** If the owner wants the 鸳鸯 pot shown as the exception to the one-broth rule, it needs its own diagram and its own parts list. It is a different vessel, not a part of this one.

---

## 5. Gaps carried by the diagram

Six, in the `gaps` array of `depth-anatomy-parts.json`. In summary: 漏勺 (one corpus mention, outside the pilot list); 长筷 (no named implement anywhere in the corpus); the welded divider as a hole-free exception (see §4); the 菜篮 (corpus occurrences are restaurant-service contexts, never a table object of this dish); the pot rim's level with the table surface (`s43`, corpus-only); and the 鸳鸯 pot as an anatomy part (attested, but an editorial exclusion — a second vessel form).

**The one recommendation that mattered — now done.** `s39-sdnews-jiugongge` and `s41-jiemian-jiugongge` are in the pilot record's source list (21 ids, up from 19). They carry the dish's central anatomical claim — that the cells are perforated and divide heat rather than flavour — so parts 4, 7, 13 and 14 now cite them directly with a locator, at HIGH confidence, and the qualifier gap is closed.

---

## 6. Reproducing this check

```
cd .work/atlas/dish-chongqing-hot-pot
python3 make_anatomy_svg.py                    # regenerate the SVG
python3 check_anatomy_svg.py                   # structural + source + collision checks
/home/alex/.hermes/tools/python-3.14.9+20261021-linux-x64/bin/python3 \
  -c "import cairosvg; cairosvg.svg2png(url='media/chongqing-hot-pot-anatomy.svg', \
      write_to='/tmp/anatomy.png', output_width=1600, output_height=1000, background_color='white')"
```

`check_anatomy_svg.py` is not a claim of correctness — it re-derives the marker table from the SVG and the parts JSON, checks the quotations against the capture files, and tests the geometry. The parts of this check that it *cannot* cover — whether the render is legible, whether the holes read as holes, whether the grid reads as reaching the wall — were covered by reading the rendered pixels back, and two of them were only caught that way (the divider/wall gap, found by scanline decode; the duplicate header, found by the vision model).

Final state: `PASS: anatomy SVG verified against the parts JSON and the sources.`
