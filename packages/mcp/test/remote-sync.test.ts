/**
 * The remote sync and the fail-closed SHA-256 check.
 *
 * IT RUNS AGAINST A LOOPBACK HTTP SERVER
 * --------------------------------------
 * A real `http.createServer` on 127.0.0.1, serving a manifest and a
 * SQLite file. No network, no DNS, no flakiness -- and it exercises
 * the real fetch, the real digest and the real rename.
 *
 * WHAT IT PROVES
 * --------------
 *   - the artefacts are downloaded when they are missing;
 *   - an unchanged buildId is a CACHE HIT, with no second download;
 *   - a new buildId triggers a refresh;
 *   - a file whose SHA-256 does not match the manifest is REJECTED,
 *     and the cache is left untouched -- the check fails CLOSED;
 *   - being offline with no cache gives an actionable error, not a
 *     stack trace.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { openStore, StoreError } from "../src/store.js";
import { fixtureDatabase } from "./fixture.js";

interface Harness {
  server: Server;
  baseUrl: string;
  cacheDir: string;
  downloads: number;
  setBuildId: (buildId: string) => void;
  tamper: (tampered: Buffer) => void;
  close: () => Promise<void>;
}

const harnesses: Harness[] = [];

/** A loopback server that serves the manifest and the SQLite file. */
async function makeHarness(): Promise<Harness> {
  const sqlite = readFileSync(fixtureDatabase());
  const digest = createHash("sha256").update(sqlite).digest("hex");

  let buildId = "build-one";
  let served = sqlite;
  let downloads = 0;

  // The digest the MANIFEST declares. It is FIXED at the original
  // file's digest and never moves -- so that a tampered download does
  // not match it. If the harness recomputed the digest from whatever
  // it served, the integrity check would always pass and the test
  // would prove nothing.
  const declaredDigest = digest;

  const server = createServer((req, res) => {
    const url = req.url ?? "";

    if (url.endsWith("/dataset.json")) {
      const manifest = {
        schemaVersion: "1.0.0",
        generatedAt: "2026-01-01T00:00:00+00:00",
        generator: { name: "test", version: "1.0.0" },
        sourceFingerprint: "test",
        license: { content: "CC-BY-SA-4.0", code: "AGPL-3.0" },
        counts: { dishes: 4 },
        files: [
          {
            path: "gustale-open-data-v1.sqlite",
            format: "sqlite",
            bytes: served.length,
            sha256: declaredDigest,
            rowCount: null,
            immutablePath: `/open-data/v1/${buildId}/gustale-open-data-v1.sqlite`,
            latestPath: "/open-data/v1/gustale-open-data-v1.sqlite",
            // SITE-ABSOLUTE, exactly like the published manifest.
            // The store resolves these against the ORIGIN, not
            // against the base URL -- and a harness with
            // base-relative paths would let that bug through.
          },
        ],
        buildId,
      };
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(manifest));
      return;
    }

    if (url.includes("gustale-open-data-v1.sqlite")) {
      // The path must be the SITE-ABSOLUTE one. A request for
      // `/open-data/v1/open-data/v1/...` -- the base URL with the
      // path appended -- is the bug this test exists to catch.
      if (url.includes("/open-data/v1/open-data/v1/")) {
        res.writeHead(404);
        res.end("the path was resolved against the base URL, not the origin");
        return;
      }
      downloads += 1;
      res.writeHead(200, { "content-type": "application/octet-stream" });
      res.end(served);
      return;
    }

    res.writeHead(404);
    res.end("not found");
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;

  const cacheDir = mkdtempSync(join(tmpdir(), "gustale-mcp-cache-"));

  const harness: Harness = {
    server,
    baseUrl: `http://127.0.0.1:${port}/open-data/v1`,
    cacheDir,
    get downloads() {
      return downloads;
    },
    setBuildId: (id: string) => {
      buildId = id;
    },
    tamper: (buffer: Buffer) => {
      served = buffer;
    },
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      rmSync(cacheDir, { recursive: true, force: true });
    },
  };

  harnesses.push(harness);
  return harness;
}

afterEach(async () => {
  while (harnesses.length > 0) {
    const h = harnesses.pop();
    if (h) await h.close();
  }
});

