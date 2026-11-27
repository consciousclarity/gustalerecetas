# Gustale Production Schema Reference — Atlas Publication Tables

**Source:** live `shared-postgres` → database `gustale`, schema `public`, read 2026-11-24 via
`ssh root@62.72.7.218 "docker exec -u postgres shared-postgres psql -U postgres -d gustale"`.
Read-only: no DDL, no writes, no DML.

**Also read:** `packages/db/src/schema/index.ts` (Drizzle), `db/migrations/0025_adr002_description_sentences.sql`,
`db/migrations/0066_c2_content_batch.sql`, `db/migrations/0068_original_wording_content_batch.sql`,
`packages/db/drizzle/0006_lineages.sql`, `packages/db/drizzle/0008_dish_journey_beats.sql`,
`packages/db/src/seed-data/lineages.ts`, `apps/api/src/routes/dishes-write.ts`, `apps/api/src/routes/lineages.ts`.

> **Drizzle ↔ production drift — read this first.**
> `packages/db/src/schema/index.ts` is *not* authoritative for every column. Production has **PostgreSQL ENUM types**
> where Drizzle declares plain `text`:
> `description_sentences.field` → `description_sentence_field` (`short`,`long`)
> `description_sentences.anchor_status` → `description_sentence_anchor_status` (`full`,`partial`,`none`)
> Production also has the `dishes.content_type` CHECK and `dishes.sentence_managed` column that Drizzle's
> `dishes` table does not fully model. **The live database is the truth; the Drizzle file is a lagging mirror.**

---

## 1. `dishes`

| # | column | type | null | default |
|---|--------|------|------|---------|
| 1 | id | uuid | NO | `uuid_generate_v4()` |
| 2 | canonical_name | text | NO | — |
| 3 | slug | text | NO | — |
| 4 | short_description | text | YES | — |
| 5 | long_description | text | YES | — |
| 6 | origin_geo_id | uuid | YES | — |
| 7 | origin_location | geometry | YES | — |
| 8 | origin_date_earliest | integer | YES | — |
| 9 | origin_date_latest | integer | YES | — |
| 10 | status | text | NO | `'draft'::text` |
| 11 | view_count | integer | NO | `0` |
| 12 | edit_count | integer | NO | `0` |
| 13 | contributor_count | integer | NO | `0` |
| 14 | created_at | timestamptz | NO | `now()` |
| 15 | updated_at | timestamptz | NO | `now()` |
| 16 | created_by | text | YES | — |
| 17 | last_edited_by | text | YES | — |
| 18 | sentence_managed | boolean | NO | `false` |
| 19 | pool_a_batch | integer | YES | — |
| 20 | content_type | text | NO | `'dish'::text` |

**PK** `dishes_pkey` — `PRIMARY KEY (id)`
**UNIQUE** `dishes_slug_unique` — `UNIQUE (slug)`

**FK**
```
dishes_origin_geo_id_geo_entities_id_fk
  FOREIGN KEY (origin_geo_id) REFERENCES geo_entities(id)      -- no ON DELETE clause (NO ACTION)
```

**CHECK (verbatim)**
```
dishes_status_check
CHECK ((status = ANY (ARRAY['draft'::text, 'published'::text, 'archived'::text])))

dishes_content_type_check
CHECK ((content_type = ANY (ARRAY['dish'::text, 'drink'::text])))

dishes_origin_location_bounds_check
CHECK (((origin_location IS NULL) OR ((st_x((origin_location)::geometry) >= ('-180'::integer)::double precision) AND (st_x((origin_location)::geometry) <= (180)::double precision) AND (st_y((origin_location)::geometry) >= ('-90'::integer)::double precision) AND (st_y((origin_location)::geometry) <= (90)::double precision) AND (st_srid((origin_location)::geometry) = 4326))))
```

**TRIGGER** — `description_sentences_guard_short_description_trg` (BEFORE UPDATE ON `dishes` FOR EACH ROW).
Full body in §3; it is the sentences-before-column gate.

**Indexes:** `dishes_pkey`, `dishes_slug_unique` (unique), `dishes_content_type_idx` (btree `content_type` WHERE `status='published'`), `dishes_pool_a_batch_idx`.

**No generated columns, no rules.**

---

## 2. `description_sentences`

| # | column | type | null | default |
|---|--------|------|------|---------|
| 1 | id | uuid | NO | `uuid_generate_v4()` |
| 2 | dish_id | uuid | NO | — |
| 3 | field | **USER-DEFINED `description_sentence_field`** | NO | — |
| 4 | locale | text | NO | `'en'::text` |
| 5 | position | integer | NO | — |
| 6 | text | text | NO | — |
| 7 | source_sentence_id | uuid | YES | — |
| 8 | anchor_status | **USER-DEFINED `description_sentence_anchor_status`** | NO | `'none'::description_sentence_anchor_status` |
| 9 | created_at | timestamptz | NO | `now()` |
| 10 | updated_at | timestamptz | NO | `now()` |

**PK** `description_sentences_pkey` — `PRIMARY KEY (id)`
**UNIQUE** `description_sentences_unique` — `UNIQUE NULLS NOT DISTINCT (dish_id, field, locale, "position")`
*(NULLS NOT DISTINCT: `position` collisions are rejected even if any component is NULL.)*

**FK**
```
description_sentences_dish_id_fkey
  FOREIGN KEY (dish_id) REFERENCES dishes(id) ON DELETE CASCADE
description_sentences_source_sentence_id_fkey
  FOREIGN KEY (source_sentence_id) REFERENCES description_sentences(id) ON DELETE CASCADE
```

**CHECK (verbatim)**
```
description_sentences_translation_shape
CHECK ((((locale = 'en'::text) AND (source_sentence_id IS NULL)) OR ((locale <> 'en'::text) AND (source_sentence_id IS NOT NULL))))
```

**Enum vocabularies (production `public` types)**
```
description_sentence_field        : short, long
description_sentence_anchor_status : full, partial, none
```
(All production `public` enums, for completeness: `citation_stance` = supports/refutes/context;
`claim_class` = documented/scholarly_interpretation/oral_tradition/disputed/hypothesis/unsupported;
`independence_relation` = independent/derived/unassessed; `sentence_translation_status` = draft/machine/reviewed;
`source_candidate_status` = candidate/fetched/rejected; `source_class` = S1..S7;
`user_role` = visitor/contributor/moderator/admin;
`verification_state` = draft/research_pending/under_review/verified/published/disputed/needs_revision.)

**TRIGGERS**
```
description_sentences_touch_updated_at_trg
  BEFORE UPDATE ON public.description_sentences FOR EACH ROW
  EXECUTE FUNCTION description_sentences_touch_updated_at()      -- NEW.updated_at := now()

description_sentences_mark_translations_stale_trg
  AFTER UPDATE OF text ON public.description_sentences FOR EACH ROW
  EXECUTE FUNCTION description_sentences_mark_translations_stale()
  -- only for locale='en' and only when text actually changed;
  -- sets is_stale=true on description_sentence_translations for that source_sentence_id
```

**Indexes:** `description_sentences_pkey`, `description_sentences_unique` (unique, NULLS NOT DISTINCT),
`description_sentences_dish_idx` (dish_id, field, locale, position), `description_sentences_locale_idx` (locale),
`description_sentences_source_idx` (source_sentence_id) WHERE `source_sentence_id IS NOT NULL`.

**Live data:** 319 rows, all `locale='en'`, all `anchor_status='none'`; 148 `short`, 171 `long`.
121 dishes are `sentence_managed = true` (all published).

