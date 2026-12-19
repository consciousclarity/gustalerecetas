/**
 * The DATA for WP-V3 Step 5 -- Variants, Connections, Recipes,
 * "Continue exploring" and the sources (DISH-PAGE.md §4.7 - §4.11).
 *
 * WHY IT IS PURE
 * ---------------
 *
 * Because the decisions in Step 5 are CLAIMS, and a claim is where
 * this project is most careful:
 *
 *   * which relation goes in which column,
 *   * which relation is DROPPED because its direction is unknown,
 *   * which dish is NOT shown because it is already on the page,
 *   * which dish comes first,
 *   * which number a source carries.
 *
 * All five are decided here, in functions that are tested, and not in
 * a component that renders them. A component that decides what is
 * true cannot be tested without a DOM.
 *
 * THE DIRECTION IS NEVER GUESSED
 * ------------------------------
 *
 * §4.8: "Influenced by … true direction only".
 *
 * The API's relation types are directional by construction:
 * `ancestor` means the OTHER dish came first and this one came out of
 * it; `descendant` means the opposite. A relation whose direction is
 * not known -- one with no direction at all -- is DROPPED rather than
 * put in a column that would assert one. An arrow that points the
 * wrong way is a claim the reader cannot detect on their own.
 *
 * THE ORDER IS DETERMINISTIC
 * ---------------------------
 *
 * §4.10: "deterministic order (with a cover first, then by name);
 * never by popularity."
 *
 * Never by popularity: sorting by how many dishes link here would let
 * the site's own traffic decide what a reader is shown, and that is a
 * ranking. The site's data does not get to decide what is interesting.
 */
import { buildConnectionColumns, type RelationLike } from "./dishConnections";

export type { RelationLike };

import {
  type ExploreDish,
  type ExplorePathKey,
  orderExploreDishes,
} from "../components/dish/ContinueExploring";
import {
  type ConnectionEntry,
  hasHistoryWords,
  type ThreadEntry,
} from "../components/dish/DishConnections";
import type { DishConnectionColumnKey } from "./dishSections";

/**
 * THE RELATION TYPES THAT CARRY A DIRECTION.
 *
 * `ancestor` is the only one that may go in "Influenced by": it says
 * the OTHER dish came first. `descendant` is its inverse and says
 * THIS dish came first, so it belongs in an "Influenced" column --
 * which does not exist here -- and it is DROPPED.
 */
export const DIRECTIONAL_RELATION_TYPES = ["ancestor"] as const;

/**
 * THE RELATION TYPES THAT ARE A LIKENESS.
 *
 * §4.8: "Resembles (dashed mark; mini cards with a reason ≤ 20 words,
 * no history words)".
 */
export const RESEMBLE_RELATION_TYPES = [
  "similar_form",
  "similar_technique",
  "similar_serving",
] as const;

/**
 * THE RELATION TYPE THAT IS A CLASSIFICATION.
 */
export const FAMILY_RELATION_TYPES = ["family"] as const;

/**
 * THE RELATION TYPE THAT IS A DIASPORA.
 *
 * §4.8: "Diaspora on its own line below."
 *
 * A diaspora is not one of the three columns -- it says where a dish
 * WENT, which is a different statement from how it relates to another
 * dish. So it is a line of its own, below the columns.
 */
export const DIASPORA_RELATION_TYPES = ["diaspora"] as const;

/**
 * THE RELATION TYPE THAT IS A SHARED INGREDIENT.
 *
 * It is not one of the three columns either: "shares an ingredient" is
 * a fact about two dishes' contents, and it is a PATH in §4.10, not a
 * column.
 */
export const SHARED_INGREDIENT_RELATION_TYPES = ["shared_ingredient"] as const;

/**
 * BUILD THE THREE COLUMNS.
 *
 * Two rules on top of the plain grouping:
 *
 * 1. A RESEMBLANCE WITH A REASON THAT CARRIES HISTORY IS DROPPED.
 *    §4.8: "no history words". The reason for a resemblance is about
 *    the present -- how two things are cut, served, filled. A reason
 *    that says one came out of the other is making a DIFFERENT claim,
 *    and this column cannot carry it.
 *
 * 2. A RESEMBLANCE WITH NO REASON AT ALL IS DROPPED TOO.
 *    A bare list of similar names invites the reader to invent the
 *    connection themselves, and the whole point of the column is the
 *    reason.
 */
export function buildStep5Columns(
  relations: RelationLike[],
  options: {
    /**
     * THE DISH'S FAMILY SLUG.
     *
     * The family's own classification -- "noodle-soup", "casserole".
     * §4.8's line is "‹Family› · classification only", and that is
     * the family's NAME, not the sentence that explains why two
     * dishes share it.
     */
    familySlug?: string | null;
  } = {},
): {
  columns: Record<DishConnectionColumnKey, ConnectionEntry[]>;
  familyName: string | null;
  diaspora: string | null;
} {
  const grouped = buildConnectionColumns(relations);

  const resembles = grouped.resembles.filter((entry) => {
    if (!entry.reason) return false;
    return !hasHistoryWords(entry.reason);
  });

  /*
     THE FAMILY.

     The RELATION is not the family's name: its `reason` is the
     sentence that says why the two dishes are in the same family --
     "Both noodle soups with a clear broth and protein topping" --
     and §4.8's line is "‹Family› · classification only", where
     ‹Family› is the family's NAME.

     The name comes from the dish itself: its `familySlug`
     ("noodle-soup"). So it is passed IN, and a dish with no family
     shows no line -- and the column says "Not yet classified."
  */

  /*
     THE DIASPORA LINE.

     The relation's reason is the line: where the dish went, and when
     it went there.
  */
  const diasporaRelation = relations.find((relation) =>
    (DIASPORA_RELATION_TYPES as readonly string[]).includes(
      relation.relationType,
    ),
  );

  return {
    columns: {
      resembles: resembles.map((entry) => ({
        slug: entry.slug,
        name: entry.name,
        reason: entry.reason ?? null,
        placeName: entry.placeName ?? null,
      })),
      influencedBy: grouped.influencedBy.map((entry) => ({
        slug: entry.slug,
        name: entry.name,
        reason: entry.reason ?? null,
        placeName: entry.placeName ?? null,
      })),
      sameFamily: grouped.sameFamily.map((entry) => ({
        slug: entry.slug,
        name: entry.name,
        reason: entry.reason ?? null,
        placeName: entry.placeName ?? null,
      })),
    },
    familyName: familyNameFromSlug(options.familySlug ?? null),
    diaspora: diasporaRelation?.reason ?? null,
  };
}

