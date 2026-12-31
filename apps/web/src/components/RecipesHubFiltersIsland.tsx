import { useMemo, useState } from "react";
import {
  buildCoverSrcSet,
  filterHubRecipes,
  formatDuration,
  type HubRecipeItem,
  hasSourcingData,
  totalRecipeMinutes,
} from "../lib/recipesModel";
import {
  DIFFICULTY_LABELS,
  RECIPES_REVIEW_BADGE_COOKED_PREFIX,
  RECIPES_REVIEW_BADGE_UNCOOKED,
} from "../lib/recipesStrings";

export interface RecipesHubFiltersIslandProps {
  recipes: HubRecipeItem[];
}

export default function RecipesHubFiltersIsland({
  recipes,
}: RecipesHubFiltersIslandProps) {
  const [query, setQuery] = useState<string>("");
  const [family, setFamily] = useState<string>("");
  const [maxMinutes, setMaxMinutes] = useState<string>("");
  const [difficulty, setDifficulty] = useState<string>("");
  const [easyOnly, setEasyOnly] = useState<boolean>(false);

  const families = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of recipes) {
      if (r.dish.familySlug) {
        map.set(
          r.dish.familySlug,
          r.dish.familyName ?? r.dish.familySlug.replace(/-/g, " "),
        );
      }
    }
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [recipes]);

  const hasDifficulties = useMemo(
    () => recipes.some((r) => Boolean(r.difficulty)),
    [recipes],
  );

  // A filter that can only answer "nothing" is not offered. This one comes
  // back by itself with the first recipe that carries a sourcing rating.
  const hasSourcing = useMemo(() => hasSourcingData(recipes), [recipes]);

  const filtered = useMemo(
    () =>
      filterHubRecipes(recipes, {
        query,
        family,
        maxMinutes: maxMinutes ? Number(maxMinutes) : null,
        difficulty,
        easyOnly,
      }),
    [recipes, query, family, maxMinutes, difficulty, easyOnly],
  );

  function clearFilters() {
    setQuery("");
    setFamily("");
    setMaxMinutes("");
    setDifficulty("");
    setEasyOnly(false);
  }

  return (
    <div>
      <form
        className="rc-filters"
        aria-label="Filter recipes"
        onSubmit={(e) => e.preventDefault()}
      >
        <div className="rc-filter-field rc-filter-field--search">
          <label htmlFor="rc-filter-search" className="rc-filter-label">
            Search
          </label>
          <input
            id="rc-filter-search"
            type="search"
            className="rc-input"
            placeholder="Dish or recipe name"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="rc-filter-field">
          <label htmlFor="rc-filter-family" className="rc-filter-label">
            Dish family
          </label>
          <select
            id="rc-filter-family"
            className="rc-select"
            value={family}
            onChange={(e) => setFamily(e.target.value)}
          >
            <option value="">All families</option>
            {families.map(([slug, name]) => (
              <option key={slug} value={slug}>
                {name}
              </option>
            ))}
          </select>
        </div>

        <div className="rc-filter-field">
          <label htmlFor="rc-filter-time" className="rc-filter-label">
            Time
          </label>
          <select
            id="rc-filter-time"
            className="rc-select"
            value={maxMinutes}
            onChange={(e) => setMaxMinutes(e.target.value)}
          >
            <option value="">Any time</option>
            <option value="30">30 min or less</option>
            <option value="60">60 min or less</option>
            <option value="120">2 hours or less</option>
          </select>
        </div>

        {hasDifficulties && (
          <div className="rc-filter-field">
            <label htmlFor="rc-filter-difficulty" className="rc-filter-label">
              Difficulty
            </label>
            <select
              id="rc-filter-difficulty"
              className="rc-select"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
            >
              <option value="">Any</option>
              <option value="simple">{DIFFICULTY_LABELS.simple}</option>
              <option value="moderate">{DIFFICULTY_LABELS.moderate}</option>
              <option value="demanding">{DIFFICULTY_LABELS.demanding}</option>
            </select>
          </div>
        )}

        {hasSourcing && (
          <label className="rc-check-label">
            <input
              type="checkbox"
              checked={easyOnly}
              onChange={(e) => setEasyOnly(e.target.checked)}
            />
            <span>Easy to source where I live</span>
          </label>
        )}

        <p className="rc-filter-count" aria-live="polite">
          {filtered.length} of {recipes.length} recipe
          {recipes.length === 1 ? "" : "s"}
        </p>
      </form>

      {filtered.length === 0 ? (
        <div className="rc-empty" role="status">
          <h2 className="rc-empty__title">No recipes match those filters</h2>
          <p className="rc-empty__body">
            Clear a filter to see the full published list.
          </p>
          <button type="button" className="rc-step__btn" onClick={clearFilters}>
            Clear filters
          </button>
        </div>
      ) : (
        <ul className="rc-grid">
          {filtered.map((recipe) => {
            const total = totalRecipeMinutes(
              recipe.prepMinutes,
              recipe.cookMinutes,
              recipe.totalMinutes,
            );
            const isCooked =
              recipe.kitchenTested?.status === "cooked" &&
              Boolean(recipe.kitchenTested.cookedOn);
            const statusText = isCooked
              ? `${RECIPES_REVIEW_BADGE_COOKED_PREFIX}${recipe.kitchenTested?.cookedOn}`
              : RECIPES_REVIEW_BADGE_UNCOOKED;
            const srcSet = buildCoverSrcSet(recipe.cover?.variantsUrls);
            return (
              <li key={recipe.id}>
                <a href={`/recipes/${recipe.slug}`} className="rc-card">
                  {recipe.cover?.publicUrl && (
                    <div className="rc-card__media">
                      <img
                        src={recipe.cover.publicUrl}
                        srcSet={srcSet}
                        sizes="(min-width: 1080px) 360px, (min-width: 680px) 50vw, 100vw"
                        alt={recipe.cover.altText ?? recipe.dish.name}
                        width={recipe.cover.width ?? undefined}
                        height={recipe.cover.height ?? undefined}
                        loading="lazy"
                        decoding="async"
                      />
                    </div>
                  )}
                  <div className="rc-card__body">
                    <p className="rc-card__dish">{recipe.dish.name}</p>
                    <h2 className="rc-card__title">{recipe.title}</h2>
                    <p className="rc-card__meta">
                      {recipe.servings != null
                        ? `Serves ${recipe.servings}`
                        : "Servings not listed"}
                      {total != null ? ` · ${formatDuration(total)}` : ""}
                      {recipe.difficulty
                        ? ` · ${DIFFICULTY_LABELS[recipe.difficulty]}`
                        : ""}
                    </p>
                    <p
                      className={
                        isCooked
                          ? "rc-card__badge rc-card__badge--cooked"
                          : "rc-card__badge"
                      }
                    >
                      {statusText}
                    </p>
                  </div>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