---

### 2a. `description_sentences_guard_short_description_trg` — THE SENTENCES-BEFORE-COLUMN ORDER

**Trigger definition (verbatim)**
```
CREATE TRIGGER description_sentences_guard_short_description_trg
BEFORE UPDATE ON public.dishes
FOR EACH ROW EXECUTE FUNCTION description_sentences_guard_short_description()
```

**Function body (verbatim)**
```sql
CREATE OR REPLACE FUNCTION public.description_sentences_guard_short_description()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  rendered text;
BEGIN
  IF NOT OLD.sentence_managed THEN
    RETURN NEW;
  END IF;

  -- An UPDATE that does not touch short_description is fine.
  IF NEW.short_description IS NOT DISTINCT FROM OLD.short_description THEN
    RETURN NEW;
  END IF;

  SELECT string_agg(s.text, '' ORDER BY s.position)
    INTO rendered
    FROM description_sentences s
   WHERE s.dish_id = NEW.id
     AND s.field = 'short'
     AND s.locale = 'en';

  -- A MANAGED DISH WITH NO SENTENCES IS A BROKEN DISH, and the write
  -- is refused. The earlier version allowed it, on the reasoning that
  -- "the sentence table has not been populated yet" — but that
  -- reasoning is wrong: `sentence_managed` is set BY the population
  -- run, so a managed dish always has sentences. A managed dish with
  -- none means the sentences were deleted, and accepting the write
  -- would let the two drift apart with no way back.
  IF rendered IS NULL THEN
    RAISE EXCEPTION
      'dish % is sentence_managed but has no description sentences; refusing the write',
      NEW.id
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;

  IF NEW.short_description IS DISTINCT FROM rendered THEN
    RAISE EXCEPTION
      'short_description for dish % does not match its description sentences (the sentence table is the source of truth for a sentence_managed dish)',
      NEW.id
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;

  RETURN NEW;
END;
$function$
```

**What it forbids, precisely:**
1. On an **UPDATE of `dishes`** where `OLD.sentence_managed = true` and `NEW.short_description IS DISTINCT FROM OLD.short_description`:
   - if the dish has **zero** `short`/`en` sentences → `RAISE EXCEPTION '… is sentence_managed but has no description sentences; refusing the write'` (`integrity_constraint_violation`);
   - if the new `short_description` ≠ `string_agg(text, '' ORDER BY position)` over the dish's `short`/`en` sentences → `RAISE EXCEPTION 'short_description for dish % does not match its description sentences …'`.
2. It does **not** fire on INSERT (BEFORE UPDATE only).
3. It does **not** fire when `OLD.sentence_managed = false`, and does not fire when `short_description` is unchanged.
4. It **does** fire when the same UPDATE sets `sentence_managed` false→true *and* changes `short_description` — because the guard reads `OLD.sentence_managed`. **Therefore a migration must never set `sentence_managed = true` and change `short_description` in the same UPDATE.**

**The required order — sentences FIRST, then the column.** Verified against the shipped content migrations
(`db/migrations/0066_c2_content_batch.sql`, `db/migrations/0068_original_wording_content_batch.sql`):

> "So for the two sentence-managed dishes the sentences are written first and the column second, in that order, inside one transaction. The trigger compares OLD against NEW and only fires when the column changes, so writing sentences first and the column second passes."

The shipped pattern is:
```sql
-- 1. DELETE the old 'short'/'long' 'en' sentences (if replacing)
-- 2. INSERT the new sentences (field, locale='en', position, text)
-- 3. UPDATE dishes SET short_description = (SELECT string_agg(s.text,'' ORDER BY s.position)
--                          FROM description_sentences s
--                          WHERE s.dish_id = d.id AND s.field='short' AND s.locale='en'),
--                       long_description  = (... field='long' ...)
--    WHERE slug = '...';
```
Note `string_agg` concatenates with **no separator** (`''`), and the source sentences carry their own
trailing whitespace ("the whitespace … the concatenation is byte-for-byte equal to the original text").
The `long_description` column is **not** guarded by any trigger — only `short_description` is.

---

## 3. `dish_families`

| # | column | type | null | default |
|---|--------|------|------|---------|
| 1 | id | uuid | NO | `uuid_generate_v4()` |
| 2 | slug | text | NO | — |
| 3 | name | text | NO | — |
| 4 | description | text | YES | — |
| 5 | created_at | timestamptz | NO | `now()` |
| 6 | parent_id | uuid | YES | — |
| 7 | wikidata_id | text | YES | — |
| 8 | family_class | text | YES | — |
| 9 | listed | boolean | NO | `true` |

**PK** `dish_families_pkey` — `PRIMARY KEY (id)`
**UNIQUE** `dish_families_slug_key` — `UNIQUE (slug)`

**FK**
```
dish_families_parent_id_fkey
  FOREIGN KEY (parent_id) REFERENCES dish_families(id)     -- self-referential; NO ON DELETE clause (NO ACTION)
```

**CHECK (verbatim)**
```
dish_families_class_check
CHECK (((family_class IS NULL) OR (family_class = ANY (ARRAY['FORM'::text, 'COURSE'::text, 'CUISINE'::text, 'CONTENT TYPE'::text]))))
```
`family_class` vocabulary — **exact, case-sensitive, note the SPACE in `'CONTENT TYPE'`**:
`FORM` | `COURSE` | `CUISINE` | `CONTENT TYPE`  (or NULL)

**TRIGGERS**
```
dish_families_parent_cycle_trg
  BEFORE INSERT OR UPDATE OF parent_id ON public.dish_families FOR EACH ROW
  EXECUTE FUNCTION dish_families_parent_cycle_guard()
  -- recursive walk up parent_id chain; raises
  -- 'the family parent chain would form a cycle (family % -> parent %)'

trg_family_parent
  BEFORE INSERT OR UPDATE ON public.dish_families FOR EACH ROW
  EXECUTE FUNCTION assert_family_parent()
  -- raises 'dish_family % cannot be its own parent' when NEW.parent_id = NEW.id
```

**Indexes:** `dish_families_pkey`, `dish_families_slug_key` (unique), `dish_families_parent_id_idx`,
`dish_families_wikidata_id_idx` (partial, WHERE `wikidata_id IS NOT NULL`).

**Live data:** 306 rows. `family_class` distribution: `FORM`/listed=172, `CONTENT TYPE`/listed=70,
`COURSE`/listed=59, `FORM`/listed=false=10, `CUISINE`/listed=false=5.
`listed = true` means the family appears in the public taxonomy.

**There is NO representative-dishes / members column on `dish_families`, and there is NO `taxonomy` table.**
The only jsonb columns in the whole `public` schema are listed in §NOTABLE BUSINESS RULES §12.

---

## 4. `dish_dish_families` (the membership table)

| # | column | type | null | default |
|---|--------|------|------|---------|
| 1 | id | uuid | NO | `uuid_generate_v4()` |
| 2 | dish_id | uuid | NO | — |
| 3 | value_id | uuid | NO | — |
| 4 | is_primary | boolean | NO | `false` |
| 5 | created_at | timestamptz | NO | `now()` |
| 6 | provenance | text | NO | `'preparation'::text` |
| 7 | status | text | NO | `'active'::text` |

**PK** `dish_dish_families_pkey` — `PRIMARY KEY (id)`
**UNIQUE** `dish_dish_families_single` — `UNIQUE (dish_id)`
**← this is the "no-singleton" rule: a dish may belong to exactly ONE family. A second row for the same dish is rejected.**

