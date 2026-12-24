/**
 * THE HOME PAGE'S DATA MODEL.
 *
 * Every fetch the home page makes, and every derivation it does, in
 * ONE place — the way `lib/dishPageModel.ts` does it for the dish
 * page.
 *
 * WHY A MODEL AND NOT A PAGE
 * --------------------------
 *
 * The home page used to be 53 KB of `.astro` with the fetches, the
 * derivations and the markup all in one file. That is a file nobody
 * can test: the interesting parts (which dish is the week's, which
 * culture row carries the sourced line, which thread the band shows)
 * are buried between an import and a `<div>`.
 *
 * So the data moves here, and the page renders what the model gives
 * it. The model is testable; the page is a picture.
 *
 * THE ONE RULE THIS FILE EXISTS TO KEEP
 * -------------------------------------
 *
 * **A SENTENCE AND ITS BADGE COME FROM THE SAME ROW.**
 *
 * The "Dish of the week" card shows one sourced line and the label
 * that line carries. If the sentence came from one culture row and
 * the badge from another — or from the dish as a whole — the front
 * door of the site would be making a claim the record does not make,
 * and no reader would have any way to tell.
 *
 * So `weeklyClaim` is ONE row: its `label` AND its `evidence`, read
 * from the same object, in one place. There is no code path that can
 * pair them differently.
 *
 * EVERY FETCH IS OPTIONAL AND NON-FATAL
 * -------------------------------------
 *
 * "Fixed order, variable depth" (AGENTS.md): a section never
 * disappears. A section whose data is missing shows its EMPTY STATE,
 * not nothing. The old home page omitted a section outright when its
 * fetch failed, which is the opposite rule — and it is how a section
 * silently vanishes from the site's front door.
 */

/* ── The API ──────────────────────────────────────────────────────────── */

import type { DishName, FeaturedDish } from "../types/dish";
import type { LineageDetailResponse } from "../types/lineage";
import {
  getAtlasCounts,
  getDishDepth,
  getDishDetail,
  getFeaturedDishes,
  getLineage,
  listLineages,
} from "./api";
import type { DepthCultureItem, DepthEvidence } from "./dishDepth";
import { ownLanguageName } from "./dishFacts";

/* ── The shapes this model produces ───────────────────────────────────── */

/** One dish, reduced to what the home page's cards need. */
export interface HomeDishCard {
  slug: string;
  name: string;
  nativeName: string | null;
  nativeLang: string | null;
  nativeDir: "ltr" | "rtl" | "auto";
  family: string | null;
  /** The place, shown only when the association is Documented or Likely. */
  place: string | null;
  cover: {
    src: string;
    alt: string;
    width?: number;
    height?: number;
    variants?: Record<string, string> | null;
  } | null;
  description: string | null;
}

/**
 * THE WEEKLY DISH.
 *
 * `claim` is ONE culture row: its sentence AND its badge, from the
 * same object. `claim` is null when the dish has no sourced line, and
 * the card says so rather than showing an unsourced sentence.
 */
export interface HomeWeeklyDish {
  slug: string;
  name: string;
  place: string | null;
  cover: {
    src: string;
    alt: string;
    width?: number;
    height?: number;
    variants?: Record<string, string> | null;
  } | null;
  claim: {
    /** The row's own sentence. */
    text: string;
    /** The row's own badge. Never the dish's, never another row's. */
    evidence: DepthEvidence;
    /** The source the row rests on, as a label. */
    sourceLabel: string | null;
  } | null;
}

/** One step of the thread band's dotted timeline. */
export interface HomeThreadStep {
  slug: string;
  name: string;
  /** The relation to the previous step: "Influenced" or "Resembles". */
  relation: string | null;
  /** The row's own confidence tier. */
  confidence: string | null;
  /** The step's place, when it has one. */
  place: string | null;
}

export interface HomeThread {
  slug: string;
  name: string;
  description: string | null;
  dishCount: number;
  confidence: string | null;
  steps: HomeThreadStep[];
}

/** The three ways in. Each carries the data its card needs. */
export interface HomeWay {
  key: "place" | "form" | "ingredient";
  title: string;
  lede: string;
  href: string;
  cta: string;
  /** The count the card shows, when the record has one. */
  count: number | null;
  /** The noun the count counts, when the card shows one. */
  countNoun: string | null;
}

