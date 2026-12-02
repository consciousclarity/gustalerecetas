# HORIZON 1 — Flagship Interactive Atlas + Open Data

**A scoping document. No code. Awaiting the owner's sign-off.**

Written 2026-12-02, immediately after the first live bundle apply
(`docs/BUNDLE-RECEIPT-chongqing-hot-pot.md`).

---

## 0. What Horizon 0 actually left on the table

The live numbers, read this morning:

| | count |
|---|---|
| published dishes | **1,475** |
| dishes with **culture items** | **1** |
| dishes with **venues** | **1** |
| dishes with **lineages** | 41 |
| dishes with **contexts** (cousin/ancestor relations) | 13 |
| `dish_dish_contexts` rows | 15 |
| dishes with **journey beats** | 14 |
| `dish_lineages` rows | 46 |
| `dish_dish_families` rows | **1,446** |
| `dish_journey_movements` rows | 2 |
| `dish_ingredients` rows | 23 |

The one dish with culture items and venues is **chongqing-hot-pot** — the
pilot. Everything else is shallow.

**The read:** Horizon 0 proved the *factory*. Horizon 1 has to prove the
*library*. A flagship atlas over 1,475 dots where one dish has depth is a
map, not an atlas. The Diffusion Map is the thing that forces the depth,
because a migratory-ingredient graph cannot be drawn from a dish that has
no journey.

**So the ordering that matters is not UI-first. It is: deepen 100 dishes
→ then the flagship views that need depth.** Everything below is scoped
against that reality, not against an imaginary depth.

---

## 1. Thematic Cluster #1 — and Dish #2

### 1a. The two clusters, measured on live

Both clusters were queried read-only against live. The counts are from
`dishes`, `dish_categories`, `dish_lineages`, `dish_dish_contexts`.

**Cluster A — Communal Hot Pots & Broths.** Live slugs, with their
current depth:

| slug | lineages | contexts | techniques | names |
|---|---|---|---|---|
| `chongqing-hot-pot` | 0 | 0 | 0 | 3 |
| `ramen-japanese` | 1 | 0 | 2 | 21 |
| `pho-vietnamese` | 1 | 0 | 2 | 17 |
| `laksa` | 0 | 0 | 2 | 13 |
| `tom-yum` | 1 | 0 | 2 | 11 |
| `tom-yum-kung` | 0 | 0 | 0 | 1 |
| `bouillabaisse` | 0 | 0 | 0 | — |

**Cluster B — Filled Doughs.** Live slugs:

| slug | lineages | contexts | in "Dumpling" category |
|---|---|---|---|
| `pierogi` | 2 | 0 | yes |
| `jiaozi` | 1 | 0 | yes |
| `momo` | 1 | 0 | yes |
| `manti` | 0 | 0 | yes |
| `gyoza` | 0 | 0 | yes |
| `xiaolongbao` | 0 | 0 | yes |
| `empanada` | 1 | 0 | no (Appetizer) |
| `samosa` | 0 | 1 | no (Street snack) |

Live also has `dolma`, `kibbeh`, `acaraje`, `humita`, `vada`, `tacos-al-pastor`
and `boerek` in the wider filled-dough neighbourhood, so Cluster B has
~16 published dishes against Cluster A's ~7 in the strict hot-pot sense
(33 in the brothy sense, via the Soup/Stew/Noodle-soup categories).

### 1b. The recommendation — **Cluster A**, for four reasons

**1. The lineage story is real and it is already in the database.**
`chongqing-hot-pot` sits at the centre of a documented chain: Sichuan
`mala` → the numbing-and-tingling spice logic → the split-pot
`yuanxiao/maocai` tradition → the communal table. The neighbour dishes
(`tom-yum`, `laksa`, `pho-vietnamese`) each carry a **lineage row**, so
Cluster A can show a *documented* descent with real rows behind it from
day one. Cluster B's filled doughs are, by construction, mostly
**cousins** — parallel development of the same technique across
cultures — and there are only **2 `parallel_evolution` rows** in the
whole database.

**2. Cluster A's clusters are the *hard* case the atlas exists for.**
Cluster B is a taxonomic family; Cluster A is a **technique and a
commensality practice** spread across a dozen unrelated cuisines. A
diffusion map of "how a communal hot-pot practice, and the chilli-oil
that goes with it, travelled" is a genuinely interesting question that
the existing data model can answer. Filled doughs are *interesting* but
they are a list.

