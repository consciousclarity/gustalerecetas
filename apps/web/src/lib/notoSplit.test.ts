import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  CJK_SUBSET_MAX_GZIP_BYTES,
  CJK_SUBSET_PLACEHOLDER,
  CJK_SUBSET_STYLE_ID,
  extractCjkCodePoints,
  injectCjkSubsetIntoHtml,
  parseFontFaceRules,
} from "../../scripts/subset-cjk-fonts.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = join(HERE, "..", "..");

const CJK_FAMILIES = [
  "Noto Sans SC",
  "Noto Sans TC",
  "Noto Sans JP",
  "Noto Sans KR",
];

describe("Noto CJK stylesheet split and per-page subsetting", () => {
  const cjkCss = readFileSync(
    join(WEB_ROOT, "public", "fonts", "noto-cjk.css"),
    "utf8",
  );
  const rules = parseFontFaceRules(cjkCss);

  it("keeps apps/web/src/styles/noto.css compact and free of CJK @font-face rules", () => {
    const core = readFileSync(
      join(WEB_ROOT, "src", "styles", "noto.css"),
      "utf8",
    );
    assert.ok(
      Buffer.byteLength(core, "utf8") < 64 * 1024,
      `noto.css should stay under 64 KB (got ${Buffer.byteLength(core, "utf8")} B)`,
    );
    for (const fam of CJK_FAMILIES) {
      assert.ok(
        !core.includes(`'${fam}'`) && !core.includes(`"${fam}"`),
        `noto.css must not bundle ${fam} (belongs in public/fonts/noto-cjk.css)`,
      );
    }
    for (const coreFam of [
      "Noto Sans",
      "Noto Serif",
      "Noto Naskh Arabic",
      "Noto Sans Devanagari",
      "Noto Sans Thai",
    ]) {
      assert.ok(
        core.includes(`'${coreFam}'`) || core.includes(`"${coreFam}"`),
        `noto.css should retain ${coreFam}`,
      );
    }
  });

  it("places all four CJK families in public/fonts/noto-cjk.css", () => {
    for (const fam of CJK_FAMILIES) {
      assert.ok(
        cjkCss.includes(`'${fam}'`),
        `public/fonts/noto-cjk.css must declare ${fam}`,
      );
    }
    assert.ok(
      rules.length > 1000,
      `expected >1000 parsed CJK @font-face rules, got ${rules.length}`,
    );
  });

  it("uses build-time subset placeholder and on-demand JS loader in Layout.astro", () => {
    const layout = readFileSync(
      join(WEB_ROOT, "src", "layouts", "Layout.astro"),
      "utf8",
    );
    assert.ok(
      layout.includes(CJK_SUBSET_PLACEHOLDER),
      "Layout.astro must emit the build-time CJK subset placeholder",
    );
    assert.ok(
      layout.includes("MutationObserver"),
      "Layout.astro must include an on-demand MutationObserver loader for dynamic CJK text",
    );
    assert.ok(
      !layout.includes('media="print"'),
      "Layout.astro must not unconditionally preload /fonts/noto-cjk.css",
    );
  });

  it("omits CJK @font-face rules completely on pages without CJK characters", () => {
    const html = `<!doctype html><html lang="en"><head>${CJK_SUBSET_PLACEHOLDER}</head><body><h1>Pad Thai</h1><p>ผัดไทย · Moussaka · مسقعة</p></body></html>`;
    assert.equal(extractCjkCodePoints(html).size, 0);
    const out = injectCjkSubsetIntoHtml(html, rules);
    assert.equal(out.cjkCharCount, 0);
    assert.equal(out.ruleCount, 0);
    assert.equal(out.subsetBytes, 0);
    assert.ok(!out.html.includes(CJK_SUBSET_STYLE_ID));
    assert.ok(!out.html.includes(CJK_SUBSET_PLACEHOLDER));
  });

  it("injects a compact narrowed @font-face subset (< 15 KB gzip) for pages with CJK characters", () => {
    const html = `<!doctype html><html lang="en"><head>${CJK_SUBSET_PLACEHOLDER}</head><body><h1>Chongqing Hot Pot</h1><p>重庆火锅 · ラーメン · 비빔밥</p></body></html>`;
    const out = injectCjkSubsetIntoHtml(html, rules);
    assert.equal(out.cjkCharCount, 11);
    assert.ok(out.ruleCount > 0);
    assert.ok(
      out.subsetGzipBytes <= CJK_SUBSET_MAX_GZIP_BYTES,
      `subset gzip ${out.subsetGzipBytes} B exceeded ${CJK_SUBSET_MAX_GZIP_BYTES} B`,
    );
    assert.ok(out.html.includes(`<style id="${CJK_SUBSET_STYLE_ID}">`));
    assert.ok(out.html.includes("Noto Sans SC"));
    assert.ok(out.html.includes("Noto Sans JP"));
    assert.ok(out.html.includes("Noto Sans KR"));
    // Idempotent when run twice
    const out2 = injectCjkSubsetIntoHtml(out.html, rules);
    assert.equal(out2.html, out.html);
  });
});
