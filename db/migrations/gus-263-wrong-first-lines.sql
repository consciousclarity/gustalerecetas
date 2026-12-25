-- gus-263: the wrong first lines, from the work order of 2026-12-25 (job 2).
--
-- THE DEFECT
-- ----------
-- Seven first lines on live state things the house no longer stands
-- behind: butter chicken's About asserts as fact an invention story that
-- two families dispute in the Delhi High Court, and ends in a bracketed
-- source line that is research furniture on a reader page; pizza
-- margherita states the 1889 naming as fact; vindaloo puts the Portuguese
-- arrival in the wrong century; poutine and chicken tikka masala state
-- their origin stories as settled; rawon says nothing about raw keluak
-- being poisonous; and peking duck's technique reads Frying.
--
-- WHAT CHANGES
-- ------------
-- description_sentences (the source of truth) and the derived
-- short_description / long_description columns of the same dishes;
-- origin_date_earliest/latest on pizza-margherita (to NULL) and poutine
-- (1957/1972); one dish_dish_techniques link for peking-duck
-- (frying -> roasting); dishes.updated_at on the seven dishes so the
-- rebuild notices. Butter chicken's long text: the disputed sentence is
-- replaced by the three-sentence wording from the work order and the
-- trailing "[Source: Wikipedia ...]" sentence is removed. Rawon gains
-- one sentence (the keluak warning); its source -- the National Library
-- Board Singapore Infopedia article "Buah keluak" -- was opened before
-- the sentence was written, and carries the poison and the
-- boil-and-ferment preparation.
--
-- NOT DONE, on purpose: the work order's "Roman pizza margherita"
-- regional row does not exist on live (checked 2026-12-25), so there is
-- nothing to rename; reported to the owner. The dish-level citation on
-- rawon still quotes the pre-edit short description in its claim_text --
-- left untouched, named in the PR.
--
-- THE GUARD
-- ---------
-- The seven dishes are matched by their LIVE ids and slugs; every
-- sentence edit is guarded on the row's id AND its exact old text. On a
-- database that does not carry all seven dishes the migration writes
-- nothing and says so. Every edit is written so a second run finds the
-- new state already in place and changes nothing.
--
-- Rollback: db/migrations/rollback/gus-263-wrong-first-lines.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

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

  -- The sentence rows this migration rewrites, by their live row ids.
  c_b_s4    CONSTANT uuid := '6b70c10e-4707-4e8c-a684-47baaa620a68';
  c_b_src   CONSTANT uuid := '22a9479f-bd77-44f6-9a28-08517d9d2737';
  c_b_new5  CONSTANT uuid := 'a0f444b2-5625-4a62-b235-1bd1b0b934d3';
  c_b_new6  CONSTANT uuid := 'da38e34e-425b-4d54-bb05-db6bd0a4ece7';
  c_p_s2    CONSTANT uuid := '04eeafe9-bc92-4ec2-9f47-3288dd43118b';
  c_v_s2    CONSTANT uuid := 'bf9e6e21-2f5f-4254-b3a2-aa9645d55e70';
  c_po_s2   CONSTANT uuid := '45d1b0bf-9c37-4074-a453-4e348534bd1c';
  c_t_s2    CONSTANT uuid := 'd6b0931b-ec89-4e37-a017-07fa7560ddea';
  c_r_new   CONSTANT uuid := '2e326685-e946-431c-9fe2-1145f5b685ba';
  c_r_s1    CONSTANT uuid := '24fa78d3-5051-41b8-841b-b7397b336daf';
  c_pk_tech CONSTANT uuid := 'e92cf21c-1708-4f05-a7bf-a7a1d29c7bec';
  c_frying  CONSTANT uuid := '688adc1d-5aea-41bf-b71c-ea1e4bab9669';
  c_roasting CONSTANT uuid := 'c300caf6-454a-4cbb-836a-9df70c3bcd7f';

  v_present integer;
  v_n       integer;
  v_changed integer := 0;
  v_net     integer := 0;  -- this run's net sentence-row writes
  v_passed  integer := 0;
  v_others  integer;
