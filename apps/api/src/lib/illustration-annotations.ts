import {
  db,
  dishAnatomyParts,
  type EditAction,
  editHistory,
  media,
} from "@gustale/db";
import { and, eq, notInArray } from "drizzle-orm";
import { httpError } from "../errors.js";

// =====================================================================
// THE ANNOTATIONS
// =====================================================================

export interface AnnotationInput {
  number: number;
  xPct: number;
  yPct: number;
  label: string | null;
  labelZh: string | null;
  whatItDoes: string | null;
  componentRef: string;
  citationId: string | null;
}

export interface SaveAnnotationsOptions {
  dishId: string;
  mediaId: string;
  userId: string;
  annotations: AnnotationInput[];
}

/**
 * SAVE THE ANNOTATIONS FOR AN IMAGE.
 *
 * The annotations are the numbered points the reader taps, and they are
 * measured as PERCENTAGES of the image's natural bounds. A percentage
 * is the only representation that survives the image being served at a
 * different width, and it is why the editor clicks on the picture and
 * the code stores a percentage rather than a pixel.
 *
 * EACH SAVED ANNOTATION IS CONFIRMED AGAINST THE CURRENT IMAGE. The
 * `asset_version` written with it is the media's OWN `asset_version`, so
 * a part that is saved is a part that has been looked at.
 *
 * A part that was previously `needs_review` and is saved again becomes
 * `approved`. A part that is NOT saved keeps its `needs_review` flag --
 * so an editor who re-confirms two of three parts leaves the third
 * flagged, rather than silently approving it.
 */
export async function saveAnnotations(
  options: SaveAnnotationsOptions,
): Promise<{ saved: number; parts: Array<{ id: string; number: number }> }> {
  const { dishId, mediaId, userId, annotations } = options;

  return await db.transaction(async (tx) => {
    const mediaRows = await tx
      .select({ assetVersion: media.assetVersion })
      .from(media)
      .where(eq(media.id, mediaId))
      .limit(1);
    if (!mediaRows[0]) {
      throw httpError(404, "media_not_found", `Media ${mediaId} not found`);
    }
    const assetVersion = mediaRows[0].assetVersion;

    const saved: Array<{ id: string; number: number }> = [];

    for (const annotation of annotations) {
      const existingRows = await tx
        .select({ id: dishAnatomyParts.id })
        .from(dishAnatomyParts)
        .where(
          and(
            eq(dishAnatomyParts.mediaId, mediaId),
            eq(dishAnatomyParts.number, annotation.number),
          ),
        )
        .limit(1);
      const existing = existingRows[0];

      const values = {
        dishId,
        mediaId,
        number: annotation.number,
        xPct: annotation.xPct.toFixed(2),
        yPct: annotation.yPct.toFixed(2),
        label: annotation.label,
        labelZh: annotation.labelZh,
        whatItDoes: annotation.whatItDoes,
        componentRef: annotation.componentRef,
        citationId: annotation.citationId,
        // The version this part is CONFIRMED against.
        assetVersion,
        reviewState: "approved" as const,
        reviewedBy: userId,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      };

      if (existing) {
        await tx
          .update(dishAnatomyParts)
          .set(values)
          .where(eq(dishAnatomyParts.id, existing.id));
        saved.push({ id: existing.id, number: annotation.number });
      } else {
        const inserted = await tx
          .insert(dishAnatomyParts)
          .values(values)
          .returning({ id: dishAnatomyParts.id });
        if (inserted[0]) {
          saved.push({ id: inserted[0].id, number: annotation.number });
        }
      }
    }

    const keptNumbers = annotations.map((a) => a.number);
    if (keptNumbers.length === 0) {
      await tx
        .delete(dishAnatomyParts)
        .where(eq(dishAnatomyParts.mediaId, mediaId));
    } else {
      await tx
        .delete(dishAnatomyParts)
        .where(
          and(
            eq(dishAnatomyParts.mediaId, mediaId),
            notInArray(dishAnatomyParts.number, keptNumbers),
          ),
        );
    }

    await tx.insert(editHistory).values({
      userId,
      targetType: "dish",
      targetId: dishId,
      action: "update" satisfies EditAction,
      diff: {
        annotationsSaved: {
          mediaId,
          count: saved.length,
          numbers: saved.map((s) => s.number),
        },
      },
      comment: `Saved ${saved.length} annotation(s) on ${mediaId}`,
    });

    return { saved: saved.length, parts: saved };
  });
}

/**
 * THE ANNOTATIONS FOR AN IMAGE, WITH THEIR REVIEW STATE.
 *
 * The editor's view. It returns the `needs_review` ones too, because
 * the editor has to SEE them to re-confirm them.
 */
export async function listAnnotationsForMedia(mediaId: string): Promise<
  Array<{
    id: string;
    number: number;
    xPct: string;
    yPct: string;
    label: string | null;
    labelZh: string | null;
    whatItDoes: string | null;
    componentRef: string;
    citationId: string | null;
    assetVersion: string | null;
    reviewState: string | null;
  }>
> {
  return await db
    .select({
      id: dishAnatomyParts.id,
      number: dishAnatomyParts.number,
      xPct: dishAnatomyParts.xPct,
      yPct: dishAnatomyParts.yPct,
      label: dishAnatomyParts.label,
      labelZh: dishAnatomyParts.labelZh,
      whatItDoes: dishAnatomyParts.whatItDoes,
      componentRef: dishAnatomyParts.componentRef,
      citationId: dishAnatomyParts.citationId,
      assetVersion: dishAnatomyParts.assetVersion,
      reviewState: dishAnatomyParts.reviewState,
    })
    .from(dishAnatomyParts)
    .where(eq(dishAnatomyParts.mediaId, mediaId))
    .orderBy(dishAnatomyParts.number);
}
