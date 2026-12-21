/**
 * DISHDIVERGENCEBANNER — Geographic divergence & Tier 4 false-friend
 * disambiguation banner inside Overview (DISH-PAGE.md §4.1).
 *
 * Tokens-only CSS, inline evidence badge, relative links only.
 * Returns null when the dish carries no divergence metadata.
 */

import {
  divergenceTierLabel,
  hasDivergenceBanner,
} from "../../lib/dishDivergence";
import type { DishDivergencePayload } from "../../types/dish";
import { Badge } from "../depthCitation";

export interface DishDivergenceBannerProps {
  divergence?: DishDivergencePayload | null;
}

export function DishDivergenceBanner({
  divergence,
}: DishDivergenceBannerProps) {
  if (!hasDivergenceBanner(divergence)) return null;

  const isHomonym = divergence.entityRole === "HOMONYM_HUB";
  const tierText = divergenceTierLabel(divergence.tier);

  return (
    <section
      className={
        isHomonym
          ? "dp-divergence-banner dp-divergence-banner--homonym"
          : "dp-divergence-banner"
      }
      aria-label={
        isHomonym ? "Disambiguation notice" : "Regional divergence summary"
      }
    >
      <div className="dp-divergence-banner__head">
        <span className="dp-divergence-banner__kicker">
          {tierText ?? (isHomonym ? "Lexical homonym" : "Regional divergence")}
        </span>
        <Badge evidence={divergence.evidence} />
      </div>

      {divergence.parentHub ? (
        <p className="dp-divergence-banner__parent">
          Part of{" "}
          <a
            className="dp-divergence-banner__link"
            href={`/dishes/${divergence.parentHub.slug}/`}
          >
            {divergence.parentHub.name}
          </a>
        </p>
      ) : null}

      {divergence.disambiguationSummary ? (
        <p className="dp-divergence-banner__summary">
          {divergence.disambiguationSummary}
        </p>
      ) : null}

      {isHomonym && divergence.homonyms.length > 0 ? (
        <ul className="dp-divergence-banner__homonyms">
          {divergence.homonyms.map((h) => (
            <li key={h.slug} className="dp-divergence-banner__homonym-item">
              <a
                className="dp-divergence-banner__link"
                href={`/dishes/${h.slug}/`}
              >
                {h.name}
              </a>
              {h.explanation ? (
                <span className="dp-divergence-banner__homonym-note">
                  {" "}
                  — {h.explanation}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

export default DishDivergenceBanner;
