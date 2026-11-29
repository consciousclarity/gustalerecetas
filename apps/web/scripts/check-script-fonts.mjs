// Measure whether each script renders in the --script stack, and with which face.
//
// A tofu box is a fixed-width .notdef glyph. The test compares the
// width of the sample text against the width of a codepoint that NO
// font can render: if the two widths are the same, the sample is
// being drawn as tofu.
import { chromium } from "playwright";

const SAMPLES = {
  Greek: "Μουσακάς",
  Arabic: "مسقعة",
  Devanagari: "मुसाका",
  Thai: "ผัดไทย",
  Hangul: "비빔밥",
  CJK: "木莎卡",
  Latin: "Moussaka",
};

(async () => {
  const browser = await chromium.launch({
    executablePath:
      "/home/alex/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome",
  });
  const page = await (
    await browser.newContext({ viewport: { width: 900, height: 400 } })
  ).newPage();
  await page.goto("http://127.0.0.1:4599/dishes/bulgur/", {
    waitUntil: "networkidle",
  });

  const stacks = {
    script: "var(--script)",
    body: "var(--body)",
    display: "var(--display)",
  };

  const out = await page.evaluate(
    ({ samples, stacks }) => {
      const measure = (text, family) => {
        const el = document.createElement("span");
        el.textContent = text;
        el.style.cssText =
          "position:absolute;visibility:hidden;white-space:pre;" +
          `font-family:${family};font-size:40px`;
        document.body.appendChild(el);
        const w = el.getBoundingClientRect().width;
        el.remove();
        return w;
      };
      // A codepoint no installed font covers: PUA / unassigned.
      const TOFU = "￿"; // U+FFFF, never assigned
      const res = {};
      for (const [stackName, family] of Object.entries(stacks)) {
        const tofuWidth = measure(TOFU, family);
        res[stackName] = {
          tofuWidth: Math.round(tofuWidth * 10) / 10,
          texts: {},
        };
        for (const [script, text] of Object.entries(samples)) {
          const w = measure(text, family);
          res[stackName].texts[script] = {
            width: Math.round(w * 10) / 10,
            isTofu: Math.abs(w - tofuWidth) < 0.5,
          };
        }
      }
      return res;
    },
    { samples: SAMPLES, stacks },
  );

  console.log(JSON.stringify(out, null, 1));
  await browser.close();
})();
