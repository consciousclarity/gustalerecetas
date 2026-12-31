import { useEffect, useMemo, useState } from "react";
import type { RecipeIngredient } from "../lib/recipes";
import {
  extractWaitTimer,
  formatTimerClock,
  highlightKeyQuantities,
  normaliseSourcingRating,
  scaleQuantity,
} from "../lib/recipesModel";
import {
  RECIPE_DONE_LABEL,
  RECIPE_NOW_LABEL,
  RECIPE_SERVINGS_LABEL,
  RECIPE_SOURCING_HEADING,
  SOURCING_LABELS,
  type SourcingRating,
} from "../lib/recipesStrings";

export interface CookStepItem {
  text: string;
  locale: string;
  isOriginal: boolean;
}

export interface RecipeCookIslandProps {
  baseServings: number | null;
  ingredients: RecipeIngredient[];
  steps: CookStepItem[];
}

interface CountryOption {
  code: string;
  label: string;
}

const COUNTRY_OPTIONS: readonly CountryOption[] = [
  { code: "", label: "Select country" },
  { code: "US", label: "United States" },
  { code: "GB", label: "United Kingdom" },
  { code: "ES", label: "Spain" },
  { code: "FR", label: "France" },
  { code: "DE", label: "Germany" },
  { code: "JP", label: "Japan" },
  { code: "ID", label: "Indonesia" },
  { code: "MX", label: "Mexico" },
  { code: "IN", label: "India" },
];

interface TimerState {
  remaining: number;
  running: boolean;
  finished: boolean;
}

function browserApiBase(): string {
  // Always use same-origin in the browser so we never leak build-time mock URLs.
  return "";
}

