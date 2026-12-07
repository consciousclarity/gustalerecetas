/**
 * The store: where the Open Data v1 artefacts come from, and how they
 * are proven to be the ones the manifest describes.
 *
 * TWO MODES
 * ---------
 * 1. LOCAL. `--db <path>` (or `GUSTALE_MCP_DB`). A local
 *    `gustale-open-data-v1.sqlite`, opened READ-ONLY, with ZERO
 *    network calls. This is what the CI tests use and what an
 *    offline self-hoster uses.
 *
 * 2. REMOTE. The default. `--base-url` / `GUSTALE_OPEN_DATA_URL`,
 *    defaulting to `https://gustale.com/open-data/v1`. The dataset
 *    manifest is fetched, the SQLite file is downloaded only when it
 *    is missing or the build has changed, and the file's SHA-256 is
 *    verified against the manifest BEFORE it is put into place.
 *
 * THE SHA-256 IS CHECKED, AND THE CHECK FAILS CLOSED
 * ---------------------------------------------------
 * The download lands in a TEMPORARY file. The digest is computed over
 * it and compared with the manifest's. Only if they match is the file
 * renamed into the cache. A mismatch is a hard failure and the
 * temporary file is removed -- there is no "use it anyway" path,
 * because a store that serves an unverified file is a store that
 * serves whatever the network gave it.
 *
 * THE CACHE IS THE POINT
 * -----------------------
 * Once the file is cached and its buildId matches the manifest's, the
 * server does not download it again. That is what makes the server
 * usable offline after its first run, and what keeps a cold start
 * from re-fetching 6 MB on every invocation.
 */
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readFile, rename, rm, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

/** The default Open Data v1 base URL. */
export const DEFAULT_BASE_URL = "https://gustale.com/open-data/v1";

/** The manifest's name. */
export const MANIFEST_NAME = "dataset.json";

/** The SQLite file's name. */
export const SQLITE_NAME = "gustale-open-data-v1.sqlite";

/** The file every download goes through. */
const SQLITE_RELATIVE_PATH = SQLITE_NAME;

export interface ManifestFile {
  path: string;
  format: string;
  bytes: number | null;
  sha256: string | null;
  rowCount: number | null;
  immutablePath?: string;
  latestPath?: string;
}

export interface Manifest {
  schemaVersion: string;
  generatedAt: string;
  generator: { name: string; version: string; url?: string };
  sourceFingerprint: string;
  license: Record<string, string>;
  mediaLicenses?: Record<string, string>;
  licenseNotice?: string;
  counts?: Record<string, number>;
  coverage?: unknown;
  privacyNotes?: unknown;
  files: ManifestFile[];
  exclusions?: unknown;
  buildId: string;
}

export interface StoreOptions {
  /** A local SQLite file. When set, no network call is ever made. */
  dbPath?: string | undefined;
  /** The manifest, when it is already known. Local mode only. */
  manifestPath?: string | undefined;
  /** The Open Data v1 base URL. */
  baseUrl?: string | undefined;
  /** The cache directory. */
  cacheDir?: string | undefined;
  /** A timeout for the network calls, in milliseconds. */
  timeoutMs?: number | undefined;
}

export interface OpenDataStore {
  /** The read-only database. */
  readonly db: DatabaseSync;
  /** The manifest, when one is available. */
  readonly manifest: Manifest | undefined;
  /**
   * Where the artefacts came from, for the attribution block.
   *
   * "remote-cache" means the network was unreachable and the server
   * is running from the VERIFIED cached copy. It is reported
   * separately from "remote" because a client that is told "remote"
   * will assume it has the current build, and it may not.
   */
  readonly origin: "local" | "remote" | "remote-cache";
  /** The build id of the artefacts in use. */
  readonly buildId: string | undefined;
  /** The base URL, when it is known. */
  readonly baseUrl: string | undefined;
  /** Close the database. */
  close(): void;
}

/** The default cache directory, following the XDG convention. */
export function defaultCacheDir(): string {
  const xdg = process.env.XDG_CACHE_HOME;
  if (xdg && xdg.trim() !== "") {
    return join(xdg, "gustale-mcp");
  }
  return join(homedir(), ".cache", "gustale-mcp");
}

