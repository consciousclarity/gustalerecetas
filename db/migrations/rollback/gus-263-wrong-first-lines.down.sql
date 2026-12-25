-- Rollback for gus-263-wrong-first-lines.sql: puts every first line back.
-- Same guard: all seven dishes by live id and slug, or nothing happens.
-- Restores the old sentence texts and positions, the old date fields and
-- the frying technique link, deletes the three inserted rows, re-derives
-- the description columns, and touches updated_at on the seven dishes
-- only when it changed something.

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  c_butter  CONSTANT uuid := '311bc0e9-83bf-4cec-bda8-dfa3d0bfa78b';
  c_pizza   CONSTANT uuid := '58854b46-fa55-441e-b53b-c24bd4f70118';
  c_vinda   CONSTANT uuid := '485cd99a-9019-5a63-8e33-73f0b68cbec6';
  c_poutine CONSTANT uuid := '32fcfbcd-4292-42da-bb93-96197e733017';
  c_tikka   CONSTANT uuid := 'e6b44561-1a88-460f-98dc-020ad7613143';
  c_rawon   CONSTANT uuid := '1aa932d7-2e48-5266-b7ec-4bcd53751d17';
  c_peking  CONSTANT uuid := '1d2b36f4-0e39-4e93-920e-c0a5da7002f2';
  c_b_s4    CONSTANT uuid := '6b70c10e-4707-4e8c-a684-47baaa620a68';
  c_b_src   CONSTANT uuid := '22a9479f-bd77-44f6-9a28-08517d9d2737';
  c_b_new5  CONSTANT uuid := 'a0f444b2-5625-4a62-b235-1bd1b0b934d3';
  c_b_new6  CONSTANT uuid := 'da38e34e-425b-4d54-bb05-db6bd0a4ece7';
  c_p_s2    CONSTANT uuid := '04eeafe9-bc92-4ec2-9f47-3288dd43118b';
  c_v_s2    CONSTANT uuid := 'bf9e6e21-2f5f-4254-b3a2-aa9645d55e70';
  c_po_s2   CONSTANT uuid := '45d1b0bf-9c37-4074-a453-4e348534bd1c';
  c_t_s2    CONSTANT uuid := 'd6b0931b-ec89-4e37-a017-07fa7560ddea';
  c_r_new   CONSTANT uuid := '2e326685-e946-431c-9fe2-1145f5b685ba';
  c_pk_tech CONSTANT uuid := 'e92cf21c-1708-4f05-a7bf-a7a1d29c7bec';
  c_frying  CONSTANT uuid := '688adc1d-5aea-41bf-b71c-ea1e4bab9669';
  c_roasting CONSTANT uuid := 'c300caf6-454a-4cbb-836a-9df70c3bcd7f';
  v_present integer;
  v_n       integer;
  v_changed integer := 0;
