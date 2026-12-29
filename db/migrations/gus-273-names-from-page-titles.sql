-- gus-273: names that are titles of web pages, and five years without a source.
--
-- THE DEFECT
-- ----------
-- The name import of 2026 copied page titles. So a reader finds "Vada (Gericht)"
-- as the German name of vada, "Cookbook:Banh mi" in Hindi, and
-- "Cookbook/Sichuan" in Arabic for kung pao chicken. Five dishes also still
-- carry a guessed range of years; no source on the page gives one. The site no
-- longer shows the years, but the public API gives them out.
--
-- WHAT CHANGES
-- ------------
--   14 names lose the addition in brackets, the prefix or the underscore.
--   28 names go: they would be the same as one that is there already, or
--      they are not a name of the dish at all:
--        aloo-gobi (hi): Latin letters, half a name
--        banh-mi (vi): Chinese characters, not Vietnamese
--        kung-pao-chicken (ar): means "Cookbook/Sichuan"
--        kare-kare (zh): Latin letters, not Chinese
--        doro-wat (zh): Latin letters, not Chinese
--        soto-ayam (id): two other soups
--   16 names that stay take over the mark "main name in this language".
--   5 dishes lose their range of years.
--
-- WHAT IT LEAVES ALONE
-- --------------------
-- Names of a whole family on the page of one member ("Risotto" on risotto alla
-- milanese, "Biryani" on the one of Hyderabad): they help people to find the
-- page until the family has its own. The column `kind`, which calls nearly
-- every name an endonym: the site does not use it (apps/web/src/lib/dishFacts.ts).
--
-- Every row is found by dish, language and name. A name that somebody has
-- corrected in the meantime is not touched.
--
-- Rollback: db/migrations/rollback/gus-273-names-from-page-titles.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
  v_passed  integer := 0;