/** Normalise a base URL: no trailing slash. */
export function normaliseBaseUrl(raw: string): string {
  return raw.replace(/\/+$/, "");
}

/** SHA-256 of a file, streamed so a 6 MB file is not held in memory. */
export async function sha256File(path: string): Promise<string> {
  const hash = createHash("sha256");
  await new Promise<void>((resolvePromise, rejectPromise) => {
    const stream = createReadStream(path);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", rejectPromise);
    stream.on("end", () => resolvePromise());
  });
  return hash.digest("hex");
}

/** SHA-256 of a buffer. */
export function sha256Buffer(data: Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

/**
 * The error a consumer sees when the artefacts cannot be obtained.
 *
 * It is an Error with a code, because the CLI turns it into an
 * actionable message: a missing network and a tampered file want
 * DIFFERENT instructions, and a generic "could not load" helps
 * nobody.
 */
export class StoreError extends Error {
  readonly code:
    | "offline-no-cache"
    | "sha256-mismatch"
    | "manifest-unreadable"
    | "sqlite-missing"
    | "http-error"
    | "sqlite-unreadable";

  constructor(
    code: StoreError["code"],
    message: string,
    readonly hint?: string,
  ) {
    super(message);
    this.name = "StoreError";
    this.code = code;
  }
}

/** Fetch with a timeout, and a clear error when it fails. */
async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new StoreError(
      "http-error",
      `Could not fetch ${url}: ${reason}`,
      "Check the network, or point --db at a local copy of the Open Data v1 SQLite file.",
    );
  } finally {
    clearTimeout(timer);
  }
}

/** The manifest's entry for the SQLite file. */
function sqliteEntry(manifest: Manifest): ManifestFile | undefined {
  return manifest.files.find((f) => f.path === SQLITE_RELATIVE_PATH);
}

/** Open a SQLite file read-only. */
function openReadOnly(path: string): DatabaseSync {
  // `readOnly: true` is what makes this a READ-ONLY server: the
  // database cannot be written, so there is no code path that could.
  return new DatabaseSync(path, { readOnly: true });
}

/**
 * Load the artefacts.
 *
 * Local mode never touches the network. Remote mode downloads only
 * what it must, and verifies the digest before the file is used.
 */
export async function openStore(
  options: StoreOptions = {},
): Promise<OpenDataStore> {
  const localDb = options.dbPath ?? process.env.GUSTALE_MCP_DB;
  if (localDb && localDb.trim() !== "") {
    return openLocalStore(resolve(localDb), options.manifestPath);
  }
  return openRemoteStore(options);
}

/** Local mode: a SQLite file on disk, no network. */
async function openLocalStore(
  dbPath: string,
  manifestPath?: string | undefined,
): Promise<OpenDataStore> {
  let exists = true;
  try {
    await stat(dbPath);
  } catch {
    exists = false;
  }
  if (!exists) {
    throw new StoreError(
      "sqlite-missing",
      `The Open Data v1 SQLite file is not there: ${dbPath}`,
      "Download it from https://gustale.com/open-data/v1/ , or run without --db to let the server fetch it.",
    );
  }

  let db: DatabaseSync;
  try {
    db = openReadOnly(dbPath);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new StoreError(
      "sqlite-unreadable",
      `Could not open ${dbPath} read-only: ${reason}`,
      "The file must be a SQLite database produced by the Open Data v1 export.",
    );
  }

  let manifest: Manifest | undefined;
  if (manifestPath) {
    manifest = await readManifestFile(resolve(manifestPath));
  } else {
    // A manifest next to the database is the common case: the export
    // writes both into the same directory.
    const sibling = join(dirname(dbPath), MANIFEST_NAME);
    manifest = await readManifestFile(sibling).catch(() => undefined);
  }

  return {
    db,
    manifest,
    origin: "local",
    buildId: manifest?.buildId,
    baseUrl: undefined,
    close: () => db.close(),
  };
}

/** Read and parse a manifest from disk. */
async function readManifestFile(path: string): Promise<Manifest> {
  let text: string;
  try {
    text = await readFile(path, "utf-8");
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new StoreError(
      "manifest-unreadable",
      `Could not read the Open Data v1 manifest ${path}: ${reason}`,
    );
  }
  try {
    return JSON.parse(text) as Manifest;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new StoreError(
      "manifest-unreadable",
      `The Open Data v1 manifest ${path} is not valid JSON: ${reason}`,
    );
  }
}

