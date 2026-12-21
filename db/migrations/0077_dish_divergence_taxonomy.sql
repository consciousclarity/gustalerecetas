-- =====================================================================
-- 0077_dish_divergence_taxonomy.sql
--
-- Culinary Polysemy & Geographic Divergence (Tiers 1-4) + DB-backed
-- 1-hop slug redirects (`dish_slug_redirects`) + 3-dish Vertical Slice
-- Pilot (`ramen` / `ramen-japanese`, `pindang`, `ayam-betutu`).
--
-- Strictly additive & idempotent. Extends existing tables (`dishes`,
-- `dish_identities`, `dish_name_relations`, `relation_types`,
-- `dish_practice_notes`, `dish_locations`) rather than creating parallel
-- shadow tables.
--
-- Rule 1a: NEVER writes to public.gus_migrations_applied.
-- Reversible via db/migrations/rollback/0077_dish_divergence_taxonomy.down.sql.
-- =====================================================================

BEGIN;

-- ── 1. Extend public.dishes with divergence taxonomy metadata ───────────
ALTER TABLE public.dishes
  ADD COLUMN IF NOT EXISTS divergence_tier smallint,
  ADD COLUMN IF NOT EXISTS entity_role text NOT NULL DEFAULT 'CANONICAL',
  ADD COLUMN IF NOT EXISTS modeling_pattern text,
  ADD COLUMN IF NOT EXISTS disambiguation_summary text,
  ADD COLUMN IF NOT EXISTS divergence_evidence_status text NOT NULL DEFAULT 'unevidenced';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.dishes'::regclass
      AND conname = 'dishes_divergence_tier_check'
  ) THEN
    ALTER TABLE public.dishes
      ADD CONSTRAINT dishes_divergence_tier_check
      CHECK (divergence_tier IS NULL OR divergence_tier BETWEEN 1 AND 4);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.dishes'::regclass
      AND conname = 'dishes_entity_role_check'
  ) THEN
    ALTER TABLE public.dishes
      ADD CONSTRAINT dishes_entity_role_check
      CHECK (entity_role IN ('CANONICAL', 'HUB', 'VARIANT', 'HOMONYM_HUB'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.dishes'::regclass
      AND conname = 'dishes_modeling_pattern_check'
  ) THEN
    ALTER TABLE public.dishes
      ADD CONSTRAINT dishes_modeling_pattern_check
      CHECK (
        modeling_pattern IS NULL
        OR modeling_pattern IN (
          'SINGLE_ENTITY_WITH_VARIANTS',
          'UMBRELLA_PARENT_WITH_CHILD_ENTITIES',
          'DISAMBIGUATION_HUB'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.dishes'::regclass
      AND conname = 'dishes_divergence_evidence_status_check'
  ) THEN
    ALTER TABLE public.dishes
      ADD CONSTRAINT dishes_divergence_evidence_status_check
      CHECK (divergence_evidence_status IN ('unevidenced', 'provisional', 'evidenced'));
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS dishes_entity_role_idx
  ON public.dishes (entity_role)
  WHERE entity_role <> 'CANONICAL';

CREATE INDEX IF NOT EXISTS dishes_divergence_tier_idx
  ON public.dishes (divergence_tier)
  WHERE divergence_tier IS NOT NULL;

-- ── 2. Extend public.dish_identities (Tier 1-4 identity edges) ────────
ALTER TABLE public.dish_identities
  ADD COLUMN IF NOT EXISTS source_id uuid REFERENCES public.sources(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS locator text,
  ADD COLUMN IF NOT EXISTS evidence_status text NOT NULL DEFAULT 'unevidenced';

DO $$
BEGIN
  ALTER TABLE public.dish_identities
    DROP CONSTRAINT IF EXISTS dish_identities_kind_check;
  ALTER TABLE public.dish_identities
    ADD CONSTRAINT dish_identities_kind_check
    CHECK (
      identity_kind IN (
        'shared_dish',
        'regional_variant',
        'historically_related',
        'lexical_homonym',
        'framework_child'
      )
    );

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.dish_identities'::regclass
      AND conname = 'dish_identities_evidence_status_check'
  ) THEN
    ALTER TABLE public.dish_identities
      ADD CONSTRAINT dish_identities_evidence_status_check
      CHECK (evidence_status IN ('unevidenced', 'provisional', 'evidenced'));
  END IF;
END
$$;

-- ── 3. Extend public.dish_name_relations (homonyms & spelling shifts) ─
ALTER TABLE public.dish_name_relations
  ADD COLUMN IF NOT EXISTS shared_label text,
  ADD COLUMN IF NOT EXISTS explanation text,
  ADD COLUMN IF NOT EXISTS source_id uuid REFERENCES public.sources(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS locator text,
  ADD COLUMN IF NOT EXISTS evidence_status text NOT NULL DEFAULT 'unevidenced';

DO $$
BEGIN
  ALTER TABLE public.dish_name_relations
    DROP CONSTRAINT IF EXISTS dish_name_relations_kind_check;
  ALTER TABLE public.dish_name_relations
    ADD CONSTRAINT dish_name_relations_kind_check
    CHECK (
      relation_kind IN (
        'alias',
        'translation',
        'transliteration',
        'homonym',
        'orthographic_variant'
      )
    );

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.dish_name_relations'::regclass
      AND conname = 'dish_name_relations_evidence_status_check'
  ) THEN
    ALTER TABLE public.dish_name_relations
      ADD CONSTRAINT dish_name_relations_evidence_status_check
      CHECK (evidence_status IN ('unevidenced', 'provisional', 'evidenced'));
  END IF;
END
$$;

-- ── 4. Add symmetric lexical_homonym relation type ────────────────────
INSERT INTO public.relation_types (slug, name, is_symmetric, description)
VALUES (
  'lexical_homonym',
  'Lexical homonym',
  true,
  'Shares a dish name across regions by coincidence or semantic drift; unrelated preparation.'
)
ON CONFLICT (slug) DO NOTHING;

-- ── 5. Extend public.dish_practice_notes & public.dish_locations ──────
ALTER TABLE public.dish_practice_notes
  ADD COLUMN IF NOT EXISTS divergence_axes jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS geo_entity_id uuid REFERENCES public.geo_entities(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS target_dish_id uuid REFERENCES public.dishes(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS dish_practice_notes_target_dish_idx
  ON public.dish_practice_notes (target_dish_id)
  WHERE target_dish_id IS NOT NULL;

ALTER TABLE public.dish_locations
  ADD COLUMN IF NOT EXISTS geo_entity_id uuid REFERENCES public.geo_entities(id) ON DELETE SET NULL;

-- ── 6. Database-backed 1-hop redirect table: public.dish_slug_redirects
CREATE TABLE IF NOT EXISTS public.dish_slug_redirects (
  from_slug   text PRIMARY KEY,
  to_slug     text NOT NULL,
  http_status smallint NOT NULL DEFAULT 301,
  reason      text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dish_slug_redirects_from_slug_check CHECK (from_slug ~ '^[a-z0-9-]+$'),
  CONSTRAINT dish_slug_redirects_to_slug_check CHECK (to_slug ~ '^[a-z0-9-]+$'),
  CONSTRAINT dish_slug_redirects_no_self_check CHECK (from_slug <> to_slug),
  CONSTRAINT dish_slug_redirects_http_status_check CHECK (http_status IN (301, 308))
);

CREATE INDEX IF NOT EXISTS dish_slug_redirects_to_slug_idx
  ON public.dish_slug_redirects (to_slug);

CREATE OR REPLACE FUNCTION public.dish_slug_redirects_flatten_fn()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_final_target text;
BEGIN
  -- Flatten if NEW.to_slug is itself already redirected.
  SELECT r.to_slug
    INTO v_final_target
    FROM public.dish_slug_redirects r
   WHERE r.from_slug = NEW.to_slug;

  IF v_final_target IS NOT NULL THEN
    IF v_final_target = NEW.from_slug THEN
      RAISE EXCEPTION 'dish_slug_redirects cycle detected: % <-> %', NEW.from_slug, NEW.to_slug;
    END IF;
    NEW.to_slug := v_final_target;
  END IF;

  -- Flatten any existing rows pointing to NEW.from_slug so every hop stays 1-hop.
  IF pg_trigger_depth() = 1 THEN
    UPDATE public.dish_slug_redirects
       SET to_slug = NEW.to_slug
     WHERE to_slug = NEW.from_slug
       AND from_slug <> NEW.from_slug
       AND from_slug <> NEW.to_slug;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS dish_slug_redirects_flatten_trg ON public.dish_slug_redirects;
CREATE TRIGGER dish_slug_redirects_flatten_trg
  BEFORE INSERT OR UPDATE ON public.dish_slug_redirects
  FOR EACH ROW
  EXECUTE FUNCTION public.dish_slug_redirects_flatten_fn();

-- Seed baseline 1-hop redirects mirroring apps/web/src/lib/dish-redirects.ts
-- (with ramen-japanese -> ramen replacing the inverted ramen -> ramen-japanese).
DELETE FROM public.dish_slug_redirects WHERE from_slug = 'ramen';

INSERT INTO public.dish_slug_redirects (from_slug, to_slug, http_status, reason)
VALUES
  ('shakshouka',     'shakshuka',          301, 'Orthographic duplicate retired in GUS-245'),
  ('manti-food',     'manti',              301, 'Legacy import duplicate retired in GUS-245'),
  ('menemen-food',   'menemen',            301, 'Legacy import duplicate retired in GUS-245'),
  ('ceviche',        'ceviche-peruvian',   301, 'Phase 2 duplicate merge (GUS-256)'),
  ('goulash',        'goulash-hungarian',  301, 'Phase 2 duplicate merge (GUS-256)'),
  ('hamburger',      'hamburger-american', 301, 'Phase 2 duplicate merge (GUS-256)'),
  ('moussaka',       'moussaka-greek',     301, 'Phase 2 duplicate merge (GUS-256)'),
  ('paella',         'paella-valenciana',  301, 'Phase 2 duplicate merge (GUS-256)'),
  ('ramen-japanese', 'ramen',              301, 'Folded national-suffixed slug into canonical ramen hub (0077)'),
  ('tagine',         'tagine-moroccan',    301, 'Phase 2 duplicate merge (GUS-256)'),
  ('nasi-campur',    'nasi-campur-bali',   301, 'Phase 2 duplicate merge (GUS-256)')
ON CONFLICT (from_slug) DO UPDATE
  SET to_slug     = EXCLUDED.to_slug,
      http_status = EXCLUDED.http_status,
      reason      = EXCLUDED.reason;

-- ── 7. Vertical Slice Pilot 1: ramen / ramen-japanese promotion ───────
DO $$
DECLARE
  v_stub_id uuid;
  v_curated_id uuid;
BEGIN
  SELECT id INTO v_curated_id
    FROM public.dishes
   WHERE slug = 'ramen-japanese'
   LIMIT 1;

  IF v_curated_id IS NOT NULL THEN
    -- Move any archived/duplicate bare 'ramen' stub out of the way (zero deletes).
    SELECT id INTO v_stub_id
      FROM public.dishes
     WHERE slug = 'ramen'
       AND id <> v_curated_id
     LIMIT 1;

    IF v_stub_id IS NOT NULL THEN
      UPDATE public.dishes
         SET slug = 'ramen-wikidata-archived',
             status = 'archived',
             updated_at = now()
       WHERE id = v_stub_id;
    END IF;

    -- Promote curated ramen-japanese row in-place so all 49 existing FKs remain intact.
    UPDATE public.dishes
       SET slug = 'ramen',
           divergence_tier = 1,
           entity_role = 'HUB',
           modeling_pattern = 'UMBRELLA_PARENT_WITH_CHILD_ENTITIES',
           disambiguation_summary = 'A macro noodle-soup framework centered on alkaline wheat noodles in seasoned broth, spanning Japanese regional broth-and-tare traditions (shoyu, shio, miso, tonkotsu) alongside related Chinese lamian and Korean ramyeon lineages.',
           divergence_evidence_status = 'unevidenced',
           updated_at = now()
     WHERE id = v_curated_id;
  ELSE
    -- Idempotent re-run or DB where ramen is already canonical.
    UPDATE public.dishes
       SET divergence_tier = 1,
           entity_role = 'HUB',
           modeling_pattern = 'UMBRELLA_PARENT_WITH_CHILD_ENTITIES',
           disambiguation_summary = COALESCE(
             disambiguation_summary,
             'A macro noodle-soup framework centered on alkaline wheat noodles in seasoned broth, spanning Japanese regional broth-and-tare traditions (shoyu, shio, miso, tonkotsu) alongside related Chinese lamian and Korean ramyeon lineages.'
           ),
           updated_at = now()
     WHERE slug = 'ramen';
  END IF;
END
$$;

-- ── 8. Vertical Slice Pilot 2: pindang (Tier 4 lexical homonym hub) ───
DO $$
DECLARE
  v_id_geo uuid;
  v_pindang_id uuid;
  v_patin_id uuid;
  v_serani_id uuid;
  v_kudus_id uuid;
  v_homonym_rt_id uuid;
BEGIN
  SELECT id INTO v_id_geo
    FROM public.geo_entities
   WHERE iso_code = 'ID' AND entity_type = 'country'
   ORDER BY created_at ASC
   LIMIT 1;

  SELECT id INTO v_homonym_rt_id
    FROM public.relation_types
   WHERE slug = 'lexical_homonym'
   LIMIT 1;

  -- Upsert canonical Tier 4 disambiguation hub: pindang
  INSERT INTO public.dishes (
    canonical_name, slug, short_description, origin_geo_id, status,
    divergence_tier, entity_role, modeling_pattern, disambiguation_summary, divergence_evidence_status
  )
  VALUES (
    'Pindang',
    'pindang',
    'A shared Indonesian culinary name referring to unrelated regional soups and preservation methods across Sumatra and Java.',
    NULL,
    'published',
    4,
    'HOMONYM_HUB',
    'DISAMBIGUATION_HUB',
    'False friend across Indonesia: ordering Pindang yields completely different dishes by city — bright pineapple-tamarind catfish soup in Palembang, clear coastal bilimbi seafood broth in Jepara, or dark kluwek water-buffalo soup in Kudus.',
    'unevidenced'
  )
  ON CONFLICT (slug) DO UPDATE
    SET status = 'published',
        divergence_tier = 4,
        entity_role = 'HOMONYM_HUB',
        modeling_pattern = 'DISAMBIGUATION_HUB',
        disambiguation_summary = EXCLUDED.disambiguation_summary,
        updated_at = now()
  RETURNING id INTO v_pindang_id;

  -- Three unrelated regional homonyms
  INSERT INTO public.dishes (
    canonical_name, slug, short_description, origin_geo_id, status,
    divergence_tier, entity_role, modeling_pattern, disambiguation_summary, divergence_evidence_status
  )
  VALUES (
    'Pindang Patin',
    'pindang-patin',
    'A bright sour-spicy freshwater catfish soup from Palembang, South Sumatra, simmered with pineapple, tamarind, turmeric, shrimp paste, and lemon basil (kemangi).',
    NULL,
    'published',
    4,
    'VARIANT',
    'DISAMBIGUATION_HUB',
    'Palembang catfish soup — distinct from Jepara Pindang Serani and Kudus dark kluwek buffalo soup despite sharing the name Pindang.',
    'unevidenced'
  )
  ON CONFLICT (slug) DO UPDATE
    SET status = 'published',
        divergence_tier = 4,
        entity_role = 'VARIANT',
        modeling_pattern = 'DISAMBIGUATION_HUB',
        disambiguation_summary = EXCLUDED.disambiguation_summary,
        updated_at = now()
  RETURNING id INTO v_patin_id;

  INSERT INTO public.dishes (
    canonical_name, slug, short_description, origin_geo_id, status,
    divergence_tier, entity_role, modeling_pattern, disambiguation_summary, divergence_evidence_status
  )
  VALUES (
    'Pindang Serani',
    'pindang-serani',
    'A crystal-clear coastal seafood soup from Jepara, Central Java, gently poached with bilimbi (belimbing wuluh), tomatoes, and aromatics.',
    NULL,
    'published',
    4,
    'VARIANT',
    'DISAMBIGUATION_HUB',
    'Jepara clear coastal seafood broth — distinct from Palembang Pindang Patin and Kudus dark kluwek buffalo soup.',
    'unevidenced'
  )
  ON CONFLICT (slug) DO UPDATE
    SET status = 'published',
        divergence_tier = 4,
        entity_role = 'VARIANT',
        modeling_pattern = 'DISAMBIGUATION_HUB',
        disambiguation_summary = EXCLUDED.disambiguation_summary,
        updated_at = now()
  RETURNING id INTO v_serani_id;

  INSERT INTO public.dishes (
    canonical_name, slug, short_description, origin_geo_id, status,
    divergence_tier, entity_role, modeling_pattern, disambiguation_summary, divergence_evidence_status
  )
  VALUES (
    'Pindang Kudus',
    'pindang-kudus',
    'A dark, earthy water-buffalo or beef soup from Kudus, Central Java, colored with fermented kluwek nuts and finished with melinjo leaves.',
    NULL,
    'published',
    4,
    'VARIANT',
    'DISAMBIGUATION_HUB',
    'Kudus dark kluwek buffalo/beef soup — unrelated in protein and broth chemistry to Palembang catfish soup or Jepara clear seafood broth.',
    'unevidenced'
  )
  ON CONFLICT (slug) DO UPDATE
    SET status = 'published',
        divergence_tier = 4,
        entity_role = 'VARIANT',
        modeling_pattern = 'DISAMBIGUATION_HUB',
        disambiguation_summary = EXCLUDED.disambiguation_summary,
        updated_at = now()
  RETURNING id INTO v_kudus_id;

  -- Link hub <-> homonyms via dish_name_relations, dish_identities, and dish_relations
  INSERT INTO public.dish_name_relations (from_dish_id, to_dish_id, relation_kind, shared_label, explanation, evidence_status)
  VALUES
    (v_pindang_id, v_patin_id,  'homonym', 'Pindang', 'Palembang sour-spicy freshwater catfish and pineapple soup.', 'unevidenced'),
    (v_pindang_id, v_serani_id, 'homonym', 'Pindang', 'Jepara crystal-clear coastal seafood broth soured with belimbing wuluh.', 'unevidenced'),
    (v_pindang_id, v_kudus_id,  'homonym', 'Pindang', 'Kudus dark fermented-kluwek water buffalo or beef soup with melinjo leaves.', 'unevidenced')
  ON CONFLICT (from_dish_id, to_dish_id, relation_kind) DO UPDATE
    SET shared_label = EXCLUDED.shared_label,
        explanation  = EXCLUDED.explanation;

  INSERT INTO public.dish_identities (from_dish_id, to_dish_id, identity_kind, explanation, evidence_status)
  VALUES
    (v_pindang_id, v_patin_id,  'lexical_homonym', 'Unrelated Palembang freshwater fish soup sharing the label Pindang.', 'unevidenced'),
    (v_pindang_id, v_serani_id, 'lexical_homonym', 'Unrelated Jepara clear coastal seafood soup sharing the label Pindang.', 'unevidenced'),
    (v_pindang_id, v_kudus_id,  'lexical_homonym', 'Unrelated Kudus dark kluwek buffalo soup sharing the label Pindang.', 'unevidenced')
  ON CONFLICT (from_dish_id, to_dish_id, identity_kind) DO UPDATE
    SET explanation = EXCLUDED.explanation;

  IF v_homonym_rt_id IS NOT NULL THEN
    INSERT INTO public.dish_relations (from_dish_id, to_dish_id, relation_type, relation_type_id, is_symmetric, status, reason, strength)
    VALUES
      (LEAST(v_pindang_id, v_patin_id),  GREATEST(v_pindang_id, v_patin_id),  'lexical_homonym', v_homonym_rt_id, true, 'active', 'Palembang sour-spicy catfish soup sharing the name Pindang.', 5),
      (LEAST(v_pindang_id, v_serani_id), GREATEST(v_pindang_id, v_serani_id), 'lexical_homonym', v_homonym_rt_id, true, 'active', 'Jepara clear coastal seafood broth sharing the name Pindang.', 5),
      (LEAST(v_pindang_id, v_kudus_id),  GREATEST(v_pindang_id, v_kudus_id),  'lexical_homonym', v_homonym_rt_id, true, 'active', 'Kudus dark kluwek water-buffalo soup sharing the name Pindang.', 5)
    ON CONFLICT (from_dish_id, to_dish_id, relation_type) DO NOTHING;
  END IF;

  -- Structured practice-note divergence deltas on pindang hub
  INSERT INTO public.dish_practice_notes (
    dish_id, kind, sequence, dimension, label, label_local,
    what_changes, how_achieved, what_is_perceived,
    country, region, target_dish_id, divergence_axes
  )
  VALUES
    (
      v_pindang_id, 'preparation', 1, 'regional_style',
      'Pindang Patin (Palembang)', 'Pindang Patin',
      'Freshwater catfish simmered in a bright sour-spicy turmeric broth with pineapple, tamarind, shrimp paste, and kemangi.',
      'Simmered rapidly in aromatic chili-turmeric-tamarind broth finished with fresh pineapple chunks and lemon basil.',
      'Tangy, fruity, fragrant broth with rich freshwater catfish.',
      'Indonesia', 'Palembang, South Sumatra', v_patin_id,
      jsonb_build_object(
        'geographic_granularity', 'city',
        'cooking_method', 'simmered soup',
        'structure_assembly', 'brothy whole-cut fish soup',
        'base_thickener', 'clear turmeric-shrimp-paste broth',
        'fat_sweetener_acid', 'pineapple, tamarind, chili, kemangi',
        'protein_grain_nut', 'freshwater catfish (patin)'
      )
    ),
    (
      v_pindang_id, 'preparation', 2, 'regional_style',
      'Pindang Serani (Jepara)', 'Pindang Serani',
      'Crystal-clear coastal seafood broth soured with bilimbi (belimbing wuluh) and tomatoes instead of turmeric or kluwek.',
      'Marine fish gently poached in light clear aromatic water with starfruit bilimbi, ginger, and shallots.',
      'Clean, delicate, sharply bright seafood soup.',
      'Indonesia', 'Jepara, Central Java', v_serani_id,
      jsonb_build_object(
        'geographic_granularity', 'regency',
        'cooking_method', 'gently poached coastal soup',
        'structure_assembly', 'clear coastal fish soup',
        'base_thickener', 'crystal-clear light fish broth',
        'fat_sweetener_acid', 'bilimbi (belimbing wuluh), tomato, lime leaf',
        'protein_grain_nut', 'coastal marine fish / seafood'
      )
    ),
    (
      v_pindang_id, 'preparation', 3, 'regional_style',
      'Pindang Kudus (Kudus)', 'Pindang Kerbau Kudus',
      'Dark earthy water-buffalo or beef soup colored with fermented kluwek nuts and melinjo leaves — no fish and no sour fruit.',
      'Water buffalo or beef slow-simmered with pounded black kluwek paste, shallots, garlic, coriander, and melinjo leaves.',
      'Deep, savory, nutty, dark-colored meat broth over rice.',
      'Indonesia', 'Kudus, Central Java', v_kudus_id,
      jsonb_build_object(
        'geographic_granularity', 'regency',
        'cooking_method', 'slow-simmered dark soup',
        'structure_assembly', 'dark meat soup poured over steamed rice',
        'base_thickener', 'fermented black kluwek nut broth',
        'fat_sweetener_acid', 'savory-earthy kluwek, palm sugar, melinjo leaves',
        'protein_grain_nut', 'water buffalo (kerbau) or beef'
      )
    )
  ON CONFLICT (dish_id, kind, dimension, sequence) DO UPDATE
    SET label = EXCLUDED.label,
        what_changes = EXCLUDED.what_changes,
        target_dish_id = EXCLUDED.target_dish_id,
        divergence_axes = EXCLUDED.divergence_axes,
        updated_at = now();

  -- Geographic variation pins for pindang (idempotent check by dish_id + label)
  IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_pindang_id AND label = 'Palembang (Pindang Patin)') THEN
    INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
    VALUES (v_pindang_id, 'variation_point', -2.9761, 104.7754, 'Palembang (Pindang Patin)', 'ID', 'South Sumatra', 'Bright sour-spicy pineapple catfish soup.');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_pindang_id AND label = 'Jepara (Pindang Serani)') THEN
    INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
    VALUES (v_pindang_id, 'variation_point', -6.5888, 110.6684, 'Jepara (Pindang Serani)', 'ID', 'Central Java', 'Crystal-clear bilimbi coastal seafood broth.');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_pindang_id AND label = 'Kudus (Pindang Kudus)') THEN
    INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
    VALUES (v_pindang_id, 'variation_point', -6.8048, 110.8405, 'Kudus (Pindang Kudus)', 'ID', 'Central Java', 'Dark fermented kluwek water-buffalo soup.');
  END IF;
END
$$;

-- ── 9. Vertical Slice Pilot 3: ayam-betutu (Tier 2 Bali split) ────────
DO $$
DECLARE
  v_id_geo uuid;
  v_betutu_id uuid;
BEGIN
  SELECT id INTO v_id_geo
    FROM public.geo_entities
   WHERE iso_code = 'ID' AND entity_type = 'country'
   ORDER BY created_at ASC
   LIMIT 1;

  INSERT INTO public.dishes (
    canonical_name, slug, short_description, origin_geo_id, status,
    divergence_tier, entity_role, modeling_pattern, disambiguation_summary, divergence_evidence_status
  )
  VALUES (
    'Ayam Betutu',
    'ayam-betutu',
    'A spiced Balinese chicken dish prepared with base genep aromatics that diverges sharply across Bali between Gianyar dry husk-roasting and Gilimanuk fiery wet-braising.',
    NULL,
    'published',
    2,
    'HUB',
    'SINGLE_ENTITY_WITH_VARIANTS',
    'Across roughly 100 km on Bali, Ayam Betutu flips cooking method and moisture target: Gianyar stuffs a whole bird with fine base genep and slow-roasts it dry under smoldering rice husks for 8-12 hours, while Gilimanuk wet-braises cut chicken in a fiery, soupy broth (kuah) of coarsely chopped aromatics.',
    'unevidenced'
  )
  ON CONFLICT (slug) DO UPDATE
    SET status = 'published',
        divergence_tier = 2,
        entity_role = 'HUB',
        modeling_pattern = 'SINGLE_ENTITY_WITH_VARIANTS',
        disambiguation_summary = EXCLUDED.disambiguation_summary,
        updated_at = now()
  RETURNING id INTO v_betutu_id;

  INSERT INTO public.dish_practice_notes (
    dish_id, kind, sequence, dimension, label, label_local,
    what_changes, how_achieved, what_is_perceived,
    country, region, divergence_axes
  )
  VALUES
    (
      v_betutu_id, 'preparation', 1, 'regional_style',
      'Gianyar style (Central Bali)', 'Betutu Gianyar',
      'Dry slow-roasted whole bird stuffed with finely ground base genep and cassava leaves, wrapped in banana leaf and areca palm sheath (pelepah pinang).',
      'Buried and slow-roasted 8 to 12 hours under smoldering rice husks (sekam) until falling-off-the-bone tender with no broth.',
      'Deeply smoky, intensely aromatic, dry-roasted meat infused with fine spice paste.',
      'Indonesia', 'Gianyar Regency, Bali',
      jsonb_build_object(
        'geographic_granularity', 'regency',
        'cooking_method', 'dry slow-roasted 8-12 h under smoldering rice husks (sekam)',
        'structure_assembly', 'whole bird stuffed inside with finely ground base genep and cassava leaves, wrapped in banana leaf and pelepah pinang',
        'base_thickener', 'dry aromatic spice paste (no broth)',
        'fat_sweetener_acid', 'coconut oil, shrimp paste, aromatic roots',
        'protein_grain_nut', 'whole free-range chicken (or duck, bebek betutu)'
      )
    ),
    (
      v_betutu_id, 'preparation', 2, 'regional_style',
      'Gilimanuk style (West Bali)', 'Betutu Gilimanuk',
      'Wet-braised chicken served in an abundant, fiery spiced broth (kuah) built on coarsely chopped (rajang) aromatics and bird''s-eye chilies.',
      'Simmered wet in an open pot rather than wrapped or husk-roasted, keeping the spicy broth pourable.',
      'Sharp, searing heat and bright, coarse-chopped aromatic crunch in a soupy kuah.',
      'Indonesia', 'Gilimanuk, Jembrana Regency, Bali',
      jsonb_build_object(
        'geographic_granularity', 'sub_district',
        'cooking_method', 'wet-braised in an open pot',
        'structure_assembly', 'cut chicken served wet in fiery kuah with coarsely chopped (rajang) aromatics',
        'base_thickener', 'thin fiery spiced broth (kuah)',
        'fat_sweetener_acid', 'high bird''s-eye chili load, coconut oil, lime',
        'protein_grain_nut', 'chicken served with plecing kangkung and fried peanuts'
      )
    )
  ON CONFLICT (dish_id, kind, dimension, sequence) DO UPDATE
    SET label = EXCLUDED.label,
        what_changes = EXCLUDED.what_changes,
        divergence_axes = EXCLUDED.divergence_axes,
        updated_at = now();

  IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_betutu_id AND label = 'Gianyar Regency (Dry Husk-Roasted)') THEN
    INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
    VALUES (v_betutu_id, 'variation_point', -8.5449, 115.3255, 'Gianyar Regency (Dry Husk-Roasted)', 'ID', 'Bali', 'Whole bird stuffed with fine base genep, roasted 8-12 h in smoldering rice husks.');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_betutu_id AND label = 'Gilimanuk, Jembrana (Wet Fiery Kuah)') THEN
    INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
    VALUES (v_betutu_id, 'variation_point', -8.1636, 114.4391, 'Gilimanuk, Jembrana (Wet Fiery Kuah)', 'ID', 'Bali', 'Wet-braised chicken in fiery broth with coarsely chopped rajang aromatics.');
  END IF;
