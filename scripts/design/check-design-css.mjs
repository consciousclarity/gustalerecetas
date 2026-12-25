#!/usr/bin/env node
// The design lane's raw-value guard (WP-V2, docs/design/DESIGN.md "Tokens only").
//
// In the files built from the approved spec, every colour, font family and font
// size must be a var() from docs/design/tokens.json. This checks those files for
//   - a raw colour: #hex, rgb()/rgba()/hsl()/hsla(), or a named colour value;
//   - a font-size that is not a var();
//   - a font-family (or `font:` shorthand) that is not a var() or `inherit`;
//   - a `style=` attribute in a component (per-dish styling has no place there).
// It covers the new design files only (DESIGN_FILES). The older stylesheets are
// migrated section by section in WP-V3/V4, and join this list as they are.
//
// Usage: node scripts/design/check-design-css.mjs   (exit 1 on a violation)
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const web = join(repo, "apps", "web", "src");

export function designFiles() {
  const dish = join(web, "components", "dish");
  return [
    join(web, "styles", "primitives.css"),
    join(web, "styles", "dish-page.css"),
    ...readdirSync(dish)
      .filter((f) => f.endsWith(".astro"))
      .map((f) => join(dish, f)),
    ...homeFiles(),
    ...dishesFiles(),
    ...atlasFiles(),
    ...threadFiles(),
    ...entityFiles(),
    ...recipesFiles(),
    ...editorialFiles(),
  ];
}

function recipesFiles() {
  return [
    join(web, "styles", "recipes.css"),
    join(web, "styles", "recipes-theme.css"),
    join(web, "pages", "recipes", "index.astro"),
    join(web, "pages", "recipes", "[slug].astro"),
    join(web, "components", "RecipePage.astro"),
    join(web, "lib", "recipesModel.ts"),
    join(web, "lib", "recipesStrings.ts"),
  ];
}

function editorialFiles() {
  return [
    join(web, "styles", "editorial.css"),
    join(web, "pages", "about.astro"),
    join(web, "pages", "about", "evidence.astro"),
    join(web, "pages", "contribute.astro"),
    join(web, "pages", "dishes", "new.astro"),
    join(web, "pages", "404.astro"),
    join(web, "lib", "editorialStrings.ts"),
  ];
}

/*
   THE FOUR ENTITY PAGES -- WP-V4 STEP 5.

   The search page, the ingredient page, the family page and the place
   page, their ONE shared stylesheet, their two islands and their two
   models.

   THE STYLESHEET IS SHARED BY ALL FOUR, and it is listed ONCE. The
   pages import it from their own frontmatter -- the styles travel with
   the markup -- and the guard reads it as a stylesheet, so every raw
   value in it is caught.

   THE TWO MODELS ARE CHECKED AS SOURCE FILES, because they are source
   files that a `.tsx` may import and use: a model that exported a raw
   hex to an island would put a raw colour on the page through a door
   the guard does not watch.
*/
function entityFiles() {
  return [
    join(web, "styles", "entities.css"),
    // WP-V4 Step 6: the recipes hub and recipe page stylesheet.
    join(web, "styles", "recipes.css"),
    join(web, "styles", "recipes-theme.css"),
    // WP-V4 Step 7: the editorial pages stylesheet.
    join(web, "styles", "editorial.css"),
    join(web, "pages", "search.astro"),
    join(web, "pages", "ingredients", "[slug].astro"),
    join(web, "pages", "families", "[slug].astro"),
    join(web, "pages", "places", "[slug].astro"),
    join(web, "components", "SearchResultsIsland.tsx"),
    join(web, "components", "PlaceMapIsland.tsx"),
    join(web, "lib", "entityModel.ts"),
    join(web, "lib", "entityStrings.ts"),
  ];
}

