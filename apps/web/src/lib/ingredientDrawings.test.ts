import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  "../assets/ingredients",
);
const files = existsSync(DIR)
  ? readdirSync(DIR).filter((name) => name !== "README.md")
  : [];

/** Width and height of a lossy WebP (the `VP8 ` chunk). */
function webpSize(bytes: Buffer): [number, number] {
  assert.equal(bytes.toString("latin1", 8, 16), "WEBPVP8 ", "a lossy WebP");
  return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
}

test("every ingredient drawing is a complete set", () => {
  const slugs = new Set(
    files.map((name) => name.replace(/(-680\.webp|-1152\.webp|\.json)$/, "")),
  );
  for (const slug of slugs) {
    assert.match(slug, /^[a-z0-9]+(-[a-z0-9]+)*$/, slug);
    const note = JSON.parse(readFileSync(join(DIR, `${slug}.json`), "utf8"));
    assert.ok(note.model, `${slug}: the credit needs the model`);
    assert.ok(
      note.alt.length >= 30 && note.alt.length <= 300,
      `${slug}: the alt text has ${note.alt.length} characters`,
    );
    for (const [width, height, limit] of [
      [680, 510, 200_000],
      [1152, 864, 450_000],
    ] as const) {
      const bytes = readFileSync(join(DIR, `${slug}-${width}.webp`));
      assert.deepEqual(webpSize(bytes), [width, height], `${slug}-${width}`);
      assert.ok(bytes.length <= limit, `${slug}-${width} is too heavy`);
    }
  }
});
