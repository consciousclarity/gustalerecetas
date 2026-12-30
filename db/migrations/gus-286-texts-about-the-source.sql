-- gus-286: four Indonesian pages stop talking about "the cited source".
--
-- THE DEFECT
-- ----------
-- babi-guling tells its readers "The cited source page is brief and does not
-- document the ceremonial details" and "A longer, dedicated treatment ... is not
-- in the cited article". bakso, pempek and nasi-padang have such a sentence too.
-- The cited source is Wikipedia. Babi guling also says that the pig is
-- butterflied; the recipes read here stuff it whole.
--
-- WHAT CHANGES
-- ------------
--   * The long text of babi guling (5 rows), and one row each of bakso, pempek
--     and nasi padang. No sentence row comes or goes.
--   * One new source and six citations with a quote. Three more sources come from
--     gus-282 (#688 goes first).
--
-- Rollback: db/migrations/rollback/gus-286-texts-about-the-source.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
  v_passed  integer := 0;
  v_cov uuid;
  v_mus uuid;
  v_muk uuid;
BEGIN
  SELECT count(*) INTO v_n FROM public.dishes WHERE id IN ('9dd52cae-111c-50d3-8a9c-41402d4d90fd', 'ee9e9bac-7ffd-472c-b844-d8b7fbf6ab60', '4e77c0a4-2118-5879-b5ee-c8adae247d17', 'ebc2d85d-7c07-485d-9501-fe0ed0d02350');
  IF NOT EXISTS (SELECT 1 FROM public.dishes WHERE id = 'ee9e9bac-7ffd-472c-b844-d8b7fbf6ab60') THEN
    RAISE NOTICE 'gus-286: the live bakso is not in this database -- skipped cleanly';
    RETURN;
  ELSIF v_n <> 4 THEN
    RAISE EXCEPTION 'gus-286: found % of the four dishes', v_n;
  END IF;

  CREATE TEMP TABLE gus286_s (id uuid PRIMARY KEY, o text NOT NULL, n text NOT NULL) ON COMMIT DROP;
  INSERT INTO gus286_s VALUES
    ('68be751a-2c4f-4b83-bd88-dfc015ae0b09', $gus286$Babi guling is a Balinese whole-roasted pig. $gus286$, $gus286$Babi guling is a young pig, stuffed with spices and leaves and roasted whole on a turning spit. $gus286$),
    ('49989265-75ea-416a-8a45-f4602c944b0c', $gus286$"Babi" means pig and "panggang" means grilled or roasted in Indonesian; "babi guling" is the more specific Balinese preparation, named for the turning of the spit. $gus286$, $gus286$Babi is the Indonesian word for pig, and guling means to turn; in Balinese the dish is be guling. $gus286$),
    ('064fa136-9c56-44f8-9976-c41e5e706f28', $gus286$Outside Bali, the dish is uncommon, both because Indonesia is overwhelmingly Muslim and because the cooking technique — a whole young pig butterflied, spiced, and rotated slowly over coconut-wood embers — is uncommon outside Hindu-Balinese ceremonial contexts.

$gus286$, $gus286$It is food for a feast: in a book of 1937 Miguel Covarrubias counts it among the festival dishes that on Bali only the men cooked.

$gus286$),
    ('2d803b2b-9ed7-4773-9e1a-a3da7dfb631d', $gus286$The cited source page is brief and does not document the ceremonial details or specific spice paste. $gus286$, $gus286$The cooks of Belaluan gave the recipe: the pig is bathed in turmeric water and set beside a big wood fire, not straight over it, while one man turns the spit and another fans the smoke away. $gus286$),
    ('06b285db-c872-4a3c-ba41-427038324c51', $gus286$A longer, dedicated treatment of the Balinese babi guling is not in the cited article.$gus286$, $gus286$A state cookbook printed in Jakarta in 1967 has it too, with a pig of seven months and a strong pole two metres long.$gus286$),
    ('aed8b805-427f-4944-b983-ba786aeecaeb', $gus286$The cited source lists it, alongside soto, satay, and siomay, as one of the most popular street foods in Indonesia.$gus286$, $gus286$In 1967 the state cookbook Mustikarasa also used the word for a filling: its tahu bakso is tofu stuffed with chopped pork and shrimp.$gus286$),
    ('d33f3d44-e5d4-4df7-96e7-759f088d19ec', $gus286$The source identifies the regional name and the "cuko" dipping sauce as the main identifying features.$gus286$, $gus286$The state cookbook Mustikarasa of 1967 has several kinds from Palembang, among them lenggang, made with egg, panggang, grilled over embers, and kapal selam, with a boiled duck egg inside.$gus286$),
    ('38b30da0-addd-499f-9635-8cbb4eac81b4', $gus286$The cited source calls it "a miniature banquet of meats, fish, vegetables, and spicy sambals eaten with plain white rice", and identifies it as Sumatra's most famous food export and the Minangkabau people's primary contribution to Indonesian cuisine. $gus286$, $gus286$In 1959 a Warung Nasi Padang in Jakarta stands in a list of gifts to a congress, and an almanac of Sumatra of 1969 shows such an eating house in a photograph and calls the service quick and cheap. $gus286$);
  CREATE TEMP TABLE gus286_c (dish uuid, field text, o text NOT NULL, n text NOT NULL) ON COMMIT DROP;
  INSERT INTO gus286_c VALUES
    ('9dd52cae-111c-50d3-8a9c-41402d4d90fd', 'long', $gus286$Babi guling is a Balinese whole-roasted pig. "Babi" means pig and "panggang" means grilled or roasted in Indonesian; "babi guling" is the more specific Balinese preparation, named for the turning of the spit. Outside Bali, the dish is uncommon, both because Indonesia is overwhelmingly Muslim and because the cooking technique — a whole young pig butterflied, spiced, and rotated slowly over coconut-wood embers — is uncommon outside Hindu-Balinese ceremonial contexts.

The cited source page is brief and does not document the ceremonial details or specific spice paste. A longer, dedicated treatment of the Balinese babi guling is not in the cited article.$gus286$, $gus286$Babi guling is a young pig, stuffed with spices and leaves and roasted whole on a turning spit. Babi is the Indonesian word for pig, and guling means to turn; in Balinese the dish is be guling. It is food for a feast: in a book of 1937 Miguel Covarrubias counts it among the festival dishes that on Bali only the men cooked.

The cooks of Belaluan gave the recipe: the pig is bathed in turmeric water and set beside a big wood fire, not straight over it, while one man turns the spit and another fans the smoke away. A state cookbook printed in Jakarta in 1967 has it too, with a pig of seven months and a strong pole two metres long.$gus286$),
    ('ee9e9bac-7ffd-472c-b844-d8b7fbf6ab60', 'long', $gus286$Bakso is an Indonesian meatball or meat-paste soup. The meatball itself is made from beef surimi, with a texture comparable to the Chinese beef ball, fish ball, or pork ball. The word "bakso" may refer to a single meatball or to the complete dish of meatball soup. "Mie bakso" is the version served with yellow noodles and rice vermicelli; "bakso kuah" is the noodle-less soup. It is sold from street carts to high-end restaurants, and frozen bakso is sold in Indonesian supermarkets. The cited source lists it, alongside soto, satay, and siomay, as one of the most popular street foods in Indonesia.$gus286$, $gus286$Bakso is an Indonesian meatball or meat-paste soup. The meatball itself is made from beef surimi, with a texture comparable to the Chinese beef ball, fish ball, or pork ball. The word "bakso" may refer to a single meatball or to the complete dish of meatball soup. "Mie bakso" is the version served with yellow noodles and rice vermicelli; "bakso kuah" is the noodle-less soup. It is sold from street carts to high-end restaurants, and frozen bakso is sold in Indonesian supermarkets. In 1967 the state cookbook Mustikarasa also used the word for a filling: its tahu bakso is tofu stuffed with chopped pork and shrimp.$gus286$),
    ('4e77c0a4-2118-5879-b5ee-c8adae247d17', 'long', $gus286$Pempek, also called mpek-mpek or colloquially empek-empek, is a savoury Indonesian fishcake from Palembang, South Sumatra, made from fish and tapioca. The dish is served with a rich sweet-and-sour sauce called kuah cuka or kuah cuko, sometimes shortened to "cuko". Some Palembang residents also eat pempek with yellow noodles and diced cucumber to balance the vinegar's sourness, or add chilli powder to give the vinegar heat. The source identifies the regional name and the "cuko" dipping sauce as the main identifying features.$gus286$, $gus286$Pempek, also called mpek-mpek or colloquially empek-empek, is a savoury Indonesian fishcake from Palembang, South Sumatra, made from fish and tapioca. The dish is served with a rich sweet-and-sour sauce called kuah cuka or kuah cuko, sometimes shortened to "cuko". Some Palembang residents also eat pempek with yellow noodles and diced cucumber to balance the vinegar's sourness, or add chilli powder to give the vinegar heat. The state cookbook Mustikarasa of 1967 has several kinds from Palembang, among them lenggang, made with egg, panggang, grilled over embers, and kapal selam, with a boiled duck egg inside.$gus286$),
    ('ebc2d85d-7c07-485d-9501-fe0ed0d02350', 'long', $gus286$Nasi padang is a Minangkabau rice meal of steamed white rice served with a choice of pre-cooked dishes from West Sumatra, Indonesia, named for the city of Padang. The cited source calls it "a miniature banquet of meats, fish, vegetables, and spicy sambals eaten with plain white rice", and identifies it as Sumatra's most famous food export and the Minangkabau people's primary contribution to Indonesian cuisine. Padang restaurants are recognisable by their Rumah Gadang-style facades and the stacked rows of bowls visible through the window. Smaller Padang restaurants often carry Minang-language names. The dish is found across Sumatra, Java, Kalimantan, Sulawesi, Nusa Tenggara, Papua, and in neighbouring countries including Malaysia, Singapore, East Timor, and Australia.$gus286$, $gus286$Nasi padang is a Minangkabau rice meal of steamed white rice served with a choice of pre-cooked dishes from West Sumatra, Indonesia, named for the city of Padang. In 1959 a Warung Nasi Padang in Jakarta stands in a list of gifts to a congress, and an almanac of Sumatra of 1969 shows such an eating house in a photograph and calls the service quick and cheap. Padang restaurants are recognisable by their Rumah Gadang-style facades and the stacked rows of bowls visible through the window. Smaller Padang restaurants often carry Minang-language names. The dish is found across Sumatra, Java, Kalimantan, Sulawesi, Nusa Tenggara, Papua, and in neighbouring countries including Malaysia, Singapore, East Timor, and Australia.$gus286$);

  -- Everything must be as this file knows it BEFORE anything is written.
  IF (SELECT count(*) FROM gus286_s e JOIN public.description_sentences s ON s.id = e.id AND s.text IN (e.o, e.n)) <> 8
     OR (SELECT count(*) FROM gus286_c e JOIN public.dishes d ON d.id = e.dish
          WHERE CASE e.field WHEN 'short' THEN d.short_description ELSE d.long_description END IN (e.o, e.n)) <> 4 THEN
    RAISE EXCEPTION 'gus-286: a text was edited; not the one I know';
  END IF;
  SELECT id INTO v_cov FROM public.sources WHERE url = 'https://archive.org/details/IslandOfBali' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_mus FROM public.sources WHERE url = 'https://archive.org/details/Mustikarasa' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_muk FROM public.sources WHERE url = 'https://archive.org/details/nu-history-buku-kenang-kenangan-muktamar-ke-22-partai-nahdlatul-ulama-di-jakarta-1959-desember-13-18' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  IF v_cov IS NULL
     OR v_mus IS NULL
     OR v_muk IS NULL THEN
    RAISE EXCEPTION 'gus-286: a source it needs is missing (is gus-282 applied?)';
  END IF;

  INSERT INTO public.sources (id, source_type, title, authors, year, publisher, url, citation_text, language, source_class) VALUES
    ('e37b1dc1-21ad-5ce3-95fb-1d947a5b8434', 'book', $gus286$Almanak Sumatera 1969$gus286$, NULL::text[], 1969, $gus286$Komando Antar Daerah Sumatera$gus286$, $gus286$https://archive.org/details/AlmanakSumatera$gus286$, $gus286$Almanak Sumatera 1969. Komando Antar Daerah Sumatera, 1969, picture 95.$gus286$, 'en', 'S1')
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  UPDATE public.description_sentences s SET text = e.n FROM gus286_s e WHERE s.id = e.id AND s.text = e.o AND e.o <> e.n;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes d SET long_description = e.n, updated_at = now() FROM gus286_c e WHERE d.id = e.dish AND e.field = 'long' AND d.long_description = e.o;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes d SET short_description = e.n, updated_at = now() FROM gus286_c e WHERE d.id = e.dish AND e.field = 'short' AND d.short_description = e.o;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  INSERT INTO public.citations (id, source_id, target_type, target_id, claim_text, location) VALUES
    ('24d7c301-0ade-536b-a65e-46b9a9fc0afb', v_cov, 'dish', '9dd52cae-111c-50d3-8a9c-41402d4d90fd', $gus286$A festival dish cooked by men, the meaning of guling, and the recipe from Belaluan.$gus286$, $gus286$a man who turns the pig constantly (guling means to turn)$gus286$),
    ('ad4fe387-fda1-5b14-8478-928925551203', v_mus, 'dish', '9dd52cae-111c-50d3-8a9c-41402d4d90fd', $gus286$The recipe of 1967, with a pig of seven months.$gus286$, $gus286$babi umur 7 bulan$gus286$),
    ('11a8b504-e65b-5ed7-b760-156e08c342b5', v_mus, 'dish', 'ee9e9bac-7ffd-472c-b844-d8b7fbf6ab60', $gus286$Tahu bakso, tofu with a filling of pork and shrimp, 1967.$gus286$, $gus286$TAHU BAKSO$gus286$),
    ('4d0952c7-38eb-51a3-8814-51856dd6f243', v_mus, 'dish', '4e77c0a4-2118-5879-b5ee-c8adae247d17', $gus286$The kinds of pempek from Palembang, 1967.$gus286$, $gus286$EMPEK EMPEK TELUR (KAPAL SELAM) (Palembang)$gus286$),
    ('b71b8c28-3aaa-511f-9c22-b2ba307a0e30', v_muk, 'dish', 'ebc2d85d-7c07-485d-9501-fe0ed0d02350', $gus286$A Warung Nasi Padang in Jakarta, 1959.$gus286$, $gus286$Warung Nasi Padang Djakarta$gus286$),
    ('40b94ca5-3ca5-5518-ad44-7ebf5d3e125d', 'e37b1dc1-21ad-5ce3-95fb-1d947a5b8434', 'dish', 'ebc2d85d-7c07-485d-9501-fe0ed0d02350', $gus286$An eating house in a photograph, 1969, quick and cheap.$gus286$, $gus286$pelajanan dalam kedai nasi Padang setjara tjepat dan murah$gus286$)
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  RAISE NOTICE 'gus-286: % change(s) landed this run', v_changed;

  -- THE PROOFS. Each one raises, so a failure rolls everything back.
  IF (SELECT count(*) FROM gus286_c e JOIN public.dishes d ON d.id = e.dish
       WHERE CASE e.field WHEN 'short' THEN d.short_description ELSE d.long_description END = e.n) <> 4 THEN
    RAISE EXCEPTION 'P1: a text is not the new one';
  END IF;
  v_passed := v_passed + 1;

  IF EXISTS (SELECT 1 FROM public.dishes d WHERE d.id IN ('9dd52cae-111c-50d3-8a9c-41402d4d90fd', 'ee9e9bac-7ffd-472c-b844-d8b7fbf6ab60', '4e77c0a4-2118-5879-b5ee-c8adae247d17', 'ebc2d85d-7c07-485d-9501-fe0ed0d02350')
              AND (d.short_description IS DISTINCT FROM (SELECT string_agg(s.text, '' ORDER BY s.position) FROM public.description_sentences s
                     WHERE s.dish_id = d.id AND s.field::text = 'short' AND s.locale = 'en')
                OR EXISTS (SELECT 1 FROM public.description_sentences s WHERE s.dish_id = d.id AND s.field::text = 'long' AND s.locale = 'en')
               AND d.long_description IS DISTINCT FROM (SELECT string_agg(s.text, '' ORDER BY s.position) FROM public.description_sentences s
                     WHERE s.dish_id = d.id AND s.field::text = 'long' AND s.locale = 'en'))) THEN
    RAISE EXCEPTION 'P2: a text disagrees with its sentences';
  END IF;
  v_passed := v_passed + 1;

  IF (SELECT count(*) FROM public.citations c JOIN public.sources s ON s.id = c.source_id
       WHERE c.id IN ('24d7c301-0ade-536b-a65e-46b9a9fc0afb', 'ad4fe387-fda1-5b14-8478-928925551203', '11a8b504-e65b-5ed7-b760-156e08c342b5', '4d0952c7-38eb-51a3-8814-51856dd6f243', 'b71b8c28-3aaa-511f-9c22-b2ba307a0e30', '40b94ca5-3ca5-5518-ad44-7ebf5d3e125d') AND s.source_class IN ('S1','S2','S3','S4','S5')) <> 6 THEN
    RAISE EXCEPTION 'P3: a citation is missing';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS286_TEXTS_ABOUT_THE_SOURCE_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
