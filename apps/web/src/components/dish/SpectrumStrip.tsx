/**
 * SPECTRUMSTRIP — quiet Flavor & Serving strip inside Overview
 * (docs/design/DISH-PAGE.md §4.1, docs/design/COMPONENTS.md).
 *
 * Renders flat token-styled sensory (flavor tags, heat level, texture)
 * and serving context (temperature, format, timings, seasonality,
 * typical prep/cook range) directly beside inline evidence badges and
 * source links. Returns null when both halves are empty so thin dishes
 * stay calm.
 */

import {
  flavorTagLabel,
  formatTimeRange,
  hasSensoryContent,
  hasServingContent,
  heatLevelLabel,
  mealTimingLabel,
  seasonalityLabel,
  servingFormatLabel,
  servingTempLabel,
  textureTagLabel,
} from "../../lib/dishSpectrum";
import { publicScopeNote } from "../../lib/publicScopeNote";
import type { DishSensoryProfile, DishServingProfile } from "../../types/dish";
import { Badge, Citation } from "../depthCitation";

export interface SpectrumStripProps {
  sensoryProfile?: DishSensoryProfile | null;
  servingProfile?: DishServingProfile | null;
}

export function SpectrumStrip({
  sensoryProfile,
  servingProfile,
}: SpectrumStripProps) {
  const showSensory = hasSensoryContent(sensoryProfile);
  const showServing = hasServingContent(servingProfile);
  if (!showSensory && !showServing) return null;

  const prepRange = showServing
    ? formatTimeRange(servingProfile.prepTimeMin, servingProfile.prepTimeMax)
    : null;
  const cookRange = showServing
    ? formatTimeRange(servingProfile.cookTimeMin, servingProfile.cookTimeMax)
    : null;

  const servingItems: string[] = [];
  if (showServing) {
    const temp = servingTempLabel(servingProfile.servingTemp);
    if (temp) servingItems.push(temp);
    const fmt = servingFormatLabel(servingProfile.servingFormat);
    if (fmt) servingItems.push(fmt);
    for (const timing of servingProfile.mealTimings) {
      servingItems.push(mealTimingLabel(timing));
    }
    const season = seasonalityLabel(servingProfile.seasonality);
    if (season && servingProfile.seasonality !== "year_round") {
      servingItems.push(season);
    }
    if (prepRange) servingItems.push(`Prep ${prepRange}`);
    if (cookRange) servingItems.push(`Cook ${cookRange}`);
  }

  return (
    <section className="dp-spectrum" aria-label="Flavor and serving profile">
      {showSensory ? (
        <div className="dp-spectrum__block">
          <div className="dp-spectrum__head">
            <span className="dp-spectrum__kicker">Flavor &amp; texture</span>
            <span className="dp-spectrum__evidence">
              <Badge evidence={sensoryProfile.evidence} />
              {sensoryProfile.citation ? (
                <Citation citation={sensoryProfile.citation} />
              ) : null}
            </span>
          </div>
          <ul className="dp-spectrum__tags">
            {sensoryProfile.flavorTags.map((tag) => (
              <li key={`f-${tag}`} className="dp-spectrum__tag">
                {flavorTagLabel(tag)}
              </li>
            ))}
            {sensoryProfile.heatLevel ? (
              <li
                className={
                  sensoryProfile.heatLevel === "none"
                    ? "dp-spectrum__tag dp-spectrum__tag--muted"
                    : "dp-spectrum__tag dp-spectrum__tag--accent"
                }
              >
                {heatLevelLabel(sensoryProfile.heatLevel)}
              </li>
            ) : null}
            {sensoryProfile.textureTags.map((tag) => (
              <li
                key={`t-${tag}`}
                className="dp-spectrum__tag dp-spectrum__tag--muted"
              >
                {textureTagLabel(tag)}
              </li>
            ))}
          </ul>
          {publicScopeNote(sensoryProfile.scopeNote) ? (
            <p className="dp-spectrum__scope">
              {publicScopeNote(sensoryProfile.scopeNote)}
            </p>
          ) : null}
        </div>
      ) : null}

      {showServing && servingItems.length > 0 ? (
        <div className="dp-spectrum__block">
          <div className="dp-spectrum__head">
            <span className="dp-spectrum__kicker">At the table</span>
            <span className="dp-spectrum__evidence">
              <Badge evidence={servingProfile.evidence} />
              {servingProfile.citation ? (
                <Citation citation={servingProfile.citation} />
              ) : null}
            </span>
          </div>
          <ul className="dp-spectrum__tags">
            {servingItems.map((item) => (
              <li key={item} className="dp-spectrum__tag">
                {item}
              </li>
            ))}
          </ul>
          {publicScopeNote(servingProfile.scopeNote) ? (
            <p className="dp-spectrum__scope">
              {publicScopeNote(servingProfile.scopeNote)}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

export default SpectrumStrip;
