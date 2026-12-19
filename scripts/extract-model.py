"""Extract the dish page's data-building into a shared module.

Cuts apps/web/src/pages/dishes/[slug].astro lines 296..1204 (the fetches
and every derived value) out of the page and into
apps/web/src/lib/dishPageModel.ts, VERBATIM -- the code is not retyped,
it is moved -- so the behaviour cannot drift.

The page keeps its route-specific parts: getStaticPaths, the recipe-hub
branch, the SEO block, the hreflang alternates and the not-found state.
"""
import re, os, sys

WD = "/home/alex/projects/wt-v3-step6"
PAGE = f"{WD}/apps/web/src/pages/dishes/[slug].astro"
MODEL = f"{WD}/apps/web/src/lib/dishPageModel.ts"

src = open(PAGE).read()
lines = src.split("\n")

# 1-indexed 296..1204 -> 0-idx 295..1204 (exclusive end)
BLOCK_START, BLOCK_END = 295, 1204
block = lines[BLOCK_START:BLOCK_END]

# --- The local helper is HOISTED OUT of the function. ------------------
# `beatsForTheReader` is a pure helper with no page scope, and the
# Step 5 source list needs it too, so it becomes a module export.
hstart = next(i for i, l in enumerate(block) if l.startswith("function beatsForTheReader("))
hend = hstart
while block[hend].rstrip() != "}":
    hend += 1
helper_block = block[hstart : hend + 1]
rest = block[:hstart] + block[hend + 1 :]

# The names the remaining block defines.
defined = []
for l in rest:
    m = re.match(r"^(?:const|let|function)\s+([A-Za-z_$][\w$]*)", l)
    if m and m.group(1) not in defined:
        defined.append(m.group(1))

# `hubNotFound` and the recipe-hub branch belong to the PAGE, not to
# the model: the model does not know about the hub.
defined = [n for n in defined if n != "hubNotFound"]
# `coverUrl` is a module export, not a value the model carries.
defined = [n for n in defined if n != "coverUrl"]

IMPORTS = '''import type { JourneyBeat, JourneyMovement } from "../components/DishJourney";
import type {
  AtlasResponse,
  DishJourneyLineage,
  DishJourneyResponse,
  RelatedDish,
} from "./api";
import {
  getDishAtlas,
  getDishDepth,
  getDishDetail,
  getDishJourney,
  getDishRelations,
} from "./api";
import { buildAbort, isApiNotFound } from "./buildFailure";
import type { DishDepthResponse } from "./dishDepth";
import { ownLanguageName } from "./dishFacts";
import { buildSectionLinks } from "./dishSections";
import {
  buildSourceList,
  claimsBySource,
  locatorsBySource,
  numberSources,
  sourceKey,
} from "./dishSources";
import { groupForRelationship } from "./dishWhereGroups";
import { buildFindItNames } from "./fieldGuide";
import { getIngredientPageIndex } from "./ingredientPages";
import { plainLocator, stripCaptureKey } from "./journeyBibliography";
import { visibleBeats } from "./journeyVisibility";
import {
  buildPracticeSection,
  practiceQuestionsForFindIt,
} from "./practiceNotes";
import { getHubDishSummaries, getHubRecipes } from "./recipeHubData";
import type { RecipeSummary } from "./recipes";
import type { DishDetailResponse } from "../types/dish";'''

HEADER = '''/*
 * THE DISH PAGE'S DATA.
 *
 * One model, one template.
 *
 * The site had TWO dish pages: the English one at /dishes/<slug> and
 * the localised one at /<locale>/dishes/<slug>. They were different
 * pages, not the same page in two languages -- the localised one was
 * missing the map, the anatomy, the culture, the depth reader, the
 * history and the practice notes. A reader who arrived in Arabic got a
 * shorter, older page than a reader who arrived in English.
 *
 * So the data-building lives HERE, and both routes call it. The page
 * body is shared the same way (see components/DishPageBody.astro).
 *
 * WHAT THIS FILE IS
 *
 * Every fetch the dish page makes, and every value derived from them.
 * The code is MOVED from the page, not rewritten: the comments that
 * explain why each choice was made came with it, because they are the
 * record of what was decided and why, and a re-implementation would
 * quietly lose them.
 *
 * THREE STATES, AND THE DIFFERENCE MATTERS
 *
 * "not fetched" (null) and "fetched and empty" ([]) are different
 * statements. A failed relations fetch leaves `relations` null, and the
 * Connections block is not rendered at all -- an empty page is better
 * than a page that says "this dish is related to nothing" because the
 * request failed. A dish with no relations is [].
 *
 * ONLY A SUCCESSFUL FETCH MAY SAY "gap".
 *
 * The journey's state starts as "unavailable", not "gap". A rejected
 * fetch used to leave the page claiming there was no dated history --
 * a claim about the research that the failed fetch could not support.
 */'''

COVER = '''/**
 * THE COVER, AS A THUMBNAIL.
 *
 * §4.10: "with a cover first". So the candidate carries its cover,
 * and the ordering puts a covered dish ahead of an uncovered one.
 */
export function coverUrl(
  summary: { cover?: { publicUrl: string | null } | null } | undefined,
): string | null {
  return summary?.cover?.publicUrl ?? null;
}'''

body = "\n".join(rest)

# The block used the page's scope names. They become the function's
# options.
body = re.sub(r"\bslug as string\b", "slug", body)

# `Astro.response.status` is the PAGE's business -- it sets the HTTP
# status. The model reports `notFound` and the page sets the status.
body = re.sub(
    r"\n\s*if \(isGeo && notFound\) \{\n\s*Astro\.response\.status = 404;\n\s*\}\n",
    "\n",
    body,
)

# The recipe-hub branch is the PAGE's, not the model's.
body = re.sub(
    r"\n// A hub for a dish that is not published.*?"
    r"\nconst hubNotFound = !isGeo && hubDish === null;\n"
    r"if \(hubNotFound\) \{\n  Astro\.response\.status = 404;\n\}\n",
    "\n",
    body,
    flags=re.S,
)

# The dish detail is fetched in the dish's own language when the caller
# asks for one. The English page asks for none, so the API's default
# applies; the locale page asks for its locale, and the API answers
# with English when the dish has no translation -- which is what the
# English-fallback notice reports.
body = body.replace(
    "data = await getDishDetail(slug);",
    "data = await getDishDetail(slug, language ? { language } : {});",
)

helper_text = "\n".join(helper_block).replace(
    "function beatsForTheReader(", "export function beatsForTheReader(", 1
)

# The model's TYPE is inferred from the object the function returns, so
# the types are the page's own -- the ones the code already had.
fn = f'''
export interface DishPageModelOptions {{
  slug: string;
  apiBase?: string | undefined;
  language?: string | undefined;
  isGeo?: boolean;
}}

export async function buildDishPageModel(
  options: DishPageModelOptions,
) {{
  const {{ slug, apiBase, language, isGeo = true }} = options;
  return build(slug, apiBase, language, isGeo);
}}

async function build(
  slug: string,
  apiBase: string | undefined,
  language: string | undefined,
  isGeo: boolean,
) {{
{body}

  return {{
{chr(10).join("    " + n + "," for n in defined)}
  }};
}}

export type DishPageModel = Awaited<ReturnType<typeof buildDishPageModel>>;
'''

module = f"""{HEADER}
{IMPORTS}

{helper_text}

{COVER}

{fn}"""

open(MODEL, "w").write(module)
print(
    f"wrote {MODEL}: {len(module)} bytes, {module.count(chr(10)) + 1} lines, "
    f"{len(defined)} returned values"
)