/**
 * Remote mode: the manifest, then the SQLite file if it is missing or
 * the build has changed.
 */
async function openRemoteStore(options: StoreOptions): Promise<OpenDataStore> {
  const baseUrl = normaliseBaseUrl(
    options.baseUrl ?? process.env.GUSTALE_OPEN_DATA_URL ?? DEFAULT_BASE_URL,
  );
  const cacheDir = resolve(
    options.cacheDir ?? process.env.GUSTALE_MCP_CACHE_DIR ?? defaultCacheDir(),
  );
  const timeoutMs = options.timeoutMs ?? 30_000;

  await mkdir(cacheDir, { recursive: true });

  const dbPath = join(cacheDir, SQLITE_RELATIVE_PATH);

  // ---- 1. the manifest ----------------------------------------------
  //
  // The manifest may come from the network or from the cache. If the
  // network is down and the cache holds a COMPLETE and VERIFIED copy,
  // the cache is used and the reader is told, on stderr, that the
  // server is running from the cache.
  const fetched = await fetchManifest(baseUrl, timeoutMs).catch(
    (error: unknown) => {
      if (error instanceof StoreError && error.code === "http-error") {
        return undefined;
      }
      throw error;
    },
  );

  if (!fetched) {
    // THE OFFLINE PATH.
    const cached = await openCachedStore(cacheDir, baseUrl);
    if (cached) {
      process.stderr.write(
        `[gustale-mcp] The Open Data v1 manifest could not be fetched from ${baseUrl}; using the verified cached copy (build ${cached.buildId}).\n`,
      );
      return cached;
    }
    throw new StoreError(
      "offline-no-cache",
      `Could not reach ${baseUrl} and there is no usable cached copy of the Open Data v1 artefacts.`,
      "Run the server once with a network connection to fetch them, or point --db at a local copy of gustale-open-data-v1.sqlite.",
    );
  }

  const manifestText = fetched.text;
  const manifest = fetched.manifest;
  const entry = sqliteEntry(manifest);
  if (!entry) {
    throw new StoreError(
      "manifest-unreadable",
      `The Open Data v1 manifest at ${baseUrl} does not list ${SQLITE_RELATIVE_PATH}.`,
      "This server needs the single-file SQLite snapshot; the Parquet tables alone are not enough.",
    );
  }

  // ---- 2. is the cached copy current? --------------------------------
  const cached = await cachedState(dbPath, entry, cacheDir, manifest.buildId);
  if (cached === "current") {
    const db = openReadOnly(dbPath);
    return {
      db,
      manifest,
      origin: "remote",
      buildId: manifest.buildId,
      baseUrl,
      close: () => db.close(),
    };
  }

  if (cached === "stale" || cached === "unknown-digest") {
    // The cached file's build id is not the manifest's: the export has
    // moved on. Download the new one.
    await downloadSqlite(baseUrl, entry, cacheDir, timeoutMs, manifestText);
    const db = openReadOnly(dbPath);
    return {
      db,
      manifest,
      origin: "remote",
      buildId: manifest.buildId,
      baseUrl,
      close: () => db.close(),
    };
  }

  // ---- 3. nothing cached: download it --------------------------------
  // If the download fails, the error says what to do about it, and it
  // does NOT leave a half-written file in the cache.
  try {
    await downloadSqlite(baseUrl, entry, cacheDir, timeoutMs, manifestText);
  } catch (error) {
    if (error instanceof StoreError) {
      throw new StoreError(
        error.code,
        error.message,
        error.hint ??
          "The server needs the artefacts once. Run it with a network connection to fetch them, or point --db at a local copy.",
      );
    }
    throw error;
  }

  const db = openReadOnly(dbPath);
  return {
    db,
    manifest,
    origin: "remote",
    buildId: manifest.buildId,
    baseUrl,
    close: () => db.close(),
  };
}

