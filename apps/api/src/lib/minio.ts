/**
 * MinIO / S3 client wrapper for gustale media storage.
 *
 * Two buckets are configured (env-driven):
 *   - `gustale-public`  — anonymous-download. CDN-fronted reads (public gallery
 *                         images served directly by Caddy/nginx).
 *   - `gustale-media`   — private. Original uploads, accessed only via signed
 *                         URLs (15-min expiry). Thumbnails/derivatives can live
 *                         here too.
 *
 * The MinIO client is created lazily on first use and reused for the process
 * lifetime. The underlying `minio` package manages its own connection pool.
 *
 * Why a wrapper instead of using the raw client everywhere:
 *   - Single source of truth for the bucket/env wiring (single set of env
 *     vars, single retry policy, single error mapping).
 *   - Routes never see `Client` — they get narrow verbs (upload, presign,
 *     stat, remove) so route code stays focused on business logic.
 *   - All MinIO failures become `MediaStorageError`, which the centralized
 *     error handler maps to a structured 500 (with traceId). Routes don't
 *     need to know about AWS error shapes.
 */
import type { Readable } from "node:stream";
import { Client as MinioClient } from "minio";
import sharp from "sharp";
import { env } from "../env.js";

// Derive the return type of putObject without importing UploadedObjectInfo
// (it's not re-exported from the package root in minio@8).
type PutObjectResult = Awaited<ReturnType<MinioClient["putObject"]>>;

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/**
 * Thrown by all storage helpers on transient or unrecoverable failures.
 * Routes catch this (or rely on the centralized handler) and return a 5xx.
 *
 * `cause` carries the original error for Pino structured logging.
 */
export class MediaStorageError extends Error {
  public readonly code: string;
  public override readonly cause?: unknown;

  constructor(code: string, message: string, cause?: unknown) {
    super(message);
    this.name = "MediaStorageError";
    this.code = code;
    if (cause !== undefined) this.cause = cause;
  }
}

// ---------------------------------------------------------------------------
// Timeouts
// ---------------------------------------------------------------------------

/**
 * How long the boot-time bucket check may take before it is treated as a
 * failure. The MinIO client sets no request timeout, so against an
 * unreachable endpoint the promise never settles on its own.
 *
 * The boot path calls `ensureBuckets()` and CATCHES the failure on purpose,
 * so the server still starts in degraded mode with a warning. Without a
 * bound, that catch never fires — the boot simply hangs, which is the
 * opposite of what the catch was written to achieve.
 */
const BUCKET_CHECK_TIMEOUT_MS = 5_000;

/**
 * Reject with `message` if `promise` has not settled within `ms`.
 *
 * The timer is cleared on settle, so a fast promise does not keep the
 * event loop alive for the remainder of the timeout.
 */
async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  message: string,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(message)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// Client (lazy singleton)
// ---------------------------------------------------------------------------

let _client: MinioClient | null = null;

/**
 * Return the process-wide MinIO client. Created on first use.
 *
 * The endpoint URL is stripped of any trailing slash (MinIO is strict about
 * this), and the port is parsed separately (MinIO SDK expects `useSSL` + port,
 * not a full URL).
 */
export function getClient(): MinioClient {
  if (_client) return _client;

  const endpoint = new URL(env.MINIO_ENDPOINT);
  const useSSL = endpoint.protocol === "https:";
  const port = endpoint.port ? Number(endpoint.port) : useSSL ? 443 : 80;

  _client = new MinioClient({
    endPoint: endpoint.hostname,
    port,
    useSSL,
    accessKey: env.MINIO_ACCESS_KEY,
    secretKey: env.MINIO_SECRET_KEY,
  });

  return _client;
}

// ---------------------------------------------------------------------------
// Bucket helpers
// ---------------------------------------------------------------------------

export const PUBLIC_BUCKET = env.MINIO_BUCKET_PUBLIC; // 'gustale-public'
export const PRIVATE_BUCKET = env.MINIO_BUCKET_PRIVATE; // 'gustale-media'

