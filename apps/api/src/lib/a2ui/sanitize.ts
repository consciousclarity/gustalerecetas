/**
 * Reader-text & research-furniture guard for A2UI streams.
 *
 * Mirrors Gustale's standing contract (`scripts/lib/bundle_reader_text.py`,
 * `apps/api/src/routes/compare.ts`, and `apps/api/src/routes/atlas.ts`):
 * no internal source keys `(s08)`/`(v03)`, no capture paths, no migration
 * scaffolding ("Migrated from the legacy origin_geo_id"), no private
 * MinIO `unattached/` object URLs, and no unfilled `<cuisine>` placeholders
 * may ever reach a reader-facing A2UI payload.
 */

export class ResearchFurnitureLeakError extends Error {
  readonly path: string;
  readonly patternName: string;

  constructor(path: string, patternName: string) {
    super(`Blocked A2UI payload leak (${patternName}) at ${path}`);
    this.name = "ResearchFurnitureLeakError";
    this.path = path;
    this.patternName = patternName;
  }
}

const FORBIDDEN_PATTERNS: ReadonlyArray<{ name: string; regex: RegExp }> = [
  {
    name: "internal_source_key",
    regex: /\(\s*[sv]\d{2,3}\s*\)|\b(?:source_locator|citation_text)\b/i,
  },
  {
    name: "migration_scaffolding",
    regex: /Migrated from the legacy origin_geo_id|DISCOVERY DATA/i,
  },
  {
    name: "unfilled_placeholder",
    regex: /<(?:cuisine|tradition|place|dish)>/i,
  },
  {
    name: "private_minio_key",
    regex: /(?:^|\/)unattached\/[0-9a-f-]{8,}/i,
  },
  {
    name: "local_repo_path",
    regex: /(?:\/home\/alex\/|docs\/research-pilot-phase\d+\/|\.hermes\/)/i,
  },
];

function walkValue(value: unknown, currentPath: string): void {
  if (typeof value === "string") {
    for (const rule of FORBIDDEN_PATTERNS) {
      if (rule.regex.test(value)) {
        throw new ResearchFurnitureLeakError(currentPath, rule.name);
      }
    }
    return;
  }

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      walkValue(value[i], `${currentPath}[${i}]`);
    }
    return;
  }

  if (value && typeof value === "object") {
    for (const [key, nested] of Object.entries(value)) {
      walkValue(nested, `${currentPath}.${key}`);
    }
  }
}

/**
 * Recursively asserts that a grounded A2UI data model or component list
 * contains zero internal research furniture before streaming to the client.
 */
export function assertNoResearchFurniture(payload: unknown): void {
  walkValue(payload, "$");
}
