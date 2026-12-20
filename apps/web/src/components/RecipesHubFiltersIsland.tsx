import { useMemo, useState } from "react";
import {
  filterHubRecipes,
  type HubRecipeItem,
  totalRecipeMinutes,
} from "../lib/recipesModel";
import { RECIPES_REVIEW_BADGE_UNCOOKED } from "../lib/recipesStrings";

export interface RecipesHubFiltersIslandProps {
  recipes: HubRecipeItem[];
}

export default function RecipesHubFiltersIsland({
  recipes,
}: RecipesHubFiltersIslandProps) {
  const [family, setFamily] = useState<string>("");
  const [maxMinutes, setMaxMinutes] = useState<string>("");
  const [easyOnly, setEasyOnly] = useState<boolean>(false);

  const families = useMemo(() => {
    const set = new Set<string>();
    for (const r of recipes) {
      if (r.dish.familySlug) set.add(r.dish.familySlug);
    }
    return [...set].sort();
  }, [recipes]);

  const filtered = useMemo(
    () =>
      filterHubRecipes(recipes, {
        family,
        maxMinutes: maxMinutes ? Number(maxMinutes) : null,
        easyOnly,
      }),
    [recipes, family, maxMinutes, easyOnly],
  );

  return (
    <div>
      <form
        className="rc-filters"
        aria-label="Filter recipes"
        onSubmit={(e) => e.preventDefault()}
      >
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
            {families.map((fam) => (
              <option key={fam} value={fam}>
                {fam.replace(/-/g, " ")}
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

        <label className="rc-check-label">
          <input
            type="checkbox"
            checked={easyOnly}
            onChange={(e) => setEasyOnly(e.target.checked)}
          />
          <span>Easy to source where I live</span>
        </label>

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
          <button
            type="button"
            className="rc-step__btn"
            onClick={() => {
              setFamily("");
              setMaxMinutes("");
              setEasyOnly(false);
            }}
          >
            Clear filters
          </button>
        </div>
      ) : (
        <ul className="rc-grid">
          {filtered.map((recipe) => {
            const total = totalRecipeMinutes(
              recipe.prepMinutes,
              recipe.cookMinutes,
            );
            return (
              <li key={recipe.id}>
                <a href={`/recipes/${recipe.slug}`} className="rc-card">
                  <p className="rc-card__dish">{recipe.dish.name}</p>
                  <h2 className="rc-card__title">{recipe.title}</h2>
                  <p className="rc-card__meta">
                    {recipe.servings != null
                      ? `Serves ${recipe.servings}`
                      : "Servings not listed"}
                    {total != null ? ` · ${total} min` : ""}
                  </p>
                  <p className="rc-card__badge">
                    {RECIPES_REVIEW_BADGE_UNCOOKED}
                  </p>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