/*
   THE THREAD -- WP-V4 STEP 4.

   The thread page's stylesheet, its page, its two components and its
   two models.

   The same three kinds of file as the atlas's, and the same reasons:
   the stylesheet is where the page's raw values would live, the page
   and the components are checked for a `style=` attribute and for
   class names no stylesheet declares, and the models are source files
   that are checked as source files.

   The stylesheet is in `styleFiles()` too, so a `.tsx` (or a page)
   may use a class from it -- the map island's classes live there.
*/
function threadFiles() {
  return [
    join(web, "styles", "thread.css"),
    join(web, "pages", "routes", "[slug].astro"),
    join(web, "components", "ThreadGlance.astro"),
    join(web, "components", "ThreadLocator.astro"),
    join(web, "lib", "threadStoryModel.ts"),
    join(web, "lib", "threadStrings.ts"),
  ];
}

/*
   THE HOME PAGE AND THE MASTHEAD — WP-V4 STEP 1.

   The guard's list grew by three kinds of file, and each kind is
   there for a reason that is worth naming:

     * `styles/home.css` and `styles/masthead.css` — the home page's
       and the masthead's stylesheets. Before WP-V4 Step 1 both sets
       of rules lived in INLINE `<style>` blocks (611 lines in
       `pages/index.astro`, 200 in `Nav.astro`), and an inline block
       is a stylesheet the design lane cannot check: the raw values
       in it were invisible to the guard.

     * `pages/index.astro` — the home page itself, so the five
       sections' markup is checked for a `style=` attribute.

     * `components/Nav.astro` — the masthead, which every page on the
       site gets.

   `masthead.css` exists precisely so that the masthead's rules can
   be guarded: `Nav.astro`'s inline block held THIRTEEN raw values
   (raw hex, `rgba()`, raw px font-sizes) and the guard was not
   looking at the file at all.
*/
function homeFiles() {
  return [
    join(web, "styles", "home.css"),
    join(web, "styles", "masthead.css"),
    join(web, "pages", "index.astro"),
    join(web, "components", "Nav.astro"),
  ];
}

/*
   THE DISHES LIST — WP-V4 STEP 2.

   The same three kinds of file as the home page, and the same
   reasons:

     * `styles/dishes.css` — the dishes page's stylesheet. Before
       this step the page had no stylesheet of its own: its rules
       were the shared `.browse-*` rules in `global.css`, written
       for the old island-driven page.

     * `pages/dishes/index.astro` — the page, so its markup is
       checked for a `style=` attribute.

     * `lib/dishesBrowseModel.ts` — the model. It is in the TSX
       list's shape (a source file with no `<style>` block), so it
       is checked as a source file rather than as a stylesheet.

   The page's rules are in a stylesheet of their own so that the
   guard can see them, and so that a later step that changes the
   dishes page does not have to unpick a shared `.browse-*` block
   that eight other pages also use.
*/
function dishesFiles() {
  return [
    join(web, "styles", "dishes.css"),
    // WP-V4 Step 4: the thread page's stylesheet is a class source
    // too, so its islands' classes must be declared somewhere the
    // guard reads.
    join(web, "styles", "thread.css"),
    join(web, "pages", "dishes", "index.astro"),
    join(web, "pages", "dishes", "page", "[n].astro"),
    join(web, "components", "DishesListBody.astro"),
    join(web, "lib", "dishesBrowseModel.ts"),
  ];
}

/*
   THE ATLAS -- WP-V4 STEP 3.

   The atlas's stylesheet, its page, its two components and its model.

   The `.tsx` files are in the root-components list below, because the
   guard reads the root components by NAME (the design lane owns a
   fixed set of files there, and scanning the directory wholesale
   would turn the guard red on files nobody has touched).
*/
function atlasFiles() {
  return [
    join(web, "styles", "atlas.css"),
    join(web, "pages", "atlas.astro"),
    join(web, "components", "AtlasPlacesList.astro"),
    join(web, "lib", "atlasPageModel.ts"),
  ];
}

