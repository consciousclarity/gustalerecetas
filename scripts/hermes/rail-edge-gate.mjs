#!/usr/bin/env node
/**
 * THE RAIL'S RIGHT EDGE GATE.
 *
 * WHY THIS EXISTS
 * ---------------
 * The dish section nav is one horizontal scrolling row on a phone.
 * Ten labels do not fit in 320px, so a label is ALWAYS cut at the
 * right edge -- that is arithmetic, not a bug (899px of labels, a
 * 312px strip, 144px of gaps between the labels).
 *
 * What WAS a bug is that the cut read as BREAKAGE: a lone capital
 * "W" chopped at full opacity against flat paper, with no fade, no
 * gradient, no chevron and no scrollbar anywhere near it. Confirmed
 * by a 3x pixel zoom on 2026-12-08.
 *
 * So this gate asserts the CUE, not the absence of a cut:
 *
 *   1. the strip really overflows (if it does not, the gate has
 *      measured nothing and MUST fail);
 *   2. the cut label is COMPLETELY covered -- zero grey ink at the
 *      cut, so no half-word is legible;
 *   3. the last COMPLETE label is NOT faded -- its tail is at full
 *      contrast, so the cue does not damage a whole word;
 *   4. the chevron is visible, in the accent colour;
 *   5. the cue disappears at the end of the strip, so the last label
 *      is readable in full when the reader gets there;
 *   6. the document does not scroll sideways;
 *   7. the rail is still ONE row, and the sticky height contract
 *      (--rail-h) is untouched;
 *   8. every link is reachable by keyboard, and a focused link is
 *      never left under the curtain.
 *
 * EVERY assertion is made against the RENDERED PIXELS, not against a
 * CSS declaration: a rule that says `mask-image: none` proves
 * nothing about what the reader sees, and a rule that says
 * `background: linear-gradient(...)` proves nothing about whether
 * the gradient covers the cut glyph.
 *
 * A gate that measures nothing is not a pass. Every "measure"
 * below fails the gate if the thing it measured is absent.
 *
 * Usage:
 *   BASE_URL=http://127.0.0.1:4321 node scripts/hermes/rail-edge-gate.mjs
 *   RAIL_GATE_INJECT_REGRESSION=1 node scripts/hermes/rail-edge-gate.mjs
 *
 * The `RAIL_GATE_INJECT_REGRESSION` mode removes the curtain's
 * stylesheet and REQUIRES the gate to fail -- that is how the gate
 * proves it has teeth.
 */
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4321";
const PATH = process.env.RAIL_PATH ?? "/dishes/chongqing-hot-pot/";
const OUT = process.env.SHOT_DIR ?? "/tmp/rail-edge-gate";
const INJECT_REGRESSION = process.env.RAIL_GATE_INJECT_REGRESSION === "1";
const WIDTHS = [320, 390];
const PAGE_BG = "rgb(246, 241, 231)";
const ACCENT = "rgb(176, 78, 41)";

/** The full-contrast ink of a label's glyph, measured on this page. */
const FULL_INK = 250;
/** Below this, a cut glyph is not legible as a letter. */
const INK_GONE = 60;
/** Below this, the last complete word counts as faded. */
const INK_FULL = 200;

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
});

let failures = 0;
const report = [];

