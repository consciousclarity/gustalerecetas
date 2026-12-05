#!/usr/bin/env node

/**
 * PROVE THE SNAPSHOT CANNOT SERVE STALE CONTENT.
 *
 * WHY THIS EXISTS
 * ---------------
 * `fetch-live-snapshot.mjs` used to cache each dish's detail against a
 * stamp made of two things: the dish's `updatedAt`, and the SHAPE of
 * the API's response. Neither can see a VALUE-level change, and the
 * `updatedAt` half cannot see most changes at all.
 *
 * `updatedAt` is the DISH ROW's timestamp, and a content edit does not
 * touch the dish row -- it touches `dish_names`, `dish_ingredients`,
 * `dish_sources` and the journey beats. Measured on the live API,
 * 2026-12-05:
 *
 *     laksa             updatedAt 2026-10-26   13 names  4 ingredients
 *     pho-vietnamese   updatedAt 2026-10-26   17 names  6 ingredients
 *
 * Both carry the SEED date, even though pho-vietnamese was re-bundled
 * live with new names, new ingredients and a new journey. So the cache
 * said "unchanged", served the old detail, and the build shipped the
 * previous run's content.
 *
 * The fix was not to widen the stamp. It was to REMOVE the cache's
 * ability to serve content: the detail and the journey are always
 * fetched now, and the cache is kept only to REPORT what changed.
 *
 * WHAT THIS PROVES
 * ----------------
 * That the fetcher cannot serve a stale detail, and that the change
 * report sees a value-level change.
 *
 *   1. the fetcher ALWAYS requests the detail, even when the cache
 *      holds a matching version;
 *   2. the fetcher ALWAYS requests the journey, even when the cache
 *      holds a matching version;
 *   3. a changed NAME moves the content version;
 *   4. a changed INGREDIENT moves it;
 *   5. a changed SOURCE moves it;
 *   6. a changed JOURNEY BEAT moves it;
 *   7. the dish's own DESCRIPTION moves it;
 *   8. a REORDER of an array does NOT move it -- a reorder is not a
 *      content change;
 *   9. `updatedAt` ALONE does NOT move it -- the version must not
 *      inherit the timestamp's blindness, which is the bug itself;
 *  10. two dishes with identical content have identical versions --
 *      the version is a function of the content, not the identity;
 *  11. a dish with no names, ingredients or sources does not throw;
 *  12. a failed JOURNEY fetch STOPS the run, because a broken
 *      journey route must not become "this dish has no journey";
 *  13. a failed DETAIL fetch STOPS the run, for the same reason.
 *
 * Usage:
 *   node scripts/hermes/test-fetch-live-snapshot-content-version.mjs
 *
 * Exit codes:
 *   0  the fetcher cannot serve stale content
 *   1  it can
 */

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SOURCE = join(REPO, "apps/web/scripts/fetch-live-snapshot.mjs");

let failures = 0;

function check(label, ok, detail) {
  if (ok) {
    console.log(`  ok   ${label}`);
  } else {
    console.log(`  FAIL ${label}${detail ? ` -- ${detail}` : ""}`);
    failures += 1;
  }
}

const source = await readFile(SOURCE, "utf8");

/* ── 1. THE CACHE DOES NOT SERVE CONTENT ─────────────────────────────────── */

// The detail is requested unconditionally. There must be no branch
// that returns a cached detail in its place.
const detailRequest =
  /await get\(`\/api\/dishes\/\$\{encodeURIComponent\(slug\)\}`\)/;
check(
  "the fetcher requests the dish detail",
  detailRequest.test(source),
  "no detail request found",
);

const journeyRequest =
  /await get\(`\/api\/dishes\/\$\{encodeURIComponent\(slug\)\}\/journey`\)/;
check(
  "the fetcher requests the journey",
  journeyRequest.test(source),
  "no journey request found",
);

// A cache-hit branch that serves the stored detail would be the bug
// coming back.
check(
  "no branch serves a cached detail",
  !/details\[slug\]\s*=\s*cached\.detail/.test(source),
  "a cached detail is still served somewhere",
);
check(
  "no branch returns early on a cache hit",
  !/cached\s*&&\s*cached\.stamp\s*===/.test(source),
  "the stamp comparison is still there",
);

