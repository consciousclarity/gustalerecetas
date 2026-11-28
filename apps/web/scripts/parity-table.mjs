// THE PARITY TABLE — default-locale dish page vs a localised dish page.
//
// The claim under test: "a localised dish page is not a DIFFERENT page".
// The test: both pages are asked the same structural questions and the
// answers are compared. A row that differs is a finding, not a rounding
// error.
//
// Usage: node scripts/parity-table.mjs <baseUrl> <slug> [localeSlug]
//   node scripts/parity-table.mjs http://127.0.0.1:4599 moussaka-greek es/dishes/moussaka-greek
import { chromium } from "playwright";

const baseUrl = process.argv[2] ?? "http://127.0.0.1:4599";
const defaultPath = `dishes/${process.argv[3] ?? "moussaka-greek"}`;
const localePath =
  process.argv[4] ?? `es/dishes/${process.argv[3] ?? "moussaka-greek"}`;

const PROBES = [
  ["h1", "h1"],
  ["native name", ".dish-first__native"],
  ["intro", ".dish-first__desc"],
  ["key ingredients", ".dish-first__ingredients"],
  ["origin line", ".dish-first__origin"],
  ["facts table", ".dish-facts"],
  ["cover", ".dish-cover"],
  ["section nav", ".dsn"],
  ["where section", "#where-heading"],
  ["history", "#history-heading"],
  ["connections", "#connections-heading"],
  ["variants", "#variants-heading"],
  ["ingredients", "#ingredients-heading"],
  ["recipes", "#recipes-heading"],
  ["sources", "#sources-heading"],
];

const READ = (probes) => {
  const q = (s) => document.querySelector(s);
  const top = (el) =>
    el ? Math.round(el.getBoundingClientRect().top + window.scrollY) : null;
  const out = {};
  for (const [label, sel] of probes) {
    const el = q(sel);
    out[label] = el
      ? {
          present: true,
          top: top(el),
          height: Math.round(el.getBoundingClientRect().height),
        }
      : { present: false, top: null, height: null };
  }
  out["__navLinks"] = Array.from(document.querySelectorAll(".dsn__link")).map(
    (a) => a.textContent.trim(),
  );
  out["__navTargetsResolve"] = Array.from(
    document.querySelectorAll('.dsn__link[href^="#"]'),
  ).every((a) => !!document.getElementById(a.getAttribute("href").slice(1)));
  out["__docHeight"] = document.documentElement.scrollHeight;
  out["__h1Text"] = q("h1")?.textContent.trim() ?? null;
  return out;
};

const browser = await chromium.launch({
  executablePath:
    "/home/alex/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome",
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
});
const page = await context.newPage();

async function read(path) {
  await page.goto(`${baseUrl}/${path}/`, {
    waitUntil: "networkidle",
    timeout: 60_000,
  });
  await page.waitForTimeout(700);
  return page.evaluate(READ, PROBES);
}

const a = await read(defaultPath);
const b = await read(localePath);

console.log(`\nTHE PARITY TABLE — 390px — ${defaultPath}  vs  ${localePath}\n`);
const label = (s) => (s.length > 22 ? s.slice(0, 21) + "…" : s.padEnd(22));
console.log(
  `${label("element")} ${label("default (top/h)")} ${label("locale (top/h)")}  verdict`,
);
console.log("-".repeat(78));

for (const [name] of PROBES) {
  const x = a[name];
  const y = b[name];
  let verdict;
  if (x.present !== y.present) {
    verdict = x.present ? "MISSING in locale" : "extra in locale";
  } else if (!x.present) {
    verdict = "both absent";
  } else {
    const dh = Math.abs((x.height ?? 0) - (y.height ?? 0));
    const dt = Math.abs((x.top ?? 0) - (y.top ?? 0));
    // A translated string wraps differently, so a few px of height
    // difference is expected; a big one is a layout difference.
    if (dh > 60) verdict = `DIFFERS (height ${dh}px)`;
    else if (dt > 120) verdict = `differs in position (${dt}px)`;
    else verdict = "match";
  }
  const fmt = (o) =>
    o.present
      ? `${String(o.top).padStart(5)}/${String(o.height).padStart(4)}`
      : "   —   ";
  console.log(`${label(name)} ${label(fmt(x))} ${label(fmt(y))}  ${verdict}`);
}

console.log("-".repeat(78));
console.log(
  `nav links          ${a.__navLinks.length} vs ${b.__navLinks.length}   ` +
    (a.__navLinks.join("|") === b.__navLinks.join("|")
      ? "SAME SET"
      : `DIFFERENT: ${b.__navLinks.join("|")}`),
);
console.log(
  `nav targets resolve  default=${a.__navTargetsResolve}  locale=${b.__navTargetsResolve}`,
);
console.log(`page height        ${a.__docHeight} vs ${b.__docHeight}`);
console.log(`h1 text            "${a.__h1Text}" vs "${b.__h1Text}"`);

const failures = [];
for (const [name] of PROBES) {
  if (a[name].present !== b[name].present) failures.push(name);
}
if (a.__navLinks.join("|") !== b.__navLinks.join("|"))
  failures.push("nav links");
if (!a.__navTargetsResolve || !b.__navTargetsResolve)
  failures.push("nav targets");
if (a.__h1Text !== b.__h1Text) failures.push("h1 text");

console.log("");
if (failures.length === 0) {
  console.log("PARITY: OK — the two pages carry the same structure.");
} else {
  console.log(`PARITY: FAIL — differs on: ${failures.join(", ")}`);
}
console.log("");

await browser.close();
process.exit(failures.length === 0 ? 0 : 1);