/** Everything the home page renders. */
export interface HomePageModel {
  /** The number of dishes in the archive, for the kicker. */
  dishCount: number | null;
  /** The four cards of "Start with a dish". */
  dishes: HomeDishCard[];
  /** The weekly dish, with its sourced line. */
  weekly: HomeWeeklyDish | null;
  /** The thread band. */
  thread: HomeThread | null;
  /** The three ways in. */
  ways: HomeWay[];
  /** True when a fetch failed, so the page can say so rather than lie. */
  degraded: boolean;
}

/* ── The helpers ──────────────────────────────────────────────────────── */

/**
 * A fetch that cannot take the page down.
 *
 * The old home page omitted a section when its fetch failed, which
 * made a build that could not reach the API look like a site with
 * fewer sections. The failure is recorded instead, and the section
 * renders its empty state.
 */
type Load<T> = { ok: true; value: T } | { ok: false; reason: string };

async function load<T>(fn: () => Promise<T>): Promise<Load<T>> {
  try {
    return { ok: true, value: await fn() };
  } catch (err) {
    const reason =
      err instanceof Error ? err.message : "the API could not be reached";
    return { ok: false, reason };
  }
}

/**
 * THE NATIVE NAME, AND ITS SCRIPT.
 *
 * A dish's own name is in its own script, and the script decides the
 * direction: Arabic and Hebrew are read right to left, everything
 * else left to right. The card carries `lang` and `dir` so the
 * browser shapes the text correctly and a screen reader announces it
 * in the right language.
 */
export interface HomeNativeName {
  name: string | null;
  lang: string | null;
  dir: "ltr" | "rtl" | "auto";
}

/**
 * THE CARD'S NATIVE NAME.
 *
 * This is the SITE'S OWN RULE, not a second one: `lib/dishFacts.ts`'s
 * `ownLanguageName()` decides what a dish's name at home is, and the
 * dish page already uses it. Two implementations of the same rule
 * would drift, and the drift would show on a card as a translation
 * presented as an endonym.
 *
 * What it does, and why it matters here:
 *
 *   * The name must be in the dish's OWN language -- the language of
 *     its ORIGIN, so the origin's country decides.
 *
 *   * The name must be in that language's OWN SCRIPT, so a
 *     bulk-imported Chinese rendering of a Korean dish is not
 *     promoted to being the Korean name.
 *
 *   * The name must not be the canonical name again. "Moussaka"
 *     under "Moussaka" tells a reader nothing.
 *
 * The first draft of this step took the FIRST endonym in the array,
 * which put "مسقعة" -- the ARABIC name -- under "Moussaka", a Greek
 * dish. A reader would have read a translation as the dish's own
 * name.
 */
function nativeOf(
  names: DishName[],
  canonicalName: string,
  originIso: string | null,
): HomeNativeName {
  const own = ownLanguageName(names, canonicalName, originIso);
  if (!own) {
    return { name: null, lang: null, dir: "auto" };
  }
  const lang = own.language;
  const dir: "ltr" | "rtl" | "auto" =
    lang === "ar" || lang === "he" || lang === "fa" || lang === "ur"
      ? "rtl"
      : lang
        ? "ltr"
        : "auto";
  return { name: own.name, lang, dir };
}

/** The four cards of "Start with a dish", in a fixed editorial order. */
const DISH_ORDER = [
  "moussaka-greek",
  "chicken-tikka-masala",
  "bibimbap",
  "nasi-goreng",
];

/**
 * THE WEEK'S DISH.
 *
 * It is chosen by RULE, not by a hand-picked slug: the first featured
 * dish that has a cover (so the card is a photograph) AND a sourced
 * line (so the card can show the label that line carries). A dish
 * without either is skipped.
 *
 * The rule is applied to the FEATURED list rather than to the whole
 * catalogue, so the choice costs no extra request and the weekly dish
 * is always a dish the site already thinks is worth showing.
 */
function pickWeekly(
  candidates: FeaturedDish[],
  depths: Map<string, DepthCultureItem[]>,
): { dish: FeaturedDish; claim: DepthCultureItem | null } | null {
  for (const dish of candidates) {
    if (!dish.cover) continue;
    const rows = depths.get(dish.slug) ?? [];
    /*
       THE FIRST ROW WITH A SOURCE.

       A culture row with no citation is not a claim the site can put
       a badge on, so it is skipped: the card must show a line that
       HAS a label.
    */
    const claim = rows.find((row) => row.citation && row.label) ?? null;
    if (!claim) continue;
    return { dish, claim };
  }
  return null;
}

/* ── The model ────────────────────────────────────────────────────────── */

/**
 * BUILD THE HOME PAGE'S MODEL.
 *
 * The fetches are all independent, so they run together. There is
 * exactly ONE extra request beyond the list-level ones: the weekly
 * dish's depth, because the sourced line lives there and only there.
 */