**3. It extends the pilot instead of abandoning it.** Chongqing is
already deep (7 culture items, 4 venues). Cluster A's first ten
dishes start from the one place the factory has already proven itself
and radiate.

**4. The ingredient filter the Diffusion Map wants, Cluster A has.**
Chilli, fermented soy (doubanjiang, fermented bean curd), and rice are
all load-bearing in Cluster A. Cluster B's ingredients are flour and
filling — the filter would light up everything or nothing.

**But — Cluster A has a real risk, and it is the reason to recommend a
hybrid.** Cluster A is *not* naturally a category. Live's taxonomy has
no "Hot pot" category; the 33 brothy dishes are scattered across
`Soup` (12), `Stew` (12), `Noodle soup` (9), `Curry` (8). A Cluster A
landing page has to either (a) hand-curate the list, or (b) invent a
category. **Recommendation: hand-curate, do not invent a category.**
`dish_dish_families` already carries 1,446 rows — a curated "family" is
the existing mechanism, and adding a category taxonomy value is a
migration and an editorial decision we do not need yet.

### 1c. The proposed 10-dish Cluster A

Hand-curated, extending Chongqing outward. All ten exist on live today.

| # | slug | why it earns a place | depth today |
|---|---|---|---|
| 1 | `chongqing-hot-pot` | the pilot; the origin of the form | **deep** |
| 2 | `tom-yum` | a different chilli-and-sour logic, same communal table | 0 |
| 3 | `laksa` | coconut + chilli + fermented fish; a *migratory* ingredient case | 0 |
| 4 | `pho-vietnamese` | the broth-and-herb method; lineage to `laksa` is arguable | 0 |
| 5 | `ramen-japanese` | the other great broth tradition; 21 names, strong taxonomy | 0 |
| 6 | `khao-soi` | northern Thai chilli+curry noodle broth | 0 |
| 7 | `shabu-shabu` | **Japanese communal pot** — the direct structural sibling | *not on live* |
| 8 | `jeongol` / `shabu` Korean | communal pot in Korea | *not on live* |
| 9 | `nabe` / `oden` | Japanese hot-pot and stew-pot | *not on live* |
| 10 | `fondue` | the non-Asian communal pot — proves the cluster is about *commensality*, not cuisine | *not on live* |

**Two honest notes.**
- Dishes 7–10 are **not on live**. Cluster A as a *concept* needs them,
  and 7 of 10 need to be created. That is fine for a cluster page —
  the page can list a dish that is *coming*, but the honest alternative
  is to curate the cluster from what exists.
- If the cluster must be 100% live-published today, the ten are:
  `chongqing-hot-pot`, `tom-yum`, `tom-yum-kung`, `laksa`, `pho-vietnamese`,
  `ramen-japanese`, `khao-soi`, `kimchi-jjigae`, `borscht`, `doro-wat` —
  with the caveat that **that** list drifts from "communal hot pot" into
  "anything served in a bowl". **Recommendation: ship the 10-dish page
  with the 4 not-yet-published entries marked as such.** It is more
  honest and it is a real editorial to-do list.

### 1d. Dish #2 — the first brand-new dish through the factory

**Recommendation: `laksa`.**

Reasons, in order of weight:

1. **It is the best test of the thing that is hardest.** `laksa` is a
   *culinary* argument: it is variously claimed by Peranakan
   (Malaysian/Singaporean), Cantonese and Thai. A bundle for it must
   make an editorial call about which lineage is *documented* and which
   is *claimed* — which is precisely the distinction `/compare` has to
   draw, and precisely what `dish_lineages.role` /
   `confidence_level` encode. If the factory can carry `laksa`'s
   contested history honestly, it can carry anything.
2. **It needs a chain, not a fact.** A bundle with a *sequence* —
   Peranakan → Thai → the coconut-milk broth's spread — forces the
   journey/beats machinery (`dish_journey_beats` has lat/lng,
   `year_approx`, `confidence`) to work. A dish with one origin does not.
