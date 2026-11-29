#!/usr/bin/env node
/**
 * THE REDIRECT RULES — generated from one map.
 *
 * WHY THIS IS A SCRIPT AND NOT A HAND-WRITTEN BLOCK
 * -------------------------------------------------
 * The blueprint asks for old-to-new redirects for `/map`, `/regions`,
 * `/lineages` and `/family/*`, and the map that says where each one
 * goes lives in `apps/web/src/lib/redirects.ts` — because the site
 * needs to know it too, not just nginx.
 *
 * A hand-written nginx block would be a SECOND copy of that map, and
 * the two would drift. This script reads the map and writes the
 * nginx block, so there is one answer.
 *
 * THE 404 RULE
 * -------------
 * A 301 to a 404 is worse than no redirect: it tells a search engine
 * the page is gone and gives the reader a dead end. So only the rules
 * whose TARGET exists are emitted, and the script says which ones it
 * held back and why.
 *
 * Usage:
 *   node apps/web/scripts/generate-redirect-rules.mjs          # print the block
 *   node apps/web/scripts/generate-redirect-rules.mjs --write   # write it into nginx.conf
 *   node apps/web/scripts/generate-redirect-rules.mjs --check   # verify nginx.conf
 *
 * TWO MAPS, TWO BLOCKS
 * --------------------
 * This script compiles TWO maps into nginx.conf:
 *
 *   1. apps/web/src/lib/redirects.ts       -- the PATH redirects
 *      (/lineages -> /history, /place -> /places, ...). A PREFIX
 *      redirect: the old prefix moves, and whatever follows it is
 *      carried across.
 *
 *   2. apps/web/src/lib/dish-redirects.ts  -- the DISH redirects
 *      (a retired dish slug -> the slug that replaced it). An EXACT
 *      match: one specific slug moves to one specific slug, and the
 *      locale prefix is carried across.
 *
 * They are separate files because they are different kinds of rule.
 * The path map is prefix-shaped and its parser reads rule objects; the
 * dish map is a flat slug->slug record. Mixing them would make one
 * parser serve two shapes, and the prefix semantics would leak into
 * the exact matches -- which is how a rule starts redirecting a page
 * it was never meant to touch.
 *
 * They are separate BLOCKS in nginx.conf because they are separate
 * concerns, and a reader who wants to know "what redirects to what"
 * should be able to find one answer in one place.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..", "..", "..");
const MAP_PATH = join(REPO, "apps", "web", "src", "lib", "redirects.ts");
const DISH_MAP_PATH = join(
  REPO,
  "apps",
  "web",
  "src",
  "lib",
  "dish-redirects.ts",
);
// The site's own locale list. The redirect rules match the locale
// prefixes the site actually serves, so they are built from THIS
// list, not from a guess about what a locale code looks like.
const LOCALES_PATH = join(REPO, "apps", "web", "src", "lib", "locales.ts");

/**
 * A dish slug is lowercase, digits and dashes. Nothing else.
 *
 * This is enforced so that a slug can never change the MEANING of the
 * generated nginx rule. If a slug could contain a regex metacharacter
 * (`.`, `*`, `+`, `(`), then `evil.` would match `evilX` too -- and a
 * redirect that fires on the wrong page is worse than no redirect.
 */
const SLUG_RE = /^[a-z0-9-]+$/;

/**
 * The dish map, read from the TypeScript source.
 *
 * Parsed rather than imported, for the same reason the path map is:
 * this is TypeScript and this script runs under plain node.
 *
 * The parse looks for the `DISH_REDIRECTS` record literal and its
 * `"from": "to"` pairs.
 */
