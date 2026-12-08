/**
 * THE PHASE D STUDY GATE.
 *
 * The optional interactive study is the one module in Phase D that a
 * reader OPERATES rather than reads. So it needs its own gate: the
 * axe gate proves it is accessible and it shows something, and the
 * practice gate proves the tablist works -- but neither proves that
 * the study's own control actually DOES something.
 *
 * A study that renders but does nothing is worse than no study at
 * all. So the gate clicks the chooser's option and checks that the
 * answer APPEARS.
 *
 *   node scripts/hermes/phase-d-study-gate.mjs
 *
 * The base URL comes from BASE_URL, default http://127.0.0.1:4321.
 */

import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:4321";
const OUT = process.env.SHOT_DIR ?? "/tmp/phase-d-shots";

let checks = 0;
let failures = 0;

function check(ok, label, detail = "") {
  checks += 1;
  if (ok) {
    console.log(`  ok   ${label}`);
  } else {
    failures += 1;
    console.log(`  FAIL ${label}${detail ? ` -- ${detail}` : ""}`);
  }
}

/**
 * THE THREE STUDIES, AND WHAT EACH ONE MUST DO.
 *
 * The before-and-after is READ: both halves must be on the page, and
 * both must have their own text. The ordering guide is READ: its
 * steps must be there. The first-bite chooser is OPERATED: clicking
 * an option must reveal that option's answer.
 */
const STUDIES = [
  {
    slug: "century-egg-tofu",
    label: "century egg and tofu",
    kind: "before_after_preservation",
    read: { selector: ".field-guide-study__side", minimum: 2 },
  },
  {
    slug: "nasi-padang",
    label: "nasi padang",
    kind: "ordering_guide",
    read: { selector: ".field-guide-study__step", minimum: 2 },
  },
  {
    slug: "beyaynetu",
    label: "beyaynetu",
    kind: "first_bite_chooser",
    operated: { selector: ".field-guide-study__option-button" },
  },
];

// THE STUDIES MAY BE CHOSEN FROM THE ENVIRONMENT.
//
// A dish's study is its OWN gate: the axe gate proves it is
// accessible and that it shows something, and the practice gate proves
// the tablist works -- but neither proves the study's own control
// DOES something. So each study needs its own run.
//
// The default list is the three reference studies. A dish whose study
// is new -- one the reference set does not cover -- is checked by
// naming it here.
const CHOSEN = process.env.STUDY_GATE_SLUGS
  ? process.env.STUDY_GATE_SLUGS.split(",")
      .map((slug) => slug.trim())
      .filter(Boolean)
      .map((slug) => ({
        slug,
        label: slug,
        kind: null,
        read: { selector: ".field-guide-study__step", minimum: 2 },
      }))
  : null;

const TO_RUN = CHOSEN ?? STUDIES;