**FK**
```
dish_dish_families_dish_id_fkey
  FOREIGN KEY (dish_id) REFERENCES dishes(id) ON DELETE CASCADE
dish_dish_families_value_id_fkey
  FOREIGN KEY (value_id) REFERENCES dish_families(id) ON DELETE CASCADE
```

**CHECK: NONE.** There is **no CHECK constraint on `provenance` and none on `status`.**
`provenance` is a free-text `text` column. Live values in use:
`wikidata-class` (1353), `preparation` (92), `curator-verified` (1). The default is `'preparation'`.
`status` live values: `active` only.

**TRIGGERS**
```
trg_provenance_status_families
  BEFORE INSERT OR UPDATE ON public.dish_dish_families FOR EACH ROW
  EXECUTE FUNCTION assert_provenance_status()
```
`assert_provenance_status()` (verbatim):
```sql
CREATE OR REPLACE FUNCTION public.assert_provenance_status()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.provenance = 'article-derived' AND NEW.status <> 'provisional' THEN
    RAISE EXCEPTION
      'provenance ''article-derived'' requires status ''provisional'' (got %) on %',
      NEW.status, TG_TABLE_NAME
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$function$
```
⇒ **Only one `provenance` value is constrained by a trigger: `'article-derived'`, which forces `status = 'provisional'`.**
Any other provenance string is accepted by the database with any status.

```
trg_ddu_guard_value_families
  AFTER INSERT OR UPDATE ON public.dish_dish_families FOR EACH ROW
  EXECUTE FUNCTION ddu_guard_value('family')
```
`ddu_guard_value()` (verbatim):
```sql
CREATE OR REPLACE FUNCTION public.ddu_guard_value()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  v_dim text;
  v_dish uuid;
BEGIN
  v_dim := TG_ARGV[0];
  v_dish := COALESCE(NEW.dish_id, OLD.dish_id);
  IF EXISTS (SELECT 1 FROM dish_dimension_unset u
              WHERE u.dish_id = v_dish AND u.dimension = v_dim) THEN
    RAISE EXCEPTION
      'dimension % for dish % is recorded as unset in dish_dimension_unset; '
      'remove that row before assigning a value', v_dim, v_dish
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END;
$function$
```
⇒ **A dish that has a row in `dish_dimension_unset` with `dimension = 'family'` must NOT get a
`dish_dish_families` row.** (The mirror-image guard `ddu_guard_unset()` on `dish_dimension_unset` refuses to
record a dimension as unset while a value row exists for it.) The sibling dimensions are
`cuisine`, `course`, `technique`, `ingredient_category`, `tradition`, `context`.

**Indexes:** `dish_dish_families_pkey`, `dish_dish_families_single` (unique on dish_id).

---

## 5. `lineages`

| # | column | type | null | default |
|---|--------|------|------|---------|
| 1 | id | uuid | NO | `uuid_generate_v4()` |
| 2 | slug | text | NO | — |
| 3 | name | text | NO | — |
| 4 | short_description | text | NO | — |
| 5 | long_description | text | YES | — |
| 6 | concept_summary | text | YES | — |
| 7 | origin_summary | text | YES | — |
| 8 | origin_regions | jsonb | NO | `'[]'::jsonb` |
| 9 | related_regions | jsonb | NO | `'[]'::jsonb` |
| 10 | historical_forces | jsonb | NO | `'[]'::jsonb` |
| 11 | primary_technique | text | YES | — |
| 12 | techniques | jsonb | NO | `'[]'::jsonb` |
| 13 | base_ingredients | jsonb | NO | `'[]'::jsonb` |
| 14 | course_groups | jsonb | NO | `'[]'::jsonb` |
| 15 | related_families | jsonb | NO | `'[]'::jsonb` |
| 16 | **representative_dishes** | jsonb | NO | `'[]'::jsonb` |
| 17 | confidence_level | text | NO | `'likely'::text` |
| 18 | uncertainty_note | text | YES | — |
| 19 | cultural_practice_note | text | YES | — |
| 20 | route_hints | jsonb | NO | `'[]'::jsonb` |
| 21 | source_notes | text | YES | — |
| 22 | display_order | integer | NO | `0` |
| 23 | created_at | timestamptz | NO | `now()` |
| 24 | updated_at | timestamptz | NO | `now()` |

**PK** `lineages_pkey` — `PRIMARY KEY (id)`
**UNIQUE** — there is **no `pg_constraint` UNIQUE on `lineages`**, but there IS a unique index:
```
lineages_slug_idx_unique  CREATE UNIQUE INDEX lineages_slug_idx_unique ON public.lineages USING btree (slug)
```
(enforced by the index; Drizzle declares `slug` as `.notNull().unique()`.) Plus non-unique
`lineages_slug_idx` (slug) and `lineages_display_order_idx` (display_order).

**FK: NONE.** `lineages` references nothing.

**CHECK: NONE.** `confidence_level` is a plain `text` column with **no CHECK constraint**.
The intended vocabulary lives only in the TypeScript type (`packages/db/src/schema/index.ts`):
```ts
export const confidenceLevel = [
  "documented", "likely", "probable", "possible", "uncertain", "parallel_evolution",
] as const;
```
Live values: `likely` (6 lineages), `documented` (5), `possible` (3).
Live `dish_lineages.confidence_level` values include one **out-of-vocabulary** value:
`parallel_evolution` is in the TS list; the live `dish_lineages` table contains `documented`, `likely`,
`possible`, `uncertain`, `parallel_evolution` — all within the TS list. But note the `lineages` and
`dish_lineages` vocabularies are the SAME TS list and are used interchangeably across the two tables.

**TRIGGERS: NONE. No rules, no generated columns.**

**Live data:** 14 rows.

---

## 6. `dish_lineages` (the lineage membership table)

| # | column | type | null | default |
|---|--------|------|------|---------|
| 1 | dish_id | uuid | NO | — |
| 2 | lineage_id | uuid | NO | — |
| 3 | **role** | text | NO | — |
| 4 | explanation | text | YES | — |
| 5 | **changed_elements** | jsonb | NO | `'[]'::jsonb` |
| 6 | **confidence_level** | text | NO | `'likely'::text` |
| 7 | **sort_order** | integer | NO | `5` |
| 8 | created_at | timestamptz | NO | `now()` |
| 9 | id | uuid | NO | `uuid_generate_v4()` |

(Note: `id` is column 9 — the surrogate PK was appended by migration `0010_surrogate_pks.sql`,
replacing the original composite PK `(dish_id, lineage_id)`.)