export function readDishRedirects(mapPath = DISH_MAP_PATH) {
  const src = readFileSync(mapPath, "utf8");

  // COMMENTS ARE STRIPPED FIRST -- AND PROPERLY.
  //
  // The map is a TypeScript file, and a commented-out pair is still a
  // pair to a naive regex. That is not a cosmetic problem: a map that
  // keeps an old entry alive as a comment would generate a redirect
  // for a slug the owner explicitly retired, and the comment would
  // read as "this one is fine".
  //
  // Three comment forms have to go, and all three are real:
  //
  //   - a WHOLE-LINE comment, `// ...` on its own line
  //   - a TRAILING comment, `..., // ...` after an entry -- this one
  //     used to leak a LIVE redirect, because only whole-line comments
  //     were stripped
  //   - a BLOCK comment, `/* ... */` -- these used to be left in the
  //     source entirely, so every pair inside one became a live
  //     redirect
  //
  // The stripping has to happen BEFORE the braces are counted, not
  // after. A `}` inside a comment closes the record early, and the
  // map then parses as an empty object -- which is the worst possible
  // failure: no error, no rules, and every old URL 404ing.
  //
  // Stripping is string-aware, so a `//` or a `/*` inside a string
  // literal is not mistaken for a comment.
  const code = stripComments(src);

  // THE DECLARATION IS FOUND BY MATCHING, NOT BY SUBSTRING, AND IT
  // IS MATCHED IN THE STRIPPED SOURCE.
  //
  // The count used to be taken from the RAW source while the position
  // came from `code.indexOf("export const DISH_REDIRECTS")` -- and
  // that substring also matches `DISH_REDIRECTS_LEGACY` and
  // `DISH_REDIRECTS_V2`. The count saw one declaration (the real
  // one) and passed; the position found the LEGACY record, which came
  // first in the file. The parser then read the WRONG MAP, with no
  // error, and the real redirects were never compiled.
  //
  // The identifier must be the WHOLE WORD -- `DISH_REDIRECTS` and not
  // `DISH_REDIRECTS_...` -- and the match must be taken from the
  // STRIPPED source, because the stripper may have removed text
  // before the declaration (a doc comment above the export, say) and a
  // raw offset would then no longer point at it.
  const declRe = /export\s+const\s+DISH_REDIRECTS\s*(?::\s*[^=]+?)?=\s*(?=\{)/g;
  const decls = [...code.matchAll(declRe)];
  if (decls.length === 0) {
    throw new Error(
      "apps/web/src/lib/dish-redirects.ts does not export DISH_REDIRECTS -- the parser needs updating",
    );
  }
  if (decls.length > 1) {
    throw new Error(
      `DISH_REDIRECTS is declared ${decls.length} times. The map must be a single, static record.`,
    );
  }
  const declInCode = decls[0].index;

  // The record literal's braces, counted over the STRIPPED source, so
  // a brace inside a comment cannot end the record early.
  const openInCode = code.indexOf("{", declInCode);
  if (openInCode === -1) {
    throw new Error("DISH_REDIRECTS has no record literal to read.");
  }

  // Find the matching close brace, so the parse cannot run past the
  // record into the rest of the file.
  let depth = 0;
  let close = -1;
  for (let i = openInCode; i < code.length; i++) {
    if (code[i] === "{") depth++;
    else if (code[i] === "}") {
      depth--;
      if (depth === 0) {
        close = i;
        break;
      }
    }
  }
  if (close === -1) {
    throw new Error("DISH_REDIRECTS has an unterminated record literal.");
  }

  const body = code.slice(openInCode, close + 1);

  const pairs = [];

  // Every entry must be exactly `"from": "to",` -- double-quoted, a
  // plain slug on each side, nothing else. Each entry is matched
  // WHOLE-LINE, so an unquoted key, a single-quoted value, a spread,
  // a computed key, a template literal or a trailing comma-less
  // construct does not match.
  const entryRe =
    /^[ \t]*"([a-z0-9-]+)"[ \t]*:[ \t]*"([a-z0-9-]+)"[ \t]*,?[ \t]*$/gm;
  const entryLines = new Set();
  let m;
  while ((m = entryRe.exec(body)) !== null) {
    pairs.push({ from: m[1], to: m[2] });
    entryLines.add(body.slice(0, m.index).split("\n").length - 1);
  }

  // THE MAP MUST BE READ COMPLETELY.
  //
  // A parser that skips what it does not understand is a parser that
  // silently ships fewer redirects than the map says -- which is the
  // exact failure this mechanism exists to prevent, and it is
  // invisible in the output. So: every line of the record that is not
  // an entry, a comma, or blank is an ERROR.
  //
  // The check is on the LINES, not on the pairs, so a malformed entry
  // cannot hide by being absent from the pair list.
  //
  // An EMPTY map is legitimate -- the map ships empty, so that a merge
  // can never happen before the redirect exists -- and an empty map is
  // written on ONE line, `= {};`. So the braces have to be allowed on
  // their own line, and the empty record has to be recognised as the
  // whole of the map.
  const lines = body.split("\n");
  const offenders = [];
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed === "") return;
    if (trimmed === "{") return;
    if (trimmed === "}") return;
    if (trimmed === ",") return;
    // The empty record, written on one line: `{}` or `{ }`.
    if (/^\{\s*\}$/.test(trimmed)) return;
    if (entryLines.has(idx)) return;
    offenders.push(`${idx + 1}: ${trimmed}`);
  });

  if (offenders.length > 0) {
    throw new Error(
      "DISH_REDIRECTS has entries this parser cannot read:\n" +
        offenders.map((o) => `  ${o}`).join("\n") +
        '\nEvery entry must be exactly `"from-slug": "to-slug",` -- double-quoted, ' +
        "lowercase slugs only. A spread, a computed key, a single-quoted value or a " +
        "template literal is rejected rather than skipped, because a skipped " +
        "entry is a redirect that silently does not exist.",
    );
  }

  // NOTHING ELSE MAY TOUCH THE MAP.
  //
  // The record literal is where the redirects live, so anything
  // outside it that also writes to the map is a redirect the parser
  // cannot see. Three shapes do this, and all three were found:
  //
  //   DISH_REDIRECTS["old"] = "new";
  //   Object.assign(DISH_REDIRECTS, { "old": "new" });
  //   export const MORE = { ...DISH_REDIRECTS };
  //
  // Each of them produced a map with the right shape and the WRONG
  // contents -- the parser read the record, found the record
  // well-formed, and returned it. The extra redirects were simply
  // not there, with no error and no warning.
  //
  // So the rest of the file is checked: every mention of the map's
  // name outside the record literal is an ERROR. The map is a plain
  // record literal and nothing else -- that is what makes it
  // reviewable in a diff, and it is what makes it readable.
  // The slice starts AFTER the declaration, so the declaration's own
  // name is not counted -- it is the one legal mention.
  const outside =
    code.slice(declInCode + decls[0][0].length, close + 1) +
    code.slice(close + 1);
  // ANY OTHER MAP NAMED LIKE THIS ONE IS ALSO AN ERROR.
  //
  // `DISH_REDIRECTS_LEGACY` sitting in the file is a second redirect
  // map that nothing compiles and no reviewer is looking at. It is
  // not a redirect that is silently lost -- the parser now reads the
  // right one -- but it is a map that LOOKS like it is doing
  // something, and a reader cannot tell which map is live.
  //
  // So the file may hold exactly one map, and its name is
  // DISH_REDIRECTS.
  const siblingDecls = [
    ...code.matchAll(/export\s+const\s+(DISH_REDIRECTS\w*)\b/g),
  ].filter((m) => m[1] !== "DISH_REDIRECTS");
  if (siblingDecls.length > 0) {
    throw new Error(
      `The file declares ${siblingDecls.map((m) => m[1]).join(", ")}. ` +
        "There must be exactly ONE redirect map, named DISH_REDIRECTS -- a second " +
        "map is not compiled, so every redirect in it would silently not exist.",
    );
  }

  const mentions = [...outside.matchAll(/\bDISH_REDIRECTS\b/g)];
  if (mentions.length > 0) {
    throw new Error(
      "DISH_REDIRECTS is written to outside its record literal. The map must be " +
        "a plain record literal and nothing else, because anything written to it " +
        "elsewhere is a redirect this parser cannot see -- and a redirect that " +
        "cannot be seen is a redirect that silently does not exist.\n" +
        "Found " +
        mentions.length +
        " mention(s) of DISH_REDIRECTS outside the record.",
    );
  }

  return pairs;
}

