/**
 * The drawings of the ingredients.
 *
 * They are files of the site, not uploads: `src/assets/ingredients/` holds
 * `<slug>-680.webp`, `<slug>-1152.webp` and `<slug>.json` for each one, and
 * a merge puts them live. `scripts/take-ingredient-drawings.py` brings them
 * in; `ingredientDrawings.test.ts` checks that every set is complete.
 */

interface DrawingNote {
  alt: string;
  model: string;
}

export interface IngredientDrawing {
  publicUrl: string;
  variantsUrls: Record<string, string>;
  width: number;
  height: number;
  altText: string;
  credit: string;
}

const files = import.meta.glob<string>("../assets/ingredients/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});
const notes = import.meta.glob<DrawingNote>("../assets/ingredients/*.json", {
  eager: true,
  import: "default",
});

export function ingredientDrawing(slug: string): IngredientDrawing | null {
  const base = `../assets/ingredients/${slug}`;
  const note = notes[`${base}.json`];
  const small = files[`${base}-680.webp`];
  const large = files[`${base}-1152.webp`];
  if (!note || !small || !large) return null;
  return {
    publicUrl: large,
    variantsUrls: { "680": small, "1152": large },
    width: 1152,
    height: 864,
    altText: note.alt,
    // The same words as under the drawings of the dishes.
    credit: `AI-generated illustration (${note.model})`,
  };
}