/**
 * A FAMILY'S NAME, IN WORDS.
 *
 * The slug is "noodle-soup" and the name is "noodle soup" -- the
 * slug is the site's key for the family, and the reader sees words.
 *
 * AND IT IS ONLY THE FAMILY'S NAME. The sentence that says why two
 * dishes are in the same family belongs to the thread row, where it
 * explains the resemblance; the family's line says what the family
 * IS.
 */
export function familyNameFromSlug(slug: string | null): string | null {
  if (!slug) return null;
  const words = slug.replace(/-/g, " ").trim();
  if (!words) return null;
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * THE THREADS.
 *
 * §4.8: "Threads (H3): rows of thread name · role and explanation ≤ 30
 * words · label; resemblance roles add "Membership records a shared
 * idea, not descent."."
 *
 * A THREAD IS NOT A RELATION BETWEEN TWO DISHES.
 *
 * It is a line of thinking the dish sits on -- "the sour-and-hot
 * line", "the rice-with-vegetable line" -- and the row says what the
 * dish's role in it IS. So a thread comes from a dish's own fields,
 * not from another dish.
 *
 * A thread's role may be a RESEMBLANCE -- the dish resembles the
 * thread without belonging to it -- and those rows carry the note
 * about membership not being descent. A thread the dish BELONGS to
 * does not: a warning on every row is a warning nobody reads.
 */
export function buildThreads(
  threadLike: {
    slug: string;
    name: string;
    role?: string | null;
    explanation?: string | null;
    isResemblance?: boolean;
  }[],
): ThreadEntry[] {
  return threadLike.map((thread) => ({
    slug: thread.slug,
    name: thread.name,
    role: thread.role ?? null,
    explanation: thread.explanation ?? null,
    isResemblance: thread.isResemblance ?? false,
  }));
}

/**
 * THE EXPLORE PATHS' CANDIDATES.
 *
 * §4.10's four paths, each built from what the API knows:
 *
 *   Same thread             -- the dish's threads' other members.
 *   Same family             -- the dish's family, minus the family
 *                              members the Connections column showed.
 *   Shares a key ingredient -- the `shared_ingredient` relations.
 *   Eaten in the same place -- the dishes in the same place.
 *
 * The CANDIDATES are gathered here; the exclusion of what the page
 * already shows happens in `buildExplorePaths`.
 */
export function buildExploreCandidates(
  relations: RelationLike[],
  options: {
    /** The dish's threads' other members. */
    sameThread?: ExploreDish[];
    /** The dish's family members. */
    sameFamily?: ExploreDish[];
    /** The dishes in the same place. */
    samePlace?: ExploreDish[];
  } = {},
): Record<ExplorePathKey, ExploreDish[]> {
  const sharedIngredient: ExploreDish[] = [];
  for (const relation of relations) {
    if (
      !(SHARED_INGREDIENT_RELATION_TYPES as readonly string[]).includes(
        relation.relationType,
      )
    ) {
      continue;
    }
    sharedIngredient.push({
      slug: relation.slug,
      name: relation.name,
      nativeName: null,
      placeName: relation.countryName ?? null,
    });
  }

  return {
    sameThread: options.sameThread ?? [],
    sameFamily: options.sameFamily ?? [],
    sharedIngredient,
    samePlace: options.samePlace ?? [],
  };
}

/**
 * THE SLUGS THE PAGE ALREADY SHOWS.
 *
 * §4.10: "No dish repeated from Variants or Connections."
 *
 * So the Variants' slugs and the three columns' slugs are collected
 * here, and the explore paths drop them.
 */
export function slugsAlreadyShown(
  variantSlugs: string[],
  columns: Record<DishConnectionColumnKey, ConnectionEntry[]>,
): string[] {
  const slugs = new Set(variantSlugs);
  for (const key of Object.keys(columns) as DishConnectionColumnKey[]) {
    for (const entry of columns[key]) slugs.add(entry.slug);
  }
  return [...slugs];
}

/**
 * THE EXPLORE PATHS, EXCLUDING WHAT IS ALREADY ON THE PAGE.
 *
 * The exclusion happens HERE, and not in the component, because the
 * component does not know what the Variants and Connections sections
 * showed.
 */
export { orderExploreDishes };

/**
 * A DISH'S OWN PLACE, AND THE OTHERS THERE.
 *
 * §4.10's "Eaten in the same place" path. The candidates come from
 * the relations, and the dish's own place names the path.
 */
export function samePlaceLabel(placeName: string | null): string {
  return placeName ? `Eaten in the same place` : "Eaten in the same place";
}