/**
 * Open the cached artefacts, if they are complete and VERIFIED.
 *
 * THE VERIFICATION IS REAL. The cached SQLite file's digest is
 * checked against the digest in the CACHED manifest. A cached file
 * that does not match its own manifest is not used -- a cache that
 * was tampered with, or half-written, is exactly the thing the digest
 * exists to catch, and the offline path is the last place to stop
 * checking.
 *
 * It returns undefined when there is no usable cache, so the caller
 * can say so.
 */
async function openCachedStore(
  cacheDir: string,
  baseUrl: string,
): Promise<OpenDataStore | undefined> {
  const dbPath = join(cacheDir, SQLITE_RELATIVE_PATH);
  const manifestPath = join(cacheDir, MANIFEST_NAME);

  let manifest: Manifest;
  try {
    manifest = await readManifestFile(manifestPath);
  } catch {
    return undefined;
  }

  const entry = sqliteEntry(manifest);
  if (!entry) return undefined;

  const expected = (entry.sha256 ?? "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(expected)) {
    // Without a digest the cached file cannot be verified, and an
    // unverifiable file is not used.
    return undefined;
  }

  let actual: string;
  try {
    actual = await sha256File(dbPath);
  } catch {
    return undefined;
  }
  if (actual !== expected) return undefined;

  let db: DatabaseSync;
  try {
    db = openReadOnly(dbPath);
  } catch {
    return undefined;
  }

  return {
    db,
    manifest,
    origin: "remote-cache",
    buildId: manifest.buildId,
    baseUrl,
    close: () => db.close(),
  };
}

/**
 * Is the cached copy the one the manifest describes?
 *
 * "current"  -- the cached build id matches AND the digest matches.
 * "stale"    -- the cached build id is a different build.
 * "unknown-digest" -- the build id matches but the file's digest does
 *               not; the file was changed on disk, so it is replaced.
 * "absent"   -- there is no cached file.
 */
async function cachedState(
  dbPath: string,
  entry: ManifestFile,
  cacheDir: string,
  liveBuildId: string | undefined,
): Promise<"current" | "stale" | "unknown-digest" | "absent"> {
  try {
    await stat(dbPath);
  } catch {
    return "absent";
  }

  const cachedManifest = await readManifestFile(
    join(cacheDir, MANIFEST_NAME),
  ).catch(() => undefined);

  if (!cachedManifest) {
    return "unknown-digest";
  }

  // The cached manifest records which build it holds. If that is not
  // the LIVE manifest's build, the export has moved on.
  //
  // The comparison is against the LIVE build id. Comparing the cached
  // build id against ITSELF can never be true, so "stale" was
  // unreachable and a new build was never picked up.
  const cachedBuild = (cachedManifest as Manifest & { buildId?: string })
    .buildId;
  if (cachedBuild && liveBuildId && cachedBuild !== liveBuildId) {
    return "stale";
  }

  const expected = entry.sha256;
  if (!expected) {
    return "unknown-digest";
  }
  const actual = await sha256File(dbPath);
  return actual === expected ? "current" : "unknown-digest";
}

/**
 * Download the SQLite file, verify it, and put it in place.
 *
 * The order matters: download to a temporary name, verify the digest
 * of the TEMPORARY file, and only then rename it over the cached one.
 * A failed download never replaces a good cached file.
 */
