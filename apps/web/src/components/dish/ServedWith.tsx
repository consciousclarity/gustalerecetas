/**
 * SERVEDWITH — "At the table (Served with)" block inside Culture
 * (docs/design/DISH-PAGE.md §4.3, docs/design/COMPONENTS.md).
 *
 * Lists typical side dishes, condiments, carriers (breads/grains),
 * beverages, and garnishes paired with a dish. Links only to PUBLISHED
 * Gustale dishes or ingredients (`pairedDishSlug` / `pairedIngredientSlug`)
 * and carries each item's inline evidence badge and source citation.
 */

import {
  accompanimentFrequencyLabel,
  accompanimentHref,
  accompanimentRoleLabel,
  sortAccompaniments,
} from "../../lib/dishSpectrum";
import type { DishAccompaniment } from "../../types/dish";
import { Badge, Citation } from "../depthCitation";

export interface ServedWithProps {
  accompaniments?: readonly DishAccompaniment[] | null;
  heading?: string;
}

export function ServedWith({
  accompaniments,
  heading = "Served with",
}: ServedWithProps) {
  if (!accompaniments || accompaniments.length === 0) return null;

  const sorted = sortAccompaniments(accompaniments);

  return (
    <div className="dp-served-with">
      <h3 className="dp-served-with__heading">{heading}</h3>
      <ul className="dp-served-with__grid">
        {sorted.map((item) => {
          const href = accompanimentHref(item);
          const metaParts = [accompanimentRoleLabel(item.role)];
          if (item.frequency && item.frequency !== "typical") {
            metaParts.push(accompanimentFrequencyLabel(item.frequency));
          }
          if (item.regionNote) {
            metaParts.push(item.regionNote);
          }

          return (
            <li key={item.id} className="dp-served-with__item">
              <p className="dp-served-with__meta">{metaParts.join(" · ")}</p>
              <p className="dp-served-with__name">
                {href ? (
                  <a className="dp-served-with__link" href={href}>
                    {item.label}
                  </a>
                ) : (
                  item.label
                )}
                {item.labelLocal ? (
                  <span className="dp-served-with__local">
                    {item.labelLocal}
                  </span>
                ) : null}
              </p>
              {item.explanation ? (
                <p className="dp-served-with__desc">{item.explanation}</p>
              ) : null}
              <div className="dp-served-with__foot">
                <Badge evidence={item.evidence} />
                {item.citation ? (
                  <span className="dp-served-with__source">
                    <Citation citation={item.citation} />
                  </span>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default ServedWith;