END
$$;

-- ── 10. Internal self-proofs ──────────────────────────────────────────
DO $$
DECLARE
  v_passed int := 0;
  v_failed int := 0;
  v_cnt int;
BEGIN
  -- Proof 1: New columns exist on dishes, dish_identities, dish_name_relations, dish_practice_notes, dish_locations
  SELECT count(*) INTO v_cnt
    FROM information_schema.columns
   WHERE table_schema = 'public'
     AND (
       (table_name = 'dishes' AND column_name IN ('divergence_tier', 'entity_role', 'modeling_pattern', 'disambiguation_summary', 'divergence_evidence_status'))
       OR (table_name = 'dish_identities' AND column_name IN ('source_id', 'locator', 'evidence_status'))
       OR (table_name = 'dish_name_relations' AND column_name IN ('shared_label', 'explanation', 'evidence_status'))
       OR (table_name = 'dish_practice_notes' AND column_name IN ('divergence_axes', 'geo_entity_id', 'target_dish_id'))
       OR (table_name = 'dish_locations' AND column_name = 'geo_entity_id')
     );
  IF v_cnt = 15 THEN
    v_passed := v_passed + 1;
  ELSE
    v_failed := v_failed + 1;
    RAISE WARNING '0077 Proof 1 failed: expected 15 additive columns, got %', v_cnt;
  END IF;

  -- Proof 2: lexical_homonym exists in relation_types
  SELECT count(*) INTO v_cnt FROM public.relation_types WHERE slug = 'lexical_homonym' AND is_symmetric = true;
  IF v_cnt = 1 THEN
    v_passed := v_passed + 1;
  ELSE
    v_failed := v_failed + 1;
    RAISE WARNING '0077 Proof 2 failed: lexical_homonym missing from relation_types';
  END IF;

  -- Proof 3: dish_slug_redirects has 0 chains, 0 self-redirects, and maps ramen-japanese -> ramen
  SELECT count(*) INTO v_cnt
    FROM public.dish_slug_redirects a
    JOIN public.dish_slug_redirects b ON a.to_slug = b.from_slug;
  IF v_cnt = 0
     AND EXISTS (SELECT 1 FROM public.dish_slug_redirects WHERE from_slug = 'ramen-japanese' AND to_slug = 'ramen')
     AND NOT EXISTS (SELECT 1 FROM public.dish_slug_redirects WHERE from_slug = 'ramen')
  THEN
    v_passed := v_passed + 1;
  ELSE
    v_failed := v_failed + 1;
    RAISE WARNING '0077 Proof 3 failed: redirect chain count=% or ramen redirect invalid', v_cnt;
  END IF;

  -- Proof 4: pindang Tier 4 homonym hub (published) + 3 homonyms + 3 variation pins
  IF EXISTS (SELECT 1 FROM public.dishes WHERE slug = 'pindang' AND status = 'published' AND divergence_tier = 4 AND entity_role = 'HOMONYM_HUB')
     AND (SELECT count(*) FROM public.dish_name_relations nr JOIN public.dishes d ON d.id = nr.from_dish_id WHERE d.slug = 'pindang' AND nr.relation_kind = 'homonym') = 3
     AND (SELECT count(*) FROM public.dish_locations l JOIN public.dishes d ON d.id = l.dish_id WHERE d.slug = 'pindang' AND l.location_type = 'variation_point') = 3
  THEN
    v_passed := v_passed + 1;
  ELSE
    v_failed := v_failed + 1;
    RAISE WARNING '0077 Proof 4 failed: pindang Tier 4 pilot incomplete';
  END IF;

  -- Proof 5: ayam-betutu Tier 2 hub (published) + 2 regional practice notes + 2 Bali pins
  IF EXISTS (SELECT 1 FROM public.dishes WHERE slug = 'ayam-betutu' AND status = 'published' AND divergence_tier = 2 AND entity_role = 'HUB')
     AND (SELECT count(*) FROM public.dish_practice_notes n JOIN public.dishes d ON d.id = n.dish_id WHERE d.slug = 'ayam-betutu' AND n.dimension = 'regional_style') = 2
     AND (SELECT count(*) FROM public.dish_locations l JOIN public.dishes d ON d.id = l.dish_id WHERE d.slug = 'ayam-betutu' AND l.location_type = 'variation_point') = 2
  THEN
    v_passed := v_passed + 1;
  ELSE
    v_failed := v_failed + 1;
    RAISE WARNING '0077 Proof 5 failed: ayam-betutu Tier 2 pilot incomplete';
  END IF;

  RAISE NOTICE 'DISH_DIVERGENCE_0077_PROOFS: % passed, % failed', v_passed, v_failed;
  IF v_failed > 0 THEN
    RAISE EXCEPTION 'DISH_DIVERGENCE_0077_PROOFS failed (% failed)', v_failed;
  END IF;
END
$$;

COMMIT;
