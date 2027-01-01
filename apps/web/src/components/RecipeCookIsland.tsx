import { useEffect, useMemo, useRef, useState } from "react";
import type {
  RecipeIngredient,
  RecipeLayout,
  RecipeSubstitute,
} from "../lib/recipes";
import {
  extractWaitTimer,
  formatIngredientMeasure,
  formatShoppingList,
  formatTimerClock,
  highlightStepText,
  normaliseSourcingRating,
  type UnitSystem,
} from "../lib/recipesModel";
import {
  RECIPE_ACCOUNTS_DIFFER,
  RECIPE_COOK_MODE_OFF,
  RECIPE_COOK_MODE_ON,
  RECIPE_COPIED_LIST,
  RECIPE_COPY_LIST,
  RECIPE_DONE_LABEL,
  RECIPE_EQUIPMENT_TITLE,
  RECIPE_KEY_MOMENT_TAG,
  RECIPE_NOW_LABEL,
  RECIPE_OPEN_INGREDIENT,
  RECIPE_SERVINGS_LABEL,
  RECIPE_SOURCING_HEADING,
  RECIPE_SUBSTITUTES_TITLE,
  SOURCING_LABELS,
  type SourcingRating,
  SUBSTITUTE_VERDICT_LABELS,
} from "../lib/recipesStrings";

export interface CookStepItem {
  text: string;
  locale: string;
  isOriginal: boolean;
}

export interface RecipeCookIslandProps {
  slug?: string;
  title?: string;
  baseServings: number | null;
  ingredients: RecipeIngredient[];
  steps: CookStepItem[];
  substitutes?: RecipeSubstitute[];
  layout?: RecipeLayout | null;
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

interface IngredientPreviewState {
  slug: string;
  name: string;
  hasPage: boolean;
  categoryName: string | null;
  shortDescription: string | null;
  loading: boolean;
}

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

function browserApiBase(): string {
  // Always use same-origin in the browser so we never leak build-time mock URLs.
  return "";
}

function sessionKey(slug: string | undefined): string | null {
  return slug ? `gustale:cook:${slug}` : null;
}

export default function RecipeCookIsland({
  slug,
  title = "Ingredients",
  baseServings,
  ingredients,
  steps,
  substitutes = [],
  layout = null,
}: RecipeCookIslandProps) {
  const initialServings = baseServings && baseServings > 0 ? baseServings : 2;
  const [servings, setServings] = useState<number>(initialServings);
  const [unitSystem, setUnitSystem] = useState<UnitSystem>("metric");
  const [country, setCountry] = useState<string>("");
  const [sourcingBySlug, setSourcingBySlug] = useState<
    Record<string, SourcingRating>
  >({});
  const [mobilePanel, setMobilePanel] = useState<"ingredients" | "method">(
    ingredients.length > 0 ? "ingredients" : "method",
  );
  const [cookMode, setCookMode] = useState<boolean>(false);
  const [checkedIngs, setCheckedIngs] = useState<Record<string, boolean>>({});
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [doneSteps, setDoneSteps] = useState<Record<number, boolean>>({});
  const [timers, setTimers] = useState<Record<number, TimerState>>({});
  const [copied, setCopied] = useState<boolean>(false);
  const [previewIng, setPreviewIng] = useState<IngredientPreviewState | null>(
    null,
  );
  const previewDialogRef = useRef<HTMLDialogElement | null>(null);
  const previewOpenerRef = useRef<HTMLButtonElement | null>(null);
  const previewCacheRef = useRef<
    Record<
      string,
      { categoryName: string | null; shortDescription: string | null }
    >
  >({});

  // Restore cooking progress for this recipe in the current tab session.
  useEffect(() => {
    const key = sessionKey(slug);
    if (!key) return;
    try {
      const raw = window.sessionStorage.getItem(key);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        checkedIngs?: Record<string, boolean>;
        doneSteps?: Record<number, boolean>;
        activeIndex?: number;
      };
      if (parsed.checkedIngs) setCheckedIngs(parsed.checkedIngs);
      if (parsed.doneSteps) setDoneSteps(parsed.doneSteps);
      if (
        typeof parsed.activeIndex === "number" &&
        parsed.activeIndex >= 0 &&
        parsed.activeIndex < steps.length
      ) {
        setActiveIndex(parsed.activeIndex);
      }
    } catch {
      // Ignore unavailable or malformed sessionStorage.
    }
  }, [slug, steps.length]);

