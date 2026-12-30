-- Rollback of gus-286. Puts back exactly the texts it replaced.

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
BEGIN
  SELECT count(*) INTO v_n FROM public.dishes WHERE id IN ('9dd52cae-111c-50d3-8a9c-41402d4d90fd', 'ee9e9bac-7ffd-472c-b844-d8b7fbf6ab60', '4e77c0a4-2118-5879-b5ee-c8adae247d17', 'ebc2d85d-7c07-485d-9501-fe0ed0d02350');
  IF NOT EXISTS (SELECT 1 FROM public.dishes WHERE id = 'ee9e9bac-7ffd-472c-b844-d8b7fbf6ab60') THEN
    RAISE NOTICE 'gus-286 down: the live bakso is not in this database -- skipped cleanly';
    RETURN;
  ELSIF v_n <> 4 THEN
    RAISE EXCEPTION 'gus-286 down: found % of the four dishes', v_n;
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

  DELETE FROM public.citations WHERE id IN ('24d7c301-0ade-536b-a65e-46b9a9fc0afb', 'ad4fe387-fda1-5b14-8478-928925551203', '11a8b504-e65b-5ed7-b760-156e08c342b5', '4d0952c7-38eb-51a3-8814-51856dd6f243', 'b71b8c28-3aaa-511f-9c22-b2ba307a0e30', '40b94ca5-3ca5-5518-ad44-7ebf5d3e125d');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.description_sentences s SET text = e.o FROM gus286_s e WHERE s.id = e.id AND s.text = e.n AND e.n <> e.o;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes d SET long_description = e.o, updated_at = now() FROM gus286_c e WHERE d.id = e.dish AND e.field = 'long' AND d.long_description = e.n;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes d SET short_description = e.o, updated_at = now() FROM gus286_c e WHERE d.id = e.dish AND e.field = 'short' AND d.short_description = e.n;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  DELETE FROM public.sources s
   WHERE s.id IN ('e37b1dc1-21ad-5ce3-95fb-1d947a5b8434')
     AND NOT EXISTS (SELECT 1 FROM public.association_sources a WHERE a.source_id = s.id)
     AND NOT EXISTS (SELECT 1 FROM public.citations c WHERE c.source_id = s.id);
  RAISE NOTICE 'gus-286 down: % change(s)', v_changed;
END $$;

COMMIT;
