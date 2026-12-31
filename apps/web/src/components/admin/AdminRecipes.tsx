/**
 * The recipes of the admin: the list, the draft as it will read, and one
 * button to publish it.
 *
 * Whether the button works is decided by the API and the database, not here:
 * it needs the publish credential and a source behind every line. When they
 * refuse, their reason is shown.
 */
import { useCallback, useEffect, useState } from "react";
import type {
  RecipeIngredient,
  RecipeSentence,
  RecipeSource,
} from "../../lib/recipes";
import { pickRecipeLines, type RecipeTextField } from "../../lib/recipesModel";
import {
  RECIPE_BEFORE_TITLE,
  RECIPE_FAILURES_TITLE,
  RECIPE_KEEPING_TITLE,
  RECIPE_KEY_MOMENTS_TITLE,
  RECIPE_VARIATIONS_TITLE,
} from "../../lib/recipesStrings";

interface AdminRecipe {
  slug: string;
  title: string;
  dish: { slug: string; name: string };
  servings: number | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
  isLive: boolean;
  confidence: "high" | "medium" | "low";
}

interface AdminRecipeDetail {
  recipe: AdminRecipe & {
    sentences: RecipeSentence[];
    ingredients: RecipeIngredient[];
  };
  sources: RecipeSource[];
}

const LANGUAGES: Record<string, string> = {
  en: "English",
  es: "Español",
  ca: "Valencià",
};

const SECTIONS: { field: RecipeTextField; title: string; ordered?: boolean }[] =
  [
    { field: "precondition", title: RECIPE_BEFORE_TITLE },
    { field: "key_moment", title: RECIPE_KEY_MOMENTS_TITLE },
    { field: "step", title: "Method", ordered: true },
    { field: "failure", title: RECIPE_FAILURES_TITLE },
    { field: "variation", title: RECIPE_VARIATIONS_TITLE },
    { field: "note", title: "Notes" },
    { field: "keeping", title: RECIPE_KEEPING_TITLE },
    { field: "evidence", title: "What is certain" },
  ];

async function call<T>(path: string, method = "GET"): Promise<T> {
  const res = await fetch(path, { method, credentials: "include" });
  const body = (await res.json().catch(() => null)) as
    | (T & { message?: string })
    | null;
  if (res.status === 401) throw new Error("Sign in as an admin first.");
  if (!res.ok || !body) {
    throw new Error(body?.message ?? `The API answered ${res.status}.`);
  }
  return body;
}

export function AdminRecipes() {
  const [recipes, setRecipes] = useState<AdminRecipe[] | null>(null);
  const [slug, setSlug] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminRecipeDetail | null>(null);
  const [language, setLanguage] = useState("en");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await call<{ recipes: AdminRecipe[] }>("/api/admin/recipes");
      setRecipes(res.recipes);
    } catch (e) {
      setRecipes([]);
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!slug) return;
    let current = true;
    setDetail(null);
    call<AdminRecipeDetail>(`/api/admin/recipes/${encodeURIComponent(slug)}`)
      .then((res) => {
        if (current) setDetail(res);
      })
      .catch((e) => {
        if (current) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      current = false;
    };
  }, [slug]);

  async function publish(recipe: AdminRecipe) {
    if (!window.confirm(`Put “${recipe.title}” on gustale.com for everyone?`)) {
      return;
    }
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      await call(
        `/api/admin/recipes/${encodeURIComponent(recipe.slug)}/publish`,
        "POST",
      );
      setDone(
        `“${recipe.title}” is published. Its page appears after the next rebuild of the site.`,
      );
      setDetail((d) =>
        d ? { ...d, recipe: { ...d.recipe, isLive: true } } : d,
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const languages = [
    ...new Set(detail?.recipe.sentences.map((s) => s.locale) ?? []),
  ].sort();
  const { lines } = pickRecipeLines(detail?.recipe.sentences ?? [], language);

  return (
    <div className="a-recipes">
      {error && (
        <p className="a-tr__error" role="alert">
          {error}
        </p>
      )}
      {done && <p role="status">{done}</p>}

      {recipes === null && <p>Loading the recipes…</p>}
      {recipes?.length === 0 && !error && <p>There are no recipes yet.</p>}

      {recipes && recipes.length > 0 && (
        <ul className="a-recipes__list">
          {recipes.map((r) => (
            <li key={r.slug}>
              <button
                type="button"
                className="a-recipes__row"
                aria-pressed={r.slug === slug}
                onClick={() => {
                  setError(null);
                  setDone(null);
                  setSlug(r.slug);
                }}
              >
                <span className="a-recipes__title">{r.title}</span>
                <span className="a-recipes__meta">{r.dish.name}</span>
                <span
                  className={`a-badge ${r.isLive ? "a-badge--published" : "a-badge--draft"}`}
                >
                  <span className="a-badge__dot" aria-hidden="true" />
                  {r.isLive ? "Published" : "Draft"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {slug && !detail && !error && <p>Loading the recipe…</p>}

      {detail && (
        <article className="a-recipes__preview">
          <h2>{detail.recipe.title}</h2>
          <p className="a-recipes__meta">
            Serves {detail.recipe.servings ?? "?"} ·{" "}
            {(detail.recipe.prepMinutes ?? 0) +
              (detail.recipe.cookMinutes ?? 0)}{" "}
            min · confidence {detail.recipe.confidence} ·{" "}
            {detail.sources.length} sources
          </p>

          <div className="a-recipes__actions">
            {detail.recipe.isLive ? (
              <a
                className="a-btn a-btn--ghost"
                href={`/recipes/${detail.recipe.slug}`}
              >
                Open the page
              </a>
            ) : (
              <button
                type="button"
                className="a-btn a-btn--accent"
                disabled={busy || detail.recipe.confidence === "low"}
                onClick={() => void publish(detail.recipe)}
              >
                {busy ? "Publishing…" : "Publish"}
              </button>
            )}
            {languages.map((code) => (
              <button
                key={code}
                type="button"
                className="a-btn a-btn--ghost"
                aria-pressed={language === code}
                onClick={() => setLanguage(code)}
              >
                {LANGUAGES[code] ?? code}
              </button>
            ))}
          </div>

          {lines("intro").map((l) => (
            <p key={l.text}>{l.text}</p>
          ))}

          <h3>Ingredients</h3>
          <ul>
            {detail.recipe.ingredients.map((i) => (
              <li key={i.id}>
                {[i.quantity, i.unit, i.ingredient.name]
                  .filter(Boolean)
                  .join(" ")}
                {i.preparationNote ? ` (${i.preparationNote})` : ""}
                {i.isOptional ? " · optional" : ""}
              </li>
            ))}
          </ul>

          {SECTIONS.map(({ field, title, ordered }) => {
            const items = lines(field);
            if (items.length === 0) return null;
            const List = ordered ? "ol" : "ul";
            return (
              <section key={field}>
                <h3>{title}</h3>
                <List>
                  {items.map((l) => (
                    <li key={l.text}>{l.text}</li>
                  ))}
                </List>
              </section>
            );
          })}

          <h3>Sources</h3>
          <ul>
            {detail.sources.map((s) => (
              <li key={s.id}>
                {s.publisher ? `${s.publisher}: ` : ""}
                {s.url ? (
                  <a href={s.url} target="_blank" rel="noopener noreferrer">
                    {s.title}
                  </a>
                ) : (
                  s.title
                )}
                {s.year ? `, ${s.year}` : ""} · {s.lines}{" "}
                {s.lines === 1 ? "line" : "lines"}
              </li>
            ))}
          </ul>
        </article>
      )}
    </div>
  );
}