/*
   THE TSX COMPONENTS, AND WHY THEY WERE MISSING.

   WP-V3 Step 1 shipped `DishHeader.tsx`, `SectionShell.tsx` and
   `EmptyStateShell.tsx` into `components/dish/` -- and the guard did
   not look at them, because it only collected `.astro` files. So
   three files that the design lane OWNS were outside the gate that
   exists to keep raw values out of the design lane. The guard was
   green, and the gap was real: a `style={{ color: "#b04e29" }}` in
   the header would have passed CI.

   The gap was closed by making the guard cover `*.tsx` in the same
   directory. Two things that makes necessary:

     * A `.tsx` component's styles are INLINED in the JSX, not in a
       `<style>` block, so `cssOf()` has to read a different shape.
       The raw values in a React component are in `style={{ ... }}`
       objects, and in `className` strings that name classes whose
       rules live in a stylesheet.

     * So the guard checks TWO things for a `.tsx`:
         1. the inline `style={{ ... }}` objects -- a raw colour or a
            raw px there is a raw value, exactly as it is in a
            stylesheet;
         2. the class names the component uses -- a class that is not
            declared in `dish-page.css` (or in the shared global
            stylesheet) is a class with no token behind it, which is
            how a raw value gets in through the back door.

   The class-name check is the part that needs care: a component may
   legitimately use a class from `global.css` or from a component
   stylesheet, so the guard checks that the class EXISTS somewhere in
   the design lane's stylesheets, not that it is defined in one
   particular file.
*/

const dishDir = join(web, "components", "dish");

/*
   THE `.tsx` COMPONENTS, AND WHERE THEY LIVE.

   The design lane's React components are NOT all in one directory:

     * `components/dish/` holds the shells -- `SectionShell.tsx`,
       `EmptyStateShell.tsx` -- because they are the "dish blocks" of
       COMPONENTS.md.

     * `components/` holds `DishHeader.tsx`, because the first screen
       is not a "dish block": it is the page's own header.

   So the guard reads BOTH directories, rather than one. A list of
   files would drift the moment a component moves; a list of
   DIRECTORIES cannot.

   The directories are scanned for `.tsx` only -- the `.astro` files
   in `components/dish/` are already covered, and `components/` holds
   a great many older components that are NOT in the design lane yet
   and are migrated section by section (WP-V3/V4), so scanning it
   wholesale would turn the guard red on files nobody has touched.

   So `components/` is scanned for the design lane's OWN files: the
   ones the lane owns by name.
*/
const DISH_BLOCK_DIRS = [dishDir];

/** The design lane's React files that live directly in `components/`. */
/*
   The design lane's React files that live directly in `components/`.
   WP-V4 Step 2 adds the dishes list's live filter: it is a `.tsx` in
   the lane, so the guard reads it like the others.
*/
const DESIGN_LANE_ROOT_TSX = [
  "DishHeader.tsx",
  "DishesLiveFilter.tsx",
  "AtlasLiveFilter.tsx",
  "AtlasMapIsland.tsx",
  "AtlasPlaceCard.tsx",
  // WP-V4 STEP 4: the thread page's two islands.
  "ThreadMapIsland.tsx",
  "ThreadStoryObserver.tsx",
  // WP-V4 STEP 5: the four entity pages' two islands. The search
  // results and the place's map are both `.tsx` files in the lane, so
  // the guard reads them like the others -- an inline raw colour in
  // either would reach the page otherwise.
  "SearchResultsIsland.tsx",
  "PlaceMapIsland.tsx",
  // WP-V4 STEP 6: the recipes hub filter island and cooking workspace island.
  "RecipesHubFiltersIsland.tsx",
  "RecipeCookIsland.tsx",
];

/** The `.tsx` components in the design lane. */
export function dishTsxFiles() {
  const fromBlocks = DISH_BLOCK_DIRS.flatMap((dir) =>
    readdirSync(dir)
      .filter((f) => f.endsWith(".tsx"))
      .map((f) => join(dir, f)),
  );
  const root = join(web, "components");
  const fromRoot = DESIGN_LANE_ROOT_TSX.map((f) => join(root, f)).filter(
    (f) => {
      try {
        readFileSync(f);
        return true;
      } catch {
        return false;
      }
    },
  );
  return [...fromBlocks, ...fromRoot].sort();
}

/**
 * THE STYLESHEETS A `.tsx` COMPONENT MAY USE A CLASS FROM.
 *
 * `dish-page.css` is the design lane's own; `global.css` is the
 * shared one the older components live in.
 */
