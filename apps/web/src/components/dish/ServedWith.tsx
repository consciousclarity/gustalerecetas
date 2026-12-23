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
import { exceptionBadge } from "../../lib/editorial/citations";
import type { DishAccompaniment } from "../../types/dish";
import { CiteMark, ExceptionTag } from "./Cite";

export interface ServedWithProps {
  accompaniments?: readonly DishAccompaniment[] | null;
  heading?: string;
  /** The page's source number for each entry, by id. */
  numbers?: Record<string, number>;
}

export function ServedWith({
  accompaniments,
  heading = "Served with",
  numbers = {},
}: ServedWithProps) {
  if (!accompaniments || accompaniments.length === 0) return null;

  const sorted = sortAccompaniments(accompaniments);

  return (
    <div className="dp-served-with" id="served-with">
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
                <CiteMark numbers={[numbers[item.id]]} />{" "}
                <ExceptionTag
                  badge={exceptionBadge({ evidence: item.evidence })}
                />
              </p>
              {item.explanation ? (
                <p className="dp-served-with__desc">{item.explanation}</p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default ServedWith;
