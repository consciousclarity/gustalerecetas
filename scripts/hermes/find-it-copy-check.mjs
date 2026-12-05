import { chromium } from "playwright";

/**
 * THE FIND-IT COPY BUTTON.
 *
 * The rule: when the dish carries a name in its own language, the copy
 * button copies THAT -- "重庆火锅" -- and not the English name.
 *
 * The button's own label states what it will copy, so the label IS
 * the assertion: if it says `Copy "重庆火锅"`, the button copies
 * 重庆火锅.
 */

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4321";

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
});

const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
await page.goto(`${BASE}/dishes/chongqing-hot-pot/`, {
  waitUntil: "domcontentloaded",
});
await page.waitForTimeout(3000);

const label = await page.evaluate(() => {
  const button = document.querySelector(".field-guide-find__copy");
  return button?.textContent?.trim() ?? null;
});

console.log(`the copy button says: ${JSON.stringify(label)}`);

if (label && label.includes("重庆火锅")) {
  console.log("PASS  the copy button defaults to the own-language name");
} else {
  console.log(
    "FAIL  the copy button does not default to the own-language name",
  );
  process.exitCode = 1;
}

await browser.close();