  useEffect(() => {
    const key = sessionKey(slug);
    if (!key) return;
    try {
      window.sessionStorage.setItem(
        key,
        JSON.stringify({ checkedIngs, doneSteps, activeIndex }),
      );
    } catch {
      // Ignore quota / privacy mode errors.
    }
  }, [slug, checkedIngs, doneSteps, activeIndex]);

  // Cook mode: a body attribute, and the screen stays awake where the browser
  // can do that. The browser drops the lock whenever the page is hidden, so
  // it is asked for again each time the cook comes back to the recipe.
  useEffect(() => {
    if (!cookMode) return;
    document.body.setAttribute("data-cook-mode", "true");
    const nav = navigator as Navigator & {
      wakeLock?: {
        request: (type: "screen") => Promise<WakeLockSentinelLike>;
      };
    };
    let ended = false;
    let lock: WakeLockSentinelLike | null = null;

    const keepAwake = () => {
      if (!nav.wakeLock || document.visibilityState !== "visible") return;
      nav.wakeLock
        .request("screen")
        .then((sentinel) => {
          // Cook mode may have ended while the browser was answering.
          if (ended) sentinel.release().catch(() => {});
          else lock = sentinel;
        })
        .catch(() => {});
    };

    keepAwake();
    document.addEventListener("visibilitychange", keepAwake);
    return () => {
      ended = true;
      document.removeEventListener("visibilitychange", keepAwake);
      document.body.removeAttribute("data-cook-mode");
      lock?.release().catch(() => {});
    };
  }, [cookMode]);

  // The preview is a native <dialog>: showModal() moves the focus into it,
  // keeps it there and closes on Escape.
  const previewOpen = previewIng !== null;
  useEffect(() => {
    const dialog = previewDialogRef.current;
    if (previewOpen && dialog && !dialog.open) dialog.showModal();
  }, [previewOpen]);

  function closePreview() {
    setPreviewIng(null);
    // Back to the ingredient the cook was reading.
    previewOpenerRef.current?.focus();
  }

  // Map D4 layout steps by 1-based position so each method step inherits
  // key_moment, cue, dispute, and fallback timer duration cleanly.
  const layoutStepByIndex = useMemo(() => {
    const map = new Map<number, NonNullable<RecipeLayout["steps"]>[number]>();
    if (!layout?.steps) return map;
    layout.steps.forEach((ls, i) => {
      const idx = ls.position != null && ls.position > 0 ? ls.position - 1 : i;
      map.set(idx, ls);
    });
    return map;
  }, [layout]);

