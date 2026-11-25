/**
 * Ingest an ARCHIVAL SCAN: master, published rendition, provenance, and the
 * gallery attachment.
 *
 * This is the operator path for attaching a museum or archive photograph to a
 * dish. It exists because the work is four steps that must be consistent
 * with each other, and doing them by hand is how a scan ends up published
 * without its credit, or published as a cover, or published with a
 * transformation declaration that does not describe the bytes.
 *
 * The steps, in order:
 *
 *   1. READ the authoritative source from a local file. The source is the
 *      archive's own file -- never a thumbnail, never a previously-derived
 *      rendition.
 *   2. UPLOAD the master to the PRIVATE bucket. It is never served
 *      directly.
 *   3. DERIVE the published rendition: a faithful downscale (never an
 *      upscale, never a crop) in WebP, uploaded to the PUBLIC bucket.
 *   4. RECORD the provenance: the four rights facts, the transformation
 *      declaration COMPUTED from what step 3 actually did, and the
 *      share-alike obligation.
 *   5. ATTACH it to the dish as a gallery image. Never as a cover.
 *
 * Step 4's declaration is computed, not supplied: the operator passes the
 * source and the facts, and the script works out whether a resize happened
 * and whether the encoding changed.
 *
 * Usage:
 *
 *   pnpm --filter @gustale/api exec tsx src/scripts/ingest-archival-scan.ts \
 *     --source /path/to/scan.jpg \
 *     --slug nasi-goreng \
 *     --rights-statement https://creativecommons.org/licenses/by-sa/3.0/ \
 *     --source-url https://commons.wikimedia.org/wiki/File:... \
 *     --holding-institution "Wereldmuseum Amsterdam" \
 *     --credit "Photograph by P. Massaro, 1969, CC BY-SA 3.0" \
 *     --alt-text "A woman cooking nasi goreng in a kitchen, 1969" \
 *     --share-alike "This image is licensed under CC BY-SA 3.0. Share alike: ..." \
 *     [--dry-run]
 *
 * `--dry-run` derives everything and prints what WOULD be written, touching
 * neither MinIO nor the database.
 */
import { readFile } from "node:fs/promises";
import { basename, extname } from "node:path";
import { Readable } from "node:stream";
import { randomUUID } from "node:crypto";
import { db, media, mediaAttachments, dishes } from "@gustale/db";
import { and, eq } from "drizzle-orm";
import {
  PRIVATE_BUCKET,
  PUBLIC_BUCKET,
  assertPrivateBucketIsNotPublic,
  removeObject,
  uploadStream,
} from "../lib/minio.js";
import { deriveArchivalVariant } from "../lib/archival-variant.js";
import { detectSourceMimeType } from "../lib/source-format.js";
import { MAX_ARCHIVAL_ALT_TEXT, isArchivalScan } from "../lib/archival-scan.js";
import { provenanceColumns } from "../lib/provenance-columns.js";
import {
  anyLicenceFamily,
  licenceRequiresShareAlike,
  rightsLicenceFamily,
} from "../lib/cc-licence.js";

// ─── Arguments ────────────────────────────────────────────────────────────

interface Args {
  source: string;
  slug: string;
  rightsStatement: string;
  sourceUrl: string;
  holdingInstitution: string;
  credit: string;
  altText: string;
  shareAlike: string;
  dryRun: boolean;
}

function parseArgs(argv: string[]): Args {
  const required: Record<string, string> = {};
  const flags: Record<string, boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]!;
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    if (key === "dry-run") {
      flags["dry-run"] = true;
      continue;
    }
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("--")) {
      throw new Error(`--${key} needs a value`);
    }
    required[key] = value;
    i++;
  }

  const need = (k: string): string => {
    const v = required[k];
    if (!v) throw new Error(`--${k} is required`);
    return v;
  };

  return {
    source: need("source"),
    slug: need("slug"),
    rightsStatement: need("rights-statement"),
    sourceUrl: need("source-url"),
    holdingInstitution: need("holding-institution"),
    credit: need("credit"),
    altText: need("alt-text"),
    // Share-alike is only REQUIRED for a licence that carries the
    // obligation (CC BY-SA). Requiring the flag for CC BY, CC0 or the
    // Public Domain Mark would force the operator to write a share-alike
    // statement for a licence that has none -- and it would then be
    // stored on the row, which is a false statement about the licence.
    shareAlike: required["share-alike"] ?? "",
    dryRun: flags["dry-run"] === true,
  };
}