/**
 * Strip every comment form from a source string, string-aware.
 *
 * A `//` or `/*` inside a string literal is not a comment, and a
 * string inside a comment is not a string. The scanner tracks both.
 */
function stripComments(src) {
  let out = "";
  let i = 0;
  // `mode` is the last significant thing seen, so we can tell a `//`
  // that follows a string from a `//` that is a division or a regex.
  let mode = "code";

  while (i < src.length) {
    const c = src[i];
    const c2 = src.slice(i, i + 2);

    if (mode === "code") {
      if (c === '"' || c === "'" || c === "`") {
        mode = c;
        out += c;
        i++;
        continue;
      }
      if (c2 === "//") {
        // A line comment: drop to the end of the line, keep the newline
        // so the line numbers in the error messages stay true.
        while (i < src.length && src[i] !== "\n") i++;
        continue;
      }
      if (c2 === "/*") {
        // A block comment: drop it entirely, but keep the newlines so
        // the line numbers stay true.
        i += 2;
        while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) {
          if (src[i] === "\n") out += "\n";
          i++;
        }
        i += 2; // skip the closing `*/`
        continue;
      }
      out += c;
      i++;
      continue;
    }

    // Inside a string literal.
    if (c === "\\") {
      out += src.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (c === mode) {
      mode = "code";
      out += c;
      i++;
      continue;
    }
    out += c;
    i++;
  }

  return out;
}

/**
 * THE FIVE RULES, checked at generate time.
 *
 * A bad map FAILS THE BUILD rather than shipping. Every one of these
 * is a redirect that would either lose a reader or break a page:
 *
 *   1. one hop only -- a slug may not redirect to a redirected slug
 *   2. no self-redirect
 *   3. the slug shape is `[a-z0-9-]+`
 *   4. no duplicate source
 *   5. the target must not also be a source (that is rule 1)
 *
 * The "the target must be a live page" and "the source must not still
 * be a live page" checks need the built site, so they live in
 * apps/web/scripts/check-dish-redirects-dist.mjs, which runs after the
 * build.
 */
