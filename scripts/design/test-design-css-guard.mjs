#!/usr/bin/env node
// The design lane's raw-value guard -- its own test.
//
// The guard is a GATE. A gate that has never been shown to fail is a
// gate whose passing means nothing: it may be matching the wrong
// thing, or matching nothing at all.
//
// So this test does the thing a gate test must do: it feeds the
// guard a file with a raw value in it, and it checks that the guard
// SAYS SO. Every case here is a violation that the guard must catch.
//
// Usage: node scripts/design/test-design-css-guard.mjs   (exit 1 on a failure)
import {
  designFiles,
  dishTsxFiles,
  tsxViolations,
  violations,
} from "./check-design-css.mjs";

let failures = 0;
let checks = 0;

function check(name, ok, detail = "") {
  checks += 1;
  if (ok) {
    console.log(`  ok   ${name}`);
  } else {
    failures += 1;
    console.error(`  FAIL ${name}${detail ? ` -- ${detail}` : ""}`);
  }
}

console.log("design guard: the files it covers");

// ── THE FILES ────────────────────────────────────────────────────────────
const tsx = dishTsxFiles();
check(
  "the guard covers the design lane's .tsx components",
  tsx.length >= 3,
  `found ${tsx.length}`,
);
check(
  "the first screen's header is covered",
  tsx.some((f) => f.endsWith("DishHeader.tsx")),
  tsx.map((f) => f.split("/").pop()).join(", "),
);
check(
  "the section shell is covered",
  tsx.some((f) => f.endsWith("SectionShell.tsx")),
);
check(
  "the empty-state shell is covered",
  tsx.some((f) => f.endsWith("EmptyStateShell.tsx")),
);
check(
  "the design lane's stylesheet is covered",
  designFiles().some((f) => f.endsWith("dish-page.css")),
);

// ── THE .tsx RULES ────────────────────────────────────────────────────────
// Every case below is a violation the guard MUST report.

function tsxSource(body) {
  return `export const X = () => (\n  <div className="dp-section__body" ${body} />\n);\n`;
}

const rawHex = tsxViolations(
  "DishHeader.tsx",
  tsxSource('style={{ color: "#b04e29" }}'),
);
check("a raw hex in an inline style is caught", rawHex.length > 0);

const rawRgb = tsxViolations(
  "DishHeader.tsx",
  tsxSource('style={{ backgroundColor: "rgba(0, 0, 0, 0.5)" }}'),
);
check("an rgb() in an inline style is caught", rawRgb.length > 0);

const rawPxFont = tsxViolations(
  "DishHeader.tsx",
  tsxSource('style={{ fontSize: "15px" }}'),
);
check("a raw px font-size in an inline style is caught", rawPxFont.length > 0);

const rawFamily = tsxViolations(
  "DishHeader.tsx",
  tsxSource('style={{ fontFamily: "Georgia, serif" }}'),
);
check("a raw font-family in an inline style is caught", rawFamily.length > 0);

const unknownClass = tsxViolations(
  "DishHeader.tsx",
  tsxSource('className="dp-not-a-real-class"'),
);
check("a class no stylesheet declares is caught", unknownClass.length > 0);

const clean = tsxViolations(
  "DishHeader.tsx",
  tsxSource('style={{ color: "var(--accent)" }}'),
);
check(
  "a token in an inline style is NOT a violation",
  clean.length === 0,
  clean.join("; "),
);

/*
   THE CLASS-NAME READING.

   Every one of these was a real failure during WP-V3 Step 2 -- the
   guard reported a class that does not exist, or missed one that
   does, because the reader could not see inside a `className={...}`
   expression. So they are all cases now.
*/
const plainString = tsxViolations(
  "StatementList.tsx",
  'export const X = () => <div className="dp-statements" />;\n',
);
check(
  "a class in a plain string is READ (not silently skipped)",
  plainString.length === 0,
  plainString.join("; "),
);