// The two buckets MUST be different.
//
// The public bucket carries a policy that grants ANONYMOUS GetObject, and
// the private bucket holds the archival MASTERS. If both names were
// configured to the same bucket, `ensurePublicBucketPolicy` would grant
// anonymous read on the very bucket the masters are written to -- and every
// master would be downloadable by anyone who could guess or list the key.
//
// No route-level guard can prevent this: MinIO serves those objects
// directly, past the API and past the signed-URL check that refuses to
// presign an archival master. The only place this can be caught is here,
// at boot, before any master is written.
//
// This throws at MODULE LOAD, so the process cannot start in that state.
//
// The check is skipped when either name is missing. An absent bucket name
// is a configuration error that the environment schema reports, and this
// module must stay importable in contexts where the storage environment is
// not loaded (a unit test that only exercises the database, for instance).
// What must never happen is a DELIBERATE collision of two real names.
if (
  PUBLIC_BUCKET !== undefined &&
  PRIVATE_BUCKET !== undefined &&
  PUBLIC_BUCKET === PRIVATE_BUCKET
) {
  throw new Error(
    `MINIO_BUCKET_PUBLIC and MINIO_BUCKET_PRIVATE must be different ` +
      `buckets, but both are "${PUBLIC_BUCKET}". The public bucket is ` +
      `readable by anyone; the private bucket holds archival masters.`,
  );
}

/**
 * Returns true if both buckets exist. Used by health/diagnostic endpoints
 * and by the boot-time check (see `ensureBuckets`).
 *
 * The check is BOUNDED. The MinIO client has no request timeout of its own,
 * so against an unreachable endpoint the promise never settles: the socket
 * waits for the OS TCP timeout, which on this host is minutes. A boot-time
 * check that can hang forever defeats its own purpose, which is to let the
 * server start in degraded mode. `BUCKET_CHECK_TIMEOUT_MS` bounds it.
 */
export async function bucketsExist(): Promise<{
  publicBucket: boolean;
  privateBucket: boolean;
}> {
  const client = getClient();
  try {
    const [pub, priv] = await Promise.all([
      withTimeout(
        client.bucketExists(PUBLIC_BUCKET),
        BUCKET_CHECK_TIMEOUT_MS,
        "the public bucket check timed out",
      ),
      withTimeout(
        client.bucketExists(PRIVATE_BUCKET),
        BUCKET_CHECK_TIMEOUT_MS,
        "the private bucket check timed out",
      ),
    ]);
    return { publicBucket: pub, privateBucket: priv };
  } catch (err) {
    throw new MediaStorageError(
      "bucket_check_failed",
      "Could not check bucket existence",
      err,
    );
  }
}

/**
 * Idempotently create the configured buckets if they don't exist.
 * Called once at API boot. Safe to call repeatedly.
 */
export async function ensureBuckets(): Promise<void> {
  const client = getClient();
  try {
    const exists = await bucketsExist();
    if (!exists.publicBucket) {
      await client.makeBucket(PUBLIC_BUCKET, "us-east-1");
    }
    if (!exists.privateBucket) {
      await client.makeBucket(PRIVATE_BUCKET, "us-east-1");
    }
    // The public bucket must be anonymously readable, or every published
    // rendition 403s. This was DEAD CODE until 2026-11-24: the function
    // existed and was documented as "idempotent — safe to call on every API
    // boot", but nothing called it. The buckets were created without a
    // policy, so the public surface only worked on an environment where an
    // operator had fixed it by hand.
    //
    // The policy grants anonymous GET on the PUBLIC bucket only. The
    // PRIVATE bucket is never given one, so an archival master stays
    // unreachable without a signed URL.
    // The PRIVATE bucket must NOT be anonymously readable.
    //
    // This check comes FIRST, before the public bucket's policy is written.
    //
    // The order matters. `ensurePublicBucketPolicy` performs a network
    // write, and a failure there is a transient condition that the caller
    // treats as a degraded boot. If the public write came first and it
    // failed, the private check would never run -- and the one failure
    // that must never be tolerated would be the one most likely to be
    // skipped.
    //
    // `ensurePublicBucketPolicy` grants anonymous GET on the PUBLIC bucket.
    // Nothing used to check the PRIVATE bucket's policy, so an operator who
    // had "fixed" a bucket by hand -- or a policy left over from an earlier
    // configuration -- could have left `gustale-media` anonymously
    // readable. Every archival MASTER would then be downloadable without a
    // signed URL, with no credit line, and nothing would say so.
    //
    // The check is the mirror of the one below: the public bucket must be
    // open, the private bucket must be closed.
    await assertPrivateBucketIsNotPublic();

    await ensurePublicBucketPolicy();
  } catch (err) {
    // A private bucket that is anonymously readable is NOT a bucket-setup
    // failure. It is a security condition, and it must reach the caller
    // with its own code, so the server can refuse to start instead of
    // degrading to a warning.
    if (
      err instanceof MediaStorageError &&
      err.code === "private_bucket_is_public"
    ) {
      throw err;
    }
    throw new MediaStorageError(
      "bucket_create_failed",
      "Could not ensure buckets",
      err,
    );
  }
}

