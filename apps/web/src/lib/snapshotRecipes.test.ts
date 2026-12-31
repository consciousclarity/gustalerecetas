/**
 * The site is built from a snapshot: the fetcher writes it, the mock serves
 * it to the build. A recipe that is in the list but whose own answer is
 * missing gets a static page that says "Recipe not found".
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

const script = (name: string) =>
  fileURLToPath(new URL(`../../scripts/${name}`, import.meta.url));

const DISH = {
  slug: "paella",
  name: "paella",
  updatedAt: "2026-01-01T00:00:00.000Z",
  ingredients: [],
};
const ROW = { slug: "paella-recipe", title: "Paella", dish: DISH };
const DETAIL = {
  recipe: { ...ROW, sentences: [{ text: "Heat the oil." }] },
  sources: [{ title: "A source" }],
};

let detailStatus = 200;
const api = createServer((req, res) => {
  const path = (req.url ?? "").split("?")[0];
  const send = (body: unknown, status = 200) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };
  if (path === "/api/content-version") return send({ version: "v1" });
  if (path === "/api/ingredients") return send({ ingredients: [] });
  if (path === "/api/dishes") return send({ dishes: [DISH], total: 1 });
  if (path.startsWith("/api/dishes/")) return send(DISH);
  if (path === "/api/recipes") return send({ recipes: [ROW], total: 1 });
  if (path === "/api/recipes/paella-recipe")
    return send(detailStatus === 200 ? DETAIL : {}, detailStatus);
  return send({});
});

const dir = mkdtempSync(join(tmpdir(), "snapshot-recipes-"));
const out = join(dir, "snapshot.json");
let port = 0;

before(async () => {
  await new Promise<void>((resolve) => api.listen(0, "127.0.0.1", resolve));
  port = (api.address() as { port: number }).port;
});
after(() => {
  api.close();
  rmSync(dir, { recursive: true, force: true });
});

const runFetcher = () =>
  new Promise<number>((resolve) => {
    spawn(
      process.execPath,
      [
        script("fetch-live-snapshot.mjs"),
        "--api",
        `http://127.0.0.1:${port}`,
        "--out",
        out,
        "--cache",
        join(dir, "cache.json"),
      ],
      { stdio: "ignore" },
    ).on("close", (code) => resolve(code ?? -1));
  });

test("the build gets each published recipe, not only the list", async () => {
  assert.equal(await runFetcher(), 0);
  assert.deepEqual(
    JSON.parse(readFileSync(out, "utf8")).recipes.details["paella-recipe"],
    DETAIL,
  );

  const mock = spawn(
    process.execPath,
    [script("mock-api.mjs"), "--port", "18753"],
    { env: { ...process.env, SNAPSHOT_FILE: out }, stdio: "ignore" },
  );
  try {
    const get = (path: string) => fetch(`http://127.0.0.1:18753${path}`);
    for (let i = 0; ; i++) {
      try {
        await get("/api/recipes");
        break;
      } catch (err) {
        if (i > 100) throw err;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    const found = await get("/api/recipes/paella-recipe");
    assert.equal(found.status, 200);
    assert.deepEqual(await found.json(), DETAIL);
    assert.equal((await get("/api/recipes/no-such-recipe")).status, 404);
  } finally {
    mock.kill();
  }
});

test("a recipe that cannot be read stops the run", async () => {
  detailStatus = 500;
  assert.notEqual(await runFetcher(), 0);
});