const templateText = tsxViolations(
  "StatementList.tsx",
  "export const X = () => <div className={`dp-statements__item`} />;\n",
);
check(
  "a class in a template literal's TEXT is read",
  templateText.length === 0,
  templateText.join("; "),
);

const conditionalBranch = tsxViolations(
  "StatementList.tsx",
  'export const X = () => <div className={`dp-statements__item${x ? " dp-not-declared" : ""}`} />;\n',
);
check(
  "a conditional's BRANCH is read as a class",
  conditionalBranch.length === 1,
  conditionalBranch.join("; "),
);

const ternaryCondition = tsxViolations(
  "StatementList.tsx",
  'export const X = () => <div className={`dp-statements__item${isCommunity ? " dp-statements__item" : ""}`} />;\n',
);
check(
  "a ternary's CONDITION is not read as a class",
  ternaryCondition.length === 0,
  ternaryCondition.join("; "),
);

const templateBuilt = tsxViolations(
  "SectionShell.tsx",
  "export const X = () => <div className={`dp-section--${density}`} />;\n",
);
check(
  "a class BUILT AT RUN TIME is not reported",
  templateBuilt.length === 0,
  templateBuilt.join("; "),
);

const punctuation = tsxViolations(
  "StatementList.tsx",
  'export const X = () => <div className={`dp-statements__item${x ? " dp-statements__item" : ""}`} />;\n',
);
check(
  "punctuation around a class is not reported as a class",
  punctuation.length === 0,
  punctuation.join("; "),
);

/*
   A COMPARISON'S OPERAND IS NOT A CLASS NAME.

   A conditional's class name reads:

       className={status === "ready" ? "a is-ready" : "a"}

   and "ready" is the COMPARISON's operand. The guard read it as a
   class and said "class 'ready' is not declared in any stylesheet" --
   a false positive on an ordinary line.

   The false positive is worse than a missed violation: it teaches the
   next person that the guard cries wolf, and then they stop reading
   what it says.
*/
const comparison = tsxViolations(
  "DishMapCanvas.tsx",
  'export const X = () => <div className={status === "ready" ? "dp-map__canvas is-ready" : "dp-map__canvas"} />;\n',
);
check(
  "a comparison operand is not reported as a class",
  comparison.length === 0,
  comparison.join("; "),
);

// And the REAL classes in the same expression are still checked: a
// comparison being stripped must not blind the guard to the class
// names around it.
const comparisonWithUnknown = tsxViolations(
  "DishMapCanvas.tsx",
  'export const X = () => <div className={status === "ready" ? "dp-map__canvas is-undeclared" : "dp-map__canvas"} />;\n',
);
check(
  "a comparison does not hide an undeclared class beside it",
  comparisonWithUnknown.length > 0,
  comparisonWithUnknown.join("; "),
);

// ── THE .astro / .css RULES (unchanged behaviour) ───────────────────────
const astroHex = violations(
  "Section.astro",
  "<style>\n.a { color: #b04e29; }\n</style>\n",
);
check("a raw hex in a .astro <style> is caught", astroHex.length > 0);

const cssFont = violations("x.css", ".a { font-size: 15px; }");
check("a raw px font-size in a .css is caught", cssFont.length > 0);

const cssClean = violations("x.css", ".a { font-size: var(--fs-small); }");
check(
  "a token font-size in a .css is NOT a violation",
  cssClean.length === 0,
  cssClean.join("; "),
);

// ── THE REAL FILES ARE CLEAN ─────────────────────────────────────────────
// The last line of defence: the lane as it stands must pass.
let real = [];
for (const f of designFiles()) real = real.concat(violations(f));
for (const f of tsx) real = real.concat(tsxViolations(f));
check(
  "the design lane as it stands passes its own guard",
  real.length === 0,
  real.slice(0, 5).join(" | "),
);

console.log("");
if (failures) {
  console.error(`design guard test: ${failures} of ${checks} checks FAILED`);
  process.exit(1);
}
console.log(`design guard test: ${checks} checks passed`);
