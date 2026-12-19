"""Extract the dish page's BODY into a shared Astro component.

Cuts apps/web/src/pages/dishes/[slug].astro lines 451..1115 -- the
stylesheet link and the two branches (the dish, and the not-found
state) -- out of the page and into
apps/web/src/components/DishPageBody.astro, VERBATIM.

The shared body takes the model and the route-specific bits as props,
so the English page and the localised page render the SAME page.
"""
import re, os

WD = "/home/alex/projects/wt-v3-step6"
PAGE = f"{WD}/apps/web/src/pages/dishes/[slug].astro"
BODY = f"{WD}/apps/web/src/components/DishPageBody.astro"

src = open(PAGE).read()
lines = src.split("\n")

# 1-indexed 451..1129 -> 0-idx 450..1129 (exclusive end)
# The block is the stylesheet link and the whole
# `{data ? (<the dish>) : (<not found>)}` branch.
BLOCK_START, BLOCK_END = 450, 1129
block = lines[BLOCK_START:BLOCK_END]

# The block is indented by 6 spaces (it sits inside Layout > isGeo ?).
# De-indent it by 6 so it reads as the top level of the component.
def dedent(l: str) -> str:
    if l.startswith(" " * 6):
        return l[6:]
    if l.strip() == "":
        return ""
    return l

block = [dedent(l) for l in block]

# The route-specific values the body reads:
#   seoTitle / seoDescription / alternates / localeUrls / canonicalUrl
#   -- these are the Layout's, and they stay on the entry points.
#   shareUrl -- the URL the reader shares, which is the page's own URL.
#   servedEnglish -- the locale page's fallback notice.
#   pathPages -- the locale page's category/method/region links.
# The body itself uses:
ROUTE_SPECIFIC = {"shareUrl", "servedEnglish", "pathPages"}


model = open(f"{WD}/apps/web/src/lib/dishPageModel.ts").read()
m = re.search(r"return \{\n((?:    \w+,\n)+)  \};", model)
model_keys = [x.strip().rstrip(",") for x in m.group(1).strip().split("\n")]

# The body's JSX reads these names; they must all come from the model.
body_text = "\n".join(block)

# The body shared the page's own URL, which the route knows and the
# body does not. It is the `shareUrl` prop.
body_text = body_text.replace('localeUrls["en"]', "shareUrl")
used = set()
for name in model_keys:
    if re.search(r"(?<![\w.$])" + re.escape(name) + r"(?![\w$])", body_text):
        used.add(name)

# The props the body declares.
PROPS = ["model", "shareUrl", "servedEnglish", "pathPages"]

FRONTMATTER = '''---
/*
 * THE DISH PAGE'S BODY.
 *
 * One template, two routes.
 *
 * The site had TWO dish pages: the English one at /dishes/<slug> and
 * the localised one at /<locale>/dishes/<slug>. They were different
 * pages, not the same page in two languages -- the localised one was
 * missing the map, the anatomy, the culture, the depth reader, the
 * history, the practice notes and the recipes. A reader who arrived in
 * Arabic got a shorter, older page than a reader who arrived in
 * English, and the site's own rule -- "one template per page type" --
 * was being broken by the two of them.
 *
 * So the body lives HERE, and both routes render it. The routes keep
 * what is genuinely theirs: the URL they are served at, the language
 * they answer in, the hreflang set, the canonical URL, and the
 * English-fallback notice.
 *
 * WHAT THE BODY DOES NOT DECIDE
 *
 * The title, the description, the canonical URL and the alternates are
 * the ROUTE's business: the English page canonicalises to the English
 * URL and the locale page to its own, and a shared body that decided
 * them would break one of the two. So they stay on the entry points.
 *
 * The ORDER of the sections is the body's, and it is the spec's order
 * (DISH-PAGE.md §4). DOM order is reading order: CSS may change the
 * layout at a width, but it never reorders the DOM.
 */
import type { DishPageModel } from "../lib/dishPageModel";

export interface Props {
  /** Everything the page's data is derived from. */
  model: DishPageModel;
  /** The URL of THIS page -- what the reader shares. */
  shareUrl: string;
  /** True when the API answered in English because the dish has no translation. */
  servedEnglish?: boolean;
  /** The category / method / region path pages, for the overview's links. */
  pathPages?: Record<string, string> | null;
  /** The slug that was asked for -- the not-found state names it. */
  slug: string;
}

const {
  model,
  shareUrl,
  servedEnglish = false,
  pathPages = null,
  slug,
} = Astro.props;

import { AnatomyComponentStack } from "./AnatomyComponentStack";
import { DishAnatomyExplorer } from "./DishAnatomyExplorer";
import { DishContentSections } from "./DishContentSections";
import { DishDepthReader } from "./DishDepthReader";
import { DishDetail } from "./DishDetail";
import { DishNearby } from "./DishNearby";
import DishPractice from "./DishPractice";
import { DishSectionNav } from "./DishSectionNav";
import { DishCulture } from "./dish/DishCulture";
import DishHistorySection from "./dish/DishHistory";
import { DishMadeOf } from "./dish/DishMadeOf";
import DishMapFrame from "./dish/DishMap";
import DishWhere from "./dish/DishWhere";
import HistoricVenues from "./dish/HistoricVenues";
import JourneyMap from "./dish/JourneyMap";
import SectionShell from "./dish/SectionShell";
import { EditDishButton } from "./EditDishButton";
import { RelatedDishes } from "./RelatedDishes";
import { beatsForTheReader } from "../lib/dishPageModel";
import { DISH_SECTION_IDS } from "../lib/dishSections";
import {
  DISH_HISTORY_STRINGS,
  DISH_SECTION_KICKERS,
  DISH_SECTION_LEDES,
  DISH_WHERE_STRINGS,
} from "../lib/dishStrings";
import { hasPracticeContent } from "../lib/practiceNotes";

const {
  data,
  atlasData,
  notFound,
  journeyBeats,
  journeyLineages,
  journeyMovements,
  journeyGap,
  visibleJourneyBeats,
  relations,
  journeyStatus,
  journeyWithheld,
  depth,
  hubRecipesForThisDish,
  ingredientPageIndex,
  ingredientPageSlugs,
  madeOfIngredients,
  depthCulture,
  depthVenues,
  depthNames,
  depthStories,
  depthAnatomy,
  findItOwnNativeName,
  findItNames,
  findItQuestions,
  practiceSection,
  practiceQuestions,
  findItQuestionList,
  historyBeats,
  dishSources,
  sourceLocators,
  sourceNumbers,
  sourceClaims,
  historySourceNumbers,
  dishSummaries,
  dishSummary,
  dishPlaceName,
  dishFamilySlug,
  samePlaceDishes,
  sameFamilyDishes,
  dishThreads,
  journeyMapPoints,
  journeyMapLines,
  contributeHref,
  PHONE_CHAPTER_LIMIT,
  hiddenChapters,
  journeySummary,
  atlasPlaces,
  wherePlaces,
  mapPlaces,
  mapVenues,
  documentedOriginAssociation,
  originPin,
  sectionLinks,
  firstScreenActionCounts,
} = model;
---
'''

# The imports live inside the frontmatter, above.
IMPORTS = ""

out = FRONTMATTER + "\n" + IMPORTS + "\n" + body_text + "\n"

open(BODY, "w").write(out)
print(
    f"wrote {BODY}: {len(out)} bytes, {out.count(chr(10)) + 1} lines; "
    f"{len(used)} model values used by the body"
)