BEGIN
  CREATE TEMP TABLE gus273_rename (slug text, language text, old text, new text) ON COMMIT DROP;
  INSERT INTO gus273_rename VALUES
    ('banh-mi', 'hi', 'रसोईपुस्तक:बन्ह मी', 'बन्ह मी'),
    ('bubur-ayam', 'ar', 'بوبور أيام (طبق)', 'بوبور أيام'),
    ('chow-mein', 'ar', 'شومن (طبق)', 'شومن'),
    ('doro-wat', 'fr', 'Wat (plat)', 'Wat'),
    ('doro-wat', 'id', 'Wat (makanan)', 'Wat'),
    ('doro-wat', 'zh', '沃特 (食品)', '沃特'),
    ('menemen', 'ja', 'メネメン (料理)', 'メネメン'),
    ('menemen', 'pt', 'Menemen (alimento)', 'Menemen'),
    ('mole-poblano', 'pt', 'Mole (molho)', 'Mole'),
    ('pho-vietnamese', 'ar', 'فا (حساء)', 'فا'),
    ('ramen', 'zh', '拉麪 (日本)', '拉麪'),
    ('rendang', 'ar', 'ريندانج (طبق)', 'ريندانج'),
    ('vada', 'pt', 'Vada (comida)', 'Vada'),
    ('vada', 'zh', '瓦達 (小吃)', '瓦達');
  CREATE TEMP TABLE gus273_remove (slug text, language text, name text, script text, kind text, is_primary boolean, region_label text) ON COMMIT DROP;
  INSERT INTO gus273_remove VALUES
    ('aloo-gobi', 'hi', 'GOBHI', 'Deva', 'exonym', false, NULL),
    ('banh-mi', 'vi', '餅麵', 'Hans', 'endonym', false, NULL),
    ('chicken-tikka-masala', 'hi', 'रसोई:चिकन टिक्का मसाला', 'Deva', 'exonym', false, NULL),
    ('doro-wat', 'zh', 'Wat', 'Hans', 'exonym', false, NULL),
    ('doro-wat', 'de', 'Wot (Gericht)', 'Latn', 'endonym', true, NULL),
    ('doro-wat', 'es', 'Wat (comida)', 'Latn', 'endonym', true, NULL),
    ('doro-wat', 'ja', 'ワット (エチオピア料理)', 'Jpan', 'endonym', true, NULL),
    ('doro-wat', 'fr', 'Wat (food)', 'Latn', 'exonym', false, NULL),
    ('kare-kare', 'zh', 'Kare-kare', 'Hans', 'exonym', false, NULL),
    ('kung-pao-chicken', 'ar', 'كتاب الطبخ/سشوان', 'Arab', 'exonym', false, NULL),
    ('manti', 'id', 'Manti (makanan)', 'Latn', 'endonym', true, NULL),
    ('menemen', 'fr', 'Menemen (plat)', 'Latn', 'endonym', true, NULL),
    ('menemen', 'es', 'Menemen (comida)', 'Latn', 'exonym', false, NULL),
    ('mole-poblano', 'de', 'Mole (Sauce)', 'Latn', 'endonym', true, NULL),
    ('mole-poblano', 'fr', 'Mole (sauce)', 'Latn', 'endonym', true, NULL),
    ('mole-poblano', 'id', 'Mole (saus)', 'Latn', 'endonym', true, NULL),
    ('mole-poblano', 'pt', 'mole (molho)', 'Latn', 'exonym', false, NULL),
    ('nasi-goreng', 'id', 'Nasi goreng (Nusantara)', 'Latn', 'endonym', true, NULL),
    ('nasi-goreng', 'ar', 'نازي جورينج (مأكولات)', 'Arab', 'exonym', false, NULL),
    ('peking-duck', 'de', 'Pekingente (Gericht)', 'Latn', 'endonym', true, NULL),
    ('pizza-margherita', 'ja', 'マルゲリータ (ピッツァ)', 'Jpan', 'endonym', true, NULL),
    ('pizza-margherita', 'ar', 'بيتزا_مارغيريتا', 'Arab', 'exonym', false, NULL),
    ('poutine', 'ar', 'بوتين (أكلة)', 'Arab', 'endonym', true, NULL),
    ('poutine', 'fr', 'Poutine (plat)', 'Latn', 'endonym', true, NULL),
    ('rawon', 'fr', 'Rawon (plat)', 'Latn', 'endonym', true, NULL),
    ('sambal', 'fr', 'Sambal (cuisine)', 'Latn', 'endonym', true, NULL),
    ('soto-ayam', 'id', 'Coto / Sroto', NULL, 'endonym', false, 'Makassar / Banyumas (regional relatives)'),
    ('vada', 'de', 'Vada (Gericht)', 'Latn', 'endonym', true, NULL);
  CREATE TEMP TABLE gus273_primary (slug text, language text, name text) ON COMMIT DROP;
  INSERT INTO gus273_primary VALUES
    ('doro-wat', 'de', 'Wot'),
    ('doro-wat', 'es', 'Wat'),
    ('doro-wat', 'ja', 'ワット'),
    ('manti', 'id', 'manti'),
    ('menemen', 'fr', 'Menemen'),
    ('mole-poblano', 'de', 'Mole'),
    ('mole-poblano', 'fr', 'Mole'),
    ('mole-poblano', 'id', 'Mole'),
    ('nasi-goreng', 'id', 'nasi goreng'),
    ('peking-duck', 'de', 'Pekingente'),
    ('pizza-margherita', 'ja', 'マルゲリータ'),
    ('poutine', 'ar', 'بوتين'),
    ('poutine', 'fr', 'poutine'),
    ('rawon', 'fr', 'rawon'),
    ('sambal', 'fr', 'sambal'),
    ('vada', 'de', 'Vada');
  CREATE TEMP TABLE gus273_years (slug text, earliest integer, latest integer) ON COMMIT DROP;
  INSERT INTO gus273_years VALUES
    ('banh-mi', '1890', '1910'),
    ('chicken-tikka-masala', '1960', '1970'),
    ('pad-thai', '1930', '1940'),
    ('pho-vietnamese', '1900', '1920'),
    ('tarte-tatin', '1880', '1900');

  -- Which dish has a main name in which language before the change: none may lose it.
  CREATE TEMP TABLE gus273_before ON COMMIT DROP AS
  SELECT DISTINCT dish_id, language FROM public.dish_names WHERE is_primary;

  -- 1. The main name first, so that no language is without one in between.
  UPDATE public.dish_names x SET is_primary = true
    FROM gus273_primary p JOIN public.dishes d ON d.slug = p.slug
   WHERE x.dish_id = d.id AND x.language = p.language AND x.name = p.name AND NOT x.is_primary;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 2. The names that go.
  DELETE FROM public.dish_names x USING gus273_remove r, public.dishes d
   WHERE d.slug = r.slug AND x.dish_id = d.id AND x.language = r.language AND x.name = r.name;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 3. The names that are corrected.
  UPDATE public.dish_names x SET name = r.new
    FROM gus273_rename r JOIN public.dishes d ON d.slug = r.slug
   WHERE x.dish_id = d.id AND x.language = r.language AND x.name = r.old;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 4. The years, only while they are the guessed ones.
  UPDATE public.dishes d SET origin_date_earliest = NULL, origin_date_latest = NULL
    FROM gus273_years y
   WHERE d.slug = y.slug AND d.origin_date_earliest = y.earliest AND d.origin_date_latest = y.latest;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  IF v_changed > 0 THEN
    UPDATE public.dishes SET updated_at = now()
     WHERE slug IN (SELECT slug FROM gus273_rename UNION SELECT slug FROM gus273_remove UNION SELECT slug FROM gus273_primary UNION SELECT slug FROM gus273_years);
  END IF;
  RAISE NOTICE 'gus-273: % change(s) landed this run', v_changed;

  -- THE PROOFS. Each one raises, so a failure rolls everything back.
  IF EXISTS (SELECT 1 FROM public.dish_names x JOIN public.dishes d ON d.id = x.dish_id
               JOIN (SELECT slug, language, old AS name FROM gus273_rename UNION ALL SELECT slug, language, name FROM gus273_remove) b
                 ON b.slug = d.slug AND b.language = x.language AND b.name = x.name) THEN
    RAISE EXCEPTION 'P1: a page title is still there as a name';
  END IF;
  v_passed := v_passed + 1;

  IF EXISTS (SELECT 1 FROM gus273_before b
              WHERE EXISTS (SELECT 1 FROM public.dish_names x WHERE x.dish_id = b.dish_id AND x.language = b.language)
                AND NOT EXISTS (SELECT 1 FROM public.dish_names x WHERE x.dish_id = b.dish_id AND x.language = b.language AND x.is_primary)) THEN
    RAISE EXCEPTION 'P2: a language lost its main name';
  END IF;
  v_passed := v_passed + 1;

  IF EXISTS (SELECT 1 FROM public.dishes d JOIN gus273_years y ON y.slug = d.slug
              WHERE d.origin_date_earliest = y.earliest AND d.origin_date_latest = y.latest) THEN
    RAISE EXCEPTION 'P3: a guessed year is still there';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS273_NAMES_FROM_PAGE_TITLES_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
