import type {
  DishJourneyBeat,
  DishJourneyLineage,
  DishJourneyMovement,
} from "../lib/api";
import { DishJourney } from "./DishJourney";

/**
 * THE JOURNEY'S ISLAND.
 *
 * WHY A SEPARATE ISLAND
 * ---------------------
 *
 * The journey's cards hold a MapLibre map per chapter and the rail's
 * controls, so they have to HYDRATE. But the History section they
 * belong to is STATIC -- a section that makes claims about a dish
 * must be the same for every reader, and a section that needs no
 * JavaScript cannot be half-loaded when a reader arrives.
 *
 * So the History section is static and the cards are an island
 * mounted inside it. This component is that island's boundary: it
 * takes the DATA (never an element, never a component) and renders
 * the journey.
 *
 * The rule from `DishContentSections`'s header applies here too: the
 * boundary between Astro and React carries values, never components.
 *
 * THE BEATS ARE ALREADY FILTERED.
 *
 * `visibleBeats()` has already run on the page: a beat is public only
 * when it has a source AND a locator AND its source is not a
 * discovery-only reference work (G2 -- Wikipedia is not a source).
 *
 * This component does NOT filter again. It must not: `DishJourney`
 * has no idea about the rule, and a second filter here would be a
 * second answer to the same question.
 */

export interface DishJourneyIslandProps {
  dishName: string;
  /** The beats, already filtered to the ones the reader may see. */
  beats: DishJourneyBeat[];
  /** The claimed transmissions, each backed by a source. */
  movements?: DishJourneyMovement[];
  /** The dish's real, published lineage records. */
  lineages?: DishJourneyLineage[];
  /** The journey's state. */
  status?: "history" | "gap" | "unavailable";
  /** The chapters that exist but are not published yet. */
  withheld?: number;
}

export function DishJourneyIsland({
  dishName,
  beats,
  movements = [],
  lineages = [],
  status = "gap",
  withheld = 0,
}: DishJourneyIslandProps) {
  return (
    <DishJourney
      dishName={dishName}
      status={status}
      beats={beats}
      movements={movements}
      lineages={lineages}
      presentation
      withheld={withheld}
    />
  );
}

export default DishJourneyIsland;