export default function RecipeCookIsland({
  baseServings,
  ingredients,
  steps,
}: RecipeCookIslandProps) {
  const initialServings = baseServings && baseServings > 0 ? baseServings : 2;
  const [servings, setServings] = useState<number>(initialServings);
  const [country, setCountry] = useState<string>("");
  const [sourcingBySlug, setSourcingBySlug] = useState<
    Record<string, SourcingRating>
  >({});
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [doneSteps, setDoneSteps] = useState<Record<number, boolean>>({});
  const [timers, setTimers] = useState<Record<number, TimerState>>({});

  const stepTimers = useMemo(
    () => steps.map((s) => extractWaitTimer(s.text)),
    [steps],
  );

  // Fetch per-country sourcing ratings when the reader chooses a country.
  useEffect(() => {
    if (!country || ingredients.length === 0) {
      setSourcingBySlug({});
      return;
    }
    let cancelled = false;
    const base = browserApiBase();
    const slugs = [...new Set(ingredients.map((i) => i.ingredient.slug))];

    Promise.all(
      slugs.map(async (slug): Promise<[string, SourcingRating]> => {
        try {
          const res = await fetch(
            `${base}/api/ingredients/${encodeURIComponent(slug)}/sourcing?country=${encodeURIComponent(country)}`,
          );
          if (!res.ok) return [slug, "unknown"];
          const data = (await res.json()) as {
            tier?: string | null;
            rating?: string | null;
            availability?: string | null;
          };
          return [
            slug,
            normaliseSourcingRating(
              data.tier ?? data.rating ?? data.availability ?? null,
            ),
          ];
        } catch {
          return [slug, "unknown"];
        }
      }),
    ).then((entries) => {
      if (cancelled) return;
      const next: Record<string, SourcingRating> = {};
      for (const [slug, rating] of entries) {
        next[slug] = rating;
      }
      setSourcingBySlug(next);
    });

    return () => {
      cancelled = true;
    };
  }, [country, ingredients]);

  // Tick any running step countdown timer once per second.
  useEffect(() => {
    const hasRunning = Object.values(timers).some((t) => t.running);
    if (!hasRunning) return;
    const id = window.setInterval(() => {
      setTimers((prev) => {
        const next: Record<number, TimerState> = {};
        for (const [key, state] of Object.entries(prev)) {
          const idx = Number(key);
          if (!state.running) {
            next[idx] = state;
            continue;
          }
          if (state.remaining <= 1) {
            next[idx] = { remaining: 0, running: false, finished: true };
          } else {
            next[idx] = {
              remaining: state.remaining - 1,
              running: true,
              finished: false,
            };
          }
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timers]);

  function toggleDone(index: number) {
    setDoneSteps((prev) => {
      const nextDone = !prev[index];
      const updated = { ...prev, [index]: nextDone };
      if (nextDone && index === activeIndex) {
        const nextOpen = steps.findIndex((_, i) => i > index && !updated[i]);
        if (nextOpen !== -1) setActiveIndex(nextOpen);
      }
      return updated;
    });
  }

  function startOrPauseTimer(index: number, defaultSeconds: number) {
    setTimers((prev) => {
      const current = prev[index];
      if (!current || current.finished) {
        return {
          ...prev,
          [index]: {
            remaining: defaultSeconds,
            running: true,
            finished: false,
          },
        };
      }
      return {
        ...prev,
        [index]: { ...current, running: !current.running },
      };
    });
  }

  function resetTimer(index: number, defaultSeconds: number) {
    setTimers((prev) => ({
      ...prev,
      [index]: { remaining: defaultSeconds, running: false, finished: false },
    }));
  }

  return (
    <div className="rc-workspace">
      {ingredients.length > 0 && (
        <section
          className="rc-ingredients"
          aria-labelledby="recipe-ingredients"
        >
          <h2 id="recipe-ingredients" className="rc-section-title">
            Ingredients
          </h2>

          <div className="rc-controls">
            {baseServings != null && baseServings > 0 && (
              <div
                className="rc-stepper"
                role="group"
                aria-label={RECIPE_SERVINGS_LABEL}
              >
                <span className="rc-stepper__label">
                  {RECIPE_SERVINGS_LABEL}
                </span>
                <button
                  type="button"
                  className="rc-stepper__btn"
                  aria-label="Decrease servings"
                  disabled={servings <= 1}
                  onClick={() => setServings((s) => Math.max(1, s - 1))}
                >
                  −
                </button>
                <span className="rc-stepper__value" aria-live="polite">
                  {servings}
                </span>
                <button
                  type="button"
                  className="rc-stepper__btn"
                  aria-label="Increase servings"
                  disabled={servings >= 24}
                  onClick={() => setServings((s) => Math.min(24, s + 1))}
                >
                  +
                </button>
              </div>
            )}

            <div className="rc-sourcing-bar">
              <label htmlFor="rc-sourcing-country" className="rc-filter-label">
                {RECIPE_SOURCING_HEADING}
              </label>
              <select
                id="rc-sourcing-country"
                className="rc-select"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
              >
                {COUNTRY_OPTIONS.map((opt) => (
                  <option key={opt.code || "none"} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <ul className="rc-ing-list">
            {ingredients.map((ing) => {
              const scaledQty = scaleQuantity(
                ing.quantity,
                baseServings,
                servings,
              );
              const rating: SourcingRating = country
                ? (sourcingBySlug[ing.ingredient.slug] ?? "unknown")
                : "unknown";
              return (
                <li
                  key={`${ing.ingredient.slug}-${ing.quantity ?? ""}-${ing.unit ?? ""}`}
                  className="rc-ing-item"
                >
                  <div className="rc-ing-main">
                    {(scaledQty || ing.unit) && (
                      <span className="rc-ing-amount">
                        {scaledQty}
                        {ing.unit ? ` ${ing.unit}` : ""}
                      </span>
                    )}
                    {ing.ingredient.hasPage === false ? (
                      <span>{ing.ingredient.name}</span>
                    ) : (
                      <a
                        href={`/ingredients/${ing.ingredient.slug}`}
                        className="rc-ing-link"
                      >
                        {ing.ingredient.name}
                      </a>
                    )}
                    {ing.preparationNote && (
                      <span className="rc-ing-note">{ing.preparationNote}</span>
                    )}
                    {ing.isOptional && (
                      <span className="rc-ing-opt">optional</span>
                    )}
                  </div>
                  {country && (
                    <span
                      className={
                        rating === "easy"
                          ? "rc-sourcing-pill rc-sourcing-pill--easy"
                          : "rc-sourcing-pill"
                      }
                    >
                      {SOURCING_LABELS[rating]}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {steps.length > 0 && (
        <section className="rc-method" aria-labelledby="recipe-step">
          <h2 id="recipe-step" className="rc-section-title">
            Method
          </h2>
          <ol className="rc-steps">
            {steps.map((item, idx) => {
              const isDone = Boolean(doneSteps[idx]);
              const isNow = idx === activeIndex && !isDone;
              const waitTimer = stepTimers[idx];
              const timerState = timers[idx];
              const segments = isNow
                ? highlightKeyQuantities(item.text)
                : [{ text: item.text, bold: false }];

              const stepClass = isDone
                ? "rc-step rc-step--done"
                : isNow
                  ? "rc-step rc-step--now"
                  : "rc-step";

              return (
                <li key={`${item.locale}-${item.text}`} className={stepClass}>
                  <div className="rc-step__head">
                    <span className="rc-step__num">
                      Step {idx + 1}
                      {isNow && (
                        <span className="rc-step__now-tag">
                          {RECIPE_NOW_LABEL}
                        </span>
                      )}
                    </span>

                    <div className="rc-step__actions">
                      {!isNow && !isDone && (
                        <button
                          type="button"
                          className="rc-step__btn"
                          onClick={() => setActiveIndex(idx)}
                        >
                          {RECIPE_NOW_LABEL}
                        </button>
                      )}
                      <button
                        type="button"
                        className={
                          isDone
                            ? "rc-step__btn rc-step__btn--active"
                            : "rc-step__btn"
                        }
                        aria-pressed={isDone}
                        onClick={() => toggleDone(idx)}
                      >
                        {RECIPE_DONE_LABEL}
                      </button>
                    </div>
                  </div>

                  <p className="rc-step__text">
                    {segments.map((seg) =>
                      seg.bold ? (
                        <strong key={`b-${seg.text}`}>{seg.text}</strong>
                      ) : (
                        <span key={`t-${seg.text}`}>{seg.text}</span>
                      ),
                    )}
                  </p>

                  {waitTimer && (
                    <div className="rc-step__timer-row">
                      <button
                        type="button"
                        className="rc-step__btn"
                        onClick={() =>
                          startOrPauseTimer(idx, waitTimer.seconds)
                        }
                      >
                        {timerState?.running
                          ? "Pause timer"
                          : timerState &&
                              !timerState.finished &&
                              timerState.remaining < waitTimer.seconds
                            ? "Resume timer"
                            : `Start ${waitTimer.label} timer`}
                      </button>
                      {timerState && (
                        <>
                          <span className="rc-timer__clock" aria-live="polite">
                            {timerState.finished
                              ? "Timer finished"
                              : formatTimerClock(timerState.remaining)}
                          </span>
                          <button
                            type="button"
                            className="rc-step__btn"
                            onClick={() => resetTimer(idx, waitTimer.seconds)}
                          >
                            Reset
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </div>
  );
}