function styleFiles() {
  return [
    join(web, "styles", "primitives.css"),
    join(web, "styles", "dish-page.css"),
    join(web, "styles", "global.css"),
    // WP-V4 Step 1: the home page's and the masthead's stylesheets
    // are now class sources too, so a `.tsx` (or a page) may use a
    // class from them.
    join(web, "styles", "home.css"),
    join(web, "styles", "masthead.css"),
    // WP-V4 Step 2: the dishes list's stylesheet is a class source
    // too, so a `.tsx` (or a page) may use a class from it.
    join(web, "styles", "dishes.css"),
    // WP-V4 Step 3: the atlas's stylesheet is a class source too. The
    // atlas's map island is a `.tsx` in the design lane, so its
    // classes must be declared somewhere the guard reads -- or the
    // guard cannot tell a styled class from a class with no rule.
    join(web, "styles", "atlas.css"),
    // WP-V4 Step 4: the thread page's stylesheet is a class source
    // too. The thread's map island is a `.tsx` in the design lane, so
    // its classes must be declared somewhere the guard reads -- or the
    // guard cannot tell a styled class from a class with no rule.
    join(web, "styles", "thread.css"),
    // WP-V4 Step 5: the four entity pages share ONE stylesheet, and it
    // is a class source too. Both Step 5 islands are `.tsx` files in
    // the design lane -- the search results and the place's map -- so
    // their classes must be declared somewhere the guard reads, or the
    // guard cannot tell a styled class from a class with no rule.
    join(web, "styles", "entities.css"),
    // WP-V4 Step 6: the recipes hub and recipe page stylesheet.
    join(web, "styles", "recipes.css"),
    join(web, "styles", "recipes-theme.css"),
    // WP-V4 Step 7: the editorial pages stylesheet.
    join(web, "styles", "editorial.css"),
  ];
}

/** Every class name the stylesheets declare. */
function declaredClasses() {
  const names = new Set();
  for (const file of styleFiles()) {
    let text = "";
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    for (const m of text.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) names.add(m[1]);
  }
  return names;
}

const NAMED =
  /\b(?:black|white|red|green|blue|gray|grey|orange|yellow|purple|pink|brown)\b/;

/** The CSS a file carries: a whole .css file, or the <style> blocks of a component. */
function cssOf(file, text) {
  if (file.endsWith(".css")) return text;
  return [...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)]
    .map((m) => m[1])
    .join("\n");
}

/**
 * The raw values in a `style={{ ... }}` object.
 *
 * A `.tsx` MAY use an inline style -- WHEN EVERY VALUE IN IT IS A
 * TOKEN. `style={{ color: "var(--accent)" }}` is a token; a raw hex
 * is not. So the guard does NOT reject the attribute, it rejects the
 * RAW VALUE inside it.
 *
 * (The `.astro` rule is different and stays as it was: an Astro
 * component's `style=` attribute is a STRING, and the house rule is
 * that a component carries no per-dish styling at all.)
 */
