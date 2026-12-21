/**
 * DISHDIVERGENCECARDS — Regional preparation deltas & micro-regional
 * variation pins inside Variants (DISH-PAGE.md §4.7).
 *
 * Renders flat hairline cards with structured divergence axes
 * (Method, Structure, Base & thickener, Fat/Acid/Sweet, Protein/Grain),
 * relative links to independent child dishes, and inline evidence badges.
 */

import {
  axisEntries,
  formatGranularity,
  hasDivergenceCards,
} from "../../lib/dishDivergence";
import type { DishDivergencePayload } from "../../types/dish";
import { Badge } from "../depthCitation";

export interface DishDivergenceCardsProps {
  divergence?: DishDivergencePayload | null;
}

export function DishDivergenceCards({ divergence }: DishDivergenceCardsProps) {
  if (!hasDivergenceCards(divergence)) return null;

  const isHomonym = divergence.entityRole === "HOMONYM_HUB";

  return (
    <div className="dp-divergence-section">
      {divergence.variants.length > 0 ? (
        <>
          <h3 className="dp-divergence-section__heading">
            {isHomonym
              ? "Distinct dishes sharing this name"
              : "How preparation diverges by region"}
          </h3>
          <ul className="dp-divergence-grid">
            {divergence.variants.map((variant) => {
              const rows = axisEntries(variant.axes);
              const granularity = formatGranularity(
                variant.axes.geographic_granularity,
              );
              const geoLine = [variant.region, variant.country]
                .filter(Boolean)
                .join(" · ");

              return (
                <li key={variant.id} className="dp-divergence-card">
                  <div className="dp-divergence-card__head">
                    <span className="dp-divergence-card__geo">
                      {geoLine || "Regional form"}
                      {granularity ? ` · ${granularity}` : ""}
                    </span>
                    <Badge evidence={variant.evidence} />
                  </div>

                  <p className="dp-divergence-card__title">
                    {variant.targetDishSlug ? (
                      <a
                        className="dp-divergence-card__link"
                        href={`/dishes/${variant.targetDishSlug}/`}
                      >
                        {variant.label}
                      </a>
                    ) : (
                      variant.label
                    )}
                    {variant.labelLocal &&
                    variant.labelLocal !== variant.label ? (
                      <span className="dp-divergence-card__local">
                        {" "}
                        {variant.labelLocal}
                      </span>
                    ) : null}
                  </p>

                  {variant.whatChanges ? (
                    <p className="dp-divergence-card__summary">
                      {variant.whatChanges}
                    </p>
                  ) : null}

                  {rows.length > 0 ? (
                    <dl className="dp-divergence-axes">
                      {rows.map((row) => (
                        <div
                          key={row.label}
                          className="dp-divergence-axes__row"
                        >
                          <dt className="dp-divergence-axes__term">
                            {row.label}
                          </dt>
                          <dd className="dp-divergence-axes__val">
                            {row.value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </>
      ) : null}

      {divergence.variationPins.length > 0 ? (
        <div className="dp-divergence-pins">
          <h3 className="dp-divergence-section__heading">
            Recorded regional coordinates
          </h3>
          <ul className="dp-divergence-pins__list">
            {divergence.variationPins.map((pin) => (
              <li key={pin.id} className="dp-divergence-pins__item">
                <span className="dp-divergence-pins__label">{pin.label}</span>
                {pin.adminRegion ? (
                  <span className="dp-divergence-pins__region">
                    {" "}
                    · {pin.adminRegion}
                  </span>
                ) : null}
                <span className="dp-divergence-pins__coords">
                  {" "}
                  ({pin.lat.toFixed(4)}, {pin.lng.toFixed(4)})
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export default DishDivergenceCards;