/**
 * Fail loudly if the private bucket grants anonymous access.
 *
 * A bucket policy is a JSON document. The dangerous shape is a statement
 * whose Effect is "Allow" and whose Principal is "*" (or {"AWS": ["*"]}).
 * A Resource of "*" means the whole bucket.
 *
 * The check is deliberately conservative: it looks for an Allow for a
 * wildcard principal on ANY resource in the bucket's policy. A policy that
 * grants anonymous access to even one object in the private bucket is
 * wrong -- the private bucket holds masters and nothing else -- so it is
 * refused rather than reasoned about.
 */
export async function assertPrivateBucketIsNotPublic(): Promise<void> {
  const client = getClient();
  let policyJson: string | undefined;
  try {
    policyJson = await client.getBucketPolicy(PRIVATE_BUCKET);
  } catch (err) {
    // MinIO answers "NoSuchBucketPolicy" when a bucket has NO policy. That
    // is the safe state: no policy means no anonymous access. Anything
    // else is a real error and is surfaced.
    //
    // The error shape varies between the minio client versions and between
    // a missing policy and a missing bucket, so every place the code can
    // hide is checked.
    const e = err as {
      code?: string;
      statusCode?: number;
      region?: string;
      message?: string;
    };
    const code = e?.code ?? "";
    const message = e?.message ?? "";
    const noPolicy =
      code === "NoSuchBucketPolicy" ||
      code === "NoSuchBucket" ||
      /NoSuchBucketPolicy/i.test(message) ||
      /NoSuchBucket/i.test(message) ||
      // A 404 with no policy is the same thing.
      (e?.statusCode === 404 && !code);
    if (noPolicy) {
      return;
    }
    throw err;
  }

  if (!policyJson) return;

  let policy: unknown;
  try {
    policy = JSON.parse(policyJson);
  } catch {
    throw new MediaStorageError(
      "private_bucket_is_public",
      `The policy on the private media bucket "${PRIVATE_BUCKET}" is not valid JSON. ` +
        "Refusing to start, because the bucket may be anonymously readable.",
      new Error(policyJson.slice(0, 200)),
    );
  }

  const statements = (policy as { Statement?: unknown })?.Statement;
  const list = Array.isArray(statements)
    ? statements
    : statements
      ? [statements]
      : [];

  for (const statement of list) {
    const st = statement as {
      Effect?: string;
      Principal?: unknown;
      Action?: unknown;
      Resource?: unknown;
    };
    if (st?.Effect !== "Allow") continue;

    const principal = st.Principal;
    const isWildcard =
      principal === "*" ||
      (typeof principal === "object" &&
        principal !== null &&
        Object.values(principal as Record<string, unknown>).some(
          (v) => v === "*" || (Array.isArray(v) && v.includes("*")),
        ));
    if (!isWildcard) continue;

    // A wildcard principal with an Allow. Whatever the Action and the
    // Resource, an anonymous principal with an Allow on a bucket that holds
    // archival masters is a configuration that must not survive a boot.
    const actions = Array.isArray(st.Action) ? st.Action : [st.Action];
    const resources = Array.isArray(st.Resource) ? st.Resource : [st.Resource];
    throw new MediaStorageError(
      "private_bucket_is_public",
      `The private media bucket "${PRIVATE_BUCKET}" has a policy that grants ` +
        `anonymous access (Action: ${JSON.stringify(actions)}, ` +
        `Resource: ${JSON.stringify(resources)}). ` +
        "Archival masters must never be reachable without a signed URL. " +
        "Remove the policy from this bucket, or point " +
        "MINIO_BUCKET_PRIVATE at a bucket that has none.",
      new Error(JSON.stringify({ actions, resources })),
    );
  }
}

// ---------------------------------------------------------------------------
// Storage verbs
// ---------------------------------------------------------------------------

