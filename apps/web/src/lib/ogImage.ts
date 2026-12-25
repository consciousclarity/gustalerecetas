import type { DishCover, DishMediaAttachment } from "../types/dish";

export type DishCoverLike =
  | Pick<
      DishMediaAttachment,
      "publicUrl" | "width" | "height" | "altText" | "mimeType"
    >
  | Pick<DishCover, "publicUrl" | "width" | "height" | "altText">;

export interface ResolvedOgImage {
  url: string;
  width: number | null;
  height: number | null;
  alt: string;
}

export const DEFAULT_OG_IMAGE_PATH = "/og-default.png";
export const DEFAULT_OG_IMAGE_WIDTH = 1200;
export const DEFAULT_OG_IMAGE_HEIGHT = 630;
export const DEFAULT_OG_IMAGE_ALT = "Gustale — an open atlas of food";

function isSvgUrl(url: string): boolean {
  const clean = url.split(/[?#]/, 1)[0] ?? "";
  return clean.toLowerCase().endsWith(".svg");
}

function toAbsoluteUrl(url: string, siteOrigin: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  const origin = siteOrigin.replace(/\/+$/, "");
  const path = url.startsWith("/") ? url : `/${url}`;
  return `${origin}${path}`;
}

/**
 * Resolve the unedited cover photograph of a dish for Open Graph metadata.
 *
 * Returns null when the dish has no raster cover photo (so the layout falls
 * back to the site's 1200x630 PNG). Never overlays text/logos (CC BY-SA covers)
 * and never returns an SVG URL.
 */
export function resolveDishOgImage(
  coverImage: DishCoverLike | null | undefined,
  media: readonly DishMediaAttachment[] | null | undefined,
  dishName: string,
  siteOrigin: string,
): ResolvedOgImage | null {
  const candidate =
    coverImage ??
    media?.find((m) => m.role === "cover" && Boolean(m.publicUrl)) ??
    null;

  if (!candidate?.publicUrl) return null;
  const mime = "mimeType" in candidate ? candidate.mimeType : null;
  if (
    mime?.toLowerCase() === "image/svg+xml" ||
    isSvgUrl(candidate.publicUrl)
  ) {
    return null;
  }

  const width =
    typeof candidate.width === "number" && candidate.width > 0
      ? Math.round(candidate.width)
      : null;
  const height =
    typeof candidate.height === "number" && candidate.height > 0
      ? Math.round(candidate.height)
      : null;

  return {
    url: toAbsoluteUrl(candidate.publicUrl, siteOrigin),
    width,
    height,
    alt: candidate.altText?.trim() || dishName.trim() || DEFAULT_OG_IMAGE_ALT,
  };
}
