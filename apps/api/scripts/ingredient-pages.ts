/**
 * Brings researched ingredients to the site. Run it in apps/api:
 *
 *   npx tsx scripts/ingredient-pages.ts draft STATE garlic
 *       writes content/ingredients/garlic.yaml from the research
 *   npx tsx scripts/ingredient-pages.ts check STATE [garlic ...]
 *       compares page files with the research and the page contract
 *   npx tsx scripts/ingredient-pages.ts build gus-300 garlic eggplant
 *       writes one data migration with its rollback, and registers it
 *
 * STATE is a checkout of the private repository gustale-state. Nothing here
 * talks to the database: a batch goes live by the procedure of docs/RULES.md.
 */

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse, stringify } from "yaml";
import {
  type BatchPage,
  buildMigration,
  buildRollback,
  markerOf,
} from "./ingredient-page-batch.js";
import {
  compareWithResearch,
  compilePage,
  countryPlaces,
  draftPage,
  type PageFile,
  type Places,
  pageFileSchema,
  placesSchema,
  type Research,
} from "./ingredient-page-file.js";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const CONTENT = join(REPO, "content/ingredients");
const DRAWINGS = join(REPO, "apps/web/src/assets/ingredients");
const API = process.env.GUSTALE_API ?? "https://api.gustale.com";
const SITE = process.env.GUSTALE_SITE ?? "https://gustale.com";

const fail = (message: string): never => {
  console.error(message);
  process.exit(1);
};
const read = (path: string) => readFileSync(path, "utf8");
const places = (): Places => ({
  ...countryPlaces(
    JSON.parse(read(join(REPO, "apps/web/public/data/countries.json")))
      .features,
  ),
  ...placesSchema.parse(parse(read(join(CONTENT, "places.yaml")))),
});
const pageFile = (slug: string): PageFile =>
  pageFileSchema.parse(parse(read(join(CONTENT, `${slug}.yaml`))));
const research = (state: string, slug: string): Research =>
  parse(read(join(state, "docs/drafts/ingredients", `${slug}.yaml`)));
const allSlugs = () =>
  readdirSync(CONTENT)
    .filter((f) => f.endsWith(".yaml") && f !== "places.yaml")
    .map((f) => f.slice(0, -5));

function draft(state: string, slug: string) {
  const out = join(CONTENT, `${slug}.yaml`);
  if (existsSync(out)) fail(`${out} exists already`);
  const file = draftPage(research(state, slug), places());
  writeFileSync(out, stringify(file, { lineWidth: 0 }));
  console.log(`written: ${out}`);
  console.log(compilePage(file, places()).problems.join("\n"));
}

function check(state: string, slugs: string[]) {
  let bad = 0;
  for (const slug of slugs.length > 0 ? slugs : allSlugs()) {
    const file = pageFile(slug);
    const problems = [
      ...compilePage(file, places()).problems,
      ...compareWithResearch(file, research(state, slug)),
    ];
    if (problems.length > 0) bad++;
    console.log(
      problems.length > 0
        ? `${slug}:\n- ${problems.join("\n- ")}`
        : `${slug}: good${file.checkedOn ? "" : ", but not read a second time yet"}`,
    );
  }
  if (bad > 0) process.exit(1);
}

/** Puts `text` in front of the line that starts with `anchor`, once. */
function insertBefore(path: string, anchor: string, text: string) {
  const full = join(REPO, path);
  const before = read(full);
  const parts = before.split(`\n${anchor}`);
  if (parts.length !== 2) fail(`${path}: expected "${anchor}" once`);
  writeFileSync(full, `${parts[0]}\n${text}${anchor}${parts[1]}`);
}

interface ListedIngredient {
  slug: string;
}