  const stepTimers = useMemo(
    () =>
      steps.map((s, idx) => {
        const extracted = extractWaitTimer(s.text);
        if (extracted) return extracted;
        const ls = layoutStepByIndex.get(idx);
        if (ls?.timeMin && ls.timeMin > 0) {
          const label =
            ls.timeMax && ls.timeMax !== ls.timeMin
              ? `${ls.timeMin}–${ls.timeMax} min`
              : `${ls.timeMin} min`;
          return { seconds: ls.timeMin * 60, label };
        }
        return null;
      }),
    [steps, layoutStepByIndex],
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
      slugs.map(async (ingSlug): Promise<[string, SourcingRating]> => {
        try {
          const res = await fetch(
            `${base}/api/ingredients/${encodeURIComponent(ingSlug)}/sourcing?country=${encodeURIComponent(country)}`,
          );
          if (!res.ok) return [ingSlug, "unknown"];
          const data = (await res.json()) as {
            tier?: string | null;
            rating?: string | null;
            availability?: string | null;
          };
          return [
            ingSlug,
            normaliseSourcingRating(
              data.tier ?? data.rating ?? data.availability ?? null,
            ),
          ];
        } catch {
          return [ingSlug, "unknown"];
        }
      }),
    ).then((entries) => {
      if (cancelled) return;
      const next: Record<string, SourcingRating> = {};
      for (const [ingSlug, rating] of entries) {
        next[ingSlug] = rating;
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

  function openIngredientPreview(
    ing: RecipeIngredient,
    opener: HTMLButtonElement,
  ) {
    previewOpenerRef.current = opener;
    const ingSlug = ing.ingredient.slug;
    const cached = previewCacheRef.current[ingSlug];
    const initialDesc =
      ing.ingredient.shortDescription ?? cached?.shortDescription ?? null;
    const initialCat =
      ing.ingredient.categoryName ?? cached?.categoryName ?? null;
    const needsFetch = !initialDesc && ing.ingredient.hasPage !== false;

    setPreviewIng({
      slug: ingSlug,
      name: ing.ingredient.name,
      hasPage: ing.ingredient.hasPage !== false,
      categoryName: initialCat,
      shortDescription: initialDesc,
      loading: needsFetch,
    });

    if (!needsFetch) return;
    fetch(`${browserApiBase()}/api/ingredients/${encodeURIComponent(ingSlug)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            ingredient?: {
              categoryName?: string | null;
              shortDescription?: string | null;
            };
            page?: { short?: string | null } | null;
          } | null,
        ) => {
          const categoryName = data?.ingredient?.categoryName ?? initialCat;
          const shortDescription =
            data?.page?.short ??
            data?.ingredient?.shortDescription ??
            initialDesc;
          previewCacheRef.current[ingSlug] = { categoryName, shortDescription };
          setPreviewIng((curr) =>
            curr && curr.slug === ingSlug
              ? { ...curr, categoryName, shortDescription, loading: false }
              : curr,
          );
        },
      )
      .catch(() => {
        setPreviewIng((curr) =>
          curr && curr.slug === ingSlug ? { ...curr, loading: false } : curr,
        );
      });
  }

  function toggleIngredientChecked(id: string) {
    setCheckedIngs((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function handleCopyShoppingList() {
    const text = formatShoppingList(
      title,
      baseServings != null ? servings : null,
      ingredients,
      checkedIngs,
      baseServings,
      unitSystem,
    );
    // "Copied" only when it was.
    navigator.clipboard
      ?.writeText(text)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      })
      .catch(() => {});
  }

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

  const checkedCount = ingredients.filter((i) => checkedIngs[i.id]).length;
  const doneCount = steps.filter((_, idx) => doneSteps[idx]).length;

  return (
    <div>
      <div className="rc-cook-bar">
        {ingredients.length > 0 && steps.length > 0 && (
          <div
            className="rc-mobile-switch"
            role="group"
            aria-label="Show ingredients or method"
          >
            <button
              type="button"
              aria-pressed={mobilePanel === "ingredients"}
              className={
                mobilePanel === "ingredients"
                  ? "rc-switch__btn rc-switch__btn--active"
                  : "rc-switch__btn"
              }
              onClick={() => setMobilePanel("ingredients")}
            >
              Ingredients ({checkedCount}/{ingredients.length})
            </button>
            <button
              type="button"
              aria-pressed={mobilePanel === "method"}
              className={
                mobilePanel === "method"
                  ? "rc-switch__btn rc-switch__btn--active"
                  : "rc-switch__btn"
              }
              onClick={() => setMobilePanel("method")}
            >
              Method ({doneCount}/{steps.length})
            </button>
          </div>
        )}

        <div className="rc-cook-bar__actions">
          <button
            type="button"
            className={
              cookMode ? "rc-step__btn rc-step__btn--active" : "rc-step__btn"
            }
            aria-pressed={cookMode}
            onClick={() => setCookMode((v) => !v)}
          >
            {cookMode ? RECIPE_COOK_MODE_ON : RECIPE_COOK_MODE_OFF}
          </button>
        </div>
      </div>

      <div className="rc-workspace">
        {ingredients.length > 0 && (
          <section
            className={
              mobilePanel === "ingredients"
                ? "rc-ingredients"
                : "rc-ingredients rc-mobile-hidden"
            }
            aria-labelledby="recipe-ingredients"
          >
            <div className="rc-panel-head">
              <h2 id="recipe-ingredients" className="rc-section-title">
                Ingredients
              </h2>
              <div
                className="rc-unit-toggle"
                role="group"
                aria-label="Measurement system"
              >
                <button
                  type="button"
                  className={
                    unitSystem === "metric"
                      ? "rc-unit-toggle__btn rc-unit-toggle__btn--active"
                      : "rc-unit-toggle__btn"
                  }
                  aria-pressed={unitSystem === "metric"}
                  onClick={() => setUnitSystem("metric")}
                >
                  Metric
                </button>
                <button
                  type="button"
                  className={
                    unitSystem === "us"
                      ? "rc-unit-toggle__btn rc-unit-toggle__btn--active"
                      : "rc-unit-toggle__btn"
                  }
                  aria-pressed={unitSystem === "us"}
                  onClick={() => setUnitSystem("us")}
                >
                  US
                </button>
              </div>
            </div>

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
                <label
                  htmlFor="rc-sourcing-country"
                  className="rc-filter-label"
                >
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
                const measure = formatIngredientMeasure(
                  ing.quantity,
                  ing.unit,
                  baseServings,
                  servings,
                  unitSystem,
                );
                const isChecked = Boolean(checkedIngs[ing.id]);
                const rating: SourcingRating = country
                  ? (sourcingBySlug[ing.ingredient.slug] ?? "unknown")
                  : "unknown";
                const canPreview =
                  ing.ingredient.hasPage !== false ||
                  Boolean(ing.ingredient.shortDescription);
                return (
                  <li
                    key={ing.id}
                    className={
                      isChecked
                        ? "rc-ing-item rc-ing-item--checked"
                        : "rc-ing-item"
                    }
                  >
                    <div className="rc-ing-main">
                      <input
                        type="checkbox"
                        className="rc-ing-check"
                        checked={isChecked}
                        onChange={() => toggleIngredientChecked(ing.id)}
                        aria-label={`Mark ${ing.ingredient.name} ready`}
                      />
                      {measure && (
                        <span className="rc-ing-amount">{measure}</span>
                      )}
                      {canPreview ? (
                        <button
                          type="button"
                          className="rc-ing-trigger"
                          aria-haspopup="dialog"
                          onClick={(e) =>
                            openIngredientPreview(ing, e.currentTarget)
                          }
                        >
                          {ing.ingredient.name}
                        </button>
                      ) : (
                        <span>{ing.ingredient.name}</span>
                      )}
                      {ing.preparationNote && (
                        <span className="rc-ing-note">
                          {ing.preparationNote}
                        </span>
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

            <div className="rc-ing-footer">
              <span className="rc-ing-count">
                {ingredients.length - checkedCount} left
              </span>
              <button
                type="button"
                className="rc-step__btn"
                onClick={handleCopyShoppingList}
              >
                {copied ? RECIPE_COPIED_LIST : RECIPE_COPY_LIST}
              </button>
            </div>

            {substitutes.length > 0 && (
              <div className="rc-subblock">
                <h3 className="rc-subblock__title">
                  {RECIPE_SUBSTITUTES_TITLE}
                </h3>
                <ul className="rc-sublist">
                  {substitutes.map((sub) => (
                    <li key={sub.id} className="rc-sublist__item">
                      <span
                        className={`rc-verdict rc-verdict--${sub.suitability}`}
                      >
                        {SUBSTITUTE_VERDICT_LABELS[sub.suitability]}
                      </span>{" "}
                      <span>
                        {sub.substituteName
                          ? `${sub.substituteName}${sub.substituteForm ? ` (${sub.substituteForm})` : ""} for ${sub.forIngredientName}`
                          : `For ${sub.forIngredientName}${sub.substituteForm ? ` (${sub.substituteForm})` : ""}`}
                      </span>
                      {sub.changeNote && (
                        <span className="rc-ing-note"> — {sub.changeNote}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {layout && layout.equipment.length > 0 && (
              <div className="rc-subblock">
                <h3 className="rc-subblock__title">{RECIPE_EQUIPMENT_TITLE}</h3>
                <ul className="rc-equip-list">
                  {layout.equipment.map((eq) => (
                    <li key={eq.key || eq.label} className="rc-equip-pill">
                      {eq.label}
                      {eq.size ? ` (${eq.size})` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {steps.length > 0 && (
          <section
            className={
              mobilePanel === "method" || ingredients.length === 0
                ? "rc-method"
                : "rc-method rc-mobile-hidden"
            }
            aria-labelledby="recipe-step"
          >
            <h2 id="recipe-step" className="rc-section-title">
              Method
            </h2>
            <ol className="rc-steps">
              {steps.map((item, idx) => {
                const isDone = Boolean(doneSteps[idx]);
                const isNow = idx === activeIndex && !isDone;
                const waitTimer = stepTimers[idx];
                const timerState = timers[idx];
                const layoutStep = layoutStepByIndex.get(idx);
                const stepCue =
                  layoutStep?.cue?.[item.locale] ?? layoutStep?.cue?.en ?? null;
                const segments = highlightStepText(item.text, stepCue, isNow);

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
                        {layoutStep?.keyMoment && (
                          <span
                            className="rc-step__key-tag"
                            title={RECIPE_KEY_MOMENT_TAG}
                          >
                            ▲ {RECIPE_KEY_MOMENT_TAG}
                          </span>
                        )}
                        {layoutStep?.dispute && (
                          <a
                            href="#recipe-variations"
                            className="rc-step__dispute"
                          >
                            {RECIPE_ACCOUNTS_DIFFER}
                          </a>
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
                      {segments.map((seg, segIdx) =>
                        seg.bold ? (
                          <strong key={`b-${segIdx}-${seg.text}`}>
                            {seg.text}
                          </strong>
                        ) : (
                          <span key={`t-${segIdx}-${seg.text}`}>
                            {seg.text}
                          </span>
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
                            <span
                              className="rc-timer__clock"
                              aria-live="polite"
                            >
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

      {previewIng && (
        <dialog
          ref={previewDialogRef}
          className="rc-popover"
          aria-labelledby="rc-popover-title"
          onClose={closePreview}
          onClick={(e) => {
            // The dialog's own box is the backdrop; its content is inside.
            if (e.target === e.currentTarget) e.currentTarget.close();
          }}
        >
          <div className="rc-popover__inner">
            <div className="rc-popover__head">
              <div>
                {previewIng.categoryName && (
                  <p className="rc-kicker">{previewIng.categoryName}</p>
                )}
                <h3 id="rc-popover-title" className="rc-popover__title">
                  {previewIng.name}
                </h3>
              </div>
              <button
                type="button"
                className="rc-stepper__btn"
                aria-label="Close ingredient preview"
                onClick={() => previewDialogRef.current?.close()}
              >
                ×
              </button>
            </div>

            <p className="rc-popover__body">
              {previewIng.loading
                ? "Loading ingredient note…"
                : (previewIng.shortDescription ??
                  "Listed in the Gustale ingredient atlas.")}
            </p>

            {previewIng.hasPage && (
              <div className="rc-popover__foot">
                <a
                  href={`/ingredients/${previewIng.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rc-empty__link"
                >
                  {RECIPE_OPEN_INGREDIENT}
                </a>
              </div>
            )}
          </div>
        </dialog>
      )}
    </div>
  );
}