async function downloadSqlite(
  baseUrl: string,
  entry: ManifestFile,
  cacheDir: string,
  timeoutMs: number,
  manifestText?: string,
): Promise<void> {
  const url = sqliteUrl(baseUrl, entry);
  const response = await fetchWithTimeout(url, timeoutMs);
  if (!response.ok) {
    throw new StoreError(
      "http-error",
      `Could not download the Open Data v1 SQLite file: ${url} returned HTTP ${response.status}.`,
      "Check the URL, or point --db at a local copy.",
    );
  }

  const buffer = new Uint8Array(await response.arrayBuffer());
  const dbPath = join(cacheDir, SQLITE_RELATIVE_PATH);
  const tempPath = join(cacheDir, `.${SQLITE_RELATIVE_PATH}.download`);

  await rm(tempPath, { force: true });
  await mkdir(dirname(tempPath), { recursive: true });

  // Write, verify, then rename. The rename is atomic on the same
  // filesystem, so a reader never sees a partial file.
  const { writeFile } = await import("node:fs/promises");
  await writeFile(tempPath, buffer);

  // THE DIGEST IS REQUIRED.
  //
  // The old code verified the download only `if (expected)`, so a
  // manifest without a digest -- or with an empty one -- SKIPPED the
  // check and the file was renamed into place unchecked.
  //
  // A missing digest is not a permission to skip the check. It is the
  // absence of the thing being checked, so it FAILS CLOSED: the
  // download is discarded and the cache is left as it was.
  const expected = (entry.sha256 ?? "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(expected)) {
    await rm(tempPath, { force: true });
    throw new StoreError(
      "manifest-unreadable",
      `The Open Data v1 manifest lists ${entry.path} without a usable SHA-256 digest${
        entry.sha256 ? ` (it has ${JSON.stringify(entry.sha256)})` : ""
      }.`,
      "Without a digest the download cannot be verified, and an unverifiable download is not installed. This is a failure of the published manifest, not something to work around.",
    );
  }

  const actual = sha256Buffer(buffer);
  if (actual !== expected) {
    await rm(tempPath, { force: true });
    throw new StoreError(
      "sha256-mismatch",
      `The Open Data v1 SQLite file did not match its manifest: expected SHA-256 ${expected}, got ${actual}.`,
      "The download was discarded and the cache was left untouched. This is a failed integrity check, not a bug to work around -- do not use the file.",
    );
  }

  await rename(tempPath, dbPath);

  // The manifest is cached alongside, so the next run can tell whether
  // the cached build is the current one without downloading anything.
  //
  // It is written from the text that was ALREADY FETCHED -- not from
  // a second request. A second request could fail, and then the
  // cache held a SQLite file with no manifest beside it, and the next
  // run could not tell which build the cached file was.
  if (manifestText !== undefined) {
    await writeFile(join(cacheDir, MANIFEST_NAME), manifestText, "utf-8").catch(
      () => undefined,
    );
  }
}

/**
 * The URL of the SQLite file: the immutable path when there is one.
 *
 * THE PATH IS SITE-ABSOLUTE, NOT BASE-RELATIVE.
 * -----------------------------------------------------
 * The published manifest's paths are rooted at the SITE:
 *
 *   immutablePath: /open-data/v1/af2664a28f6e/gustale-open-data-v1.sqlite
 *   latestPath:   /open-data/v1/gustale-open-data-v1.sqlite
 *
 * So they must resolve against the ORIGIN, not against the base URL
 * -- appending them to the base URL produced
 * `/open-data/v1/open-data/v1/af2664a.../gustale-open-data-v1.sqlite`,
 * which is a 404.
 *
 * The base URL is `https://gustale.com/open-data/v1` , so its ORIGIN
 * is `https://gustale.com`. A path that starts with `/` is joined to
 * that origin; a relative path is joined to the base URL.
 */
function sqliteUrl(baseUrl: string, entry: ManifestFile): string {
  const path = entry.immutablePath ?? entry.latestPath ?? `/${entry.path}`;
  if (path.startsWith("http://") || path.startsWith("https://")) {
    return path;
  }
  if (path.startsWith("/")) {
    const origin = new URL(baseUrl).origin;
    return `${origin}${path}`;
  }
  return `${baseUrl}${path.startsWith("/") ? "" : "/"}${path}`;
}

/** The URL of the manifest. */
export function manifestUrl(baseUrl: string): string {
  return `${baseUrl}/${MANIFEST_NAME}`;
}

/** Fetch and parse the manifest. */
async function fetchManifest(
  baseUrl: string,
  timeoutMs: number,
): Promise<{ manifest: Manifest; text: string }> {
  const url = manifestUrl(baseUrl);
  const response = await fetchWithTimeout(url, timeoutMs);
  if (!response.ok) {
    throw new StoreError(
      "http-error",
      `Could not fetch the Open Data v1 manifest: ${url} returned HTTP ${response.status}.`,
      "Check the URL, or point --db at a local copy of the Open Data v1 SQLite file.",
    );
  }
  const text = await response.text();
  try {
    return { manifest: JSON.parse(text) as Manifest, text };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new StoreError(
      "manifest-unreadable",
      `The Open Data v1 manifest at ${url} is not valid JSON: ${reason}`,
    );
  }
}