export function validateDishRedirects(pairs) {
  const errors = [];
  const sources = new Set();

  for (const { from, to } of pairs) {
    if (!SLUG_RE.test(from)) {
      errors.push(
        `"${from}" is not a valid slug: a slug is [a-z0-9-]+ only. A slug with a regex metacharacter would change the meaning of the generated rule.`,
      );
    }
    if (!SLUG_RE.test(to)) {
      errors.push(
        `"${from}" points at "${to}", which is not a valid slug: a slug is [a-z0-9-]+ only.`,
      );
    }
    if (from === to) {
      errors.push(
        `"${from}" redirects to itself. That is a redirect loop, and nginx would serve it forever.`,
      );
    }
    if (sources.has(from)) {
      errors.push(
        `"${from}" is redirected twice. One retired slug has one new home.`,
      );
    }
    sources.add(from);
  }

  // RULE 1: ONE HOP ONLY.
  for (const { from, to } of pairs) {
    if (sources.has(to)) {
      errors.push(
        `"${from}" points at "${to}", which is itself redirected. Write the chain as one hop: "${from}" -> the final slug.`,
      );
    }
  }

  return errors;
}

/**
 * The redirect map, read from the TypeScript source.
 *
 * The source is parsed rather than imported, because it is TypeScript
 * and this script runs under plain node. The parse looks for the
 * `from:`/`to:`/`targetExists:` fields of each rule object, which is
 * the only structured data in the file.
 */
/**
 * The site's own locale list, read from apps/web/src/lib/locales.ts.
 *
 * The redirect rules have to match the locale prefixes the site
 * actually serves, and the site's locale list is the authority on
 * that. Reading it means a new locale cannot be silently left out of
 * the redirect rules: adding a locale to locales.ts makes the rules
 * match it, and forgetting to would be visible in the generated
 * config.
 *
 * Parsed rather than imported, for the same reason the maps are: this
 * is TypeScript and this script runs under plain node.
 *
 * The list is read from `SITE_LOCALES`, which is the set the site
 * builds pages in. `CORE_LOCALES` is the same list today, but
 * `SITE_LOCALES` is the one that decides what gets a static page.
 */
export function readSiteLocales(localesPath = LOCALES_PATH) {
  const src = readFileSync(localesPath, "utf8");

  // THE LIST IS PARSED STRICTLY, AND THE STRICTNESS IS THE POINT.
  //
  // It used to be read with `\[(?:[^\]]*)\]` and then
  // `matchAll(/"([a-z]{2,3})"/g)`. Both halves quietly lose information:
  //
  //   - the bracket pattern stops at the FIRST `]`, so a comment
  //     inside the array containing `]` truncates the list;
  //   - the element pattern only matches a two or three letter code,
  //     so `"zh-tw"`, `"pt-br"` or `"fil2"` is SKIPPED -- and a
  //     locale that is skipped here is a locale whose retired slugs
  //     404, because no rule matches its prefix;
  //   - and the validation that came AFTER the filter could never
  //     fire, because the filter had already thrown the bad value
  //     away. It was dead code giving false assurance.
  //
  // The guard and the rules read this same function, so a locale the
  // guard dropped was a locale the guard could not check either -- the
  // two halves failing identically is what made it invisible.
  //
  // So: comments are stripped, the array is read to its matching
  // bracket, and EVERY element must be a quoted plain language code.
  // Anything else is an ERROR, not a skip.
  const code = stripComments(src);

  const declRe = /export\s+const\s+SITE_LOCALES\s*(?::[^=]*)?=\s*\[/g;
  const m = declRe.exec(code);
  if (!m) {
    throw new Error(
      "apps/web/src/lib/locales.ts does not export SITE_LOCALES as an array -- the generator needs updating",
    );
  }

  // Read to the MATCHING bracket, so a `]` inside a nested structure
  // cannot end the list early.
  //
  // THE BRACKET IS THE ONE AFTER THE `=`, NOT THE FIRST `[` AFTER
  // THE NAME. The declaration is typed
  //
  //     export const SITE_LOCALES: CoreLocale[] = [
  //
  // and the type annotation's own `[]` comes first. Searching for the
  // first `[` found THAT, and the list parsed as empty -- which is
  // the same silent-drop failure, in the locale list.
  const eq = code.indexOf("=", m.index);
  const open = code.indexOf("[", eq);
  let depth = 0;
  let close = -1;
  for (let i = open; i < code.length; i++) {
    if (code[i] === "[") depth++;
    else if (code[i] === "]") {
      depth--;
      if (depth === 0) {
        close = i;
        break;
      }
    }
  }
  if (close === -1) {
    throw new Error("SITE_LOCALES has an unterminated array.");
  }

  const elements = code
    .slice(open + 1, close)
    .split(",")
    .map((e) => e.trim())
    .filter((e) => e !== "");

  if (elements.length === 0) {
    throw new Error(
      "apps/web/src/lib/locales.ts has no locales in SITE_LOCALES -- the generator needs updating",
    );
  }

  // EVERY element must be a quoted plain language code. A spread, a
  // computed value, a two-part code or a word in a comment is an
  // error -- because a locale that is not in this list gets no
  // redirect rule, and a locale that gets no redirect rule 404s.
  const locales = [];
  for (const el of elements) {
    const q = /^"([a-z]{2,3})"$/.exec(el);
    if (!q) {
      throw new Error(
        `SITE_LOCALES contains ${el}, which is not a quoted plain language code. ` +
          "Every locale must be a quoted two or three letter code, because every " +
          "locale needs a redirect rule and a locale the parser cannot read gets none.",
      );
    }
    locales.push(q[1]);
  }

  // Every locale must be usable inside an nginx location regex.
  //
  // A locale with a character that is special to a regex would
  // silently change what the rule matches, and a locale with a `{`
  // would break the nginx config outright -- the same failure the
  // `{2}` quantifier caused.
  for (const l of locales) {
    if (!/^[a-z]{2,3}$/.test(l)) {
      throw new Error(
        `the locale "${l}" is not a plain lowercase language code, so it cannot be used in the redirect rules.`,
      );
    }
  }

  return locales;
}

/**
 * The nginx regex alternation for the locale prefix.
 *
 * `en|es|de|...` -- no braces, because nginx's config parser reads a
 * `{` as the start of a block.
 */
export function localeAlternation(locales) {
  return locales.join("|");
}

function readRedirectRules() {
  const src = readFileSync(MAP_PATH, "utf8");

  const rules = [];
  const re =
    /from:\s*"([^"]+)",\s*\n\s*to:\s*"([^"]+)",[\s\S]*?targetBuiltBy:\s*"([^"]+)",[\s\S]*?targetExists:\s*(true|false),/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    rules.push({
      from: m[1],
      to: m[2],
      builtBy: m[3],
      targetExists: m[4] === "true",
    });
  }
  if (rules.length === 0) {
    throw new Error(
      "no redirect rules found in apps/web/src/lib/redirects.ts -- the parser needs updating",
    );
  }
  return rules;
}

