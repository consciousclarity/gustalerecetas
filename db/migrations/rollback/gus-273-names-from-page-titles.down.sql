-- Rollback of gus-273-names-from-page-titles.sql. The names come back with
-- their text, script, mark and region; the 28 removed rows get new ids, and
-- their import source is not restored.

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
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

  UPDATE public.dish_names x SET name = r.old
    FROM gus273_rename r JOIN public.dishes d ON d.slug = r.slug
   WHERE x.dish_id = d.id AND x.language = r.language AND x.name = r.new;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label)
  SELECT d.id, r.language, r.script, r.name, r.kind, r.is_primary, r.region_label
    FROM gus273_remove r JOIN public.dishes d ON d.slug = r.slug
   WHERE NOT EXISTS (SELECT 1 FROM public.dish_names x WHERE x.dish_id = d.id AND x.language = r.language AND x.name = r.name);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  UPDATE public.dish_names x SET is_primary = false
    FROM gus273_primary p JOIN public.dishes d ON d.slug = p.slug
   WHERE x.dish_id = d.id AND x.language = p.language AND x.name = p.name AND x.is_primary;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  UPDATE public.dishes d SET origin_date_earliest = y.earliest, origin_date_latest = y.latest
    FROM gus273_years y
   WHERE d.slug = y.slug AND d.origin_date_earliest IS NULL AND d.origin_date_latest IS NULL;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  IF v_changed > 0 THEN
    UPDATE public.dishes SET updated_at = now()
     WHERE slug IN (SELECT slug FROM gus273_rename UNION SELECT slug FROM gus273_remove UNION SELECT slug FROM gus273_primary UNION SELECT slug FROM gus273_years);
  END IF;
  RAISE NOTICE 'gus-273 down: % row(s) restored', v_changed;
END $$;

COMMIT;
