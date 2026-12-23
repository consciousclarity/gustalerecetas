import assert from "node:assert/strict";
import { test } from "node:test";
import { srcSetFromVariants } from "./imageSrcSet.ts";

test("variants become an ascending srcset", () => {
  assert.equal(
    srcSetFromVariants({
      "1536": "/media/d/cover-1536w.webp",
      "800": "/media/d/cover-800w.webp",
    }),
    "/media/d/cover-800w.webp 800w, /media/d/cover-1536w.webp 1536w",
  );
});

test("no usable variant gives no srcset", () => {
  assert.equal(srcSetFromVariants(undefined), undefined);
  assert.equal(srcSetFromVariants({}), undefined);
  assert.equal(srcSetFromVariants({ big: "/x.webp", "800": "" }), undefined);
});