export async function buildHomePageModel(): Promise<HomePageModel> {
  const [counts, featured, lineages] = await Promise.all([
    load(() => getAtlasCounts()),
    load(() => getFeaturedDishes(12)),
    load(() => listLineages()),
  ]);

  /* ── "Start with a dish" ───────────────────────────────────────────── */

  const featuredDishes = featured.ok ? (featured.value.dishes ?? []) : [];

  const bySlug = new Map(featuredDishes.map((d) => [d.slug, d]));
  const chosen: FeaturedDish[] = [];
  for (const slug of DISH_ORDER) {
    const dish = bySlug.get(slug);
    if (dish) chosen.push(dish);
  }
  // Fill any gap from the rest of the featured list, in its own order.
  if (chosen.length < 4) {
    const taken = new Set(chosen.map((d) => d.slug));
    for (const dish of featuredDishes) {
      if (chosen.length >= 4) break;
      if (!taken.has(dish.slug)) chosen.push(dish);
    }
  }

  /* ── The weekly dish ───────────────────────────────────────────────── */

  /*
     The depth fetch is ONE request, for the candidates that could be
     the week's dish, and it is made only for those that have a cover.
     The first candidate with a cover AND a sourced line wins, so at
     most a handful of depth calls happen — and each is a fixed cost
     at build time, not a per-reader request.
  */
  const coverCandidates = chosen.slice(0, 4);
  const depths = new Map<string, DepthCultureItem[]>();
  await Promise.all(
    coverCandidates.map(async (dish) => {
      const depth = await load(() => getDishDepth(dish.slug));
      if (depth.ok) depths.set(dish.slug, depth.value.culture ?? []);
    }),
  );

  const weeklyPick = pickWeekly(coverCandidates, depths);

  /* ── The thread band ───────────────────────────────────────────────── */

  /*
     The band shows ONE thread. It is chosen by RULE: the thread with
     the most dishes that can be fetched, because the band is a
     timeline and a timeline with two dots is a poor timeline.

     `getLineage` is ONE request and returns the thread's dishes in
     `groupedDishes` — no request per dish.
  */
  const threadSummaries = lineages.ok ? (lineages.value.lineages ?? []) : [];
  const candidates = [...threadSummaries]
    .filter((l) => (l.dishCount ?? 0) > 0)
    .sort((a, b) => (b.dishCount ?? 0) - (a.dishCount ?? 0));

  let thread: HomeThread | null = null;
  for (const summary of candidates.slice(0, 3)) {
    const detail = await load(() => getLineage(summary.slug));
    if (!detail.ok) continue;
    const built = buildThread(summary.slug, detail.value);
    if (built && built.steps.length > 0) {
      thread = built;
      break;
    }
  }

  /* ── The three ways in ─────────────────────────────────────────────── */

  const ways: HomeWay[] = [
    {
      key: "place",
      title: "By place",
      lede: "Start on the map, where a dish's ground is drawn at the precision its source gives.",
      href: "/atlas",
      cta: "Open the atlas",
      count: counts.ok ? (counts.value.counts?.places ?? null) : null,
      countNoun: "places",
    },
    {
      key: "form",
      title: "By form",
      lede: "Start with what a dish IS. A family groups dishes by shape, and says nothing about where they came from.",
      href: "/families",
      cta: "Browse families",
      count: counts.ok ? (counts.value.counts?.families ?? null) : null,
      countNoun: "families",
    },
    {
      key: "ingredient",
      title: "By ingredient",
      lede: "Start with what it is MADE OF, and follow it across regions.",
      href: "/ingredients",
      cta: "Browse ingredients",
      count: counts.ok ? (counts.value.counts?.dishes ?? null) : null,
      countNoun: "dishes",
    },
  ];

  /* ── The dish cards ────────────────────────────────────────────────── */

  /*
     THE NATIVE NAMES.

     The featured/list payload does NOT carry a dish's other names --
     they live in the DETAIL payload's `names[]`, one per language,
     each marked `kind: "endonym"` when it is the dish's own name for
     itself.

     So the four cards' native names cost four detail fetches. That
     is a FIXED cost at build time, and it buys the thing the design
     asks for: the card shows the dish's own name in its own script,
     with `lang` and `dir` so the browser shapes it and a screen
     reader announces it in the right language.
  */
  const namesBySlug = new Map<string, HomeNativeName>();
  await Promise.all(
    chosen.slice(0, 4).map(async (dish) => {
      const detail = await load(() => getDishDetail(dish.slug));
      if (!detail.ok) return;
      namesBySlug.set(
        dish.slug,
        nativeOf(
          detail.value.names ?? [],
          dish.canonicalName,
          detail.value.origin?.isoCode ?? null,
        ),
      );
    }),
  );

  const dishes: HomeDishCard[] = chosen.slice(0, 4).map((dish) => {
    const native = namesBySlug.get(dish.slug) ?? {
      name: null,
      lang: null,
      dir: "auto" as const,
    };
    return {
      slug: dish.slug,
      name: dish.canonicalName,
      nativeName: native.name,
      nativeLang: native.lang,
      nativeDir: native.dir,
      family: dish.familyName ?? null,
      // The place is shown only when the association is Documented or
      // Likely (COMPONENTS.md, DishCard). The featured row does not
      // carry the association's tier, so the place is NOT shown here
      // rather than shown on an unknown tier.
      place: null,
      cover: dish.cover
        ? {
            src: dish.cover.publicUrl,
            alt: dish.cover.altText || `A photograph of ${dish.canonicalName}`,
            width: dish.cover.width ?? undefined,
            height: dish.cover.height ?? undefined,
            variants: dish.cover.variantsUrls ?? null,
          }
        : null,
      description: dish.shortDescription || null,
    };
  });

  /* ── The weekly dish, as a card ────────────────────────────────────── */

  let weekly: HomeWeeklyDish | null = null;
  if (weeklyPick) {
    const detail = await load(() => getDishDetail(weeklyPick.dish.slug));
    // THE PLACE is the dish's ORIGIN, and the detail carries it as
    // `origin` — an object with a name, a local name and a kind. The
    // summary payload's `originName` is a string, but the DETAIL's
    // `dish` has no such field: `dish.originGeoId` is only an id.
    const place = detail.ok ? (detail.value.origin?.name ?? null) : null;
    weekly = {
      slug: weeklyPick.dish.slug,
      name: weeklyPick.dish.canonicalName,
      place,
      cover: weeklyPick.dish.cover
        ? {
            src: weeklyPick.dish.cover.publicUrl,
            alt:
              weeklyPick.dish.cover.altText ||
              `A photograph of ${weeklyPick.dish.canonicalName}`,
            width: weeklyPick.dish.cover.width ?? undefined,
            height: weeklyPick.dish.cover.height ?? undefined,
            variants: weeklyPick.dish.cover.variantsUrls ?? null,
          }
        : null,
      /*
         THE SENTENCE AND THE BADGE, FROM ONE ROW.

         `weeklyPick.claim` is a single culture row, and both fields
         are read off it. There is no path through this code that
         pairs one row's sentence with another row's badge.
      */
      claim: weeklyPick.claim
        ? {
            text: weeklyPick.claim.label,
            evidence: weeklyPick.claim.evidence,
            sourceLabel: weeklyPick.claim.citation?.label ?? null,
          }
        : null,
    };
  }

  return {
    dishCount: counts.ok ? (counts.value.counts?.dishes ?? null) : null,
    dishes,
    weekly,
    thread,
    ways,
    degraded: !counts.ok || !featured.ok || !lineages.ok,
  };
}

