/** The audit has to fail on a bad page, or a zero from it means nothing. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  auditPage,
  auditRecord,
} from "../../../../../scripts/audit_dish_quality.ts";

const raw = {
  detail: {
    dish: { name: "Tom Yum", shortDescription: "A Thai soup." },
    origin: { isoCode: "TH", name: "Thailand" },
    names: [{ name: "ต้มยำ" }],
    dimensions: [
      { vocabulary: "family", slug: "soup" },
      { vocabulary: "technique", slug: "braising" },
    ],
    preparations: [],
    ingredients: [],
  },
  depth: {
    culture: [
      {
        label: "A record.",
        placeLabel: "Thailand",
        evidence: "documented",
        citation: { label: "ต้มยำกุ้งของกรมส่งเสริมวัฒนธรรม" },
      },
    ],
    venues: { history: [] },
    practice: { notes: [] },
    anatomy: { parts: [{ label: "Broth", labelZh: "ต้มยำ" }] },
  },
  atlas: {
    placesAndTraditions: [
      { isoCode: "TH", evidence: { status: "unevidenced" } },
    ],
  },
  journey: {
    beats: [
      {
        title: "Prawn soup in print",
        label: "A royal cookbook prints prawn soup.",
        yearApprox: 1964,
        confidence: "documented",
      },
    ],
  },
};
const page = (body: string, facts = "") =>
  `<main><table><tr><th>Associated with</th><td>Thailand${facts}</td></tr><tr><th>Technique</th><td>${facts ? "Braising" : "Simmering"}</td></tr></table>${body}</main>`;
const run = (html: string) => auditPage(html, auditRecord(raw));

const GOOD = page(
  `<p lang="th">ต้มยำ</p><ul class="dish-first__ing-list"><li>a</li><li>b</li><li>c</li><li>d</li></ul>
   <h2>Chronicle</h2><h3>Timeline</h3><h4>Prawn soup in print</h4><p>A royal cookbook prints prawn soup. 1964</p>
   <h2>Sources</h2><p>ต้มยำกุ้งของกรมส่งเสริมวัฒนธรรม, 1964</p>`,
);

describe("audit_dish_quality", () => {
  it("passes a clean page", () => {
    for (const [check, lines] of Object.entries(run(GOOD)))
      assert.deepEqual(lines, [], check);
  });

  it("catches each defect", () => {
    const bad = run(
      page(
        `<h2>Craft</h2><h3>How Tom Yum is prepared</h3><h3>How Tom Yum is prepared</h3>
         <div class="anatomy"><span>ต้มยำ</span></div>
         <h2>Culture</h2><p>In 1964 a royal cookbook prints prawn soup.</p>
         <p>UNESCO inscribed it on the Representative List.</p>
         <h3>Today</h3><p>It was inscribed on the UNESCO Representative List.</p>
         <p>ตำรากับข้าวที่เก่าแก่ที่สุดระบุไว้แต่ต้มยำปลา</p>
         <h2>History</h2><h3>Prawn soup in print</h3><p>1964</p>
         <p>made with antigravity nano-banana · 0 edits</p>`,
        " · Unverified",
      ),
    );
    assert.equal(bad.repeats.length, 3, bad.repeats.join("; "));
    for (const check of [
      "locale",
      "country",
      "madeWith",
      "technique",
      "nativeName",
      "internal",
    ] as const) {
      assert.equal(bad[check].length, 1, `${check}: ${bad[check].join("; ")}`);
    }
  });

  it("catches a part of the page with nothing under its heading", () => {
    const next =
      '<h2>Craft</h2><h3 id="variants-heading">Variants</h3><p class="dp-kicker">When</p><h2>Chronicle</h2>';
    assert.deepEqual(run(GOOD.replace("<h2>Chronicle</h2>", next)).repeats, [
      'empty heading: "Variants"',
    ]);
  });

  it("catches a hidden answer, and a notice the page contradicts", () => {
    const answer =
      "No. Marinating in lime juice does not destroy the parasites.";
    const record = auditRecord({
      ...raw,
      depth: {
        ...raw.depth,
        practice: {
          notes: [
            {
              kind: "question",
              label: "Is it safe?",
              questionText: "Does lime kill the parasites?",
              answerText: answer,
              citation: { href: "https://example.org/health" },
            },
          ],
        },
      },
    });
    const notice =
      "This entry has not been checked against a source yet. Does lime kill the parasites?";
    const bad = auditPage(
      GOOD.replace("</main>", `<p>${notice}</p></main>`),
      record,
    );
    assert.deepEqual(bad.untold, ["question: Is it safe?"]);
    assert.equal(bad.unchecked.length, 1);

    const good = auditPage(
      GOOD.replace("</main>", `<dl><dd>${answer}</dd></dl></main>`),
      record,
    );
    assert.deepEqual([...good.untold, ...good.unchecked], []);
  });

  it("does not take 10 edits for 0 edits", () => {
    assert.deepEqual(
      run(GOOD.replace("</main>", "<p>10 edits</p></main>")).internal,
      [],
    );
  });
});