/**
 * The nginx block.
 *
 * `permanent` is nginx's 301. The rules are emitted in the map's
 * order, and the map puts the more specific prefixes first.
 */
export function nginxRedirectBlock(rules) {
  const active = rules.filter((r) => r.targetExists);
  const held = rules.filter((r) => !r.targetExists);

  const lines = [
    "    # ─── THE OLD-TO-NEW PATHS ──────────────────────────────────────",
    "    # Generated by apps/web/scripts/generate-redirect-rules.mjs from",
    "    # apps/web/src/lib/redirects.ts. Do not hand-edit: the map is the",
    "    # source of truth, and this script is what writes it out.",
    "    #",
  ];

  if (held.length > 0) {
    lines.push(
      "    # HELD: the target does not exist yet, and a 301 to a 404 is",
      "    # worse than no redirect at all.",
    );
    for (const r of held) {
      lines.push(`    #   ${r.from} -> ${r.to}   (${r.builtBy})`);
    }
    lines.push("");
  }

  if (active.length === 0) {
    lines.push("    # (no redirect is active on this build yet)", "");
    return lines.join("\n");
  }

  for (const r of active) {
    // THE SUFFIX MUST SURVIVE.
    //
    // `/place/greece` is a real URL: the place DETAIL page. Its new
    // home is `/places/greece`, so the redirect has to carry the
    // `greece` across. A plain `return 301 /places$is_args$args;`
    // sends it to `/places` and throws the slug away -- which is how
    // `/place/greece` ended up at the directory index instead of its
    // own page.
    //
    // So the rule captures the part of the URI AFTER the old prefix
    // and appends it to the new prefix. This is the same thing
    // `redirectFor()` does in apps/web/src/lib/redirects.ts, which is
    // what makes the two answers agree.
    //
    // THE PREFIX COLLISION IS THE OTHER HALF OF IT.
    //
    // `location ^~ /place` is a PREFIX match, so it also matched
    // `/places` and `/places/greece` -- the NEW index and its pages --
    // and redirected them to `/places`, forever. A moved page that
    // redirects to itself is worse than a 404: the reader gets a
    // redirect loop and the search engine gets a 301 loop.
    //
    // nginx has no "prefix that stops at a boundary" for a plain
    // `location`, so the old prefix is matched with a REGEX that
    // requires the boundary:
    //
    //     ^/place(/|$)
    //
    // `/place` and `/place/greece` match. `/places` and
    // `/places/greece` do not -- the character after `/place` is `s`,
    // not `/` and not the end. So the new paths fall through to the
    // ordinary `location /` and are SERVED.
    //
    // `permanent` is nginx's 301. `redirect` would be a 302, and a
    // moved page must be a 301.
    lines.push(`    # ${r.from} -> ${r.to}`);
    lines.push(`    # The old prefix, matched with a BOUNDARY: the character`);
    lines.push(`    # after it must be a slash or the end. Without the`);
    lines.push(`    # boundary this rule would also match the NEW path`);
    lines.push(`    # (${r.to}) and redirect it to itself, forever.`);
    lines.push(`    location ~ ^${r.from}(?<suffix>/.*)?$ {`);
    lines.push(`        # The suffix -- if there is one -- is carried across.`);
    lines.push(
      `        rewrite ^${r.from}(?<suffix>/.*)$ ${r.to}$suffix permanent;`,
    );
    lines.push(`        return 301 ${r.to}$is_args$args;`);
    lines.push(`    }`);
    lines.push("");
  }

  return lines.join("\n");
}