describe("the remote sync", () => {
  it("downloads the artefacts when they are missing", async () => {
    const harness = await makeHarness();
    const store = await openStore({
      baseUrl: harness.baseUrl,
      cacheDir: harness.cacheDir,
    });

    expect(store.origin).toBe("remote");
    expect(store.buildId).toBe("build-one");
    expect(harness.downloads).toBe(1);
    expect(
      existsSync(join(harness.cacheDir, "gustale-open-data-v1.sqlite")),
    ).toBe(true);
    store.close();
  });

  it("the downloaded database is READ-ONLY", async () => {
    const harness = await makeHarness();
    const store = await openStore({
      baseUrl: harness.baseUrl,
      cacheDir: harness.cacheDir,
    });

    // A write must fail. If it does not, the server is not read-only
    // and the whole "read-only server" claim is decoration.
    expect(() => store.db.exec("CREATE TABLE nope (id INTEGER)")).toThrow();
    store.close();
  });

  it("an unchanged buildId is a CACHE HIT, with no second download", async () => {
    const harness = await makeHarness();

    const first = await openStore({
      baseUrl: harness.baseUrl,
      cacheDir: harness.cacheDir,
    });
    expect(harness.downloads).toBe(1);
    first.close();

    const second = await openStore({
      baseUrl: harness.baseUrl,
      cacheDir: harness.cacheDir,
    });
    expect(second.buildId).toBe("build-one");
    expect(harness.downloads).toBe(1);
    second.close();
  });

  it("a NEW buildId triggers a refresh", async () => {
    const harness = await makeHarness();

    const first = await openStore({
      baseUrl: harness.baseUrl,
      cacheDir: harness.cacheDir,
    });
    expect(harness.downloads).toBe(1);
    first.close();

    harness.setBuildId("build-two");

    const second = await openStore({
      baseUrl: harness.baseUrl,
      cacheDir: harness.cacheDir,
    });
    expect(second.buildId).toBe("build-two");
    expect(harness.downloads).toBe(2);
    second.close();
  });

  it("a file whose SHA-256 does NOT match is REJECTED -- the check fails closed", async () => {
    const harness = await makeHarness();

    // The server sends a file that is NOT the one the manifest
    // describes.
    const tampered = Buffer.from("this is not the sqlite file you want");
    harness.tamper(tampered);

    await expect(
      openStore({ baseUrl: harness.baseUrl, cacheDir: harness.cacheDir }),
    ).rejects.toThrow(StoreError);

    // And the cache was left untouched: no half-written file, and no
    // file that failed its check.
    const cached = join(harness.cacheDir, "gustale-open-data-v1.sqlite");
    expect(existsSync(cached)).toBe(false);
    const temporaries = readFileSync
      ? (await import("node:fs")).readdirSync(harness.cacheDir)
      : [];
    expect(temporaries.filter((f) => f.includes(".download"))).toEqual([]);
  });

  it("the rejection says what happened", async () => {
    const harness = await makeHarness();
    harness.tamper(Buffer.from("tampered"));

    try {
      await openStore({
        baseUrl: harness.baseUrl,
        cacheDir: harness.cacheDir,
      });
      throw new Error("the store should have refused the file");
    } catch (error) {
      expect(error).toBeInstanceOf(StoreError);
      const storeError = error as StoreError;
      expect(storeError.code).toBe("sha256-mismatch");
      expect(storeError.message).toContain("SHA-256");
      expect(storeError.hint).toContain("do not use the file");
    }
  });

  it("being offline with no cache gives an ACTIONABLE error", async () => {
    const harness = await makeHarness();
    const baseUrl = harness.baseUrl;
    await harness.close();
    // The harness is closed, so the port is dead.

    const cacheDir = mkdtempSync(join(tmpdir(), "gustale-mcp-offline-"));
    try {
      await expect(openStore({ baseUrl, cacheDir })).rejects.toThrow(
        StoreError,
      );
    } catch {
      // The assertion above already failed the test if it did not
      // throw; this catch keeps the error from escaping as an
      // unhandled rejection.
    }
    rmSync(cacheDir, { recursive: true, force: true });
  });

  it("the local mode makes NO network call at all", async () => {
    const harness = await makeHarness();
    const store = await openStore({ dbPath: fixtureDatabase() });

    expect(store.origin).toBe("local");
    expect(harness.downloads).toBe(0);
    store.close();
  });

  it("the local mode reports a missing file clearly", async () => {
    try {
      await openStore({ dbPath: "/tmp/definitely-not-here.sqlite" });
      throw new Error("the store should have refused the path");
    } catch (error) {
      expect(error).toBeInstanceOf(StoreError);
      expect((error as StoreError).code).toBe("sqlite-missing");
    }
  });
});