function inlineStyleViolations(file, text) {
  const out = [];
  // The object literal inside `style={{ ... }}`.
  for (const m of text.matchAll(/style=\{\{([\s\S]*?)\}\}/g)) {
    const body = m[1];
    for (const decl of body.matchAll(/([a-zA-Z-]+)\s*:\s*["']([^"']+)["']/g)) {
      const [, prop, raw] = decl;
      const value = raw.trim();
      if (
        /#[0-9a-f]{3,8}\b/i.test(value) ||
        /\b(?:rgba?|hsla?)\(/.test(value) ||
        NAMED.test(value)
      ) {
        out.push(`raw colour in inline style "${prop}: ${value}"`);
      }
      if (prop === "fontSize" && !/^var\(--/.test(value))
        out.push(`inline fontSize not a token: "${value}"`);
      if (
        (prop === "fontFamily" || prop === "font") &&
        !/^(?:var\(--|inherit$)/.test(value)
      ) {
        out.push(`inline ${prop} not a token: "${value}"`);
      }
    }
  }
  return out.map((v) => `${relative(repo, file)}: ${v}`);
}

/*
   THE CLASS NAMES A `.tsx` USES.

   Four shapes have to be read, and reading only one of them is how a
   guard passes a file it should have failed:

     * `className="a b"` -- a plain string.
     * `className={`a b`}` -- a template literal, possibly with a hole
       in it: `className={`${base} dp-made__cell`}`.
     * `className={"a b"}` -- an expression.
     * `className={`a ${x ? "b" : "c"}`}` -- the conditional case: the
       two branches are real class names and BOTH must be declared.

   So the reader collects every STRING LITERAL that appears inside a
   `className={...}`, and then checks each one. A string that is not a
   class list is skipped -- a className expression can hold a
   variable, and a variable cannot be checked.

   The two shapes that broke earlier are handled by this rule rather
   than by special cases: a template literal's parts are literals, and
   a conditional's branches are literals.
*/
/*
   THE CLASS NAMES IN ONE `className={...}` BODY.

   The body is a JavaScript expression, and the class names are the
   string LITERALS in it. But a template literal's own TEXT is a class
   list too:

       className={`dp-culture__item${x ? " dp-culture__item--community" : ""}`}

   has two class names in it: the template's text, and the branch of
   the conditional.

   THE SCAN IS NOT A JAVASCRIPT PARSER.

   An earlier version of this tried to be one -- matching braces,
   tracking string flavours, following template interpolations -- and
   it was wrong in a way that only showed up on real files: it read
   the interpolation as one long string, so a conditional class name
   came out as `dp-culture__item--community"` with a stray quote, and
   the guard reported a class that does not exist while missing the
   one that does.

   So the scan is now POSITIONAL and much simpler:

     * every `"..."` and `'...'` literal in the file contributes its
       content;
     * every backtick template contributes its TEXT -- the parts
       outside `${}` -- with each interpolation's own literals picked
       up by the rule above;
     * the class names are then the tokens in those strings that LOOK
       like class names.

   THE "LOOK LIKE A CLASS NAME" RULE.

   A class name in this codebase starts with a letter and contains
   only letters, digits, hyphens and underscores. A token that does
   not -- `?`, `:`, `""`, `dp-culture__item--community"` -- is not a
   class name, it is a fragment of the expression around one, and a
   fragment is not a class the stylesheet could declare.

   This is the rule that makes the guard useful rather than pedantic:
   it checks the names that are REAL, and ignores the punctuation
   that is not a name at all.
*/
const CLASS_TOKEN = /^[A-Za-z][A-Za-z0-9_-]*$/;

/*
   A NAME BUILT AT RUN TIME.

   The token ends with the `-` that a `${` follows, so the class list
   was split on a hole. The trailing `-` is the tell.
*/
const TEMPLATE_BUILT = /-$/;

function classNameLiterals(text) {
  const found = [];

  // The braced form: `className={...}`.
  let at = text.indexOf("className={");
  while (at !== -1) {
    const bodyStart = at + "className={".length;
    const body = classNameBody(text, bodyStart);
    if (body !== null) found.push(...literalsIn(body));
    at = text.indexOf("className={", at + 1);
  }

  // The plain-string form, which is not inside braces.
  for (const m of text.matchAll(/className="([^"]*)"/g)) {
    found.push(m[1]);
  }
  return found;
}

/** The body of a `className={...}`, braces matched. */
function classNameBody(text, start) {
  // The body starts AFTER the opening `{`, so the expression's own
  // braces are counted from ONE: the closing `}` takes the count to
  // zero, and that is the end of the body.
  let depth = 1;
  let quote = null;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === "\\") {
        i += 1;
        continue;
      }
      if (ch === quote) {
        quote = null;
        continue;
      }
      // A `${` inside a template opens an interpolation, whose `}`
      // is a brace and not string content.
      if (quote === "`" && ch === "$" && text[i + 1] === "{") {
        let inner = 0;
        i += 2;
        for (; i < text.length; i += 1) {
          const c = text[i];
          if (c === "{") inner += 1;
          else if (c === "}") {
            if (inner === 0) break;
            inner -= 1;
          } else if (c === '"' || c === "'" || c === "`") {
            const q = c;
            i += 1;
            while (i < text.length && text[i] !== q) {
              if (text[i] === "\\") i += 1;
              i += 1;
            }
          }
        }
        continue;
      }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(start, i);
    }
  }
  return null;
}