async function main() {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();

  for (const study of TO_RUN) {
    console.log(`\n  -- ${study.label}`);
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    const p = await context.newPage();

    const url = `${BASE_URL}/dishes/${study.slug}/`;
    const res = await p.goto(url, { waitUntil: "domcontentloaded" });
    check(
      res?.status() === 200,
      `${study.label}: the page loads`,
      `status ${res?.status()}`,
    );

    await p.waitForTimeout(1500);

    // THE STUDY IS THERE, AND IT IS THE RIGHT KIND.
    const found = await p.evaluate((kind) => {
      const block = document.querySelector(".field-guide-practice");
      if (!block) return null;
      const heading = block.querySelector(".field-guide-practice__study h3");
      return {
        present: true,
        heading: (heading?.textContent ?? "").trim(),
        hasKind:
          kind === "before_after_preservation"
            ? !!block.querySelector(".field-guide-study__pair")
            : kind === "first_bite_chooser"
              ? !!block.querySelector(".field-guide-study__chooser")
              : !!block.querySelector(".field-guide-study__steps"),
      };
    }, study.kind);

    check(
      found?.present === true,
      `${study.label}: the study module is on the page`,
    );
    check(
      found?.hasKind === true,
      `${study.label}: the study is the ${study.kind}`,
      found ? "the wrong study kind" : "the module is missing",
    );
    check(
      (found?.heading ?? "").length > 0,
      `${study.label}: the study has a heading`,
      "an unnamed study is a module nobody can find",
    );

    // A READ STUDY: its content must be there.
    if (study.read) {
      const read = await p.evaluate((sel) => {
        const nodes = document.querySelectorAll(`.field-guide-practice ${sel}`);
        return {
          count: nodes.length,
          allHaveText: Array.from(nodes).every(
            (el) => (el.textContent ?? "").trim().length > 0,
          ),
        };
      }, study.read.selector);

      check(
        read.count >= study.read.minimum,
        `${study.label}: the study shows ${study.read.minimum} or more parts`,
        `found ${read.count}`,
      );
      check(
        read.allHaveText,
        `${study.label}: every part of the study has its own text`,
        "an empty half teaches nothing",
      );
    }

    // AN OPERATED STUDY: clicking must REVEAL.
    if (study.operated) {
      const before = await p.locator(".field-guide-study__answer").count();
      check(
        before === 0,
        `${study.label}: no answer is shown before the reader chooses`,
        `found ${before} answer(s)`,
      );

      const options = p.locator(study.operated.selector);
      const optionCount = await options.count();
      check(
        optionCount >= 2,
        `${study.label}: the chooser offers at least two options`,
        `found ${optionCount}`,
      );

      if (optionCount >= 2) {
        await options.nth(1).click();
        await p.waitForTimeout(400);

        const after = await p.locator(".field-guide-study__answer").count();
        check(
          after === 1,
          `${study.label}: choosing an option reveals its answer`,
          `found ${after} answer(s)`,
        );

        // The chosen option is marked, and the others are not.
        const pressed = await p.evaluate(() => {
          const buttons = Array.from(
            document.querySelectorAll(".field-guide-study__option-button"),
          );
          return {
            pressed: buttons.filter(
              (b) => b.getAttribute("aria-pressed") === "true",
            ).length,
            pressedIsTheSecond:
              buttons[1]?.getAttribute("aria-pressed") === "true",
          };
        });
        check(
          pressed.pressed === 1,
          `${study.label}: exactly one option is marked chosen`,
          `found ${pressed.pressed}`,
        );
        check(
          pressed.pressedIsTheSecond,
          `${study.label}: the option that was clicked is the one marked`,
        );

        // AND CLICKING AGAIN TAKES IT BACK.
        await options.nth(1).click();
        await p.waitForTimeout(300);
        const cleared = await p.locator(".field-guide-study__answer").count();
        check(
          cleared === 0,
          `${study.label}: clicking the same option again takes the answer back`,
          `found ${cleared} answer(s)`,
        );
      }
    }

    // SCROLL TO THE STUDY BEFORE THE CAPTURE, and take the dev
    // toolbar out of the DOM.
    //
    // The capture is a viewport capture, and the study sits at the
    // very bottom of the practice section -- some seven thousand
    // pixels down the document. Without the scroll the file named
    // `*-study-1280.png` is a picture of the OVERVIEW hero, which is
    // a picture of the dish and not of the study.
    //
    // The toolbar is a custom element with `display: contents` whose
    // visible bar lives in its SHADOW DOM, so a `display: none` rule
    // on the host does not hide it: the shadow's own children carry
    // their own display values and keep painting. So the shadow is
    // blanked first, then the element is removed, and the removal is
    // repeated until it STAYS removed -- Astro's dev client mounts
    // the toolbar asynchronously, so one removal can be undone a
    // frame later.
    await p.evaluate(() => {
      const steps = document.querySelector(".field-guide-study__steps");
      if (steps) {
        steps.scrollIntoView({ block: "center", behavior: "instant" });
      }
    });
    await p.waitForTimeout(500);

    let quiet = 0;
    for (let i = 0; i < 15 && quiet < 5; i += 1) {
      const count = await p.evaluate(() => {
        for (const el of document.querySelectorAll(
          "astro-dev-toolbar, astro-dev-overlay",
        )) {
          if (el.shadowRoot) {
            for (const node of el.shadowRoot.querySelectorAll("*")) {
              node.style.setProperty("display", "none", "important");
            }
          }
          el.remove();
        }
        return document.querySelectorAll(
          "astro-dev-toolbar, astro-dev-overlay",
        ).length;
      });
      quiet = count === 0 ? quiet + 1 : 0;
      await p.waitForTimeout(120);
    }
    if (quiet < 5) {
      check(false, `${study.label}: the dev toolbar stayed in the frame`);
    }

    await p.screenshot({
      path: `${OUT}/${study.slug}-study-1280.png`,
      fullPage: false,
    });
    await context.close();
  }

  await browser.close();

  console.log("");
  if (failures) {
    console.log(
      `THE PHASE D STUDY GATE FAILED -- ${failures} failure(s) of ${checks}`,
    );
    process.exit(1);
  }
  console.log(`THE PHASE D STUDY GATE PASSED -- ${checks} checks passed`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