/**
 * Upload a stream to the given bucket at `key`.
 *
 * `size` is required by MinIO (it needs Content-Length up front for streaming
 * uploads). `mimeType` is stored as the Content-Type on the resulting object
 * so the browser serves it correctly when fetched directly (public bucket)
 * or via signed URL (private bucket).
 *
 * Caller is responsible for:
 *   - Validating mimeType against the allow-list for this endpoint.
 *   - Generating a collision-resistant `key` (UUID + extension is the common
 *     pattern; see `generateStorageKey`).
 *   - Closing `stream` if they own it.
 */
export async function uploadStream(
  bucket: string,
  key: string,
  stream: Readable,
  size: number,
  mimeType: string,
): Promise<{
  etag: string;
  versionId: string | null;
  key: string;
  bucket: string;
}> {
  const client = getClient();
  try {
    const info: PutObjectResult = await client.putObject(
      bucket,
      key,
      stream,
      size,
      {
        "Content-Type": mimeType,
      },
    );
    return { etag: info.etag, versionId: info.versionId, key, bucket };
  } catch (err) {
    throw new MediaStorageError(
      "upload_failed",
      `Upload to ${bucket}/${key} failed`,
      err,
    );
  }
}

/**
 * Generate a short-lived signed URL for downloading a private object.
 *
 * `expirySeconds` defaults to 15 minutes — long enough for a single page
 * render with retry, short enough that leaked URLs are useless.
 */
export async function presignGet(
  bucket: string,
  key: string,
  expirySeconds = 15 * 60,
): Promise<string> {
  const client = getClient();
  try {
    return await client.presignedGetObject(bucket, key, expirySeconds);
  } catch (err) {
    throw new MediaStorageError(
      "presign_failed",
      `Could not presign GET for ${bucket}/${key}`,
      err,
    );
  }
}

/**
 * Generate a short-lived signed URL for direct browser uploads.
 *
 * Not used by the v1 upload route (we proxy through the API), but exported
 * so the front-end can switch to direct-to-bucket uploads later without
 * touching this file.
 */
export async function presignPut(
  bucket: string,
  key: string,
  expirySeconds = 15 * 60,
): Promise<string> {
  const client = getClient();
  try {
    return await client.presignedPutObject(bucket, key, expirySeconds);
  } catch (err) {
    throw new MediaStorageError(
      "presign_put_failed",
      `Could not presign PUT for ${bucket}/${key}`,
      err,
    );
  }
}

/**
 * Get metadata about an object (size, content-type, last-modified, etag).
 * Throws `MediaStorageError('not_found', …)` if the object doesn't exist
 * so routes can map to a clean 404.
 */
/**
 * The REAL width of an image object, in pixels.
 *
 * The width a rendition is FILED under has to be the width it actually
 * is. Otherwise a variant map can name an unrelated picture -- the
 * bytes exist, so a naive check is satisfied -- and the gallery then
 * shows that other picture under a declaration that was made about
 * this one.
 *
 * Returns null when the object cannot be read or is not an image.
 */
export async function getObjectBuffer(
  bucket: string,
  key: string,
): Promise<Buffer> {
  const client = getClient();
  try {
    const stream = await client.getObject(bucket, key);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === "NoSuchKey" || code === "NotFound") {
      throw new MediaStorageError(
        "not_found",
        `Object ${bucket}/${key} does not exist`,
        err,
      );
    }
    throw new MediaStorageError(
      "read_failed",
      `Could not read ${bucket}/${key}`,
      err,
    );
  }
}

export async function measureObjectWidth(
  bucket: string,
  key: string,
): Promise<number | null> {
  const client = getClient();
  try {
    const stream = await client.getObject(bucket, key);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(chunk as Buffer);
    }
    const buffer = Buffer.concat(chunks);
    const metadata = await sharp(buffer).metadata();
    const width = metadata.width;
    return typeof width === "number" && width > 0 ? width : null;
  } catch {
    return null;
  }
}

export async function statObject(
  bucket: string,
  key: string,
): Promise<{
  size: number;
  contentType: string;
  lastModified: Date;
  etag: string;
}> {
  const client = getClient();
  try {
    const stat = await client.statObject(bucket, key);
    return {
      size: stat.size,
      contentType:
        stat.metaData?.["content-type"] ?? "application/octet-stream",
      lastModified: stat.lastModified,
      etag: stat.etag,
    };
  } catch (err) {
    // The minio client throws an Error with `code: 'NoSuchKey'` when the
    // object doesn't exist. Re-wrap as a not_found so routes can 404 cleanly.
    const code = (err as { code?: string }).code;
    if (code === "NoSuchKey" || code === "NotFound") {
      throw new MediaStorageError(
        "not_found",
        `Object ${bucket}/${key} does not exist`,
        err,
      );
    }
    throw new MediaStorageError(
      "stat_failed",
      `Could not stat ${bucket}/${key}`,
      err,
    );
  }
}

