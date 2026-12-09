/**
 * A small in-process cache with a time-to-live and a size cap.
 *
 * In-process is enough here: one API container serves the site, a
 * restart only costs a few repeated upstream lookups, and keeping the
 * cache in memory means the rounded points readers search around are
 * never written to disk.
 *
 * Eviction is least-recently-used: a `Map` keeps insertion order, and a
 * read re-inserts the entry at the end.
 */
export class TtlCache<V> {
  private readonly entries = new Map<string, { value: V; expiresAt: number }>();

  constructor(
    private readonly maxEntries: number,
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  get(key: string): V | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  /**
   * Whether the key is present and fresh. A cached `null` counts: "this
   * place could not be found" is an answer worth keeping.
   */
  has(key: string): boolean {
    return this.get(key) !== undefined;
  }

  set(key: string, value: V, ttlMs = this.ttlMs): void {
    this.entries.delete(key);
    this.entries.set(key, { value, expiresAt: this.now() + ttlMs });
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }

  get size(): number {
    return this.entries.size;
  }

  clear(): void {
    this.entries.clear();
  }
}

/**
 * A fixed-window request counter per key (the client's address).
 *
 * The API has no general rate limit, and this route calls two shared
 * public services on the reader's behalf, so it carries its own. A
 * cached answer is cheap and does not count against the limit; only
 * requests that would reach upstream do.
 */
export class WindowLimiter {
  private readonly windows = new Map<
    string,
    { start: number; count: number }
  >();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** Count one request. Returns the seconds to wait when over the limit. */
  take(key: string): { ok: true } | { ok: false; retryAfterSeconds: number } {
    const t = this.now();
    const w = this.windows.get(key);
    if (!w || t - w.start >= this.windowMs) {
      this.windows.set(key, { start: t, count: 1 });
      this.sweep(t);
      return { ok: true };
    }
    if (w.count >= this.limit) {
      return {
        ok: false,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((w.start + this.windowMs - t) / 1000),
        ),
      };
    }
    w.count += 1;
    return { ok: true };
  }

  private sweep(t: number): void {
    if (this.windows.size < 5000) return;
    for (const [key, w] of this.windows) {
      if (t - w.start >= this.windowMs) this.windows.delete(key);
    }
  }
}
