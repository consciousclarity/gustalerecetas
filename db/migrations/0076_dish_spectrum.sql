-- 0076_dish_spectrum.sql
-- Structured Dish Data Spectrum: sensory & flavor profiles, serving context,
-- dish accompaniments ("served with"), regional name scoping, ingredient roles,
-- and compound ingredient component breakdowns.
--
-- WHAT THIS MIGRATION DOES
-- -------------------------
-- 1. Adds optional regional scope columns to `public.dish_names`:
--      - `region_label` (text)
--      - `region_geo_id` (uuid FK -> public.geo_entities)
-- 2. Adds structural role columns to `public.dish_ingredients`:
--      - `role` ('core' | 'supporting' | 'optional' | 'regional_variation')
--      - `regional_scope` (text)
--    And idempotently aligns existing `is_optional = true` rows with `role = 'optional'`.
-- 3. Creates four additive, evidence-backed tables:
--      - `public.ingredient_components`   (compound ingredient breakdown)
--      - `public.dish_sensory_profiles`   (flavor tags, heat level, texture tags)
--      - `public.dish_serving_profiles`   (temperature, format, timing, seasonality, time range)
--      - `public.dish_accompaniments`     (relational "served with" pairings)
--
-- EVIDENCE INVARIANT
-- ------------------
-- Every new table carries `evidence_status` ('documented' | 'likely' |
-- 'disputed' | 'unverified'), optional `source_id` -> `public.sources(id)`,
-- `locator`, and `scope_note`. The reader path ALWAYS computes the public
-- evidence label from `sources.source_class` (S1/S2 -> Documented,
-- S3-S5 -> Likely, S6/S7/null -> Unverified, disputed -> Disputed), so
-- an unsourced row can never surface as Documented.
--
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TEMP TABLE IF NOT EXISTS _gus_0076_context (
  ledger_before integer NOT NULL
) ON COMMIT DROP;

TRUNCATE _gus_0076_context;
INSERT INTO _gus_0076_context (ledger_before)
VALUES (
  CASE WHEN to_regclass('public.gus_migrations_applied') IS NULL
       THEN -1
       ELSE (SELECT count(*) FROM public.gus_migrations_applied)
  END
);

-- ── 1. Additive columns on public.dish_names ────────────────────────────────

ALTER TABLE public.dish_names
  ADD COLUMN IF NOT EXISTS region_label text,
  ADD COLUMN IF NOT EXISTS region_geo_id uuid REFERENCES public.geo_entities(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS dish_names_region_geo_idx
  ON public.dish_names (region_geo_id)
  WHERE region_geo_id IS NOT NULL;

-- ── 2. Additive columns on public.dish_ingredients ──────────────────────────

ALTER TABLE public.dish_ingredients
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'core',
  ADD COLUMN IF NOT EXISTS regional_scope text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.dish_ingredients'::regclass
       AND conname = 'dish_ingredients_role_check'
  ) THEN
    ALTER TABLE public.dish_ingredients
      ADD CONSTRAINT dish_ingredients_role_check
      CHECK (role IN ('core', 'supporting', 'optional', 'regional_variation'));
  END IF;
END;
$$;

-- Keep legacy `is_optional = true` rows consistent with `role = 'optional'`
-- without overwriting rows already explicitly classified as `regional_variation`.
UPDATE public.dish_ingredients
   SET role = 'optional'
 WHERE is_optional = true
   AND role = 'core';

-- ── 3. Compound ingredient breakdowns (public.ingredient_components) ────────

CREATE TABLE IF NOT EXISTS public.ingredient_components (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  parent_ingredient_id uuid NOT NULL REFERENCES public.ingredients(id) ON DELETE CASCADE,
  component_ingredient_id uuid NOT NULL REFERENCES public.ingredients(id) ON DELETE CASCADE,
  is_optional boolean NOT NULL DEFAULT false,
  position integer NOT NULL DEFAULT 0,
  note text,
  evidence_status text NOT NULL DEFAULT 'unverified',
  disputed boolean NOT NULL DEFAULT false,
  source_id uuid REFERENCES public.sources(id) ON DELETE SET NULL,
  locator text,
  scope_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT ingredient_components_not_self_check
    CHECK (parent_ingredient_id <> component_ingredient_id),
  CONSTRAINT ingredient_components_evidence_status_check
    CHECK (evidence_status IN ('documented', 'likely', 'disputed', 'unverified')),
  CONSTRAINT ingredient_components_pair_key
    UNIQUE (parent_ingredient_id, component_ingredient_id)
);

CREATE INDEX IF NOT EXISTS ingredient_components_parent_idx
  ON public.ingredient_components (parent_ingredient_id, position);

CREATE INDEX IF NOT EXISTS ingredient_components_component_idx
  ON public.ingredient_components (component_ingredient_id);

-- ── 4. Flavor & sensory profile (public.dish_sensory_profiles) ──────────────