BEGIN
  -- THE GUARD: all seven dishes, by id AND slug, or nothing happens.
  SELECT count(*) INTO v_present
    FROM (VALUES
      (c_butter,  'butter-chicken'),
      (c_pizza,   'pizza-margherita'),
      (c_vinda,   'vindaloo'),
      (c_poutine, 'poutine'),
      (c_tikka,   'chicken-tikka-masala'),
      (c_rawon,   'rawon'),
      (c_peking,  'peking-duck')) AS t(id, slug)
    JOIN public.dishes d ON d.id = t.id AND d.slug = t.slug;

  IF v_present <> 7 THEN
    RAISE NOTICE 'gus-263: % of the 7 live dishes are in this database -- skipped cleanly', v_present;
    RETURN;
  END IF;

  -- THE BEFORE PICTURE, for the "nothing else moved" proof.
  CREATE TEMP TABLE gus263_before_sentences ON COMMIT DROP AS
    SELECT id, dish_id, field, locale, position, text FROM public.description_sentences;
  CREATE TEMP TABLE gus263_before_dishes ON COMMIT DROP AS
    SELECT id, short_description, long_description, origin_date_earliest, origin_date_latest, updated_at
      FROM public.dishes;

  -- 1. BUTTER CHICKEN long text. Keyed on the source-line sentence: while
  --    it is still there, the old shape is too. Its own text must be the
  --    one the work order names, or something changed upstream -- stop.
  IF EXISTS (SELECT 1 FROM public.description_sentences WHERE id = c_b_src) THEN
    IF NOT EXISTS (SELECT 1 FROM public.description_sentences
                    WHERE id = c_b_src AND text = $gus263$[Source: Wikipedia — Butter chicken, accessed 2026-10-17, https://en.wikipedia.org/wiki/Butter_chicken]$gus263$) THEN
      RAISE EXCEPTION 'gus-263: butter-chicken: the source-line sentence holds a text I do not know';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.description_sentences
                    WHERE id = c_b_s4 AND text = $gus263$The dish was invented in the 1950s at the Moti Mahal restaurant in Delhi, run by Kundan Lal Gujral and his family, who reportedly created it as a way to use up leftover tandoori chicken by simmering it in a rich tomato-cream sauce. $gus263$) THEN
      RAISE EXCEPTION 'gus-263: butter-chicken: sentence 4 holds a text I do not know';
    END IF;
    DELETE FROM public.description_sentences WHERE id = c_b_src;
    -- Move positions 5..10 out of the way, then to 7..12.
    UPDATE public.description_sentences SET position = position + 1000
     WHERE dish_id = c_butter AND field = 'long' AND locale = 'en' AND position BETWEEN 5 AND 10;
    UPDATE public.description_sentences SET position = position - 998
     WHERE dish_id = c_butter AND field = 'long' AND locale = 'en' AND position BETWEEN 1005 AND 1010;
    UPDATE public.description_sentences SET text = $gus263$The dish comes from the Moti Mahal restaurants. $gus263$ WHERE id = c_b_s4;
    INSERT INTO public.description_sentences (id, dish_id, field, locale, position, text) VALUES
      (c_b_new5, c_butter, 'long', 'en', 5, $gus263$The families of two former partners, Gujral and Jaggi, each say that theirs created it, and since 2024 the question has been before the Delhi High Court. $gus263$),
      (c_b_new6, c_butter, 'long', 'en', 6, $gus263$In both stories, roasted tandoori chicken goes into a sauce of tomato and butter. $gus263$);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + 1;
    v_net := v_net + 1;  -- the source line out, two new sentences in
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.description_sentences WHERE id = c_b_s4 AND text = $gus263$The dish comes from the Moti Mahal restaurants. $gus263$)
     OR NOT EXISTS (SELECT 1 FROM public.description_sentences WHERE id = c_b_new5 AND position = 5 AND text = $gus263$The families of two former partners, Gujral and Jaggi, each say that theirs created it, and since 2024 the question has been before the Delhi High Court. $gus263$)
     OR NOT EXISTS (SELECT 1 FROM public.description_sentences WHERE id = c_b_new6 AND position = 6 AND text = $gus263$In both stories, roasted tandoori chicken goes into a sauce of tomato and butter. $gus263$)
     OR EXISTS (SELECT 1 FROM public.description_sentences WHERE id = c_b_src) THEN
    RAISE EXCEPTION 'gus-263: butter-chicken: the new long-text shape is not in place';
  END IF;

  -- 2. PIZZA MARGHERITA short sentence 2.
  UPDATE public.description_sentences SET text = $gus263$The story goes that it was named for Queen Margherita of Savoy in 1889.$gus263$
   WHERE id = c_p_s2 AND text = $gus263$Named for Queen Margherita of Savoy in 1889.$gus263$;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  IF NOT EXISTS (SELECT 1 FROM public.description_sentences WHERE id = c_p_s2 AND text = $gus263$The story goes that it was named for Queen Margherita of Savoy in 1889.$gus263$) THEN
    RAISE EXCEPTION 'gus-263: pizza-margherita: sentence 2 holds a text I do not know';
  END IF;

  -- 3. VINDALOO long sentence 2: the 15th century is the 16th.
  UPDATE public.description_sentences SET text = $gus263$Portuguese settlers in the 16th century brought carne de vinha d'alhos — meat marinated in wine vinegar and garlic — to India's west coast, where local cooks adapted the recipe using palm vinegar and Kashmiri chilies. $gus263$
   WHERE id = c_v_s2 AND text = $gus263$Portuguese settlers in the 15th century brought carne de vinha d'alhos — meat marinated in wine vinegar and garlic — to India's west coast, where local cooks adapted the recipe using palm vinegar and Kashmiri chilies. $gus263$;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  IF NOT EXISTS (SELECT 1 FROM public.description_sentences WHERE id = c_v_s2 AND text = $gus263$Portuguese settlers in the 16th century brought carne de vinha d'alhos — meat marinated in wine vinegar and garlic — to India's west coast, where local cooks adapted the recipe using palm vinegar and Kashmiri chilies. $gus263$) THEN
    RAISE EXCEPTION 'gus-263: vindaloo: sentence 2 holds a text I do not know';
  END IF;

  -- 4. POUTINE short sentence 2.
  UPDATE public.description_sentences SET text = $gus263$It took shape in Centre-du-Québec between the late 1950s and the early 1970s.$gus263$
   WHERE id = c_po_s2 AND text = $gus263$Originated in rural Quebec in the 1950s.$gus263$;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  IF NOT EXISTS (SELECT 1 FROM public.description_sentences WHERE id = c_po_s2 AND text = $gus263$It took shape in Centre-du-Québec between the late 1950s and the early 1970s.$gus263$) THEN
    RAISE EXCEPTION 'gus-263: poutine: sentence 2 holds a text I do not know';
  END IF;

  -- 5. CHICKEN TIKKA MASALA short sentence 2.
  UPDATE public.description_sentences SET text = $gus263$Often called a British national dish. One of several stories sets its invention in Glasgow.$gus263$
   WHERE id = c_t_s2 AND text = $gus263$Often considered a British national dish due to its invention in Glasgow.$gus263$;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  IF NOT EXISTS (SELECT 1 FROM public.description_sentences WHERE id = c_t_s2 AND text = $gus263$Often called a British national dish. One of several stories sets its invention in Glasgow.$gus263$) THEN
    RAISE EXCEPTION 'gus-263: chicken-tikka-masala: sentence 2 holds a text I do not know';
  END IF;

  -- 6. RAWON: the keluak warning as a new final short sentence. Sentence 1
  --    was the last one and so carries no trailing space; it is no longer
  --    last, so it gains the separator the house convention expects.
  INSERT INTO public.description_sentences (id, dish_id, field, locale, position, text)
  SELECT c_r_new, c_rawon, 'short', 'en', 2, $gus263$Raw keluak is poisonous: cooks use nuts that have been boiled and fermented.$gus263$
   WHERE NOT EXISTS (SELECT 1 FROM public.description_sentences WHERE id = c_r_new);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  v_net := v_net + v_n;
  UPDATE public.description_sentences SET text = $gus263$An East Javanese beef soup with a deep black color from keluak nuts, seasoned with garlic, shallots, ginger, turmeric, and aromatic leaves. $gus263$
   WHERE id = c_r_s1 AND text = $gus263$An East Javanese beef soup with a deep black color from keluak nuts, seasoned with garlic, shallots, ginger, turmeric, and aromatic leaves.$gus263$;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  IF NOT EXISTS (SELECT 1 FROM public.description_sentences WHERE id = c_r_s1 AND text = $gus263$An East Javanese beef soup with a deep black color from keluak nuts, seasoned with garlic, shallots, ginger, turmeric, and aromatic leaves. $gus263$) THEN
    RAISE EXCEPTION 'gus-263: rawon: sentence 1 holds a text I do not know';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.description_sentences
                  WHERE id = c_r_new AND dish_id = c_rawon AND field = 'short' AND locale = 'en'
                    AND position = 2 AND text = $gus263$Raw keluak is poisonous: cooks use nuts that have been boiled and fermented.$gus263$) THEN
    RAISE EXCEPTION 'gus-263: rawon: the keluak sentence is not in place';
  END IF;

  -- 7. THE DATE FIELDS.
  UPDATE public.dishes SET origin_date_earliest = NULL, origin_date_latest = NULL
   WHERE id = c_pizza AND (origin_date_earliest IS NOT NULL OR origin_date_latest IS NOT NULL);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes SET origin_date_earliest = 1957, origin_date_latest = 1972
   WHERE id = c_poutine AND (origin_date_earliest IS DISTINCT FROM 1957 OR origin_date_latest IS DISTINCT FROM 1972);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 8. PEKING DUCK: the technique is roasting.
  UPDATE public.dish_dish_techniques SET value_id = c_roasting
   WHERE id = c_pk_tech AND value_id = c_frying;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  IF NOT EXISTS (SELECT 1 FROM public.dish_dish_techniques WHERE id = c_pk_tech AND value_id = c_roasting) THEN
    RAISE EXCEPTION 'gus-263: peking-duck: the technique link is not roasting';
  END IF;

  -- 9. THE DERIVED COLUMNS: the sentences are the source of truth, the
  --    columns their concatenation. Recomputed unconditionally, so a second
  --    run writes nothing new.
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

  -- 10. The rebuild notice: updated_at on the seven dishes, only when this
  --     run actually changed something.
  IF v_changed > 0 THEN
    UPDATE public.dishes SET updated_at = now()
     WHERE id IN (c_butter, c_pizza, c_vinda, c_poutine, c_tikka, c_rawon, c_peking);
  END IF;

  RAISE NOTICE 'gus-263: % change(s) landed this run', v_changed;

  -- P1. The old texts are gone, scoped to the rows they were on.
  IF EXISTS (SELECT 1 FROM public.description_sentences WHERE id = c_b_src)
     OR EXISTS (SELECT 1 FROM public.description_sentences WHERE id = c_b_s4 AND text <> $gus263$The dish comes from the Moti Mahal restaurants. $gus263$)
     OR EXISTS (SELECT 1 FROM public.description_sentences WHERE id = c_v_s2 AND position('15th century' in text) > 0)
     OR EXISTS (SELECT 1 FROM public.description_sentences WHERE id IN (c_p_s2, c_po_s2, c_t_s2)
                  AND text IN ($gus263$Named for Queen Margherita of Savoy in 1889.$gus263$, $gus263$Originated in rural Quebec in the 1950s.$gus263$, $gus263$Often considered a British national dish due to its invention in Glasgow.$gus263$)) THEN
    RAISE EXCEPTION 'P1: an old first line is still there';
  END IF;
  v_passed := v_passed + 1;

  -- P2. The new texts are in place.
  IF NOT EXISTS (SELECT 1 FROM public.description_sentences WHERE id = c_b_new5 AND text = $gus263$The families of two former partners, Gujral and Jaggi, each say that theirs created it, and since 2024 the question has been before the Delhi High Court. $gus263$)
     OR NOT EXISTS (SELECT 1 FROM public.description_sentences WHERE id = c_b_new6 AND text = $gus263$In both stories, roasted tandoori chicken goes into a sauce of tomato and butter. $gus263$)
     OR NOT EXISTS (SELECT 1 FROM public.description_sentences WHERE id = c_p_s2 AND text = $gus263$The story goes that it was named for Queen Margherita of Savoy in 1889.$gus263$)
     OR NOT EXISTS (SELECT 1 FROM public.description_sentences WHERE id = c_v_s2 AND text = $gus263$Portuguese settlers in the 16th century brought carne de vinha d'alhos — meat marinated in wine vinegar and garlic — to India's west coast, where local cooks adapted the recipe using palm vinegar and Kashmiri chilies. $gus263$)
     OR NOT EXISTS (SELECT 1 FROM public.description_sentences WHERE id = c_po_s2 AND text = $gus263$It took shape in Centre-du-Québec between the late 1950s and the early 1970s.$gus263$)
     OR NOT EXISTS (SELECT 1 FROM public.description_sentences WHERE id = c_t_s2 AND text = $gus263$Often called a British national dish. One of several stories sets its invention in Glasgow.$gus263$)
     OR NOT EXISTS (SELECT 1 FROM public.description_sentences WHERE id = c_r_new AND text = $gus263$Raw keluak is poisonous: cooks use nuts that have been boiled and fermented.$gus263$) THEN
    RAISE EXCEPTION 'P2: a new first line is missing';
  END IF;
  v_passed := v_passed + 1;

  -- P3. The derived columns equal their sentences on every touched dish.
  IF EXISTS (
       SELECT 1 FROM public.dishes d
        WHERE d.id IN (c_butter, c_pizza, c_vinda, c_poutine, c_tikka, c_rawon)
          AND (d.short_description IS DISTINCT FROM
                 (SELECT string_agg(text, '' ORDER BY position) FROM public.description_sentences
                   WHERE dish_id = d.id AND field = 'short' AND locale = 'en')
            OR d.long_description IS DISTINCT FROM
                 (SELECT string_agg(text, '' ORDER BY position) FROM public.description_sentences
                   WHERE dish_id = d.id AND field = 'long' AND locale = 'en'))) THEN
    RAISE EXCEPTION 'P3: a derived description column disagrees with its sentences';
  END IF;
  v_passed := v_passed + 1;

  -- P4. The date fields.
  IF EXISTS (SELECT 1 FROM public.dishes WHERE id = c_pizza
               AND (origin_date_earliest IS NOT NULL OR origin_date_latest IS NOT NULL))
     OR NOT EXISTS (SELECT 1 FROM public.dishes WHERE id = c_poutine
                      AND origin_date_earliest = 1957 AND origin_date_latest = 1972) THEN
    RAISE EXCEPTION 'P4: the date fields are wrong';
  END IF;
  v_passed := v_passed + 1;

  -- P5. NO OTHER sentence row changed.
  SELECT count(*) INTO v_others
    FROM public.description_sentences n
    FULL JOIN gus263_before_sentences b ON b.id = n.id
   WHERE (n.id IS DISTINCT FROM b.id OR n.dish_id IS DISTINCT FROM b.dish_id
          OR n.field IS DISTINCT FROM b.field OR n.locale IS DISTINCT FROM b.locale
          OR n.position IS DISTINCT FROM b.position OR n.text IS DISTINCT FROM b.text)
     AND n.id IS DISTINCT FROM c_b_s4 AND b.id IS DISTINCT FROM c_b_s4
     AND n.id IS DISTINCT FROM c_b_src AND b.id IS DISTINCT FROM c_b_src
     AND n.id IS DISTINCT FROM c_b_new5 AND b.id IS DISTINCT FROM c_b_new5
     AND n.id IS DISTINCT FROM c_b_new6 AND b.id IS DISTINCT FROM c_b_new6
     AND n.id IS DISTINCT FROM c_p_s2 AND b.id IS DISTINCT FROM c_p_s2
     AND n.id IS DISTINCT FROM c_v_s2 AND b.id IS DISTINCT FROM c_v_s2
     AND n.id IS DISTINCT FROM c_po_s2 AND b.id IS DISTINCT FROM c_po_s2
     AND n.id IS DISTINCT FROM c_t_s2 AND b.id IS DISTINCT FROM c_t_s2
     AND n.id IS DISTINCT FROM c_r_new AND b.id IS DISTINCT FROM c_r_new
     AND n.id IS DISTINCT FROM c_r_s1 AND b.id IS DISTINCT FROM c_r_s1
     AND n.id IS DISTINCT FROM '81b72dec-c1ce-40bd-b54a-8d7ec093ff89'::uuid AND b.id IS DISTINCT FROM '81b72dec-c1ce-40bd-b54a-8d7ec093ff89'::uuid
     AND n.id IS DISTINCT FROM 'c727597c-85a2-4e06-87dd-85bf28e975cd'::uuid AND b.id IS DISTINCT FROM 'c727597c-85a2-4e06-87dd-85bf28e975cd'::uuid
     AND n.id IS DISTINCT FROM '7e177551-e1ec-47ac-abc1-6bf26fc4d5dc'::uuid AND b.id IS DISTINCT FROM '7e177551-e1ec-47ac-abc1-6bf26fc4d5dc'::uuid
     AND n.id IS DISTINCT FROM 'cf269a62-f873-4b00-b252-c0be2bb20365'::uuid AND b.id IS DISTINCT FROM 'cf269a62-f873-4b00-b252-c0be2bb20365'::uuid
     AND n.id IS DISTINCT FROM 'fecb87d4-bbdf-4d08-a596-89a762b6b8d1'::uuid AND b.id IS DISTINCT FROM 'fecb87d4-bbdf-4d08-a596-89a762b6b8d1'::uuid
     AND n.id IS DISTINCT FROM 'd10c2aaf-64e9-43f2-a4fd-fb7e36f19147'::uuid AND b.id IS DISTINCT FROM 'd10c2aaf-64e9-43f2-a4fd-fb7e36f19147'::uuid;
  IF v_others <> 0 THEN
    RAISE EXCEPTION 'P5: % other sentence row(s) changed', v_others;
  END IF;
  -- the six renumbered butter rows: same text, position moved by +2
  IF EXISTS (
       SELECT 1 FROM public.description_sentences n
        JOIN gus263_before_sentences b ON b.id = n.id
       WHERE n.id IN ('81b72dec-c1ce-40bd-b54a-8d7ec093ff89','c727597c-85a2-4e06-87dd-85bf28e975cd',
                      '7e177551-e1ec-47ac-abc1-6bf26fc4d5dc','cf269a62-f873-4b00-b252-c0be2bb20365',
                      'fecb87d4-bbdf-4d08-a596-89a762b6b8d1','d10c2aaf-64e9-43f2-a4fd-fb7e36f19147')
         AND (n.text IS DISTINCT FROM b.text OR n.dish_id IS DISTINCT FROM b.dish_id
              OR n.field IS DISTINCT FROM b.field OR n.locale IS DISTINCT FROM b.locale
              -- first run: the before picture holds the old positions, so the
              -- row sits at old + 2; a second run: nothing moved.
              OR (n.position IS DISTINCT FROM b.position
                  AND n.position IS DISTINCT FROM b.position + 2))) THEN
    RAISE EXCEPTION 'P5: a renumbered butter-chicken row changed more than its position';
  END IF;
  -- rawon sentence 1: the only allowed change is the appended separator space
  IF EXISTS (SELECT 1 FROM public.description_sentences n
              JOIN gus263_before_sentences b ON b.id = n.id
              WHERE n.id = c_r_s1
                -- first run: gains the separator space; second run: unchanged
                AND ((n.text IS DISTINCT FROM b.text AND n.text IS DISTINCT FROM b.text || ' ')
                     OR n.position IS DISTINCT FROM b.position)) THEN
    RAISE EXCEPTION 'P5: rawon sentence 1 changed more than its trailing space';
  END IF;
  v_passed := v_passed + 1;

  -- P6. No OTHER dish row changed: every dish outside the seven keeps its
  --     before picture, and the seven differ only in the columns this
  --     migration writes.
  SELECT count(*) INTO v_others
    FROM public.dishes d
    JOIN gus263_before_dishes b ON b.id = d.id
   WHERE (d.short_description IS DISTINCT FROM b.short_description
          OR d.long_description IS DISTINCT FROM b.long_description
          OR d.origin_date_earliest IS DISTINCT FROM b.origin_date_earliest
          OR d.origin_date_latest IS DISTINCT FROM b.origin_date_latest
          OR d.updated_at IS DISTINCT FROM b.updated_at)
     AND d.id NOT IN (c_butter, c_pizza, c_vinda, c_poutine, c_tikka, c_rawon, c_peking);
  IF v_others <> 0 THEN
    RAISE EXCEPTION 'P6: % other dish(es) changed', v_others;
  END IF;
  IF (SELECT count(*) FROM public.dishes) <> (SELECT count(*) FROM gus263_before_dishes) THEN
    RAISE EXCEPTION 'P6: the dish count moved';
  END IF;
  v_passed := v_passed + 1;

  -- P7. The sentence count moved by exactly this run's net writes
  --     (first run: +2 -- the source line out, two butter sentences and
  --     the rawon sentence in; a second run: +0).
  IF (SELECT count(*) FROM public.description_sentences)
       <> (SELECT count(*) FROM gus263_before_sentences) + v_net THEN
    RAISE EXCEPTION 'P7: the description_sentences count moved by more than this run wrote';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS263_WRONG_FIRST_LINES_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
