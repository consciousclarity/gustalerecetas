/**
 * The local copy of OpenStreetMap's eating places, read from files on
 * the server instead of asking the public Overpass service.
 *
 * WHY A FILE, AND NOT A TABLE
 * ---------------------------
 * The places are a cache of public data, refreshed monthly, about three
 * million rows. A table in the live database would make every refresh a
 * live write under docs/RULES.md Rule 1 (backup, dry run, ledger row,
 * receipt). A read-only file mounted into the API container is replaced
 * by swapping a symlink, touches no database, and is rolled back by
 * pointing the symlink at the previous release.
 *
 * THE LAYOUT (written by scripts/nearby/build_eateries.py)
 * --------------------------------------------------------
 *   <dir>/index.json    tile index, counts, build date, attribution
 *   <dir>/eateries.bin  one gzip member per tile, each a JSON array of
 *                       [kind, id, lat, lng, amenity, name,
 *                        other_names[], cuisine[], address]
 *
 * `<dir>` is normally `/data/nearby/current`, a symlink the deploy flips
 * to the newest release. This module notices the flip (it checks where
 * the symlink points at most once a minute) and reloads.
 *
 * A lookup reads only the tiles that cover the search circle: a few
 * hundred kilobytes, in milliseconds.
 */

import { open, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import type { LatLng } from "./geo.js";
import { boundingBox, type Candidate } from "./overpass.js";

interface LocalIndex {
  format: number;
  tileDeg: number;
  count: number;
  built: string;
  attribution: string;
  tiles: Record<string, [offset: number, length: number, count: number]>;
}

type Row = [
  kind: "n" | "w",
  id: number,
  lat: number,
  lng: number,
  amenity: string,
  name: string,
  otherNames: string[],
  cuisine: string[],
  address: string | null,
];

export interface LocalDataStatus {
  available: boolean;
  count: number;
  built: string | null;
  release: string | null;
}

const CHECK_EVERY_MS = 60_000;
const MAX_CACHED_TILES = 400;

export class LocalPlaces {
  private release: string | null = null;
  private index: LocalIndex | null = null;
  private checkedAt = Number.NEGATIVE_INFINITY;
  private loading: Promise<void> | null = null;
  private readonly tiles = new Map<string, Candidate[]>();

  constructor(
    private readonly dir: string,
    private readonly now: () => number = Date.now,
  ) {}

  /** Load (or reload, after a release swap) the index. Never throws. */
  async refresh(force = false): Promise<void> {
    if (!force && this.now() - this.checkedAt < CHECK_EVERY_MS) return;
    if (this.loading) return this.loading;
    this.loading = this.reload().finally(() => {
      this.loading = null;
    });
    return this.loading;
  }

  private async reload(): Promise<void> {
    this.checkedAt = this.now();
    let target: string;
    try {
      target = await realpath(this.dir);
    } catch {
      this.clear();
      return;
    }
    if (target === this.release && this.index) return;
    try {
      const raw = await readFile(path.join(target, "index.json"), "utf8");
      const index = JSON.parse(raw) as LocalIndex;
      if (index.format !== 1 || !index.tiles || !(index.count > 0)) {
        this.clear();
        return;
      }
      this.index = index;
      this.release = target;
      this.tiles.clear();
    } catch {
      this.clear();
    }
  }

  private clear(): void {
    this.index = null;
    this.release = null;
    this.tiles.clear();
  }

  status(): LocalDataStatus {
    return {
      available: this.index !== null,
      count: this.index?.count ?? 0,
      built: this.index?.built ?? null,
      release: this.release ? path.basename(this.release) : null,
    };
  }

  /**
   * Every place in the tiles that cover a circle. The caller classifies
   * them and drops what lies outside the circle itself.
   * Returns null when no data is loaded.
   */
  async candidatesNear(
    center: LatLng,
    radiusMeters: number,
  ): Promise<Candidate[] | null> {
    await this.refresh();
    const index = this.index;
    const release = this.release;
    if (!index || !release) return null;

    const [south, west, north, east] = boundingBox(center, radiusMeters);
    const deg = index.tileDeg;
    const keys: string[] = [];
    for (let r = Math.floor(south / deg); r <= Math.floor(north / deg); r++) {
      for (let c = Math.floor(west / deg); c <= Math.floor(east / deg); c++) {
        keys.push(`${r}:${wrapColumn(c, deg)}`);
      }
    }

    const out: Candidate[] = [];
    const missing = keys.filter((k) => index.tiles[k] && !this.tiles.has(k));
    if (missing.length > 0) {
      const handle = await open(path.join(release, "eateries.bin"), "r");
      try {
        for (const key of missing) {
          const entry = index.tiles[key];
          if (!entry) continue;
          const [offset, length] = entry;
          const buffer = Buffer.alloc(length);
          await handle.read(buffer, 0, length, offset);
          const rows = JSON.parse(gunzipSync(buffer).toString("utf8")) as Row[];
          this.remember(key, rows.map(rowToCandidate));
        }
      } finally {
        await handle.close();
      }
    }
    for (const key of keys) {
      const tile = this.tiles.get(key);
      if (tile) {
        // Touch it, so the least recently used tile is the one evicted.
        this.tiles.delete(key);
        this.tiles.set(key, tile);
        for (const c of tile) out.push(c);
      }
    }
    return out;
  }

  private remember(key: string, candidates: Candidate[]): void {
    this.tiles.set(key, candidates);
    while (this.tiles.size > MAX_CACHED_TILES) {
      const oldest = this.tiles.keys().next().value;
      if (oldest === undefined) break;
      this.tiles.delete(oldest);
    }
  }
}

/**
 * A tile column, wrapped across the antimeridian: a circle around Fiji
 * reaches past 180° east, and those tiles are stored at -180°.
 */
export function wrapColumn(col: number, deg: number): number {
  const perTurn = Math.round(360 / deg);
  const half = perTurn / 2;
  return ((((col + half) % perTurn) + perTurn) % perTurn) - half;
}

function rowToCandidate(row: Row): Candidate {
  return {
    kind: row[0] === "w" ? "way" : "node",
    id: row[1],
    lat: row[2],
    lng: row[3],
    name: row[5],
    otherNames: row[6] ?? [],
    cuisine: row[7] ?? [],
    address: row[8] ?? null,
  };
}