3. **It brings the migratory ingredients the Diffusion Map needs**:
   coconut milk, chilli, fermented shrimp paste (*terasi*/*kapi*),
   rice noodles. That is three of the five filters.
4. **It is in the cluster already**, so the bundle lands on a page that
   exists.
5. **It is genuinely new**: `laksa` exists as a shallow dish on live
   (0 culture items, 0 venues, 0 lineages), so its bundle will produce a
   **real, non-zero delta** — and therefore the **first row of
   `public.gus_bundles_applied`** and the first `edit_history` audit
   row. The Chongqing apply could not produce either.

**Runner-up: `tom-yum`.** Sharper contrast with Chongqing (sour-hot,
not numbing-hot; lemongrass, not Sichuan pepper), but a cleaner and less
contested history — so it tests the factory less hard.

**Anti-recommendation: `shabu-shabu` or `fondue`.** They are lovely and
they are the *structurally* closest siblings of Chongqing, but they are
not on live, so the bundle would be creating a dish rather than
deepening one. That is a different job (and a good one — see
§2.4) — but it is not "Dish #2" in the sense of *validating the factory
on a dish that exists*.

---

## 2. Architecture for the three flagship builds

### 2.0 The good news, measured

Much of the substrate **already exists**. This is not a greenfield
horizon; it is a horizon that mostly wires together parts that are
already standing.

| needed | already exists | state |
|---|---|---|
| MapLibre map | `maplibre-gl ^6.19.0` in `apps/web` | shipped |
| `/atlas` page | `apps/web/src/pages/atlas.astro` + `AtlasIsland.tsx` | shipped, filter in the URL |
| Atlas map data | `GET /api/dishes/:slug/atlas`, `/api/atlas/connections`, `/api/atlas/counts` | shipped |
| Dish depth (5 sections) | `GET /api/dishes/:slug/depth` | shipped |
| Lineage graph | `GET /api/lineages`, `dish_lineages` with `role` + `confidence_level` | shipped, thin data |
| Families/taxonomy | `dish_dish_families` (1,446 rows) | shipped |
| Journey data model | `dish_journey_beats` (lat/lng, `year_approx`, `confidence`), `dish_journey_movements` | **schema only, 14 rows** |
| Static build | Astro, `output: 'static'`, Caddy → :4001 | shipped |

**The gap is data, not code.** `dish_journey_movements` has **2 rows**.
`dish_journey_beats` has 14. The Diffusion Map is a graph over a graph
that is not yet populated.

### 2.1 `/compare/[a]/vs/[b]` — Anatomy & Lineage Diff

**Shape.** A static shell + one client island, like `/atlas`. The island
fetches `/api/dishes/:a/depth` and `/api/dishes/:b/depth` plus a new
`GET /api/compare?a=&b=`.

**The lineage distinction is already in the schema.** `dish_lineages`
carries `role` and `confidence_level`, and live's distribution is
exactly the distinction you asked for:

- **Documented lineage** — `role` ∈ {`ancestor`, `descendant`,
  `regional_variant`, `fusion`, `adaptation`} with
  `confidence_level = 'documented'` (12 rows)
- **Convergent evolution** — `role` = `cousin` or
  `parallel_evolution` with `confidence_level` ∈ {`possible`,
  `parallel_evolution`} (13 rows)
- **The uncertain middle** — `role = 'uncertain'` /
  `confidence_level = 'uncertain'` (3 rows)

**The rule: never render a convergent relation in the same visual form
as a documented one.** A `cousin` with `confidence_level='possible'`
must not get the same connector, the same colour, or the same
"descended from" verb as an `ancestor` with `confidence_level='documented'`.
The UI should be able to say *"these are cousins, the connection is
plausible but not documented"* — and it must be able to say so **from the
data**, not from an editorial annotation, because the annotation would
not scale to 100 dishes.

**Three panels.**
1. **Anatomy diff** — `dish_anatomy_parts` (8 rows live today) and
   `dish_dish_ingredient_categories` (5 rows) side by side, with the
   **shared** parts marked as shared and the divergent ones as
   divergent. "Both are built on a bone broth; here is where they
   split."
2. **Lineage diff** — the documented-vs-convergent split above,
   rendered as two different relation types with their confidence
   carried through.
3. **Provenance** — the source rows behind each claim, with the source
   class badge, so the reader can see whether a claim rests on a
   monograph or on a food blog. `sources.source_class` exists; the
   depth route already reads it.

**Scale.** With 1,475 dishes there are ~1.08M possible pairs. Do not
generate pages. One route, one island, server-fetched.

### 2.2 Diffusion Map v1 on `/atlas`

**The data model is already right.** `dish_journey_beats` has `lat`,
`lng`, `year_approx`, `date_precision`, `confidence`, `evidence_kind`,
`place_role`, `changed_element`, `changed_from`, `changed_to`. That is
a migration story with a place, a time, a confidence and a *what
changed* — which is exactly a diffusion edge.

**Shape: a precomputed static JSON graph, rendered by MapLibre.**
`/atlas` already bakes its first paint server-side and hydrates an
island. The Diffusion Map should be the same pattern with a richer
payload: a `static/atlas-diffusion.json` (nodes = dishes, edges =
movements, each edge carrying `from_year`, `to_year`, `confidence`,
`evidence_kind`, `changed_element`) plus a client island for the
timeline scrubber and the ingredient filter.

**The timeline scrubber** drives `year_approx` on the beats. As the
scrubber moves, the map shows the dishes and edges known *by that year*.

**The migratory-ingredient filter** needs a decision, because the
ingredient tables are thin: `dish_ingredients` has **23 rows** and
`dish_dish_ingredient_categories` has **5**. For the filter to light up
chilli, tomato, wheat noodles, rice and fermented soy/fish across a
cluster, those five classes must be populated — which is a **bundle
problem**, not a code problem. The bundles must carry the ingredient
categories, or the filter has nothing to filter on.

**Recommendation on the filter's axis:** filter on the *changed element*
of a movement (`changed_element`), not on the dish's ingredient list.
The beat already records what changed and when; the ingredient list
does not move with the timeline. This also makes the filter honest: a
chilli line through the graph is a claim about *chilli travelling*, with
a date and a source, not a claim that a dish contains chilli.

**Precompute, not query.** The graph is small (hundreds of nodes
initially) and changes only when content is applied. A build-time
JSON is right, and it keeps `/atlas` static.

### 2.3 Open Data v1 + `@gustale/mcp`

**The licence is already right:** AGPL-3.0 (code) + CC-BY-SA-4.0
(content), per the README and the `media.license` column.

**Export pipeline** — a script that runs after a content change and
emits, from the same query layer the API uses:

- **JSON-LD** — the natural shape here, because the DB is already
  graph-shaped (dishes → lineages → families → places → sources). Each
  dish becomes a `@graph` node with `sameAs` links to its place and its
  sources. The site's existing `/api/dishes/:slug` shape is already
  close to a JSON-LD node; this is a serialisation change, not a
  modelling exercise.
- **Parquet** — columnar, typed, and the format a data scientist
  actually wants for a 100k-row table. Written from the same rows.
- **SQLite** — one file, no server, and the format that makes
  "download the whole atlas and explore it" a one-liner.

**`@gustale/mcp`** — a **read-only** MCP server over the same exported
artefacts, not over the live database. That is a deliberate choice:
- the MCP server inherits the CC-BY-SA export's licensing and shape, so
  there is exactly one definition of "a dish";
- it needs no database credentials, so its blast radius is a static file;
- it cannot mutate anything, by construction.

Tools it should expose: `search_dishes`, `get_dish`, `get_lineage`,
`compare_dishes`, `get_sources_for_dish`. The last one matters: an MCP
that returns a claim without its source is not a Gustale tool, it is a
plausible-sounding one.

**Release shape:** a versioned static directory, e.g.
`https://gustale.com/open-data/v1/dishes.jsonld`, plus a
`dataset.json` manifest, plus per-format files. Cacheable
immutably, like the existing media.

### 2.4 Astro hybrid SSR — **not needed yet. Here is the reasoning.**

**The short answer: static + client islands handles Horizon 1 cleanly.
Do not switch to hybrid SSR before `/compare` and 100 deep dishes.**

**What the facts actually are.**
- The web is `output: 'static'` today, served by Caddy from :4001, and
  Caddy already proxies `/api/*` to the Fastify API on :4000.
- `/atlas` — the closest thing to a flagship interactive page — is
  *already* static-with-an-island, and it is the page most like the
  Diffusion Map. It has a server-baked first paint and a client island
  for the filter. That is the pattern the Diffusion Map should copy.
- The API already serves every endpoint the three builds need. There is
  no endpoint that requires SSR to exist.

**What would actually force SSR: per-URL content that cannot be
precomputed.** That is `/compare/[a]/vs/[b]`. With 1,475 dishes there
are ~1M pairs, so you cannot pre-generate static pages — but you also
do not need to, because a **client island fetching a JSON comparison
from the API** is the same user experience. The page shell is static;
the comparison payload is fetched. That is exactly how `/atlas`'s filter
already works.

**The real cost of hybrid SSR, stated honestly:** it converts a
zero-runtime static site into a Node process on the request path, which
means the Caddy cache becomes load-bearing, the API and the web share
failure modes, and every deploy now has a server to restart. For pages
whose data changes on a *publish* cadence, that is a bad trade — the
content is static between publishes, so the cache hits ~100% of the
time and the SSR layer does nothing but add a failure mode.

**The trigger to revisit.** Switch to hybrid SSR when *one* of these is
true:
1. `/compare` is in the **sitemap** and needs server-rendered HTML for
   crawlers — i.e. SEO starts to matter for pair pages. This is the
   most likely trigger, and it is a real one: a compare page is
   linkable content, and linkable content should be indexable.
2. A page's content depends on **the reader** (locale + preferences)
   in a way a static build cannot express.
3. The static graph JSON exceeds the point where a build-time export is
   cheaper than a runtime query.

**The recommendation:** build Horizon 1 static. Make the compare API
return a **complete, standalone JSON payload** — so that the same
payload can be server-rendered into HTML later without changing the
API's contract. When SEO for pair pages actually matters, add
`output: 'server'` for *that route only*, behind Caddy with a long
`max-age`, and leave the rest of the site static. Astro supports
per-route `export const prerender = false`, so this is a **one-file
change**, not a migration.

---

## 3. The critical path, in order

The order below is not preference. It is dependency.

**Step 0 — Merge PR #391** (owner action; gate script).
Until it is merged, the importer cannot reach live from merged code.

**Step 1 — Dish #2's bundle: `laksa`.**
This is the first bundle with a **non-zero delta**, so it writes the
first `gus_bundles_applied` row and the first audit row. It validates
the factory in the real world — the thing the Chongqing apply could not
do, because live was already at that content.
*Also carry in the same bundle: the ingredient categories and the
journey beats.* A bundle that does not carry ingredients and movements
does not make the Diffusion Map any closer to possible.

**Step 2 — Deepen to 10 dishes of Cluster A** (the cluster table in §1c).
Each is one bundle, one PR. This is where the 1-PR factory becomes a
*rhythm*.

**Step 3 — `/compare/[a]/vs/[b]`.**
The endpoints exist (`/api/dishes/:slug/depth`, `/api/lineages`); the
compare page and the `role`/`confidence` rendering are new. The
documented-vs-convergent rule is the whole design and it is 20 lines of
rendering, given the schema is right — and the schema **is** right.

**Step 4 — Diffusion Map v1.**
Gated on Step 2 having populated `dish_journey_beats` and
`dish_journey_movements` for the cluster. Building the map before the
data is a UI that renders an empty graph.

**Step 5 — Open Data v1 + `@gustale/mcp`.**
Gated on a **stable** export shape. Exporting a schema that is still
moving means re-releasing every file. Do it after Step 3, when
`/compare` has settled what "a dish" means to a machine.

**Step 6 — Revisit hybrid SSR** only if the SEO trigger in §2.4 fires.

---

## 4. Decisions needed from the owner

1. **Cluster A or Cluster B?** *Recommendation: A*, with the 4
   not-yet-published entries marked as coming.
2. **Dish #2 = `laksa`?** *Recommendation: yes.* It is the contested
   one, it needs a chain, and it produces a real delta.
3. **Cluster page for not-yet-published dishes?** *Recommendation: yes,
   marked.* An honest "coming" list is better than a cluster that
   quietly drifts into "soups".
4. **Hand-curate the cluster, or add a "Hot pot" category?** *Recommendation:
   hand-curate.* A category is a migration and a taxonomy decision we
   do not need yet; `dish_dish_families` is the existing mechanism.
5. **Does the bundle carry ingredient categories and journey beats from
   Dish #2 onward?** *Recommendation: yes, from `laksa` onward.* The
   Diffusion Map is Step 4 and it is gated on this data.
6. **Open Data release cadence?** *Recommendation: on publish, not on a
   schedule.* A publish is the only moment the data changes.
7. **Is `/compare` in the sitemap?** *Recommendation: not in Horizon 1.*
   Decide at Step 3, because the answer decides whether hybrid SSR ever
   enters the plan.
