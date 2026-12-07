/**
 * @gustale/mcp -- the official read-only MCP server for Gustale's
 * Open Data v1.
 *
 * It reads ONLY the static Open Data v1 artefacts: the SQLite
 * snapshot and the dataset manifest. There is no database connection,
 * no credential and no write of any kind.
 */

export {
  type Attribution,
  attribution,
  CODE_LICENSE,
  CONTENT_LICENSE,
  type Coverage,
  coverage,
  GUSTALE_URL,
  MEDIA_LICENSE_NOTE,
} from "./attribution.js";
export {
  all,
  ftsQuery,
  one,
  type Row,
  SQL_STATEMENTS,
  scalar,
  scalarText,
} from "./queries.js";
export {
  createServer,
  MANIFEST_URI,
  serveStdio,
  TOOLS,
} from "./server.js";
export {
  DEFAULT_BASE_URL,
  defaultCacheDir,
  MANIFEST_NAME,
  type Manifest,
  type ManifestFile,
  manifestUrl,
  normaliseBaseUrl,
  type OpenDataStore,
  openStore,
  SQLITE_NAME,
  StoreError,
  type StoreOptions,
  sha256Buffer,
  sha256File,
} from "./store.js";
export {
  compareDishes,
  DEFAULT_LIMIT,
  DESCENT_ROLES,
  datasetManifest,
  getDish,
  getLineage,
  getSourcesForDish,
  getSourcingDifficulty,
  MAX_LIMIT,
  PARALLEL_ROLES,
  type SearchHit,
  searchDishes,
} from "./tools.js";