CREATE TABLE IF NOT EXISTS public.dish_sensory_profiles (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  dish_id uuid NOT NULL UNIQUE REFERENCES public.dishes(id) ON DELETE CASCADE,
  flavor_tags text[] NOT NULL DEFAULT '{}'::text[],
  heat_level text,
  texture_tags text[] NOT NULL DEFAULT '{}'::text[],
  evidence_status text NOT NULL DEFAULT 'unverified',
  disputed boolean NOT NULL DEFAULT false,
  source_id uuid REFERENCES public.sources(id) ON DELETE SET NULL,
  locator text,
  scope_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT dish_sensory_profiles_flavor_tags_check
    CHECK (
      flavor_tags <@ ARRAY[
        'savory', 'umami', 'spicy', 'smoky', 'tangy', 'sour',
        'herbaceous', 'aromatic', 'sweet', 'bitter', 'fermented',
        'rich', 'garlicky', 'nutty', 'earthy', 'salty', 'numbing',
        'floral', 'citrusy', 'briny'
      ]::text[]
    ),
  CONSTRAINT dish_sensory_profiles_heat_level_check
    CHECK (
      heat_level IS NULL OR heat_level IN (
        'none', 'mild', 'medium', 'hot', 'very_hot', 'regional_spectrum'
      )
    ),
  CONSTRAINT dish_sensory_profiles_texture_tags_check
    CHECK (
      texture_tags <@ ARRAY[
        'crispy', 'crunchy', 'brothy', 'tender', 'chewy', 'creamy',
        'silky', 'flaky', 'soft', 'juicy', 'velvety', 'gelatinous',
        'sticky', 'airy', 'grainy', 'charred', 'hearty', 'slippery'
      ]::text[]
    ),
  CONSTRAINT dish_sensory_profiles_evidence_status_check
    CHECK (evidence_status IN ('documented', 'likely', 'disputed', 'unverified'))
);

-- ── 5. Serving context & metadata (public.dish_serving_profiles) ────────────

CREATE TABLE IF NOT EXISTS public.dish_serving_profiles (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  dish_id uuid NOT NULL UNIQUE REFERENCES public.dishes(id) ON DELETE CASCADE,
  serving_temp text,
  serving_format text,
  meal_timings text[] NOT NULL DEFAULT '{}'::text[],
  seasonality text,
  prep_time_min integer,
  prep_time_max integer,
  cook_time_min integer,
  cook_time_max integer,
  evidence_status text NOT NULL DEFAULT 'unverified',
  disputed boolean NOT NULL DEFAULT false,
  source_id uuid REFERENCES public.sources(id) ON DELETE SET NULL,
  locator text,
  scope_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT dish_serving_profiles_temp_check
    CHECK (
      serving_temp IS NULL OR serving_temp IN (
        'hot', 'warm', 'room_temp', 'cold', 'varies'
      )
    ),
  CONSTRAINT dish_serving_profiles_format_check
    CHECK (
      serving_format IS NULL OR serving_format IN (
        'individual_bowl', 'plated_individual', 'shared_platter',
        'communal_pot', 'handheld', 'skewered', 'wrapped',
        'cup_or_glass', 'varies'
      )
    ),
  CONSTRAINT dish_serving_profiles_timings_check
    CHECK (
      meal_timings <@ ARRAY[
        'breakfast', 'lunch', 'dinner', 'snack', 'street_food',
        'late_night', 'everyday', 'festive', 'ceremonial', 'anytime'
      ]::text[]
    ),
  CONSTRAINT dish_serving_profiles_seasonality_check
    CHECK (
      seasonality IS NULL OR seasonality IN (
        'year_round', 'winter', 'summer', 'spring', 'autumn',
        'monsoon', 'harvest', 'festival_specific'
      )
    ),
  CONSTRAINT dish_serving_profiles_prep_range_check
    CHECK (
      (prep_time_min IS NULL OR prep_time_min >= 0)
      AND (prep_time_max IS NULL OR prep_time_max >= 0)
      AND (prep_time_min IS NULL OR prep_time_max IS NULL OR prep_time_max >= prep_time_min)
    ),
  CONSTRAINT dish_serving_profiles_cook_range_check
    CHECK (
      (cook_time_min IS NULL OR cook_time_min >= 0)
      AND (cook_time_max IS NULL OR cook_time_max >= 0)
      AND (cook_time_min IS NULL OR cook_time_max IS NULL OR cook_time_max >= cook_time_min)
    ),
  CONSTRAINT dish_serving_profiles_evidence_status_check
    CHECK (evidence_status IN ('documented', 'likely', 'disputed', 'unverified'))
);

-- ── 6. Pairings & accompaniments (public.dish_accompaniments) ───────────────