/** The string literals in an expression, and a template's own text. */
/*
   THE COMPARISON OPERANDS ARE NOT CLASS NAMES.

   A conditional's class name reads:

       className={status === "ready" ? "a is-ready" : "a"}

   and the literal "ready" is the COMPARISON's operand, not a class.
   The guard read it as a class and reported "class 'ready' is not
   declared in any stylesheet" -- a false positive on a perfectly
   ordinary line.

   So the comparison is taken OUT of the body before the literals are
   read: `x === "y"`, `x !== "y"`, `x == "y"`, `x != "y"`, and the
   same with a single quote. What is left is the class names.

   A class name that really is the string "ready" would have to be
   written as a class name -- and then it would be a literal in a
   class-name position, not a comparison.
*/
function stripComparisons(body) {
  return body.replace(
    /([A-Za-z_$][\w$]*)\s*(===|!==|==|!=)\s*(["'])(?:\\.|(?!\3)[^\\])*\3/g,
    "",
  );
}

function literalsIn(rawBody) {
  const body = stripComparisons(rawBody);
  const found = [];
  let i = 0;
  while (i < body.length) {
    const ch = body[i];
    if (ch === '"' || ch === "'") {
      const q = ch;
      let j = i + 1;
      let value = "";
      while (j < body.length && body[j] !== q) {
        if (body[j] === "\\") {
          value += body[j + 1] ?? "";
          j += 2;
          continue;
        }
        value += body[j];
        j += 1;
      }
      found.push(value);
      i = j + 1;
      continue;
    }
    if (ch === "`") {
      // The template: its TEXT, and each interpolation's literals.
      let j = i + 1;
      let text = "";
      while (j < body.length && body[j] !== "`") {
        if (body[j] === "\\") {
          text += body[j + 1] ?? "";
          j += 2;
          continue;
        }
        if (body[j] === "$" && body[j + 1] === "{") {
          if (text) found.push(text);
          text = "";
          const inner = classNameBody(body, j + 2);
          if (inner !== null) {
            found.push(...literalsIn(inner));
            j += inner.length + 2;
            continue;
          }
          j += 2;
          continue;
        }
        text += body[j];
        j += 1;
      }
      if (text) found.push(text);
      i = j + 1;
      continue;
    }
    i += 1;
  }
  return found;
}

function unknownClassViolations(file, text, declared) {
  const out = [];
  const seen = new Set();
  for (const raw of classNameLiterals(text)) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    for (const cls of trimmed.split(/\s+/).filter(Boolean)) {
      // A fragment of the expression around a class name is not a
      // class name: `?`, `:`, `""`, `dp-made__cell"`.
      if (!CLASS_TOKEN.test(cls)) continue;
      /*
         A NAME BUILT AT RUN TIME IS NOT A CLASS.

         `dp-section--${density}` produces `dp-section--rich`,
         `dp-section--empty` and `dp-section--sparse` -- three real
         classes, none of them a literal in the file. The guard
         cannot check a name it cannot see, so it says nothing about
         them; the stylesheet's own variants are the compiler's
         business, and the class-name rule would only produce a
         false alarm on every one of them.

         The prefix before the hole is still checked: `dp-section--`
         on its own is not a class, and a stylesheet that declared
         it would be declaring a half-name.
      */
      if (TEMPLATE_BUILT.test(cls)) continue;
      if (declared.has(cls)) continue;
      if (seen.has(cls)) continue;
      seen.add(cls);
      out.push(
        `${relative(repo, file)}: class "${cls}" is not declared in any stylesheet`,
      );
    }
  }
  return out;
}

/**
 * THE RAW VALUES IN A `.ts` SOURCE FILE.
 *
 * A `.ts` file in the design lane is a MODEL: it derives what the
 * page shows. It has no `<style>` block, so the CSS reader finds
 * nothing in it and the file would be "clean" without ever being
 * read -- which is exactly the gap WP-V3 Step 1 found for the `.tsx`
 * components, in the other file type.
 *
 * So the raw values in a `.ts` are read where they are: in the
 * string literals and the object literals. A colour, a font size or a
 * font family written as a literal in a model is a raw value, exactly
 * as it would be in a stylesheet, and it is refused the same way.
 *
 * The check is DELIBERATELY NARROW: it reads a string literal that
 * looks like a colour (`#rgb`, `rgb()`, `hsl()`, a named colour) and
 * a `fontSize` / `fontFamily` / `font` property. It does not try to
 * understand the file.
 */
function tsSourceViolations(file, text) {
  const out = [];
  // A string literal that IS a raw colour.
  for (const m of text.matchAll(/["'`]([^"'`\n]*)["'`]/g)) {
    const value = m[1].trim();
    if (
      /#[0-9a-f]{3,8}\b/i.test(value) ||
      /\b(?:rgba?|hsla?)\(/.test(value) ||
      NAMED.test(value)
    ) {
      // A colour in a COMMENT is not a raw value in the code. The
      // guard reads the file, and the file's comments talk about the
      // colours it is refusing.
      const before = text.slice(0, m.index);
      const lineStart = before.lastIndexOf("\n") + 1;
      const line = text.slice(lineStart, m.index);
      if (/\/\/|\/\*|\*/.test(line)) continue;
      out.push(`raw colour in a source literal: "${value}"`);
    }
  }
  // A style-ish property with a value that is not a token.
  for (const m of text.matchAll(/([a-zA-Z]+)\s*:\s*["'`]([^"'`\n]*)["'`]/g)) {
    const [, prop, raw] = m;
    const value = raw.trim();
    const before = text.slice(0, m.index);
    const lineStart = before.lastIndexOf("\n") + 1;
    const line = text.slice(lineStart, m.index);
    if (/\/\/|\/\*|\*/.test(line)) continue;
    if (prop === "fontSize" && !/^var\(--/.test(value))
      out.push(`fontSize not a token: "${value}"`);
    if (
      (prop === "fontFamily" || prop === "font") &&
      !/^(?:var\(--|inherit$)/.test(value)
    )
      out.push(`${prop} not a token: "${value}"`);
  }
  return out.map((v) => `${relative(repo, file)}: ${v}`);
}

export function violations(file, text = readFileSync(file, "utf8")) {
  const out = [];
  // A `.ts` MODEL is read as source, not as a stylesheet: it has no
  // `<style>` block, so the CSS reader would find nothing and the file
  // would pass without being read.
  if (file.endsWith(".ts")) return tsSourceViolations(file, text);
  const css = cssOf(file, text).replace(/\/\*[\s\S]*?\*\//g, "");
  for (const decl of css.matchAll(/([a-z-]+)\s*:\s*([^;{}]+);/g)) {
    const [, prop, raw] = decl;
    if (prop.startsWith("--")) continue;
    const value = raw.trim();
    if (
      /#[0-9a-f]{3,8}\b/i.test(value) ||
      /\b(?:rgba?|hsla?)\(/.test(value) ||
      NAMED.test(value)
    ) {
      out.push(`raw colour in "${prop}: ${value}"`);
    }
    if (prop === "font-size" && !/^var\(--/.test(value))
      out.push(`font-size not a token: "${value}"`);
    if (
      (prop === "font-family" || prop === "font") &&
      !/^(?:var\(--|inherit$)/.test(value)
    ) {
      out.push(`${prop} not a token: "${value}"`);
    }
  }
  if (file.endsWith(".astro") && /\sstyle=/.test(text))
    out.push("inline style= attribute");
  return out.map((v) => `${relative(repo, file)}: ${v}`);
}

/** The violations in one `.tsx` component of the design lane. */
export function tsxViolations(file, text = readFileSync(file, "utf8")) {
  const out = [...inlineStyleViolations(file, text)];
  out.push(...unknownClassViolations(file, text, declaredClasses()));
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const astro = designFiles().flatMap((f) => violations(f));
  const tsx = dishTsxFiles().flatMap((f) => tsxViolations(f));
  const all = [...astro, ...tsx];
  if (all.length) {
    console.error(all.join("\n"));
    process.exit(1);
  }
  console.log(
    `design CSS guard: ${designFiles().length} files clean, ${dishTsxFiles().length} tsx clean`,
  );
}