/**
 * THE DISH BLOCK — the retired slugs, as exact-match nginx rules.
 *
 * WHY A DISH RULE IS NOT A PATH RULE
 * ---------------------------------
 * A path rule is a PREFIX: `/place` moves, and whatever followed it is
 * carried across. A dish rule is an EXACT match: ONE slug moves to ONE
 * slug. `/dishes/shakshouka` becomes `/dishes/shakshuka`, and
 * `/dishes/shakshouka-with-eggs` is a different page that must not
 * move.
 *
 * So the dish rule matches the whole path, with a boundary at the end
 * so a longer slug is not caught by a shorter rule.
 *
 * THE LOCALE PREFIX
 * -----------------
 * A dish page has two forms: `/dishes/<slug>` (English, at the root)
 * and `/<locale>/dishes/<slug>` (every other locale). Both are live
 * pages. A reader who followed a link to the French page must land on
 * the FRENCH page, not the English one -- so the locale is captured
 * and carried across.
 *
 *     location ~ ^(?<locale>[a-z]{2})?/dishes/shakshouka/?$ {
 *         return 301 /$locale/dishes/shakshuka$is_args$args;
 *     }
 *
 * The `/?$` at the end is the boundary: `/dishes/shakshouka` and
 * `/dishes/shakshouka/` both match, and `/dishes/shakshouka-x` does
 * NOT.
 *
 * THE EMPTY LOCALE
 * -----------------
 * When the locale group does not match, nginx leaves the named group
 * EMPTY, and `/$locale/dishes/...` would become `//dishes/...` -- a
 * double slash, and a URL that is not the same as `/dishes/...`. So
 * the location is written to carry the locale only when it is there.
 * nginx cannot do that conditionally inside one `return`, so the rule
 * uses TWO locations: one for the bare path and one for the prefixed
 * path. That is clearer than a clever rewrite, and it is testable.
 *
 * THE QUERY STRING
 * -----------------
 * `$is_args$args` carries the query string across. A link to
 * `/dishes/shakshouka?utm_source=x` must keep its parameters, or the
 * campaign tracking is lost.
 *
 * `absolute_redirect off` is already set in nginx.conf, so the Location
 * header is RELATIVE. That matters here: behind Caddy, an absolute
 * Location would have to be rebuilt from the Host header, and a
 * relative one just works.
 */