CREATE TABLE IF NOT EXISTS public.dish_accompaniments (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  dish_id uuid NOT NULL REFERENCES public.dishes(id) ON DELETE CASCADE,
  paired_dish_id uuid REFERENCES public.dishes(id) ON DELETE SET NULL,
  paired_ingredient_id uuid REFERENCES public.ingredients(id) ON DELETE SET NULL,
  label text NOT NULL,
  label_local text,
  role text NOT NULL,
  frequency text NOT NULL DEFAULT 'typical',
  region_note text,
  explanation text,
  sequence integer NOT NULL DEFAULT 1,
  evidence_status text NOT NULL DEFAULT 'unverified',
  disputed boolean NOT NULL DEFAULT false,
  source_id uuid REFERENCES public.sources(id) ON DELETE SET NULL,
  locator text,
  scope_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT dish_accompaniments_role_check
    CHECK (role IN ('side', 'condiment', 'carrier', 'beverage', 'garnish')),
  CONSTRAINT dish_accompaniments_frequency_check
    CHECK (frequency IN ('essential', 'typical', 'regional', 'optional')),
  CONSTRAINT dish_accompaniments_sequence_positive_check
    CHECK (sequence >= 1),
  CONSTRAINT dish_accompaniments_not_self_dish_check
    CHECK (paired_dish_id IS NULL OR paired_dish_id <> dish_id),
  CONSTRAINT dish_accompaniments_evidence_status_check
    CHECK (evidence_status IN ('documented', 'likely', 'disputed', 'unverified')),
  CONSTRAINT dish_accompaniments_dish_role_label_key
    UNIQUE (dish_id, role, label)
);

CREATE INDEX IF NOT EXISTS dish_accompaniments_dish_seq_idx
  ON public.dish_accompaniments (dish_id, role, sequence);

CREATE INDEX IF NOT EXISTS dish_accompaniments_paired_dish_idx
  ON public.dish_accompaniments (paired_dish_id)
  WHERE paired_dish_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS dish_accompaniments_paired_ingredient_idx
  ON public.dish_accompaniments (paired_ingredient_id)
  WHERE paired_ingredient_id IS NOT NULL;

-- ── 7. Transactional self-proofs ────────────────────────────────────────────

DO $$
DECLARE
  v_ledger_before integer;
  v_count integer;
  v_fail integer := 0;
  v_pass integer := 0;
BEGIN
  SELECT ledger_before INTO v_ledger_before FROM _gus_0076_context;

  -- P1: All four new tables exist.
  SELECT count(*) INTO v_count
    FROM unnest(ARRAY[
      'public.ingredient_components',
      'public.dish_sensory_profiles',
      'public.dish_serving_profiles',
      'public.dish_accompaniments'
    ]) AS t(name)
   WHERE to_regclass(t.name) IS NOT NULL;

  IF v_count <> 4 THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: expected 4 new spectrum tables, found %', v_count;
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: all 4 dish spectrum tables exist';
  END IF;

  -- P2: Additive columns on dish_names and dish_ingredients exist.
  SELECT count(*) INTO v_count
    FROM information_schema.columns
   WHERE table_schema = 'public'
     AND (
       (table_name = 'dish_names' AND column_name IN ('region_label', 'region_geo_id'))
       OR (table_name = 'dish_ingredients' AND column_name IN ('role', 'regional_scope'))
     );

  IF v_count <> 4 THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: expected 4 additive columns on dish_names/dish_ingredients, found %', v_count;
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: additive columns present on dish_names and dish_ingredients';
  END IF;

  -- P3: Key CHECK constraints exist across all tables.
  SELECT count(*) INTO v_count
    FROM pg_constraint
   WHERE contype = 'c'
     AND conname IN (
       'dish_ingredients_role_check',
       'ingredient_components_not_self_check',
       'dish_sensory_profiles_flavor_tags_check',
       'dish_sensory_profiles_heat_level_check',
       'dish_sensory_profiles_texture_tags_check',
       'dish_serving_profiles_temp_check',
       'dish_serving_profiles_format_check',
       'dish_serving_profiles_timings_check',
       'dish_serving_profiles_seasonality_check',
       'dish_accompaniments_role_check',
       'dish_accompaniments_frequency_check',
       'dish_accompaniments_not_self_dish_check'
     );

  IF v_count <> 12 THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: expected 12 spectrum CHECK constraints, found %', v_count;
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: all 12 spectrum CHECK constraints present';
  END IF;

  -- P4: Ledger untouched (Rule 1a).
  IF to_regclass('public.gus_migrations_applied') IS NULL THEN
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: no migration ledger table; none written';
  ELSIF v_ledger_before >= 0
        AND (SELECT count(*) FROM public.gus_migrations_applied) > v_ledger_before THEN
    v_fail := v_fail + 1;
    RAISE NOTICE 'FAILED: migration wrote a ledger row -- Rule 1a forbids it';
  ELSE
    v_pass := v_pass + 1;
    RAISE NOTICE 'CONFIRMED: migration ledger untouched';
  END IF;

  RAISE NOTICE 'DISH_SPECTRUM_0076_PROOFS: % passed, % failed', v_pass, v_fail;
  IF v_fail > 0 THEN
    RAISE EXCEPTION '0076_dish_spectrum proofs FAILED (% of %)', v_fail, v_pass + v_fail;
  END IF;
END;
$$;

COMMIT;
