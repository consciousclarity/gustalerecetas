import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = join(HERE, "..", "..");

const CJK_FAMILIES = [
  "Noto Sans SC",
  "Noto Sans TC",
  "Noto Sans JP",
  "Noto Sans KR",
];

describe("Noto CJK stylesheet split (Track 4 CSS performance)", () => {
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
    const cjk = readFileSync(
      join(WEB_ROOT, "public", "fonts", "noto-cjk.css"),
      "utf8",
    );
    for (const fam of CJK_FAMILIES) {
      assert.ok(
        cjk.includes(`'${fam}'`),
        `public/fonts/noto-cjk.css must declare ${fam}`,
      );
    }
  });

  it("links /fonts/noto-cjk.css from Layout.astro", () => {
    const layout = readFileSync(
      join(WEB_ROOT, "src", "layouts", "Layout.astro"),
      "utf8",
    );
    assert.ok(
      layout.includes('href="/fonts/noto-cjk.css"'),
      "Layout.astro must link /fonts/noto-cjk.css",
    );
  });
});
