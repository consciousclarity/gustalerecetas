/**
 * The BODIES of WP-V3 Step 5's sections: Connections, Variants, Recipes,
 * "Continue exploring", and the sources
 * (docs/design/DISH-PAGE.md §4.7 - §4.11).
 *
 * WHY THE SHELLS ARE NOT HERE
 * ---------------------------
 *
 * A section's `id` goes on its HEADING, and the id is used ONCE, in
 * the file that renders the heading's shell. `SectionShell` owns that
 * -- and the check that guards the invariant (`dishAnchors.test.ts`)
 * looks for `<SectionShell ... id={DISH_SECTION_IDS.<key>}` in
 * `DishContentSections.tsx`.
 *
 * So the shells live in `DishContentSections` and this file holds the
 * BODIES. A section id that appeared here would put it in a second
 * place, and a document may carry an id only once -- a fragment link
 * would resolve to the wrong element.
 *
 * WHY THE DATA IS COMPUTED ONCE
 * -----------------------------
 *
 * Because the five sections are ONE decision, and a rule crosses
 * them: a dish is never shown twice. The Variants show some forms, the
 * Connections columns show some relations, and "Continue exploring"
 * must show NEITHER again.
 *
 * So `useStep5Data` computes the exclusion once, from the same data
 * the bodies render.
 */

import { numberSources } from "../../lib/dishSources";
import {
  buildExploreCandidates,
  buildStep5Columns,
  buildThreads,
  type RelationLike,
  slugsAlreadyShown,
} from "../../lib/dishStep5";
import { DISH_STEP5_STRINGS } from "../../lib/dishStrings";
import type { RecipeSummary } from "../../lib/recipes";
import type { DishCitation, DishVariant } from "../../types/dish";
import ContinueExploring, {
  buildExplorePaths,
  type ExploreDish,
} from "./ContinueExploring";
import DishConnections from "./DishConnections";
import DishRecipes from "./DishRecipes";
import DishVariants, { type DishVariantEntry } from "./DishVariants";
import EditLine from "./EditLine";
import EmptyStateShell from "./EmptyStateShell";
import SourcesList from "./SourcesList";

export interface Step5Data {
  /** The three columns' entries. */
  columns: ReturnType<typeof buildStep5Columns>["columns"];
  /** The family the dish belongs to. */
  familyName: string | null;
  /** The diaspora line. */
  diaspora: string | null;
  /** The dish's variants, in the shape the variants body takes. */
  variantEntries: DishVariantEntry[];
  /** The threads. */
  threads: ReturnType<typeof buildThreads>;
  /** The explore paths, with the page's own dishes excluded. */
  explorePaths: ReturnType<typeof buildExplorePaths>;
  /** The sources' numbers, by source key. */
  sourceNumbers: Record<string, number>;
  /** The dish's recipes. */
  recipes: RecipeSummary[];
}

export interface Step5Input {
  /** The dish's relations, as the API returns them. */
  relations?: RelationLike[] | null;
  /** The dish's variants. */
  variants?: DishVariant[];
  /** The dish's sources -- the dish's OWN, plus the chapters'. */
  sources?: DishCitation[];
  /** The dish's recipes. */
  recipes?: RecipeSummary[];
  /** The dish's threads. */
  threads?: {
    slug: string;
    name: string;
    role?: string | null;
    explanation?: string | null;
    isResemblance?: boolean;
  }[];
  /** The dishes the "Same thread" path can offer. */
  sameThreadDishes?: ExploreDish[];
  /** The dishes the "Same family" path can offer. */
  sameFamilyDishes?: ExploreDish[];
  /** The dishes the "Eaten in the same place" path can offer. */
  samePlaceDishes?: ExploreDish[];
  /**
   * THE DISH'S FAMILY SLUG.
   *
   * §4.8's family line is "‹Family› · classification only", and that
   * is the family's NAME -- which the site records as a slug on the
   * dish. The relation's own `reason` is the sentence that explains
   * why two dishes share the family, and that belongs on the thread
   * row, not on the family's line.
   */
  familySlug?: string | null;
}

/**
 * THE STEP 5 DATA.
 *
 * One function, so the five bodies read the SAME numbers and the SAME
 * exclusions. Two components that each decided what was true would
 * disagree the moment a dish appeared in two sections.
 */
