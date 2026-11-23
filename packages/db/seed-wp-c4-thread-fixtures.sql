-- ═══════════════════════════════════════════════════════════════════════
-- WP-C4 — the thread fixtures.  CI / dev ONLY.  NEVER live.
-- ═══════════════════════════════════════════════════════════════════════
--
-- WHY THIS FILE EXISTS
-- --------------------
-- `apps/api/test/thread-contracts.test.ts` asserts three contracts:
--
--   1. A thread with no published dish is HIDDEN from the list.
--   2. A thread's claims carry their own evidence.
--   3. "Influenced" only where a source exists, else "Resembles".
--
-- The test is written so that it FAILS when the data is missing, and
-- says so itself:
--
--     // The data has to actually be there for the contract to mean
--     // anything. If a future dataset has no claims at all, the test
--     // would pass vacuously.
--     expect(claimsSeen).toBeGreaterThan(0);
--
-- That is the right instinct, but it means the test needs a database
-- that HAS threads. The chain-built CI database does not:
--
--   lineages       -> 0 rows
--   dish_lineages  -> 0 rows
--
-- Both are seeded only by `packages/db/src/seed.ts`, the TypeScript
-- seeder, which needs the FULL dish catalogue (hundreds of dishes) and
-- refuses to run against the small CI fixture:
--
--   ERROR dish-lineages-orphans (8)
--     [check 4] DISH_LINEAGES key "tamales-mexican" not in DISHES
--
-- So there was no way for this test to pass in CI as written. This file
-- is the missing fixture.
--
-- WHERE IT RUNS, AND WHY
-- ----------------------
-- It runs in the migration chain, immediately BEFORE the API tests and
-- AFTER everything that creates the tables it writes to. It needs:
--
--   - `lineages`, `dish_lineages`  (the chain creates them)
--   - `dishes`                      (seed-moussaka, seed-journey,
--                                    seed-atlas-references)
--   - `dish_journey_beats`          (seed-journey -- the CLAIMS)
--   - `sources`                     (seed-journey -- the EVIDENCE)
--
-- It is idempotent: it inserts ON CONFLICT DO NOTHING, so a re-run
-- changes nothing.
--
-- IT IS NEVER APPLIED TO LIVE. `scripts/apply-migration-live.sh` only
-- ever applies ONE explicit migration file from `db/migrations/`; this
-- file lives in `packages/db/` and is not a migration, so the live
-- runner cannot reach it.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

-- ───────────────────────────────────────────────────────────────────────
-- 1. THE THREADS
-- ───────────────────────────────────────────────────────────────────────
--
-- Two threads, deliberately different:
--
--   - `ci-thread-with-dishes`  has published dishes, so it IS listed.
--   - `ci-thread-without-dishes` has NONE, so it is HIDDEN. That is
--     what contract 1 asserts.
--
-- The names are prefixed `ci-` so that they are obviously not content.

INSERT INTO lineages (
  slug,
  name,
  short_description,
  long_description,
  concept_summary,
  origin_summary,
  origin_regions,
  related_regions,
  historical_forces,
  primary_technique,
  techniques,
  base_ingredients,
  course_groups,
  related_families,
  representative_dishes,
  confidence_level,
  uncertainty_note,
  cultural_practice_note,
  route_hints,
  source_notes,
  display_order
) VALUES
(
  'ci-thread-with-dishes',
  'CI thread with dishes',
  'A fixture thread, so the CI database has a thread a reader could reach.',
  'This thread exists ONLY in the CI database. It carries published dishes on '
  'purpose, so that the thread list is not empty and the contract tests have '
  'something to assert against.',
  'A test fixture.',
  'Nowhere in particular.',
  '[]'::jsonb,
  '[]'::jsonb,
  '[]'::jsonb,
  'fixture',
  '[]'::jsonb,
  '[]'::jsonb,
  '[]'::jsonb,
  '[]'::jsonb,
  '[]'::jsonb,
  'likely',
  'A CI fixture. It describes nothing real.',
  'None. It is a fixture.',
  '[]'::jsonb,
  'The journey beats on these dishes carry their own sources.',
  990
),
(
  'ci-thread-without-dishes',
  'CI thread without dishes',
  'A fixture thread with no published dish, so the list must hide it.',
  'This thread exists ONLY in the CI database. It deliberately has NO '
  'published dish attached, because the contract is that a thread with no '
  'published dish must not be listed.',
  'A test fixture.',
  'Nowhere in particular.',
  '[]'::jsonb,
  '[]'::jsonb,
  '[]'::jsonb,
  'fixture',
  '[]'::jsonb,
  '[]'::jsonb,
  '[]'::jsonb,
  '[]'::jsonb,
  '[]'::jsonb,
  'likely',
  'A CI fixture. It describes nothing real.',
  'None. It is a fixture.',
  '[]'::jsonb,
  'None. It is a fixture.',
  991
)
ON CONFLICT (slug) DO NOTHING;

-- ───────────────────────────────────────────────────────────────────────
-- 2. THE DISHES ON THE THREAD
-- ───────────────────────────────────────────────────────────────────────
--
-- Only DISHES that are PUBLISHED and that actually exist in the CI
-- database are attached. `vindaloo` is the one that carries journey
-- beats, and two of those beats carry a source -- so the thread has
-- claims WITH evidence, which is what contract 2 asserts.
--
-- The join is on the dish slug, so this is a no-op if the dish is not
-- there. That keeps the fixture honest about what the CI database
-- actually holds.

INSERT INTO dish_lineages (
  dish_id,
  lineage_id,
  role,
  explanation,
  changed_elements,
  confidence_level,
  sort_order
)
SELECT
  d.id,
  l.id,
  'regional_instance',
  'Attached by the WP-C4 CI fixture, so the thread list is not empty.',
  '[]'::jsonb,
  'likely',
  10
FROM dishes d
JOIN lineages l ON l.slug = 'ci-thread-with-dishes'
WHERE d.slug IN ('vindaloo', 'falafel', 'moussaka-greek')
  AND d.status = 'published'
ON CONFLICT DO NOTHING;

-- ───────────────────────────────────────────────────────────────────────
-- 3. THE CLAIMS AND THEIR EVIDENCE
-- ───────────────────────────────────────────────────────────────────────
--
-- A thread's claims ARE its dishes' journey beats. `vindaloo` already
-- has three beats from `seed-journey.sql`, two of them with a source.
--
-- The journey seed already gives us a beat WITHOUT a source (the first
-- beat of a dish is the origin, and the origin often has no source).
-- That is exactly the second half of contract 2: a claim without a
-- source must expose nothing rather than assert with nothing behind it.
--
-- So NO extra rows are needed here. The beats and their sources are
-- already in the database by the time this fixture runs.
--
-- What this file DOES assert, in a comment rather than in SQL: the
-- fixture is complete only if the journey seed has run. If the chain
-- ever stops seeding journeys, this fixture silently stops proving
-- anything -- so the test, which fails vacuously on empty data, is the
-- real guard. It is designed to fail loudly, and it does.

COMMIT;