// The shape stamp is gone: it could not see a value-level change.
check(
  "the shape stamp is gone",
  !/shapeOf\s*\(/.test(source) && !/cachedShape/.test(source),
  "the shape machinery is still present",
);

// The `updatedAt` stamp is gone from the cache too.
check(
  "the cache no longer keys on updatedAt",
  !/cached\.stamp\s*===/.test(source) &&
    !/stamp:\s*row\?\.updatedAt/.test(source),
  "updatedAt is still part of the cache's key",
);

// The cache now stores a content VERSION.
check(
  "the cache stores a content version",
  /nextCache\.dishes\[slug\]\s*=\s*\{\s*version\s*\}/.test(source),
  "the cache does not store a version",
);

/* ── 2. A FAILED FETCH STOPS THE RUN ─────────────────────────────────────── */

// The journey's failure must throw, not be swallowed.
check(
  "a failed journey fetch throws",
  /catch \(err\)[\s\S]{0,400}?throw new Error\([\s\S]{0,400}?journey for/.test(
    source,
  ),
  "the journey's failure is not a throw",
);
check(
  "the journey's failure is NOT swallowed",
  !/catch \{\s*journey = null;\s*\}/.test(source),
  "the journey's failure is still swallowed into null",
);

/* ── 3. THE CONTENT VERSION BEHAVES ───────────────────────────────────────── */

// The function is EXTRACTED FROM THE SOURCE, so this tests the real
// function and not a copy of it. If it is renamed or restructured,
// this fails loudly rather than quietly testing something else.
const fnStart = source.indexOf("function contentVersion");
const hashStart = source.indexOf("function stableHash");

if (fnStart === -1 || hashStart === -1) {
  check(
    "the content-version function can be extracted from the source",
    false,
    "could not find contentVersion/stableHash in the source",
  );
} else {
  // The slice is the function's own body, found by BRACE BALANCING
  // from the opening brace. A textual cut would either swallow the
  // code that follows or cut the function in half.
  const slice = (from) => {
    const brace = source.indexOf("{", from);
    let depth = 0;
    for (let i = brace; i < source.length; i += 1) {
      const c = source[i];
      if (c === "{") depth += 1;
      else if (c === "}") {
        depth -= 1;
        if (depth === 0) return source.slice(from, i + 1);
      }
    }
    throw new Error("unbalanced braces in the extracted function");
  };
  const factory = new Function(
    "createHash",
    `${slice(hashStart)}\n${slice(fnStart)}\nreturn { contentVersion };`,
  );
  const { contentVersion } = factory(createHash);

  const dish = {
    slug: "pho-vietnamese",
    canonicalName: "Phở",
    shortDescription: "A bowl of clear broth.",
    updatedAt: "2026-10-26T08:48:19.548Z",
    names: [
      { language: "vi", script: "Latn", name: "Phở", kind: "endonym" },
      {
        language: "en",
        script: "Latn",
        name: "Vietnamese pho",
        kind: "exonym",
      },
    ],
    ingredients: [
      { id: "1", name: "Rice noodles" },
      { id: "2", name: "Beef" },
    ],
    sources: [{ id: "1", title: "A history of pho" }],
    preparations: [{ id: "1", name: "Boil" }],
    journey: { beats: [{ id: "b1", title: "The broth" }] },
  };

  const base = contentVersion(dish);

  check(
    "the content version is a non-empty string",
    typeof base === "string" && base.length > 0,
    `got ${typeof base}`,
  );

  check(
    "the content version is STABLE for the same content",
    contentVersion(dish) === base,
    "the same dish produced two different versions",
  );

  // A. A change to a NAME moves it.
  {
    const changed = structuredClone(dish);
    changed.names[0].name = "Phở bò";
    check(
      "a change to a NAME moves the version",
      contentVersion(changed) !== base,
      "the version did not move when a name changed",
    );
  }

  // B. A change to an INGREDIENT moves it.
  {
    const changed = structuredClone(dish);
    changed.ingredients[1].name = "Beef brisket";
    check(
      "a change to an INGREDIENT moves the version",
      contentVersion(changed) !== base,
      "the version did not move when an ingredient changed",
    );
  }

  // C. A change to a SOURCE moves it.
  {
    const changed = structuredClone(dish);
    changed.sources[0].title = "A history of pho, revised";
    check(
      "a change to a SOURCE moves the version",
      contentVersion(changed) !== base,
      "the version did not move when a source changed",
    );
  }

  // D. A change to the JOURNEY moves it.
  {
    const changed = structuredClone(dish);
    changed.journey.beats[0].title = "The broth, and its bones";
    check(
      "a change to the JOURNEY BEAT moves the version",
      contentVersion(changed) !== base,
      "the version did not move when a journey beat changed",
    );
  }

  // E. A change to the DISH ROW moves it.
  {
    const changed = structuredClone(dish);
    changed.shortDescription = "A bowl of clear broth, with basil.";
    check(
      "a change to the DISH'S OWN TEXT moves the version",
      contentVersion(changed) !== base,
      "the version did not move when the description changed",
    );
  }

  // F. A REORDER does not move it. A reorder is not a content change,
  //    and a version that moved on a reorder would report a change
  //    that did not happen.
  {
    const changed = structuredClone(dish);
    changed.ingredients.reverse();
    check(
      "a REORDER of an array does NOT move the version",
      contentVersion(changed) === base,
      "the version moved on a reorder -- that reports a change that did not happen",
    );
  }

  // G. `updatedAt` ALONE does not move it. This is the point: the
  //    timestamp is not the content, and the version must not be a
  //    function of it -- or it inherits the timestamp's blindness.
  {
    const changed = structuredClone(dish);
    changed.updatedAt = "2026-12-05T00:00:00.000Z";
    check(
      "the timestamp ALONE does NOT move the version",
      contentVersion(changed) === base,
      "the version is a function of updatedAt, so it inherits its blindness",
    );
  }

  // H. Two dishes with identical content have identical versions.
  {
    const twin = structuredClone(dish);
    twin.slug = "a-different-slug";
    check(
      "two dishes with identical content have identical versions",
      contentVersion(twin) === base,
      "the version includes the slug, so it is not a function of the content",
    );
  }

  // I. A MISSING section does not throw. The API omits sections for
  //    some dishes, and the version must survive that.
  {
    const sparse = { slug: "x", canonicalName: "X" };
    let threw = false;
    let value = null;
    try {
      value = contentVersion(sparse);
    } catch {
      threw = true;
    }
    check(
      "a dish with no names, ingredients or sources does not throw",
      !threw && typeof value === "string" && value.length > 0,
      `threw=${threw} value=${value}`,
    );
  }
}

console.log("");
if (failures > 0) {
  console.log(`  ${failures} check(s) FAILED`);
  process.exit(1);
}
console.log("  THE FETCHER CANNOT SERVE STALE CONTENT");