**PK** `dish_lineages_pkey` — `PRIMARY KEY (id)`
**UNIQUE** `dish_lineages_natural_key` — `UNIQUE (dish_id, lineage_id)`
**⇒ one row per (dish, lineage). A dish may be in many lineages, but only once per lineage.**
(The Drizzle comment states this explicitly: "we keep it strict: one row per (dish, lineage). If two roles
apply, curators pick the most informative one and explain in `explanation`.")

**FK**
```
dish_lineages_dish_id_dishes_id_fk
  FOREIGN KEY (dish_id) REFERENCES dishes(id) ON DELETE CASCADE
dish_lineages_lineage_id_lineages_id_fk
  FOREIGN KEY (lineage_id) REFERENCES lineages(id) ON DELETE CASCADE
```

### ⚠ CHECK CONSTRAINTS ON `dish_lineages`: **THERE ARE NONE.**

I queried `pg_constraint` for every constraint on `public.dish_lineages` (all types) and it returns
exactly four rows — the PK, the UNIQUE, and the two FKs. **There is not a single CHECK constraint.**
`role`, `confidence_level`, `changed_elements`, and `sort_order` are all **unconstrained** at the database
level. The database will accept any text in `role` and any text in `confidence_level`.

The vocabularies are **TypeScript types only** (`packages/db/src/schema/index.ts`) and are **not**
enforced by the database:

```ts
export const dishLineageRole = [
  "ancestor", "descendant", "cousin", "regional_variant", "adaptation", "fusion",
  "diaspora_adaptation", "trade_route_spread", "colonial_spread", "technique_relative",
  "ingredient_relative", "possible_influence", "parallel_evolution", "uncertain",
] as const;                                            // 14 values

export const changedElement = [
  "ingredient", "spice_profile", "cooking_method", "shape", "filling", "dough", "grain",
  "preservation_method", "serving_context", "religious_rule", "local_availability",
  "cooking_fat", "wrapper", "fermentation_time",
] as const;                                            // 14 values
```

`sort_order` — **1–10 editorial weight, default 5**, per the Drizzle comment:
> "1-10 editorial sort weight: anchors first (10), then strong members (5-7), then tentative ones (1-3). Lets the UI push canonical dishes to the top."

No CHECK enforces the 1–10 range. Live values observed: 2, 4, 5, 6, 7, 8, 9, 10.

Live `role` values present in production: `ancestor`, `descendant`, `cousin`, `regional_variant`,
`adaptation`, `fusion`, `parallel_evolution`, `uncertain`.
Live `changed_elements` values observed: `dough`, `filling`, `shape`, `cooking_method`, `wrapper`,
`serving_context`, `cooking_fat`, `ingredient`, `spice_profile`, `serving_context`.

Live `confidence_level` values: `documented`, `likely`, `possible`, `uncertain`, `parallel_evolution`.

**Indexes:** `dish_lineages_pkey`, `dish_lineages_natural_key` (unique), `dish_lineages_lineage_idx` (lineage_id),
`dish_lineages_role_idx` (role).

**Live data:** 34 rows.

**No triggers, no rules, no generated columns.**

### The API's role semantics (application layer, `apps/api/src/routes/lineages.ts`)
These are how a `role` string is *interpreted* — they matter because an unrecognised role never becomes an
"Influenced" arrow:
```ts
const SIMILARITY_ROLES = new Set([
  "cousin", "technique_relative", "ingredient_relative", "parallel_evolution",
]);                                    // → "Resembles" link

const DIRECTIONAL_ROLES = new Set([
  "ancestor", "descendant", "regional_variant", "adaptation", "fusion",
  "diaspora_adaptation", "migration", "diaspora", "trade_route_spread",
  "colonial_spread", "possible_influence",
]);                                    // → "Influenced" only if confidence is documented|likely
```
Anything else (e.g. `uncertain`) → "tentative" / "Possibly related".

---

## 7. `dish_techniques` and `dish_preparations` (dimension tables)

### 7a. `dish_techniques`

| # | column | type | null | default |
|---|--------|------|------|---------|
| 1 | id | uuid | NO | `uuid_generate_v4()` |
| 2 | slug | text | NO | — |
| 3 | name | text | NO | — |
| 4 | description | text | YES | — |
| 5 | created_at | timestamptz | NO | `now()` |
| 6 | foodon_id | text | YES | — |
| 7 | wikidata_id | text | YES | — |

**PK** `dish_techniques_pkey` — `PRIMARY KEY (id)`
**UNIQUE** `dish_techniques_slug_key` — `UNIQUE (slug)`
**FK** — none.
**CHECK** — none.
**TRIGGERS / RULES / generated columns** — none.
**Indexes:** `dish_techniques_pkey`, `dish_techniques_slug_key` (unique),
`dish_techniques_foodon_id_key` (unique, partial WHERE `foodon_id IS NOT NULL`),
`dish_techniques_wikidata_id_idx` (partial WHERE `wikidata_id IS NOT NULL`).
**Live data:** 65 rows (e.g. `baking`, `barbecue`, `blanching`, `boiling`, `braising`, `broiling`, `candying`,
`caramelizing`, `charring`).

> Note: `dish_techniques` is the **technique vocabulary**. The dish↔technique *link* table is
> **`dish_dish_techniques`** (`dish_id`, `value_id`, `provenance` default `'preparation'`, `status` default
> `'active'`), which carries the same two triggers (`trg_ddu_guard_value_techniques`,
> `trg_provenance_status_techniques`).

### 7b. `dish_preparations`

| # | column | type | null | default |
|---|--------|------|------|---------|
| 1 | id | uuid | NO | `uuid_generate_v4()` |
| 2 | dish_id | uuid | NO | — |
| 3 | method_id | uuid | NO | — |
| 4 | steps | text | YES | — |
| 5 | duration_minutes | integer | YES | — |
| 6 | difficulty | integer | YES | — |
| 7 | sequence_order | integer | NO | `0` |
| 8 | created_at | timestamptz | NO | `now()` |

**PK** `dish_preparations_pkey` — `PRIMARY KEY (id)`
**UNIQUE** — none (a dish may list the same method twice, distinguished by `sequence_order`).
**FK**
```
dish_preparations_dish_id_dishes_id_fk
  FOREIGN KEY (dish_id) REFERENCES dishes(id) ON DELETE CASCADE
dish_preparations_method_id_preparation_methods_id_fk
  FOREIGN KEY (method_id) REFERENCES preparation_methods(id)     -- NO ON DELETE clause (NO ACTION)
```
`preparation_methods` columns: `id` uuid PK, `name` text NOT NULL, `slug` text NOT NULL,
`category` text, `description` text, `equipment` text[], `temperature_min_c` text,
`temperature_max_c` text, `energy_footprint` text, `created_at` timestamptz NOT NULL default now().

**CHECK** — none. **TRIGGERS / RULES / generated columns** — none.
**Indexes:** `dish_preparations_pkey`, `dish_preparations_composite_idx` (dish_id, method_id),
`dish_preparations_dish_id_idx`, `dish_preparations_method_id_idx`.
**Live data:** 121 rows, all `sequence_order = 0`, `duration_minutes`/`difficulty` all NULL.

---

## 8. `dish_names`, `dish_identities`, `dish_place_associations`

### 8a. `dish_names`

| # | column | type | null | default |
|---|--------|------|------|---------|
| 1 | id | uuid | NO | `uuid_generate_v4()` |
| 2 | dish_id | uuid | NO | — |
| 3 | language | text | NO | — |
| 4 | script | text | YES | — |
| 5 | name | text | NO | — |
| 6 | **kind** | text | NO | `'endonym'::text` |
| 7 | is_primary | boolean | NO | `false` |
| 8 | source | text | YES | — |
| 9 | source_ref | text | YES | — |
| 10 | created_at | timestamptz | NO | `now()` |

**PK** `dish_names_pkey` — `PRIMARY KEY (id)`
**UNIQUE** `dish_names_unique` — `UNIQUE (dish_id, language, script, name)`
*(plain UNIQUE — NULL `script` rows are treated as distinct by PostgreSQL's default NULLS DISTINCT semantics;
two rows with the same `(dish_id, language, NULL, name)` ARE allowed.)*

**FK** `dish_names_dish_id_fkey` — `FOREIGN KEY (dish_id) REFERENCES dishes(id) ON DELETE CASCADE`

**CHECK (verbatim)**
```
dish_names_kind_check
CHECK ((kind = ANY (ARRAY['endonym'::text, 'exonym'::text, 'romanization'::text])))
```
**`kind` vocabulary — exactly three values: `endonym` | `exonym` | `romanization`.**

**TRIGGERS / RULES / generated columns** — none.
**Indexes:** `dish_names_pkey`, `dish_names_unique` (unique), `dish_names_dish_lang_idx` (dish_id, language),
`dish_names_lang_idx` (language).

**Live data:** 2848 rows. `kind` distribution: `endonym` 2457 (2373 primary + 84 not), `exonym` 391
(59 primary + 332 not). **`kind='romanization'` has zero live rows** — the value exists only in the CHECK.
`is_primary` is not unique-constrained per (dish_id, language): the live data shows 1475 `en`/`endonym`/
primary rows, one per dish, but nothing in the DB prevents two primary names in one language.

`script` is the ISO 15924 code (Latn, Cyrl, Arab, Hans, Hant, Jpan, Deva) — free text, no CHECK.
`language` values are BCP-47-ish lowercase tags (`en`, `es`, `fr`, `ja`, `id`, `ar`, `de`, `zh`, `pt`, `hi`) — free text, no CHECK.

### 8b. `dish_identities`

| # | column | type | null | default |
|---|--------|------|------|---------|
| 1 | id | uuid | NO | `uuid_generate_v4()` |
| 2 | from_dish_id | uuid | NO | — |
| 3 | to_dish_id | uuid | NO | — |
| 4 | identity_kind | text | NO | — |
| 5 | explanation | text | YES | — |
| 6 | created_at | timestamptz | NO | `now()` |

**PK** `dish_identities_pkey` — `PRIMARY KEY (id)`
**UNIQUE (constraint)** — none; but a unique **index** enforces the natural key:
```
dish_identities_pair_uniq  CREATE UNIQUE INDEX dish_identities_pair_uniq ON public.dish_identities USING btree (from_dish_id, to_dish_id, identity_kind)
```

**FK**
```
dish_identities_from_dish_id_fkey
  FOREIGN KEY (from_dish_id) REFERENCES dishes(id) ON DELETE CASCADE
dish_identities_to_dish_id_fkey
  FOREIGN KEY (to_dish_id) REFERENCES dishes(id) ON DELETE CASCADE
```

**CHECK (verbatim)**
```
dish_identities_kind_check
CHECK ((identity_kind = ANY (ARRAY['shared_dish'::text, 'regional_variant'::text, 'historically_related'::text])))

dish_identities_no_self_check
CHECK ((from_dish_id <> to_dish_id))
```
**`identity_kind` vocabulary — exactly three values: `shared_dish` | `regional_variant` | `historically_related`.**
A self-identity (`from_dish_id = to_dish_id`) is rejected.

**TRIGGERS / RULES / generated columns** — none.
**Indexes:** `dish_identities_pkey`, `dish_identities_pair_uniq` (unique), `dish_identities_from_idx`, `dish_identities_to_idx`.
**Live data: 0 rows.**

### 8c. `dish_place_associations`

| # | column | type | null | default |
|---|--------|------|------|---------|
| 1 | id | uuid | NO | `uuid_generate_v4()` |
| 2 | dish_id | uuid | NO | — |
| 3 | relationship_type | text | NO | — |
| 4 | entity_kind | text | NO | — |
| 5 | entity_id | uuid | NO | — |
| 6 | explanation | text | YES | — |
| 7 | qualifiers | jsonb | NO | `'{}'::jsonb` |
| 8 | provenance | text | NO | `'editorial'::text` |
| 9 | legacy_value | text | YES | — |
| 10 | evidence_status | text | NO | `'unevidenced'::text` |
| 11 | dispute_state | text | YES | — |
| 12 | research_outcome | text | YES | — |
| 13 | review_state | text | NO | `'unreviewed'::text` |
| 14 | publication_state | text | NO | `'draft'::text` |
| 15 | created_at | timestamptz | NO | `now()` |
| 16 | updated_at | timestamptz | NO | `now()` |

**PK** `dish_place_associations_pkey` — `PRIMARY KEY (id)`
**UNIQUE (constraint)** — none; unique **index**:
```
dpa_identity_uniq  CREATE UNIQUE INDEX dpa_identity_uniq ON public.dish_place_associations USING btree (dish_id, relationship_type, entity_kind, entity_id)
```

**FK**
```
dish_place_associations_dish_id_fkey
  FOREIGN KEY (dish_id) REFERENCES dishes(id) ON DELETE CASCADE
```
**There is NO FK on `entity_id`** — it is polymorphic (`geo_entities.id` for `place`, `dish_traditions.id`
for `community`), validated by triggers instead.

**CHECK (verbatim) — six of them**
```
dpa_relationship_type_check
CHECK ((relationship_type = ANY (ARRAY['historical_emergence'::text, 'established_tradition'::text, 'regional_adaptation'::text, 'later_introduction'::text, 'earliest_documentation'::text, 'legacy_unreviewed'::text])))

dpa_entity_kind_check
CHECK ((entity_kind = ANY (ARRAY['place'::text, 'community'::text])))

dpa_evidence_status_check
CHECK ((evidence_status = ANY (ARRAY['unevidenced'::text, 'research_pending'::text, 'provisional'::text, 'evidenced'::text])))

dpa_review_state_check
CHECK ((review_state = ANY (ARRAY['unreviewed'::text, 'in_review'::text, 'accepted'::text, 'rejected'::text])))

dpa_publication_state_check
CHECK ((publication_state = ANY (ARRAY['draft'::text, 'published'::text, 'withdrawn'::text])))

dpa_dispute_state_check
CHECK (((dispute_state IS NULL) OR (dispute_state = ANY (ARRAY['disputed'::text, 'unresolved'::text]))))

dpa_research_outcome_check
CHECK (((research_outcome IS NULL) OR (research_outcome = ANY (ARRAY['completed'::text, 'inconclusive'::text]))))
```
**`provenance` on this table has NO CHECK** — free text, default `'editorial'`.
Live `provenance` values: `legacy_origin_geo_id`, `legacy_dish_cuisines`, `legacy_dish_traditions`.
Live `relationship_type`: only `legacy_unreviewed` (all 2713 rows).

**TRIGGERS — two, both on `BEFORE INSERT OR UPDATE OF entity_kind, entity_id`**
```
dish_place_associations_entity_guard
  EXECUTE FUNCTION check_association_entity()
dpa_entity_guard_trg
  EXECUTE FUNCTION dish_place_association_entity_guard()
```
Both require:
- `entity_kind = 'place'` ⇒ `entity_id` must exist in `geo_entities`;
- `entity_kind = 'community'` ⇒ `entity_id` must exist in `dish_traditions`;
- any other `entity_kind` ⇒ `RAISE EXCEPTION 'unknown entity_kind %'` (unreachable — the CHECK fires first).

**Indexes:** `dish_place_associations_pkey`, `dpa_identity_uniq` (unique), `dpa_dish_idx`, `dpa_entity_idx`
(entity_kind, entity_id), `dpa_publication_idx`, `dpa_review_idx`, `dpa_type_idx`.
**Live data:** 2713 rows.

---

## 9. `edit_history`

| # | column | type | null | default |
|---|--------|------|------|---------|
| 1 | id | uuid | NO | `uuid_generate_v4()` |
| 2 | user_id | text | YES | — |
| 3 | target_type | text | NO | — |
| 4 | target_id | uuid | NO | — |
| 5 | action | text | NO | — |
| 6 | diff | jsonb | YES | — |
| 7 | comment | text | YES | — |
| 8 | created_at | timestamptz | NO | `now()` |

**PK** `edit_history_pkey` — `PRIMARY KEY (id)`
**UNIQUE** — none. **FK** — none (no FK on `target_id`; it is polymorphic).
**CHECK — NONE.** No constraint of any kind beyond the PK.
**TRIGGERS / RULES / generated columns** — none.

**Indexes:** `edit_history_pkey`, `edit_history_created_at_idx` (created_at),
`edit_history_target_idx` (target_type, target_id), `edit_history_user_idx` (user_id).

**Live data:** 1739 rows. `action` × `target_type`: `review`/`dish` 1353, `update`/`dish` 385, `archive`/`dish` 1.

**`action` vocabulary** (TypeScript only — `packages/db/src/schema/index.ts`, no DB CHECK):
```ts
export const editAction = [
  "create", "update", "archive", "restore", "flag", "review",
] as const;
```

### The edit_history requirement for a publish

**There is NO database trigger on `edit_history` and NO database function that reads it.**
I verified this two ways:
- `pg_proc` filtered on `prosrc ILIKE '%edit_history%'` across the whole `public` schema → **zero rows**;
- `pg_trigger` across the whole `public` schema → no trigger on `edit_history`, and no trigger on `dishes`
  other than `description_sentences_guard_short_description_trg`.

**The requirement lives in the API route**, `apps/api/src/routes/dishes-write.ts`, `POST /api/dishes/:slug/publish`:

```ts
    // Atomic (GUS-003): the status flip and its audit row land together.
    // A publish without a matching edit_history entry would be a dish
    // that went live with no record of who approved it.
    await db.transaction(async (tx) => {
      await tx
        .update(dishes)
        .set({
          status: "published",
          lastEditedBy: user.id,
          updatedAt: new Date(),
        })
        .where(eq(dishes.id, row.id));

      await tx.insert(editHistory).values({
        userId: user.id,
        targetType: "dish",
        targetId: row.id,
        action: "review" satisfies EditAction, // 'review' = moderator approval
        diff: { status: { from: "draft", to: "published" } },
        comment: body.comment ?? "Published",
      });
    });
```

The same shape appears for archive (`action: "archive"`, `diff: { status: { from: row.status, to: "archived" } }`,
`comment: "Archived by admin"`), create (`action: "create"`), and update (`action: "update"`).

⇒ **The rule is:** a publish must be accompanied, **in the same transaction**, by an `edit_history` row with
`target_type = 'dish'`, `target_id = <the dish id>`, `action = 'review'`, and a `diff` that records the status
transition. The database will NOT enforce this for a raw SQL migration — the migration must write the
`edit_history` row itself. (Every shipped content migration in `db/migrations/` does exactly this: see the
"Provenance: one edit_history row per touched dish" blocks, e.g. `db/migrations/0066_c2_content_batch.sql`,
`db/migrations/0068_original_wording_content_batch.sql`, `db/migrations/gus-014-*.sql`.)

Guard rails from the same route: a dish already `published` → HTTP 409 `already_published`; a dish
`archived` → HTTP 409 `archived` ("Cannot publish an archived dish. Restore first.").

---

## 10. `dish_journey_beats`

| # | column | type | null | default |
|---|--------|------|------|---------|
| 1 | id | uuid | NO | `uuid_generate_v4()` |
| 2 | dish_id | uuid | NO | — |
| 3 | sequence | integer | NO | — |
| 4 | place_name | text | NO | — |
| 5 | lat | double precision | YES | — |
| 6 | lng | double precision | YES | — |
| 7 | year_approx | integer | YES | — |
| 8 | label | text | NO | — |
| 9 | **confidence** | text | NO | — |
| 10 | source_id | uuid | YES | — |
| 11 | created_at | timestamptz | NO | `now()` |
| 12 | title | text | YES | — |
| 13 | date_label | text | YES | — |
| 14 | **date_precision** | text | YES | — |
| 15 | **evidence_kind** | text | YES | — |
| 16 | locator | text | YES | — |
| 17 | authors | text | YES | — |
| 18 | **place_role** | text | YES | — |
| 19 | scope_note | text | YES | — |
| 20 | bounds | jsonb | NO | `'[]'::jsonb` |
| 21 | regions | jsonb | NO | `'[]'::jsonb` |

**PK** `dish_journey_beats_pkey` — `PRIMARY KEY (id)`
**UNIQUE** `dish_journey_beats_dish_id_sequence_unique` — `UNIQUE (dish_id, sequence)`
**⇒ one beat per (dish, sequence). `sequence` must start at 1 and increase.**

**FK**
```
dish_journey_beats_dish_id_dishes_id_fk
  FOREIGN KEY (dish_id) REFERENCES dishes(id) ON DELETE CASCADE
dish_journey_beats_source_id_sources_id_fk
  FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE SET NULL
```

**CHECK (verbatim) — five**
```
dish_journey_beats_sequence_positive_check
CHECK ((sequence >= 1))

dish_journey_beats_confidence_check
CHECK ((confidence = ANY (ARRAY['documented'::text, 'likely'::text, 'possible'::text, 'parallel'::text])))

dish_journey_beats_date_precision_check
CHECK (((date_precision IS NULL) OR (date_precision = ANY (ARRAY['exact'::text, 'circa'::text, 'range'::text, 'century'::text, 'decade'::text, 'bce'::text, 'ce'::text, 'unknown'::text]))))

dish_journey_beats_evidence_kind_check
CHECK (((evidence_kind IS NULL) OR (evidence_kind = ANY (ARRAY['primary_record'::text, 'scholarly_interpretation'::text, 'reported_account'::text, 'reference_work'::text, 'archival_record'::text, 'comparison'::text]))))

dish_journey_beats_place_role_check
CHECK (((place_role IS NULL) OR (place_role = ANY (ARRAY['attestation'::text, 'preparation_context'::text, 'adaptation'::text, 'reception'::text, 'circulation'::text, 'regional_identity'::text]))))
```
**`confidence` vocabulary (NOT NULL): `documented` | `likely` | `possible` | `parallel`** — note this is a
**narrower** set than the lineage `confidence_level` (no `uncertain`, no `probable`, no `parallel_evolution`).

**TRIGGERS / RULES / generated columns** — none.
**Live data:** 36 rows; `date_precision`, `evidence_kind`, `place_role`, `title`, `date_label` are all NULL;
`bounds` and `regions` are all `[]`.

**Sibling table:** `dish_journey_movements` carries the same `confidence` CHECK
(`documented`,`likely`,`possible`,`parallel`).

---

# NOTABLE BUSINESS RULES

**A. `dish_names.kind` vocabulary (the one you flagged) — ENFORCED by CHECK.**
`endonym` | `exonym` | `romanization`. Exactly three values, lowercase. A fourth value is rejected by the DB.
(`romanization` currently has zero live rows.)

**B. `dish_lineages.role` — NOT ENFORCED.** No CHECK. The intended 14-value vocabulary lives only in
TypeScript (`dishLineageRole`): `ancestor`, `descendant`, `cousin`, `regional_variant`, `adaptation`,
`fusion`, `diaspora_adaptation`, `trade_route_spread`, `colonial_spread`, `technique_relative`,
`ingredient_relative`, `possible_influence`, `parallel_evolution`, `uncertain`.
**The DB will happily accept a typo.** Write only values from that list, because the API's
`DIRECTIONAL_ROLES` / `SIMILARITY_ROLES` sets decide what a link means.

**C. `dish_lineages.confidence_level` — NOT ENFORCED.** No CHECK. Intended vocabulary (`confidenceLevel`,
shared with `lineages`): `documented`, `likely`, `probable`, `possible`, `uncertain`, `parallel_evolution`.
Note `dish_journey_beats.confidence` is a **different, narrower, DB-CHECKed** vocabulary.

**D. `dish_lineages.changed_elements` — NOT ENFORCED.** jsonb array, default `'[]'::jsonb`, no CHECK.
Intended vocabulary (`changedElement`, 14 values): `ingredient`, `spice_profile`, `cooking_method`,
`shape`, `filling`, `dough`, `grain`, `preservation_method`, `serving_context`, `religious_rule`,
`local_availability`, `cooking_fat`, `wrapper`, `fermentation_time`.

**E. `dish_lineages.sort_order` — NOT ENFORCED.** integer NOT NULL default `5`. Documented as a 1–10
editorial weight (10 = anchor, 5–7 = strong member, 1–3 = tentative). No CHECK enforces the range.

**F. `dish_lineages` is one row per (dish, lineage)** — `UNIQUE (dish_id, lineage_id)`. A dish may map to
many lineages, but only once per lineage. If two roles apply, pick the most informative and explain it in
`explanation`.

**G. `lineages.confidence_level` — NOT ENFORCED** (same vocabulary as D).

**H. `lineages.representative_dishes` is a jsonb array of DISPLAY NAMES, not slugs.**
Evidence:
- Live values are display strings with spaces/case/diacritics: `"Jiaozi"`, `"Manti"`, `"Mantı"`,
  `"Dolma"`, `"Sarma"`, `"Stuffed Peppers"`, `"Fish Sauce (Nuoc Mam)"`, `"Chuan'r"`.
- Resolution attempt against live data: 135 representative-name entries total →
  **30 match a `dishes.canonical_name`, 0 match a `dishes.slug`.**
- **There is no mapping table.** No `taxonomy` table exists; `dish_families` has **no** representative-dishes
  or members column; the only jsonb columns in the whole `public` schema are:
  `dish_journey_beats.bounds`, `dish_journey_beats.regions`, `dish_lineages.changed_elements`,
  `dish_place_associations.qualifiers`, `edit_history.diff`, `editorial_review_queue.detail`,
  `food_regions.bbox`, `ingredient_variants.characteristics`, `lineages.base_ingredients`,
  `lineages.course_groups`, `lineages.historical_forces`, `lineages.origin_regions`,
  `lineages.related_families`, `lineages.related_regions`, `lineages.representative_dishes`,
  `lineages.route_hints`, `lineages.techniques`, `media.variants`, `recipe_confidence.conditions_met`,
  `recipe_confidence.independent_sources`, `recipe_publish_log.conditions_met`,
  `recipe_publish_log.sources`, `recipes.recipe_layout`, `statements.qualifiers`, `users.preferences`.
- The names are **explicitly illustrative and intentionally unresolvable**. `packages/db/src/seed-data/lineages.ts`:
  > "`representativeDishes` are illustrative — they are NOT necessarily present in the current Gustale dataset.
  > The card UI will note when a lineage has zero or few mapped dishes yet, so we don't pretend."
  and `packages/db/src/seed-data/types.ts`:
  > `representativeDishes: string[]; // illustrative names, may include dishes NOT in Gustale yet`
- The web UI renders them as **plain text `<li>` items, not links** (`apps/web/src/pages/history/[slug].astro`),
  under the heading "Representative dishes (illustrative)" with the note "Some of these dishes may not yet be
  in Gustale's encyclopedia … not as a claim that every dish exists here."
- **The authoritative dish↔lineage link is the `dish_lineages` table**, not `representative_dishes`.
  `apps/api/src/routes/lineages.ts` computes `dishCount` / `relationCount` from `dish_lineages`.
  ⇒ **A migration should write real dish membership into `dish_lineages`, and treat
  `representative_dishes` as free-text display content.** If you need a name to resolve to a dish, use
  `dish_lineages`; `dish_families`-style name→slug resolution does not exist.
- By contrast, **`lineages.related_families` IS resolvable**: 25 of 29 entries match a `dish_families.slug`
  (e.g. `"dumpling"`, `"pasta"`, `"pancake"`, `"rice-dish"`, `"fried-rice"`, `"noodle-soup"`, `"kebab"`).
  Use family **slugs** there, not names.
- `origin_regions` / `related_regions` / `techniques` / `base_ingredients` / `course_groups` /
  `historical_forces` are **free-text label arrays** with no referential integrity at all.

**I. `dish_dish_families.provenance` — NO CHECK.** Free `text` NOT NULL default `'preparation'`.
Live values: `wikidata-class`, `preparation`, `curator-verified`.
**The only constraint is a trigger:** `provenance = 'article-derived'` ⇒ `status` MUST be `'provisional'`
(`assert_provenance_status()`). Any other provenance string is accepted with any status.
`status` itself has no CHECK (live value: `active`).

**J. THE SENTENCES-BEFORE-COLUMN ORDER.** For a `sentence_managed = true` dish, the required write order
inside one transaction is: **(1) INSERT/DELETE the `description_sentences` rows → (2) UPDATE the
`dishes.short_description` column** (rendered as `string_agg(s.text, '' ORDER BY s.position)` over the
dish's `short`/`en` sentences, concatenated with NO separator). Writing the column first is refused by
`description_sentences_guard_short_description_trg`. For a dish with **no** `short`/`en` sentences the
guard refuses the column write outright ("is sentence_managed but has no description sentences").
Corollary: **never set `sentence_managed = true` and change `short_description` in the same UPDATE** —
the guard reads `OLD.sentence_managed`.
`long_description` is **not** guarded by any trigger, but the shipped migrations render it from the `long`
sentences anyway.
`description_sentences.field` is a DB enum (`short`,`long`) — passing a bare string like `'short'` is fine,
but any other value (e.g. `'medium'`) is a type error, not a CHECK violation.

**K. The edit_history requirement.** A publish must write, in the same transaction as the status flip, an
`edit_history` row: `target_type='dish'`, `target_id=<dish id>`, `action='review'`,
`diff = { status: { from: 'draft', to: 'published' } }`, `comment` = the approver's note (or `'Published'`).
**No database trigger or function enforces this** — the rule lives in the API route
(`apps/api/src/routes/dishes-write.ts`, `POST /api/dishes/:slug/publish`). A raw SQL migration must write
the `edit_history` row itself, or the publish will have no audit trail. `action` vocabulary (TS-only, no
CHECK): `create`, `update`, `archive`, `restore`, `flag`, `review`. `target_type` is free text.
`user_id` is nullable free text (it holds a `users`/`"user"` id, but there is **no FK**).

**L. The "no-singleton" / one-family rule.** `dish_dish_families` has `UNIQUE (dish_id)` —
**a dish may have exactly ONE family.** A second membership row for the same dish is rejected.
(Also `dish_lineages` is one row per (dish, lineage), and `dish_journey_beats` is one row per (dish, sequence).)

**M. The `dish_dimension_unset` mutual exclusion.** If `dish_dimension_unset` has a row
(`dish_id`, `dimension = 'family'`), then a `dish_dish_families` row for that dish is refused by
`ddu_guard_value('family')`. And writing an "unset" marker for a dimension that already has a value row is
refused by `ddu_guard_unset()`. Dimensions: `family`, `cuisine`, `course`, `technique`,
`ingredient_category`, `tradition`, `context`.

**N. `dish_families.family_class` vocabulary — ENFORCED by CHECK, case-sensitive, with a SPACE:**
`FORM` | `COURSE` | `CUISINE` | `CONTENT TYPE` (or NULL).
`listed` (boolean, default `true`) marks a family as publicly listed. `parent_id` is self-referential
(NO ACTION on delete) and two triggers prevent a self-parent and a parent cycle.

**O. `dishes` vocabularies.** `status`: `draft` | `published` | `archived` (default `draft`).
`content_type`: `dish` | `drink` (default `dish`). `slug` is globally unique.

**P. `dish_identities.identity_kind` — ENFORCED:** `shared_dish` | `regional_variant` | `historically_related`.
Plus `from_dish_id <> to_dish_id` (no self-identity). The unique index is
`(from_dish_id, to_dish_id, identity_kind)`. Table currently has **0 rows**.

**Q. `dish_place_associations` vocabularies — all six ENFORCED by CHECK:**
`relationship_type`: `historical_emergence` | `established_tradition` | `regional_adaptation` |
`later_introduction` | `earliest_documentation` | `legacy_unreviewed`.
`entity_kind`: `place` | `community`.
`evidence_status`: `unevidenced` | `research_pending` | `provisional` | `evidenced`.
`review_state`: `unreviewed` | `in_review` | `accepted` | `rejected`.
`publication_state`: `draft` | `published` | `withdrawn`.
`dispute_state` (nullable): `disputed` | `unresolved`.
`research_outcome` (nullable): `completed` | `inconclusive`.
`provenance` is **free text** (no CHECK). `entity_id` has **no FK** — two triggers require it to resolve to
`geo_entities` (`place`) or `dish_traditions` (`community`).
The published view `published_associations_for_dish()` additionally requires
`publication_state='published'` AND `evidence_status='evidenced'` AND `review_state='accepted'`
(and the dish `status='published'`); `published_legacy_associations_for_dish()` is the separate legacy path
(`relationship_type='legacy_unreviewed'`, `evidence_status='unevidenced'`, `review_state IN ('unreviewed','in_review')`).

**R. `dish_journey_beats` vocabularies — all ENFORCED by CHECK.**
`confidence` (NOT NULL): `documented` | `likely` | `possible` | `parallel`.
`date_precision` (nullable): `exact` | `circa` | `range` | `century` | `decade` | `bce` | `ce` | `unknown`.
`evidence_kind` (nullable): `primary_record` | `scholarly_interpretation` | `reported_account` |
`reference_work` | `archival_record` | `comparison`.
`place_role` (nullable): `attestation` | `preparation_context` | `adaptation` | `reception` |
`circulation` | `regional_identity`.
`sequence >= 1`. `bounds` = jsonb array (coarse `[w,s,e,n]` frame), `regions` = jsonb string array.

**S. `dish_techniques` / `dish_preparations`.**
`dish_techniques.slug` is unique; `foodon_id` and `wikidata_id` are nullable free text with partial unique /
partial index respectively. `dish_preparations` has **no** UNIQUE — a dish may list the same
`preparation_methods` row twice, distinguished by `sequence_order` (default 0). `method_id` FK has **NO
ON DELETE clause** (NO ACTION) — deleting a preparation method that is in use will fail.

**T. `description_sentences` translation shape.** `locale = 'en'` ⇒ `source_sentence_id IS NULL`;
`locale <> 'en'` ⇒ `source_sentence_id IS NOT NULL`. The unique key is
`UNIQUE NULLS NOT DISTINCT (dish_id, field, locale, "position")`.

**U. Data-quality hazard found in live data.** Two `dishes.canonical_name` values carry a stray leading
apostrophe: `'Nzuddi` (slug `nzuddi`) and `'Mpanatigghi` (slug `mpanatigghi`). Out of 1475 dishes.
A name-matching join on `canonical_name` must tolerate this; prefer matching on `slug` or on `dish_names.name`.

**V. No RULES and no generated columns** exist on any of these 13 tables. The only rules in the whole
`public` schema are the three PostGIS `geometry_columns` DO-INSTEAD-NOTHING rules.

**W. Migration house rules that interact with this schema.**
- A migration must be wrapped in `BEGIN; … COMMIT;`.
- A migration from **0070 onward must NOT write `public.gus_migrations_applied`** — the apply PROCEDURE
  writes that row, with the SHA-256 of the applied file. `scripts/check-migrations-do-not-write-the-ledger.py`
  fails any migration from 0070 on that writes the ledger.
- Prod migrations are applied by hand as the `postgres` role (`-U postgres`), not `-U gustale`
  (`gustale` is not the owner of the tables). Backup first (`systemctl start gustale-backup.service`),
  test against a throwaway `postgis/postgis:16-3.4` container first, then apply with `-v ON_ERROR_STOP=1`.
- The CI job ships `docs/ci-ledger-writer-check.patch` because the GitHub App has no `workflows` scope.
- Direct DB writes for **content** are not permitted by policy (content goes through the contributor API);
  direct DB access is for **migrations and forensic reads only**. This migration is a migration.

---

## Quick constraint-vocabulary index (DB-enforced CHECKs only)

| Table | Column | Allowed values |
|---|---|---|
| `dishes` | `status` | `draft`, `published`, `archived` |
| `dishes` | `content_type` | `dish`, `drink` |
| `dish_families` | `family_class` | `FORM`, `COURSE`, `CUISINE`, `CONTENT TYPE` (or NULL) |
| `dish_names` | `kind` | `endonym`, `exonym`, `romanization` |
| `dish_identities` | `identity_kind` | `shared_dish`, `regional_variant`, `historically_related` |
| `dish_place_associations` | `relationship_type` | `historical_emergence`, `established_tradition`, `regional_adaptation`, `later_introduction`, `earliest_documentation`, `legacy_unreviewed` |
| `dish_place_associations` | `entity_kind` | `place`, `community` |
| `dish_place_associations` | `evidence_status` | `unevidenced`, `research_pending`, `provisional`, `evidenced` |
| `dish_place_associations` | `review_state` | `unreviewed`, `in_review`, `accepted`, `rejected` |
| `dish_place_associations` | `publication_state` | `draft`, `published`, `withdrawn` |
| `dish_place_associations` | `dispute_state` (nullable) | `disputed`, `unresolved` |
| `dish_place_associations` | `research_outcome` (nullable) | `completed`, `inconclusive` |
| `dish_journey_beats` | `confidence` | `documented`, `likely`, `possible`, `parallel` |
| `dish_journey_beats` | `date_precision` (nullable) | `exact`, `circa`, `range`, `century`, `decade`, `bce`, `ce`, `unknown` |
| `dish_journey_beats` | `evidence_kind` (nullable) | `primary_record`, `scholarly_interpretation`, `reported_account`, `reference_work`, `archival_record`, `comparison` |
| `dish_journey_beats` | `place_role` (nullable) | `attestation`, `preparation_context`, `adaptation`, `reception`, `circulation`, `regional_identity` |
| `description_sentences` | `field` (enum) | `short`, `long` |
| `description_sentences` | `anchor_status` (enum) | `full`, `partial`, `none` |

**Columns with NO DB CHECK (must be policed by the migration):**
`dish_lineages.role`, `dish_lineages.confidence_level`, `dish_lineages.changed_elements`,
`dish_lineages.sort_order`, `lineages.confidence_level`, `lineages.representative_dishes`,
`lineages.related_families`, `lineages.*` jsonb arrays, `dish_dish_families.provenance`,
`dish_dish_families.status`, `dish_place_associations.provenance`, `edit_history.action`,
`edit_history.target_type`, `edit_history.user_id`, `dish_names.language`, `dish_names.script`,
`dish_techniques.foodon_id`, `dish_techniques.wikidata_id`.