for (const width of WIDTHS) {
  const ctx = await browser.newContext({
    viewport: { width, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();
  await page.goto(`${BASE}${PATH}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".dsn__list", { timeout: 30_000 });
  // The islands hydrate, and the font arrives after the first paint.
  await page.waitForTimeout(2000);

  if (INJECT_REGRESSION) {
    // Take the curtain away. The gate MUST fail on this.
    await page.addStyleTag({
      content: `.dsn::after { display: none !important; }`,
    });
    await page.waitForTimeout(300);
  }

  const bad = [];

  // ── The geometry, measured ──────────────────────────────────────
  const geo = await page.evaluate(() => {
    const list = document.querySelector(".dsn__list");
    const nav = document.querySelector(".dsn");
    if (!list || !nav) return null;
    const lb = list.getBoundingClientRect();
    const links = Array.from(list.querySelectorAll("a.dsn__link")).map((a) => {
      const r = a.getBoundingClientRect();
      return {
        label: (a.textContent ?? "").trim(),
        left: r.left,
        right: r.right,
        width: r.width,
        top: r.top,
      };
    });
    const right = lb.right;
    const rows = new Set(links.map((l) => Math.round(l.top))).size;
    return {
      clipRight: right,
      listLeft: lb.left,
      clientWidth: list.clientWidth,
      scrollWidth: list.scrollWidth,
      scrollLeft: list.scrollLeft,
      linkCount: links.length,
      rows,
      listHeight: Math.round(lb.height),
      navHeight: Math.round(nav.getBoundingClientRect().height),
      railH: getComputedStyle(document.documentElement)
        .getPropertyValue("--rail-h")
        .trim(),
      headingScrollMargin: getComputedStyle(
        document.querySelector('[id$="-heading"]') ?? document.body,
      ).scrollMarginTop,
      lastFull: links.filter((l) => l.right <= right + 0.5).pop() ?? null,
      cut: links.find((l) => l.left < right && l.right > right) ?? null,
      // The curtain, as the browser resolves it.
      after: (() => {
        const ps = getComputedStyle(nav, "::after");
        return {
          content: ps.content,
          display: ps.display,
          opacity: ps.opacity,
          width: ps.width,
          right: ps.right,
          backgroundImage: ps.backgroundImage,
          color: ps.color,
          pointerEvents: ps.pointerEvents,
          zIndex: ps.zIndex,
        };
      })(),
      dataEnd: nav.hasAttribute("data-end"),
      docScrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    };
  });

  if (!geo) {
    bad.push("the section nav is not in the DOM");
    report.push({ width, bad });
    failures += 1;
    await ctx.close();
    continue;
  }

  // ── 1. The gate must have MEASURED something ────────────────────
  if (geo.linkCount < 4) {
    bad.push(`only ${geo.linkCount} nav links -- the gate measured nothing`);
  }
  if (geo.scrollWidth <= geo.clientWidth + 1) {
    bad.push(
      `the strip does not overflow (scrollWidth ${geo.scrollWidth} <= clientWidth ${geo.clientWidth}) -- there is no cut to cover, so the gate measured nothing`,
    );
  }
  if (!geo.cut) {
    bad.push(
      "no label is cut at the edge -- the gate measured nothing to cover",
    );
  }
  if (!geo.lastFull) {
    bad.push("no complete label before the cut -- the gate measured nothing");
  }

  // ── 7. The contract ──────────────────────────────────────────────
  if (geo.rows > 1) {
    bad.push(`the rail is ${geo.rows} rows tall -- it must be ONE row`);
  }
  if (geo.railH !== "36px") {
    bad.push(`--rail-h is ${geo.railH}, expected 36px`);
  }
  if (geo.docScrollWidth > geo.innerWidth) {
    bad.push(
      `the document scrolls sideways: scrollWidth ${geo.docScrollWidth} > innerWidth ${geo.innerWidth}`,
    );
  }

  // ── The pixels ───────────────────────────────────────────────────
  // Scroll the strip into view, remove the dev toolbar from the DOM
  // (it casts a shadow into the capture), and take the rail's row.
  await page.evaluate(() => {
    for (const el of document.querySelectorAll(
      "astro-dev-toolbar, astro-dev-overlay",
    )) {
      el.remove();
    }
    document
      .querySelector(".dsn__list")
      ?.scrollIntoView({ block: "center", behavior: "instant" });
  });
  await page.waitForTimeout(400);

  const lb = await page.locator(".dsn__list").boundingBox();
  const shot = await page.screenshot({
    clip: { x: 0, y: Math.max(0, lb.y), width, height: lb.height },
  });

  const cols = await page.evaluate(
    async ({ b64, bg }) =>
      new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          const c = document.createElement("canvas");
          c.width = img.width;
          c.height = img.height;
          const g = c.getContext("2d");
          g.drawImage(img, 0, 0);
          const d = g.getImageData(0, 0, c.width, c.height).data;
          const [br, bgc, bb] = bg.match(/\d+/g).map(Number);
          const out = [];
          for (let x = 0; x < c.width; x++) {
            let best = 0;
            let rgb = null;
            for (let y = 0; y < c.height; y++) {
              const i = (y * c.width + x) * 4;
              const dr = d[i] - br;
              const dg = d[i + 1] - bgc;
              const db = d[i + 2] - bb;
              const dist = Math.sqrt(dr * dr + dg * dg + db * db);
              if (dist > best) {
                best = dist;
                rgb = [d[i], d[i + 1], d[i + 2]];
              }
            }
            out.push({ d: Math.round(best), rgb });
          }
          resolve(out);
        };
        img.src = "data:image/png;base64," + b64;
      }),
    { b64: shot.toString("base64"), bg: PAGE_BG },
  );

  if (geo.cut && geo.lastFull) {
    // The CUT LABEL's own columns: every pixel from where it starts to
    // the clip edge. This is where a chopped glyph would be legible,
    // and it must be blank.
    const cutCols = cols.slice(
      Math.round(geo.cut.left),
      Math.round(geo.clipRight),
    );
    const grey = cutCols.filter(
      (c) => c.rgb && Math.abs(c.rgb[0] - c.rgb[2]) < 40,
    );
    const greyPeak = grey.length ? Math.max(...grey.map((c) => c.d)) : 0;

    // The CHEVRON's columns. It sits on the curtain's solid part,
    // which is LEFT of the cut label -- so it is sampled over the
    // curtain's whole box, not over the cut label's columns.
    const curtainLeft = Math.round(geo.clipRight) - 34;
    const chevronCols = cols.slice(
      curtainLeft,
      Math.round(geo.clipRight),
    );
    const accent = chevronCols.filter(
      (c) => c.rgb && c.rgb[0] - c.rgb[2] >= 40,
    );
    const accentPeak = accent.length
      ? Math.max(...accent.map((c) => c.d))
      : 0;

    // ── 2. The cut label must be COMPLETELY covered ─────────────────
    if (greyPeak > INK_GONE) {
      bad.push(
        `the cut label "${geo.cut.label}" is still legible at the edge (grey ink ${greyPeak}, needs <= ${INK_GONE})`,
      );
    }

    // ── 3. The last COMPLETE label must not be faded ───────────────
    const fullTail = cols
      .slice(Math.round(geo.lastFull.right) - 12, Math.round(geo.lastFull.right))
      .map((c) => c.d);
    const fullPeak = fullTail.length ? Math.max(...fullTail) : 0;
    if (fullPeak < INK_FULL) {
      bad.push(
        `the last COMPLETE label "${geo.lastFull.label}" is faded by the cue (tail ink ${fullPeak}, needs >= ${INK_FULL})`,
      );
    }

    // ── 4. The chevron must be visible ─────────────────────────────
    if (accentPeak < 120) {
      bad.push(
        `the chevron is not visible at the edge (accent ink ${accentPeak}, needs >= 120)`,
      );
    }
  }

  // ── 5. The cue must disappear at the END of the strip ────────────
  await page.evaluate(() => {
    const list = document.querySelector(".dsn__list");
    if (list) list.scrollLeft = list.scrollWidth;
  });
  // The curtain fades out over 0.15s, so the opacity is read AFTER
  // the transition has finished. Reading it in the same tick would
  // measure the curtain mid-fade.
  await page.waitForTimeout(600);
  const atEnd = await page.evaluate(() => {
    const nav = document.querySelector(".dsn");
    const list = document.querySelector(".dsn__list");
    const ps = getComputedStyle(nav, "::after");
    return {
      dataEnd: nav.hasAttribute("data-end"),
      opacity: Number(ps.opacity),
      scrollLeft: Math.round(list.scrollLeft),
      max: Math.round(list.scrollWidth - list.clientWidth),
    };
  });
  if (atEnd.scrollLeft < atEnd.max - 2) {
    bad.push(
      `the strip did not scroll to its end (scrollLeft ${atEnd.scrollLeft}, max ${atEnd.max})`,
    );
  }
  if (!atEnd.dataEnd) {
    bad.push("the nav is not marked data-end at the end of the strip");
  }
  if (atEnd.opacity > 0.05) {
    bad.push(
      `the cue is still visible at the end of the strip (opacity ${atEnd.opacity}) -- it would dim the last label forever`,
    );
  }

  // ── 8. Keyboard reachability ─────────────────────────────────────
  await page.evaluate(() => {
    const list = document.querySelector(".dsn__list");
    if (list) list.scrollLeft = 0;
  });
  await page.waitForTimeout(300);
  const keyboard = await page.evaluate(async () => {
    const list = document.querySelector(".dsn__list");
    const nav = document.querySelector(".dsn");
    const links = Array.from(list.querySelectorAll("a.dsn__link"));
    const CURTAIN = 34;
    const reached = [];
    const hiddenUnderCurtain = [];
    // The frame the focus handler's scroll lands in. The handler
    // scrolls the strip, and the strip's `scroll` event -- which is
    // what sets `data-end` -- fires on the NEXT frame. Reading the
    // position in the same tick would measure the state before the
    // scroll, and report a link as "under the curtain" when the
    // curtain is not even there.
    const settle = () =>
      new Promise((resolve) => requestAnimationFrame(() => resolve()));

    for (const a of links) {
      a.focus();
      await settle();
      const r = a.getBoundingClientRect();
      const listRect = list.getBoundingClientRect();
      const focused = document.activeElement === a;
      reached.push(focused);

      // Is the focused link's text under the curtain?
      //
      // NOT a failure when the strip is at its END: the curtain is
      // hidden then (`data-end`), so nothing covers the link. The
      // last label can only ever sit at the end of the strip, so
      // without this exception the gate would be unsatisfiable.
      const curtainVisible =
        !nav.hasAttribute("data-end") &&
        Number(getComputedStyle(nav, "::after").opacity) > 0.05;
      const clearRight = Math.round(listRect.right) - CURTAIN;
      if (focused && curtainVisible && Math.round(r.right) > clearRight) {
        hiddenUnderCurtain.push({
          label: (a.textContent ?? "").trim(),
          right: Math.round(r.right),
          clearRight,
        });
      }
    }
    return {
      count: links.length,
      allReachable: reached.every(Boolean),
      unreachable: links
        .filter((_, i) => !reached[i])
        .map((a) => (a.textContent ?? "").trim()),
      hiddenUnderCurtain,
    };
  });
  if (!keyboard.allReachable) {
    bad.push(
      `${keyboard.unreachable.length} link(s) could not take focus: ${keyboard.unreachable.join(", ")}`,
    );
  }
  if (keyboard.hiddenUnderCurtain.length > 0) {
    bad.push(
      "a focused link sits under the curtain: " +
        keyboard.hiddenUnderCurtain
          .map(
            (h) =>
              `"${h.label}" (right ${h.right}, the curtain starts at ${h.clearRight})`,
          )
          .join(", "),
    );
  }

  const mark = bad.length === 0 ? "ok  " : "FAIL";
  console.log(
    `  ${mark} ${width}px: strip ${geo.clientWidth}/${geo.scrollWidth}px, cut "${geo.cut?.label ?? "-"}", ` +
      `last full "${geo.lastFull?.label ?? "-"}", rows ${geo.rows}, rail-h ${geo.railH}, ` +
      `cue ${geo.after.content === "none" ? "ABSENT" : "present"}`,
  );
  for (const b of bad) console.log(`    - ${b}`);
  if (bad.length > 0) failures += 1;

  report.push({ width, geo, bad });

  // The screenshot, for the human eye.
  await page.evaluate(() => {
    const list = document.querySelector(".dsn__list");
    if (list) list.scrollLeft = 0;
  });
  await page.waitForTimeout(400);
  const lb2 = await page.locator(".dsn__list").boundingBox();
  await page.screenshot({
    path: `${OUT}/rail-edge-${width}.png`,
    clip: {
      x: Math.max(0, Math.round(geo.clipRight) - 140),
      y: Math.max(0, lb2.y - 6),
      width: Math.min(140, Math.round(geo.clipRight)),
      height: lb2.height + 12,
    },
  });

  await ctx.close();
}

await browser.close();

console.log("");
if (INJECT_REGRESSION) {
  // The regression mode REQUIRES a failure. If the gate passes with
  // the curtain removed, the gate is worthless.
  if (failures === 0) {
    console.error(
      "rail-edge-gate: THE GATE PASSED WITH THE CURTAIN REMOVED -- it has no teeth.",
    );
    process.exit(1);
  }
  console.log(
    `rail-edge-gate: the regression mode failed on ${failures} width(s), as it must. The gate has teeth.`,
  );
  process.exit(0);
}

console.log(`  the widths that failed: ${failures}`);
process.exit(failures === 0 ? 0 : 1);