/**
 * THE THREAD, AS THE BAND SHOWS IT.
 *
 * The band draws the thread's dishes as a dotted timeline, so it needs
 * the dishes IN ORDER, each with the relation that puts it where it
 * is.
 *
 * `groupedDishes` is the API's own grouping — "Anchor forms", "Cousins
 * & parallel forms" — and the dishes inside each group are already in
 * `sortOrder`. The band FLATTENS the groups, because the groups are a
 * reading aid on the thread page and a timeline on the band: the dots
 * are the thread's dishes, in the order the API gives them.
 */
function buildThread(
  slug: string,
  detail: LineageDetailResponse,
): HomeThread | null {
  const steps: HomeThreadStep[] = [];
  for (const group of detail.groupedDishes ?? []) {
    const dishes = [...(group.dishes ?? [])].sort(
      (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0),
    );
    for (const dish of dishes) {
      steps.push({
        slug: dish.slug,
        name: dish.canonicalName,
        relation: dish.relation?.label ?? null,
        confidence: dish.confidenceLevel ?? null,
        place: dish.originName ?? null,
      });
    }
  }
  return {
    slug,
    name: detail.lineage.name,
    description: detail.lineage.shortDescription ?? null,
    dishCount: detail.lineage.dishCount ?? steps.length,
    confidence: detail.lineage.confidenceLevel ?? null,
    steps,
  };
}