BEGIN
  SELECT count(*) INTO v_present
    FROM (VALUES
      (c_butter, 'butter-chicken'), (c_pizza, 'pizza-margherita'), (c_vinda, 'vindaloo'),
      (c_poutine, 'poutine'), (c_tikka, 'chicken-tikka-masala'), (c_rawon, 'rawon'),
      (c_peking, 'peking-duck')) AS t(id, slug)
    JOIN public.dishes d ON d.id = t.id AND d.slug = t.slug;
  IF v_present <> 7 THEN
    RAISE NOTICE 'gus-263 down: % of the 7 live dishes are in this database -- skipped cleanly', v_present;
    RETURN;
  END IF;

  -- butter-chicken: only when the applied shape is in place.
  IF EXISTS (SELECT 1 FROM public.description_sentences WHERE id = c_b_new5) THEN
    DELETE FROM public.description_sentences WHERE id IN (c_b_new5, c_b_new6);
    UPDATE public.description_sentences SET position = position + 1000
     WHERE dish_id = c_butter AND field = 'long' AND locale = 'en' AND position BETWEEN 7 AND 12;
    UPDATE public.description_sentences SET position = position - 1002
     WHERE dish_id = c_butter AND field = 'long' AND locale = 'en' AND position BETWEEN 1007 AND 1012;
    UPDATE public.description_sentences SET text = $gus263$The dish was invented in the 1950s at the Moti Mahal restaurant in Delhi, run by Kundan Lal Gujral and his family, who reportedly created it as a way to use up leftover tandoori chicken by simmering it in a rich tomato-cream sauce. $gus263$ WHERE id = c_b_s4;
    INSERT INTO public.description_sentences (id, dish_id, field, locale, position, text)
    VALUES (c_b_src, c_butter, 'long', 'en', 11, $gus263$[Source: Wikipedia — Butter chicken, accessed 2026-10-17, https://en.wikipedia.org/wiki/Butter_chicken]$gus263$);
    v_changed := v_changed + 1;
  END IF;

  UPDATE public.description_sentences SET text = $gus263$Named for Queen Margherita of Savoy in 1889.$gus263$ WHERE id = c_p_s2 AND text = $gus263$The story goes that it was named for Queen Margherita of Savoy in 1889.$gus263$;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_changed := v_changed + v_n;
  UPDATE public.description_sentences SET text = $gus263$Portuguese settlers in the 15th century brought carne de vinha d'alhos — meat marinated in wine vinegar and garlic — to India's west coast, where local cooks adapted the recipe using palm vinegar and Kashmiri chilies. $gus263$ WHERE id = c_v_s2 AND text = $gus263$Portuguese settlers in the 16th century brought carne de vinha d'alhos — meat marinated in wine vinegar and garlic — to India's west coast, where local cooks adapted the recipe using palm vinegar and Kashmiri chilies. $gus263$;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_changed := v_changed + v_n;
  UPDATE public.description_sentences SET text = $gus263$Originated in rural Quebec in the 1950s.$gus263$ WHERE id = c_po_s2 AND text = $gus263$It took shape in Centre-du-Québec between the late 1950s and the early 1970s.$gus263$;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_changed := v_changed + v_n;
  UPDATE public.description_sentences SET text = $gus263$Often considered a British national dish due to its invention in Glasgow.$gus263$ WHERE id = c_t_s2 AND text = $gus263$Often called a British national dish. One of several stories sets its invention in Glasgow.$gus263$;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_changed := v_changed + v_n;

  DELETE FROM public.description_sentences WHERE id = c_r_new;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_changed := v_changed + v_n;
  UPDATE public.description_sentences SET text = $gus263$An East Javanese beef soup with a deep black color from keluak nuts, seasoned with garlic, shallots, ginger, turmeric, and aromatic leaves.$gus263$
   WHERE id = '24fa78d3-5051-41b8-841b-b7397b336daf' AND text = $gus263$An East Javanese beef soup with a deep black color from keluak nuts, seasoned with garlic, shallots, ginger, turmeric, and aromatic leaves. $gus263$;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_changed := v_changed + v_n;

  UPDATE public.dishes SET origin_date_earliest = 1889, origin_date_latest = 1889
   WHERE id = c_pizza AND (origin_date_earliest IS DISTINCT FROM 1889 OR origin_date_latest IS DISTINCT FROM 1889);
  GET DIAGNOSTICS v_n = ROW_COUNT; v_changed := v_changed + v_n;
  UPDATE public.dishes SET origin_date_earliest = 1950, origin_date_latest = 1960
   WHERE id = c_poutine AND (origin_date_earliest IS DISTINCT FROM 1950 OR origin_date_latest IS DISTINCT FROM 1960);
  GET DIAGNOSTICS v_n = ROW_COUNT; v_changed := v_changed + v_n;

  UPDATE public.dish_dish_techniques SET value_id = c_frying
   WHERE id = c_pk_tech AND value_id = c_roasting;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_changed := v_changed + v_n;

  UPDATE public.dishes d SET short_description = sub.rendered
    FROM (SELECT dish_id, string_agg(text, '' ORDER BY position) AS rendered
            FROM public.description_sentences WHERE field = 'short' AND locale = 'en'
             AND dish_id IN (c_pizza, c_poutine, c_tikka, c_rawon) GROUP BY dish_id) sub
   WHERE d.id = sub.dish_id AND d.short_description IS DISTINCT FROM sub.rendered;
  UPDATE public.dishes d SET long_description = sub.rendered
    FROM (SELECT dish_id, string_agg(text, '' ORDER BY position) AS rendered
            FROM public.description_sentences WHERE field = 'long' AND locale = 'en'
             AND dish_id IN (c_butter, c_vinda) GROUP BY dish_id) sub
   WHERE d.id = sub.dish_id AND d.long_description IS DISTINCT FROM sub.rendered;

  IF v_changed > 0 THEN
    UPDATE public.dishes SET updated_at = now()
     WHERE id IN (c_butter, c_pizza, c_vinda, c_poutine, c_tikka, c_rawon, c_peking);
  END IF;

  RAISE NOTICE 'gus-263 down: % change(s) reverted', v_changed;
END $$;

COMMIT;