/**
 * Delete an object. Idempotent: returns `false` if the object didn't exist.
 *
 * Used by the eventual media-management endpoint (delete a media row +
 * remove its attachment + delete the underlying object).
 */
export async function removeObject(
  bucket: string,
  key: string,
): Promise<boolean> {
  const client = getClient();
  try {
    await client.removeObject(bucket, key);
    return true;
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === "NoSuchKey" || code === "NotFound") {
      return false;
    }
    throw new MediaStorageError(
      "remove_failed",
      `Could not delete ${bucket}/${key}`,
      err,
    );
  }
}

/**
 * Server-side copy of an object between buckets (or between keys
 * in the same bucket). Used by the migration that moves
 * newly-published media from the private `gustale-media` bucket
 * (where the upload route puts them) to the public `gustale-public`
 * bucket (where Caddy serves them at `/media/*`).
 */
export async function copyObject(
  sourceBucket: string,
  sourceKey: string,
  destBucket: string,
  destKey: string,
): Promise<void> {
  const client = getClient();
  try {
    // MinIO S3 CopyObject takes a fully-qualified source path
    // (`/bucket/key`). Newer minio SDK versions accept the same
    // shape via the ConditionSource / sources object too, but
    // the path-string form is the most stable.
    const sourcePath = `/${sourceBucket}/${sourceKey}`;
    await client.copyObject(destBucket, destKey, sourcePath);
  } catch (err) {
    throw new MediaStorageError(
      "copy_failed",
      `Could not copy ${sourceBucket}/${sourceKey} → ${destBucket}/${destKey}`,
      err,
    );
  }
}

/**
 * Set the `gustale-public` bucket policy to allow anonymous GET
 * (and HEAD) on every object. Idempotent — safe to call on every
 * API boot. The Caddy proxy enforces the actual public surface
 * via `/media/*`; this policy is belt-and-suspenders (it lets
 * direct MinIO URLs work for previews, debugging, and any future
 * CDN).
 */
export async function ensurePublicBucketPolicy(): Promise<void> {
  const client = getClient();
  const policy = {
    Version: "2012-10-17",
    Statement: [
      {
        Effect: "Allow",
        Principal: { AWS: ["*"] },
        Action: ["s3:GetObject"],
        Resource: [`arn:aws:s3:::${PUBLIC_BUCKET}/*`],
      },
    ],
  };
  try {
    await client.setBucketPolicy(PUBLIC_BUCKET, JSON.stringify(policy));
  } catch (err) {
    throw new MediaStorageError(
      "policy_failed",
      `Could not set bucket policy on ${PUBLIC_BUCKET}`,
      err,
    );
  }
}

// ---------------------------------------------------------------------------
// Key generation
// ---------------------------------------------------------------------------

/**
 * Generate a collision-resistant storage key.
 *
 * Pattern: `<prefix>/<random>.<ext>` — the random part is a 16-hex-char
 * string from `crypto.randomUUID` (truncated). The extension is derived
 * from the mime type so the URL is content-addressable-ish.
 *
 * Examples:
 *   generateStorageKey('dishes/moussaka-greek', 'image/jpeg') -> 'dishes/moussaka-greek/abc123…def0.jpg'
 *   generateStorageKey('ingredients/tomato', 'image/png')     -> 'ingredients/tomato/789012…c3a1.png'
 *
 * Note: the existing `moussaka-greek/cover.jpg` row in the DB does NOT
 * follow this pattern (no random suffix). That's fine — it's the legacy
 * pre-upload-API seed. New uploads always get a random suffix.
 */
const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/gif": "gif",
};

export function generateStorageKey(prefix: string, mimeType: string): string {
  const ext = MIME_TO_EXT[mimeType.toLowerCase()] ?? "bin";
  const random = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  // Strip trailing slash from prefix if caller passed one.
  const cleanPrefix = prefix.replace(/\/+$/, "");
  return `${cleanPrefix}/${random}.${ext}`;
}