export function nginxDishRedirectBlock(pairs, locales = readSiteLocales()) {
  const lines = [
    "    # ─── THE RETIRED DISH SLUGS ────────────────────────────────────",
    "    # Generated by apps/web/scripts/generate-redirect-rules.mjs from",
    "    # apps/web/src/lib/dish-redirects.ts. Do not hand-edit: the map is",
    "    # the source of truth, and this script is what writes it out.",
    "    #",
    "    # A dish rule is an EXACT match: one retired slug moves to one",
    "    # surviving slug. The locale prefix is carried across, so a reader",
    "    # who followed a link to the French page lands on the French page.",
  ];

  if (pairs.length === 0) {
    lines.push(
      "    #",
      "    # (no dish slug has been retired yet -- this is the mechanism,",
      "    # shipped empty, so that a merge can never happen before the",
      "    # redirect exists)",
      "",
    );
    return lines.join("\n");
  }

  for (const { from, to } of pairs) {
    lines.push(`    # ${from} -> ${to}`);
    // The bare (English) path. No locale prefix at all.
    lines.push(`    location ~ ^/dishes/${from}/?$ {`);
    lines.push(`        return 301 /dishes/${to}$is_args$args;`);
    lines.push("    }");
    // The localised path. The locale is captured and carried across.
    //
    // THE LOCALE ALTERNATION COMES FROM THE SITE'S OWN LOCALE LIST.
    //
    // The pattern used to be `[a-z][a-z]` -- "any two lowercase
    // letters". That matches every locale the site serves TODAY (they
    // are all two letters: en, es, de, fr, pt, id, zh, ja, ar, hi), but
    // it is a GUESS about the locale shape, and a guess that fails
    // silently:
    //
    //   - a three-letter locale (`fil`) would not match, so its
    //     retired slugs would 404 instead of redirecting;
    //   - and the DIST GUARD's own pattern was `[a-z]{2}` too, so it
    //     would not see the stale page either -- the guard would pass
    //     on a site that was serving a retired slug.
    //
    // Both halves failing the same way is what makes it invisible. So
    // the alternation is built from apps/web/src/lib/locales.ts, the
    // same list the site builds its pages from, and a locale that is
    // not on that list cannot be in the pattern.
    //
    // THE LOCALE IS `[a-z][a-z]`, NOT `[a-z]{2}`.
    //
    // nginx's configuration parser reads `{` as the start of a block, so
    // a `{2}` quantifier inside a regex BREAKS THE CONFIG:
    //
    //     pcre2_compile() failed: missing closing parenthesis
    //
    // This is not a PCRE problem -- `[a-z]{2}` is a valid regex. It is
    // the nginx config language: the `{` is consumed by the parser
    // before PCRE2 ever sees it. `[a-z][a-z]` says exactly the same
    // thing and parses.
    //
    // The alternation uses `|` rather than a quantifier for the same
    // reason: `(en|es|de|...)` has no braces.
    //
    // THE SLASH IS OUTSIDE THE GROUP.
    //
    //     ^/(?<locale>en|es|de)/dishes/<slug>/?$
    //
    // not `^(?<locale>en|es|de)/dishes/<slug>/?$`.
    //
    // nginx matches a location regex against the URI with the leading
    // slash REMOVED, so a pattern that does not itself begin with `/`
    // is matched against a slashless URI. A pattern that DOES begin
    // with `/` is matched against the full URI.
    //
    // So `^(?<locale>...)/dishes/x` is matched against "fr/dishes/x"
    // and never matches -- the locale rule silently did nothing, and
    // the 404 looked like a missing page rather than a broken rule.
    //
    // The slash has to be INSIDE the anchor and OUTSIDE the group for
    // the pattern to start with `/` and match the full URI.
    lines.push(
      `    location ~ ^/(?<locale>${localeAlternation(locales)})/dishes/${from}/?$ {`,
    );
    lines.push(`        return 301 /$locale/dishes/${to}$is_args$args;`);
    lines.push("    }");
    lines.push("");
  }

  return lines.join("\n");
}
const isMain =
  process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const rules = readRedirectRules();
  const block = nginxRedirectBlock(rules);

  const dishPairs = readDishRedirects();
  const dishErrors = validateDishRedirects(dishPairs);
  if (dishErrors.length > 0) {
    console.error(
      "apps/web/src/lib/dish-redirects.ts is invalid -- refusing to generate a broken redirect:",
    );
    for (const e of dishErrors) console.error(`  - ${e}`);
    process.exit(1);
  }
  const dishBlock = nginxDishRedirectBlock(dishPairs);

  // THE MARKERS -- the two blocks' boundaries in nginx.conf.
  //
  // Each block is bounded by its own header comment and the first thing
  // after it that is not part of it. Replacing exactly that region --
  // and nothing else -- is what keeps the rest of the file (the cache
  // headers, the try_files, the rewrites) untouched.
  //
  // THE TWO BLOCKS ARE ADJACENT, so their boundaries cannot both be the
  // same marker. The path block ends at the DISH block's header, and
  // the dish block ends at the HTML-pages comment. That keeps each
  // replacement inside its own region -- with a shared end marker, the
  // first replacement would run straight through the second block's
  // header and delete it.
  const PATH_START = "    # ─── THE OLD-TO-NEW PATHS";
  const PATH_END = "    # ─── THE RETIRED DISH SLUGS";

  const DISH_START = "    # ─── THE RETIRED DISH SLUGS";
  const DISH_END = "    # HTML pages — never cache";

  /**
   * Replace the region between a start marker and an end marker.
   *
   * Refuses to guess: if a marker is missing, or the end comes before
   * the start, it throws rather than writing the block somewhere it
   * does not belong.
   */
  function replaceRegion(text, start, end, blockBody) {
    const startAt = text.indexOf(start);
    const endAt = text.indexOf(end, startAt === -1 ? 0 : startAt);
    if (startAt === -1 || endAt === -1 || endAt < startAt) {
      throw new Error(
        `nginx.conf does not carry the "${start.trim()}" block's markers; refusing to guess where it ends.`,
      );
    }
    return text.slice(0, startAt) + blockBody + "\n" + text.slice(endAt);
  }

  if (
    process.argv.includes("--write") ||
    process.argv.includes("--write-strict")
  ) {
    // WRITE BOTH BLOCKS INTO nginx.conf.
    const NGINX_PATH = join(REPO, "apps", "web", "nginx.conf");
    const before = readFileSync(NGINX_PATH, "utf8");

    let after = replaceRegion(before, PATH_START, PATH_END, block);
    after = replaceRegion(after, DISH_START, DISH_END, dishBlock);

    if (after === before) {
      console.log("nginx.conf already carries these blocks. Nothing to do.");
    } else {
      writeFileSync(NGINX_PATH, after);
      console.log(
        `nginx.conf updated: ${rules.filter((r) => r.targetExists).length} active path redirect(s), ` +
          `${rules.filter((r) => !r.targetExists).length} held back, ` +
          `${dishPairs.length} dish redirect(s).`,
      );

      // --write-strict: the committed file was STALE.
      //
      // The image takes its nginx.conf from the BUILDER, so a stale
      // commit no longer ships the wrong rules -- the builder's
      // rewritten file is the one that ships. But silently accepting
      // the drift would hide it: the pull request would show a map
      // change and no config change, and anyone reading the committed
      // config would be reading rules that are not the rules.
      //
      // So --write-strict says so LOUDLY and fails, for someone who
      // wants the write AND the warning -- typically a developer who
      // has just changed a map and wants to know the committed config
      // needs regenerating.
      //
      // IT IS NOT THE BUILD'S MODE, AND THE REASON MATTERS.
      //
      // The build runs `--write`, not `--write-strict`, because the
      // build's own output does not depend on the committed file
      // being in step -- the image takes the builder's copy. Failing
      // the build for a committed file the image never reads would
      // block the very path that produces a correct image.
      //
      // The stale COMMIT is caught where it belongs: the CI `--check`
      // step regenerates the block and diffs it against the committed
      // file, on the committed tree, and fails if they differ. That
      // is the check's whole job.
      if (process.argv.includes("--write-strict")) {
        console.error(
          "\nnginx.conf was STALE: it did not match the map(s).\n" +
            "The rewrite has been written, so the image built from this tree would be\n" +
            "correct -- but the COMMITTED config was out of date, and the committed\n" +
            "config is what a reader sees.\n" +
            "\nCommit the regenerated apps/web/nginx.conf alongside the map change.\n" +
            "If you did not change a map, then the committed config was edited by\n" +
            "hand: the generator owns that file, so do not hand-edit it.",
        );
        process.exit(1);
      }
    }
  } else if (process.argv.includes("--check")) {
    // CHECK BY REGENERATING AND DIFFING.
    //
    // The old check was a substring grep: it asked "does nginx.conf
    // contain this one line?". That passes when the BLOCK has drifted
    // -- a changed target, a deleted rule, a stale comment -- because
    // the one line it looked for is still there. So the check proved
    // much less than it appeared to.
    //
    // The check now regenerates the block from the map and compares it
    // to what is in the file. If they differ in ANY way -- by a
    // character -- the file is stale, and that is the only thing the
    // check reports.
    const NGINX_PATH = join(REPO, "apps", "web", "nginx.conf");
    const nginx = readFileSync(NGINX_PATH, "utf8");

    const stale = [];
    for (const [name, start, end, body] of [
      ["path", PATH_START, PATH_END, block],
      ["dish", DISH_START, DISH_END, dishBlock],
    ]) {
      let regenerated;
      try {
        regenerated = replaceRegion(nginx, start, end, body);
      } catch (e) {
        console.error(`the ${name} redirect block: ${e.message}`);
        process.exit(1);
      }
      if (regenerated !== nginx) {
        stale.push(name);
      }
    }

    if (stale.length > 0) {
      console.error(
        `nginx.conf is STALE: the ${stale.join(" and ")} redirect block(s) do not match the map(s). ` +
          `Run: node apps/web/scripts/generate-redirect-rules.mjs --write`,
      );
      process.exit(1);
    }
    console.log("nginx.conf carries every redirect, exactly as the maps say.");
    const held = rules.filter((r) => !r.targetExists);
    if (held.length > 0) {
      console.log("Held back until their target exists:");
      for (const h of held) {
        console.log(`  ${h.from} -> ${h.to}   (${h.builtBy})`);
      }
    }
  } else {
    process.stdout.write(block);
    process.stdout.write("\n");
    process.stdout.write(dishBlock);
  }
}