/** A public answer of the API, or null for a 404. */
async function get<T>(path: string): Promise<T | null> {
  const res = await fetch(`${API}${path}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

/**
 * What live knows: public ingredients, and drafts that a dish uses. A draft
 * has no public API answer, but it has a page on the site. The dishes are not
 * asked: every GET of a dish counts as a view and writes to live.
 */
async function liveIngredients(slugs: string[]) {
  const list = await get<{ ingredients: ListedIngredient[] }>(
    "/api/ingredients?limit=200",
  );
  const published = new Set((list?.ingredients ?? []).map((i) => i.slug));
  if (published.size === 200) throw new Error("read more than one page");
  const known = new Set(published);
  for (const slug of slugs) {
    const res = await fetch(`${SITE}/ingredients/${slug}`, {
      method: "HEAD",
      redirect: "manual",
    });
    if (res.status === 200) known.add(slug);
    else if (res.status !== 404) {
      throw new Error(`/ingredients/${slug}: HTTP ${res.status}`);
    }
  }
  return { published, known };
}

async function build(id: string, slugs: string[]) {
  if (!/^gus-\d{3}$/.test(id) || slugs.length === 0) {
    fail("build needs a number like gus-300 and the slugs");
  }
  if (
    readdirSync(join(REPO, "db/migrations")).some((f) => f.startsWith(`${id}-`))
  ) {
    fail(`${id} is taken`);
  }
  const { published, known } = await liveIngredients(slugs);
  const batch: BatchPage[] = [];
  for (const slug of slugs) {
    const file = pageFile(slug);
    const { page, problems } = compilePage(file, places());
    if (!page || !file.checkedOn) {
      return fail(
        `${slug}: ${problems.join("; ") || "not read a second time yet"}`,
      );
    }
    if (!existsSync(join(DRAWINGS, `${slug}.json`))) {
      fail(`${slug}: a page goes live with its drawing, and there is none`);
    }
    const live = await get<{ page?: unknown }>(`/api/ingredients/${slug}`);
    if (live?.page) fail(`${slug}: has a page already`);
    batch.push({
      slug,
      name: file.name,
      category: file.category,
      scientificName: file.scientificName,
      checkedOn: file.checkedOn,
      page,
      state: published.has(slug)
        ? "published"
        : known.has(slug)
          ? "draft"
          : "new",
    });
  }

  const name = `${id}-ingredient-pages`;
  const sql = buildMigration(id, batch);
  writeFileSync(join(REPO, `db/migrations/${name}.sql`), sql);
  writeFileSync(
    join(REPO, `db/migrations/rollback/${name}.down.sql`),
    buildRollback(id, batch),
  );
  register(id, name, sql, batch);
  for (const { slug, state } of batch) console.log(`${slug}: ${state}`);
  console.log(`written: db/migrations/${name}.sql, and its rollback`);
}

/** The test chains, the manifest, and the row counts live may change by. */
function register(id: string, name: string, sql: string, batch: BatchPage[]) {
  const file = `db/migrations/${name}.sql`;
  const tag = id.replace("-", "");
  const variable = `MIGRATION_${tag.toUpperCase()}`;
  const good = `skipped cleanly|${markerOf(id)}: [1-9][0-9]* passed, 0 failed`;
  const title = `${id} the researched ingredient pages`;
  const failed = `the ${id} migration reported nothing -- it did not run.`;

  insertBefore(
    "db/migrations/MANIFEST.toml",
    '[[migration]]\nfile = "db/migrations/gus-275-',
    `[[migration]]\nfile = "${file}"\nphase = "chain"\n\n`,
  );
  const chain = "scripts/ci-migration-chain.sh";
  insertBefore(chain, "MIGRATION_GUS275=", `${variable}=${file}\n`);
  insertBefore(
    chain,
    "# gus-275 -- ",
    `# ${title}. Needs 0085.
echo "--- ${title}"
run_pg -v ON_ERROR_STOP=1 -f - < "$${variable}" >/tmp/m${tag}.log 2>&1 \\
  || { echo "FAILED: ${id}"; grep -E 'ERROR|NOTICE' /tmp/m${tag}.log | tail -12; fail=1; }
grep -qE '${good}' /tmp/m${tag}.log \\
  || { echo "FAILED: ${failed}"; fail=1; }
[ $fail -eq 0 ] || exit 1

`,
  );
  insertBefore(
    "scripts/repro-ci-db.sh",
    "# gus-275 -- ",
    `step "${title}"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../${file}" > /tmp/repro_${tag}.log 2>&1 \\
  || { echo "  FAILED: ${id}"; grep -E 'ERROR' /tmp/repro_${tag}.log | head -8; fail=1; }
if ! grep -qE '${good}' /tmp/repro_${tag}.log; then
  echo "  FAILED: ${failed}"
  fail=1
fi

`,
  );
  insertBefore(
    "scripts/ci/apply-ephemeral-migrations.sh",
    'apply_sql_marker "Apply the families from the own text (gus-275)"',
    `# ${title}. Needs 0085. It skips cleanly or proves itself.
require_file "${file}"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: ${file} (the researched ingredient pages)"
else
  run_psql -f ${file} 2>&1 | tee "$LOG_DIR/m${tag}.log"
  if ! grep -qE '${good}' "$LOG_DIR/m${tag}.log"; then
    echo "::error::${failed}" >&2
    exit 1
  fi
fi

`,
  );
  const sha = createHash("sha256").update(sql).digest("hex");
  const added = batch.filter((b) => b.state === "new").length;
  // Migrations are declared before the bundles, in the part above the first.
  const declared = join(REPO, "scripts/live-declared-changes.txt");
  const lines = read(declared).split("\n");
  const bundle = lines.findIndex((line) => line.startsWith("bundle:"));
  const gap = lines.lastIndexOf("", bundle < 0 ? lines.length : bundle);
  lines.splice(
    gap,
    0,
    "",
    `# ── ${name}.sql ────────────────────────────────`,
    "#",
    `# The researched pages of ${batch.length} ingredients, ${added} of them new to the`,
    "# catalogue. Counted by the tool that wrote it. NOT measured on a copy of",
    "# live: that is the dry run of the apply procedure.",
    `${sha}  ingredient_pages +${batch.length}`,
    `${sha}  ingredients +${added}`,
  );
  writeFileSync(declared, lines.join("\n"));
}

const [command, first, ...rest] = process.argv.slice(2);
if (command === "draft" && first && rest.length === 1) {
  draft(first, rest[0] as string);
} else if (command === "check" && first) {
  check(first, rest);
} else if (command === "build" && first) {
  await build(first, rest);
} else {
  fail("draft STATE slug | check STATE [slug ...] | build gus-NNN slug ...");
}