// ─── The ingest ───────────────────────────────────────────────────────────

/**
 * The declaration values for the media row.
 *
 * The ingest command exists to write the declarations, so a database
 * without migration 0072 is a hard error: inserting a scan with no
 * declaration would be a false record, and the attach boundary would
 * (correctly) refuse to publish it later.
 */
async function declarationValuesForIngest(
  derived: { transformations: string },
  args: { shareAlike: string },
  family: string,
): Promise<Record<string, string | null>> {
  const columns = await provenanceColumns();
  const missing = ["rights_transformations", "rights_share_alike"].filter(
    (c) => !columns.includes(c),
  );
  if (missing.length > 0) {
    throw new Error(
      `This database has no ${missing.join(" or ")} column. Apply ` +
        `migration 0072_media_rights_declarations.sql before ingesting a ` +
        `scan: a scan without its declarations is a false record.`,
    );
  }
  return {
    rightsTransformations: derived.transformations,
    // The share-alike obligation is stored ONLY for a licence that
    // carries one. Writing it for CC BY, CC0 or the Public Domain
    // Mark would be a false statement about the licence on the row.
    rightsShareAlike: licenceRequiresShareAlike(family)
      ? args.shareAlike
      : null,
  };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));

  // 1. The authoritative source.
  const sourceBytes = await readFile(args.source);
  const sourceMimeType = await detectSourceMimeType(args.source, sourceBytes);
  console.log(`Source: ${args.source} (${sourceBytes.length} bytes, ${sourceMimeType})`);

  // 2/3. Derive the published rendition. This is where the guards live: the
  //      derivation refuses to upscale and refuses to crop, and it reports
  //      the transformation it actually performed.
  const derived = await deriveArchivalVariant({
    source: sourceBytes,
    sourceMimeType,
  });
  console.log(
    `Derived: ${derived.sourceWidth}x${derived.sourceHeight} → ` +
      `${derived.width}x${derived.height} ${derived.mimeType} ` +
      `(${derived.buffer.length} bytes), transformations="${derived.transformations}"`,
  );

  // The alt text must be short enough to be an alt text. The owner's rule is
  // 125 characters; the API's schema enforces it, so check it here too and
  // fail before anything is written.
  if (args.altText.length > MAX_ARCHIVAL_ALT_TEXT) {
    throw new Error(
      `The alt text is ${args.altText.length} characters; it must be ${MAX_ARCHIVAL_ALT_TEXT} or fewer.`,
    );
  }

  const provenance = {
    rightsStatement: args.rightsStatement,
    sourceUrl: args.sourceUrl,
    holdingInstitution: args.holdingInstitution,
    rightsCredit: args.credit,
  };
  //
  // EVERY field must be non-blank, not merely one of them.
  //
  // `isArchivalScan` answers "is this row an archival scan?", which is the
  // right question for the protective guards -- where a partial row must
  // still be treated as a scan. It is the WRONG question here: the script
  // is about to CREATE the row, and a row created with a whitespace-only
  // institution and credit would be published without attribution. The
  // script also writes to the database directly, so it bypasses the
  // attachment route's completeness check entirely -- which means the
  // completeness rule has to be enforced here, fully.
  const blankFields = Object.entries(provenance)
    .filter(([, value]) => value.trim().length === 0)
    .map(([name]) => name);
  if (blankFields.length > 0) {
    throw new Error(
      `The provenance is incomplete: ${blankFields.join(", ")} ` +
        `${blankFields.length === 1 ? "is" : "are"} blank. Refusing to ingest.`,
    );
  }

  // ── the licence must be a REAL, ALLOWED licence ────────────────────
  //
  // The script must apply the SAME rule the upload route applies, or the
  // script becomes a way around it. A banned licence (by-nc, by-nd,
  // by-nc-sa) or an invented one must be refused here too -- otherwise an
  // operator can publish a scan under a licence the policy forbids by
  // using this script instead of the API.
  const family = rightsLicenceFamily(args.rightsStatement);
  if (!family) {
    const real = anyLicenceFamily(args.rightsStatement);
    throw new Error(
      real
        ? `The licence "${args.rightsStatement}" is a real Creative Commons ` +
            `licence (${real}), but it is not on the §7 allowlist for an ` +
            "archival scan. Refusing to ingest."
        : `The licence "${args.rightsStatement}" is not a Creative Commons ` +
            "licence that exists. Refusing to ingest.",
    );
  }

  // The source URL must be a real http(s) URL with a HOST: it is linked from
  // the public credit line, and a bare "https://" is a link to nothing.
  let parsedSource: URL;
  try {
    parsedSource = new URL(args.sourceUrl.trim());
  } catch {
    throw new Error(
      `The source URL "${args.sourceUrl}" is not a URL; it is linked from ` +
        "the public credit line.",
    );
  }
  if (
    !/^https?:$/i.test(parsedSource.protocol) ||
    parsedSource.hostname.length === 0
  ) {
    throw new Error(
      `The source URL "${args.sourceUrl}" must be an http(s) URL with a ` +
        "host; it is linked from the public credit line.",
    );
  }

  // A BY-SA scan carries a share-alike obligation. Refusing to ingest
  // without one is the same rule the attach route enforces.
  if (licenceRequiresShareAlike(family) && !args.shareAlike.trim()) {
    throw new Error(
      "A CC BY-SA scan must record its share-alike obligation; refusing to " +
        "ingest without it.",
    );
  }

  // ── the dish must exist, BEFORE anything is written ────────────────
  //
  // Resolving the dish first means a typo in the slug cannot leave an
  // orphaned public object and a media row behind.
  const dishRows = await db
    .select({ id: dishes.id, slug: dishes.slug })
    .from(dishes)
    .where(eq(dishes.slug, args.slug))
    .limit(1);
  if (dishRows.length === 0) {
    throw new Error(
      `No dish has the slug "${args.slug}"; refusing to ingest. Nothing was ` +
        "written.",
    );
  }
  const dish = dishRows[0]!;

  if (args.dryRun) {
    console.log("\n--dry-run: nothing was written. This is what would happen:");
    console.log(`  master   → ${PRIVATE_BUCKET}/archival/<slug>-<name>`);
    console.log(`  rendition→ ${PUBLIC_BUCKET}/archival/<slug>-<name>.webp`);
    console.log(`  transformations = "${derived.transformations}"`);
    console.log(
      `  share_alike    = ${
        licenceRequiresShareAlike(family)
          ? `"${args.shareAlike}"`
          : "(not applicable to this licence)"
      }`,
    );
    console.log(`  attach to dish "${args.slug}" as role=gallery`);
    return;
  }

  // The keys carry the media id, so a re-ingest of the same file creates a
  // NEW object instead of overwriting the one an existing credit points
  // at. Overwriting would change the image under a published credit.
  //
  // The object key must be safe in a URL.
  //
  // The key is interpolated raw into the public URL (`/media/<key>`), so a
  // `#` or `?` in the filename would end the URL early: "photo#2.jpg"
  // would fetch "photo" and treat "#2.jpg" as a fragment, and "photo?x.jpg"
  // would fetch "photo" with a query string. Both would point at an object
  // that does not exist.
  //
  // So the stem is reduced to characters that are safe in a path segment
  // in a URL, and the extension is normalised to a known-safe form.
  const safeStem = (value: string): string => {
    const cleaned = value
      // Anything that is not a URL-safe filename character becomes a dash.
      .replace(/[^A-Za-z0-9._-]+/g, "-")
      // A leading dot would make a hidden file; a dash run is noise.
      .replace(/^[.-]+/, "")
      .replace(/-{2,}/g, "-")
      .replace(/-+$/, "");
    return cleaned.length > 0 ? cleaned : "scan";
  };

  const sourceStem = safeStem(basename(args.source, extname(args.source)));
  const dishStem = safeStem(args.slug);
  const stem = `${dishStem}-${sourceStem}`;
  const mediaId = randomUUID();
  const sourceExt = extname(args.source).toLowerCase();
  const masterKey = `archival/${mediaId}-${stem}${sourceExt || ".jpg"}`;
  const renditionKey = `archival/${mediaId}-${stem}.webp`;

  // ── the private bucket must not be anonymously readable ──────────────
  //
  // The API checks this before it writes the PUBLIC bucket's policy, and
  // refuses to start when the private bucket grants anonymous access. This
  // CLI is a separate process, so it does not pass through that check: it
  // would otherwise upload a MASTER into a bucket that anyone can read.
  //
  // A master is the archive's original, with no credit line and no
  // rendition. If it is anonymously readable, the archive's object is
  // downloadable with nothing attached to it -- which is exactly what the
  // private bucket exists to prevent.
  //
  // The check is fatal, not a warning. There is no safe way to continue.
  await assertPrivateBucketIsNotPublic();

  // ── the write phase ──────────────────────────────────────────────────
  //
  // From here on, anything that goes wrong must not leave a half-published
  // scan behind. The two failure modes that matter:
  //
  //   * the objects are uploaded but the database write fails -> the
  //     PUBLIC rendition is anonymously readable with no credit line and
  //     no row pointing at it. It must be removed.
  //   * the media row is written but the attachment fails -> a row with
  //     no gallery entry. The objects are removed and the row is deleted.
  //
  // The cleanup is best-effort: a failure to clean up must not mask the
  // original error, so it is reported rather than thrown.
  let masterUploaded = false;
  let renditionUploaded = false;
  // Whether the media row was COMMITTED. The row and the objects must be
  // torn down together: a row that points at a deleted object is a broken
  // gallery entry, and an object with no row is an anonymous image with
  // no credit line. Neither is acceptable, so the cleanup has to know
  // about both.
  let rowCommitted = false;

  try {
    // 2. The master goes to the PRIVATE bucket.
    await uploadStream(
      PRIVATE_BUCKET,
      masterKey,
      Readable.from(sourceBytes),
      sourceBytes.length,
      sourceMimeType,
    );
    masterUploaded = true;
    console.log(`Master → ${PRIVATE_BUCKET}/${masterKey}`);

    // 3. The published rendition goes to the PUBLIC bucket.
    await uploadStream(
      PUBLIC_BUCKET,
      renditionKey,
      Readable.from(derived.buffer),
      derived.buffer.length,
      derived.mimeType,
    );
    renditionUploaded = true;
    console.log(`Rendition → ${PUBLIC_BUCKET}/${renditionKey}`);

    // 4. The media row, with the provenance and the COMPUTED declaration.
    //
    //    The row is written with the id we generated, so the object keys
    //    and the row agree without a second round trip.
    //
    //    The row and the attachment go in ONE transaction: a row with no
    //    gallery entry is a scan that is stored but never shown, which is
    //    a state nobody wants and which the transaction makes impossible.
    await db.transaction(async (tx) => {
      await tx.insert(media).values({
        id: mediaId,
        storageKey: masterKey,
        mimeType: sourceMimeType,
        byteSize: sourceBytes.length,
        width: derived.sourceWidth,
        height: derived.sourceHeight,
        altText: args.altText,
        credit: args.credit,
        // The `license` column holds the LICENCE URI. It used to hold the
        // share-alike sentence, which made the column wrong for every
        // licence and put a licence URL nowhere near the field that
        // records it.
        license: args.rightsStatement,
        variants: { [String(derived.width)]: renditionKey },
        ...provenance,
        // The two DECLARATION columns. The whole point of this command is
        // to write them, so a database without migration 0072 is a hard
        // error here -- not something to work around by inserting a
        // scan with no declaration, which would be a false record.
        ...(await declarationValuesForIngest(derived, args, family)),
      });

      // 5. Attach it as a GALLERY image. Never as a cover: a scan is an
      //    archive's object shown alongside the dish, not the dish's
      //    photograph.
      await tx.insert(mediaAttachments).values({
        mediaId,
        targetType: "dish",
        targetId: dish.id,
        role: "gallery",
        position: 0,
      });
    });
    rowCommitted = true;
    console.log(`Media row → ${mediaId}`);
    console.log(`Attached to "${args.slug}" as role=gallery`);
  } catch (err) {
    console.error("\nThe ingest FAILED. Cleaning up what was written.");

    // The row goes FIRST. Once the objects are gone, a surviving row would
    // point at nothing; removing the row first means the gallery can never
    // show a broken entry, even if the object removal fails.
    if (rowCommitted) {
      await db
        .delete(media)
        .where(eq(media.id, mediaId))
        .catch((e) =>
          console.error(`  could not remove the media row: ${String(e)}`),
        );
    }
    if (renditionUploaded) {
      await removeObject(PUBLIC_BUCKET, renditionKey).catch((e) =>
        console.error(`  could not remove the rendition: ${String(e)}`),
      );
    }
    if (masterUploaded) {
      await removeObject(PRIVATE_BUCKET, masterKey).catch((e) =>
        console.error(`  could not remove the master: ${String(e)}`),
      );
    }
    throw err;
  }

  console.log("\nDone.");
}



main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