export function useStep5Data({
  relations = null,
  variants = [],
  sources = [],
  recipes = [],
  threads = [],
  sameThreadDishes = [],
  sameFamilyDishes = [],
  samePlaceDishes = [],
  familySlug = null,
}: Step5Input): Step5Data {
  const { columns, familyName, diaspora } = buildStep5Columns(relations ?? [], {
    familySlug,
  });

  const variantEntries: DishVariantEntry[] = variants.map((variant) => ({
    slug: variant.slug,
    name: variant.name,
    nativeName: null,
    placeName: variant.regionLocation,
    identity: null,
    whatDiffers: variant.description,
    label: null,
  }));

  /*
     THE EXCLUSION.

     §4.10: "No dish repeated from Variants or Connections." So the
     Variants' slugs and the three columns' slugs are collected, and
     the explore paths drop them.
  */
  const alreadyShown = slugsAlreadyShown(
    variantEntries.map((variant) => variant.slug),
    columns,
  );

  const explorePaths = buildExplorePaths(
    buildExploreCandidates(relations ?? [], {
      sameThread: sameThreadDishes,
      sameFamily: sameFamilyDishes,
      samePlace: samePlaceDishes,
    }),
    alreadyShown,
  );

  return {
    columns,
    familyName,
    diaspora,
    variantEntries,
    threads: buildThreads(threads),
    explorePaths,
    sourceNumbers: numberSources(sources),
    recipes,
  };
}

/**
 * THE CONNECTIONS BODY (§4.8).
 */
export function ConnectionsBody({
  data,
  headingId,
}: {
  data: Step5Data;
  headingId: string;
}) {
  return (
    <DishConnections
      columns={data.columns}
      familyName={data.familyName}
      diaspora={data.diaspora}
      threads={data.threads}
      headingId={headingId}
    />
  );
}

/**
 * THE VARIANTS BODY (§4.7).
 */
export function VariantsBody({
  data,
  headingId,
  allFormsHref,
}: {
  data: Step5Data;
  headingId: string;
  allFormsHref: string;
}) {
  return (
    <DishVariants
      variants={data.variantEntries}
      headingId={headingId}
      emptyText={DISH_STEP5_STRINGS.variantsEmpty}
      allFormsHref={allFormsHref}
      allFormsText={`All ${data.variantEntries.length} forms →`}
    />
  );
}

/**
 * THE RECIPES BODY (§4.9).
 */
export function RecipesBody({
  data,
  headingId,
  browseHref,
}: {
  data: Step5Data;
  headingId: string;
  browseHref: string;
}) {
  return (
    <DishRecipes
      recipes={data.recipes}
      headingId={headingId}
      browseHref={browseHref}
    />
  );
}

/**
 * THE "CONTINUE EXPLORING" BODY (§4.10).
 *
 * NOT IN THE RAIL: it is not a section OF this page -- it is a set of
 * ways out of it. So its heading id is not in `DISH_SECTION_IDS`, and
 * the rail does not list it.
 */
export function ExploreBody({
  data,
  headingId,
}: {
  data: Step5Data;
  headingId: string;
}) {
  return (
    <ContinueExploring
      paths={data.explorePaths}
      heading={DISH_STEP5_STRINGS.continueExploring}
      headingId={headingId}
    />
  );
}

/**
 * THE SOURCES BODY, WITH THE EDIT LINE ABOVE IT (§4.11).
 */
export function SourcesBody({
  data,
  sources,
  sourceLocators = {},
  sourceClaims = {},
  editedBy = null,
  editCount = null,
  updatedOn = null,
  suggestHref,
  evidenceHref,
}: {
  data: Step5Data;
  sources: DishCitation[];
  sourceLocators?: Record<string, string[]>;
  /** The claims each source backs -- the "Supports:" back-links. */
  sourceClaims?: Record<string, { anchor: string; title: string }[]>;
  editedBy?: string | null;
  editCount?: number | null;
  updatedOn?: string | null;
  suggestHref: string;
  evidenceHref: string;
}) {
  return (
    <>
      {/*
          THE EDIT LINE.

          §4.11: "Edit line (mono 12 px `--sub`, full width): … and
          'Suggest a correction or a source →'. Below 600 px the date
          wraps to its own line."

          It sits ABOVE the sources, where the reader is when they ask
          "can I trust this?" -- and the suggestion link is on it,
          because a page nobody has edited yet is exactly the page that
          most needs someone to suggest something.
      */}
      <EditLine
        editedBy={editedBy}
        editCount={editCount}
        updatedOn={updatedOn}
        suggestText={DISH_STEP5_STRINGS.suggestCorrection}
        suggestHref={suggestHref}
      />

      {sources.length > 0 ? (
        <SourcesList
          sources={sources}
          numbers={data.sourceNumbers}
          locators={sourceLocators}
          claims={sourceClaims}
          showAllText={`Show all ${sources.length} sources`}
          footerNote={DISH_STEP5_STRINGS.evidenceFooter}
          howEvidenceText={DISH_STEP5_STRINGS.howEvidence}
          howEvidenceHref={evidenceHref}
        />
      ) : (
        <EmptyStateShell text="No sources recorded yet." />
      )}
    </>
  );
}
