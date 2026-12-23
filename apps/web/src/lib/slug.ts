/**
 * The site's one slug helper for place / category / technique names.
 *
 * It was a private function in PlacesList.tsx (the Places directory's
 * `/places/<slug>` links). It lives here now so the static
 * `/dishes/region/<slug>/` pages, the Places directory and the dish
 * pages' "Same region" link all derive the SAME slug from the same name.
 */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * The slug of a PLACE page, `/places/<slug>`. The page exists at the slug the
 * API computes (`slugifyPlace` in apps/api/src/routes/places.ts), and that
 * one drops an apostrophe instead of turning it into a hyphen.
 */
export const placeSlug = (name: string): string =>
  slugify(name.replace(/['’]/g, ""));
