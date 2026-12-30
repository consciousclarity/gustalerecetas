-- gus-281: eighteen more dishes get a place with a source.
--
-- THE DEFECT
-- ----------
-- Most dishes name a country that nothing on the page supports ("Unverified
-- associations"), from the old Wikidata import. gus-276 and gus-279 repaired
-- seventeen. For these eighteen a source has been read and saved in gustale-state.
--
-- WHAT CHANGES
-- ------------
--   adobo-filipino        PH     earliest_documentation
--   bacalhau-a-bras       PT     earliest_documentation
--   bandeja-paisa         CO     established_tradition
--   bibimbap              KR     established_tradition
--   biryani-hyderabadi    IN     established_tradition
--   boeuf-bourguignon     FR     earliest_documentation
--   bouillabaisse         FR     established_tradition
--   cacio-e-pepe          IT     established_tradition
--   char-siu              CN     earliest_documentation
--   chiles-en-nogada      MX     earliest_documentation
--   goulash-hungarian     HU     established_tradition
--   hainanese-chicken-rice SG     established_tradition
--   halo-halo             PH     established_tradition
--   kimchi-jjigae         KR     established_tradition
--   laksa                 SG     established_tradition
--   laksa                 MY     established_tradition
--   masala-dosa           IN     earliest_documentation
--   pho-vietnamese        VN     established_tradition
--   tom-yum               TH     established_tradition
--
--   * The unsourced country row of all eighteen is WITHDRAWN, not deleted.
--   * Twelve new sources. Six more are on live already, on the same pages, and
--     the Mexican cookbook of 1831 comes in with gus-279, which goes first.
--     The ids of the new ones are derived from these
--     keys, so that a later bundle can declare the same rows:
--       ad-03-ignacio-aklat-ng-pagluluto-1919
--       bb-01-diario-de-lisboa-1928
--       bi-01-oh-semina-bibimbap-heritage
--       bg-01-durandeau-guide-1880
--       ce-03-touring-club-guida-gastronomica-1931
--       cs-02-ouyang-juyuan-1903
--       hc-01-sg101-chicken-rice-2021
--       hh-05-filipiknow-halo-halo
--       kj-01-encyclopedia-korean-culture-kimchi-jjigae
--       md-02-bombay-chronicle-1949
--       s05-unesco-tomyum-kung-rl
--       s04-roots-ich-070-laksa
--
-- WHAT IT DOES NOT SAY
-- --------------------
-- No place is called the origin. "Earliest documentation" is the oldest text
-- READ HERE, which is not an invention. No pin and no cuisine changes.
--
-- Rollback: db/migrations/rollback/gus-281-places-with-a-source.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
  v_passed  integer := 0;
  v_nov     uuid;
  v_col     uuid;
  v_hin     uuid;
  v_hun     uuid;
  v_mar     uuid;
  v_jkk     uuid;
  v_chi     uuid;
BEGIN
  -- THE GUARD: the eighteen unsourced rows by id, or nothing happens.
  SELECT count(*) INTO v_n FROM public.dish_place_associations
   WHERE id IN ('5da1d079-fdf2-43d2-b544-86774461b8fa', 'e19c3dd9-8c16-41ae-9e52-4548782c1bdc', '3b6c1a58-3b9d-432b-b223-96ac2c7c2413', '1d0a0d39-ae13-4960-ae7f-daa9b9555461', '889eb7cf-928c-4fe1-acfd-05f8bae5f205', '17fb9d2c-0b1e-48e6-93c4-0030de8d1dab', 'c9767899-42b8-442f-bf8d-f6f252063329', '51c7ff6c-59ad-4564-b5da-fc876eefc31c', '8013a2d2-4970-4167-ad07-c6d54f9bbe14', 'a5e14f92-fbd0-45cd-b616-9c42cf0399b3', '49fa0852-601e-4c70-905c-8f422e79efbb', 'c166b610-fbeb-4aa4-9d2d-8c87984b25a1', '13ef9801-fe6a-4497-985b-dec919c6f569', 'a408cec0-6712-477f-b95e-266e3879b4c9', '39d2f1fc-9ceb-4e21-8d8f-60a8aca4e07c', '06a3b763-5f88-4415-ba47-f474b5a68993', '6ef04486-ad47-4af8-b6e0-7a04783bd8ed', 'c98fcbd6-2c24-49f6-8d82-4b8c0497155a')
     AND relationship_type = 'legacy_unreviewed';
  IF v_n = 0 THEN
    RAISE NOTICE 'gus-281: none of the live rows is in this database -- skipped cleanly';
    RETURN;
  ELSIF v_n <> 18 THEN
    RAISE EXCEPTION 'gus-281: found % of the eighteen live rows', v_n;
  END IF;

  -- Everything the new rows point at must exist BEFORE anything is written.
  SELECT id INTO v_nov FROM public.sources WHERE url = 'https://archive.org/details/14011110R.nlm.nih.gov' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_col FROM public.sources WHERE url = 'https://colombia.travel/en/blog/five-traditional-foods-tell-you-everything-about-colombia' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_hin FROM public.sources WHERE url = 'https://www.thehindu.com/news/cities/Hyderabad/style-of-cooking-gives-hyderabadi-biryani-its-rich-flavour/article3487356.ece' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_hun FROM public.sources WHERE url = 'https://www.hungarikum.hu/en/content/hungarian-goulash-soup' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_mar FROM public.sources WHERE url = 'https://www.marseille-tourisme.com/decouvrez-marseille/gastronomie/specialitees-culinaires-marseillaises/la-bouillabaisse' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_jkk FROM public.sources WHERE url = 'https://pemetaanbudaya.jkkn.gov.my/en/senibudaya/detail/910' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  SELECT id INTO v_chi FROM public.sources WHERE url = 'https://thanglong.chinhphu.vn/pho-ha-noi-tro-thanh-di-san-van-hoa-phi-vat-the-quoc-gia-10324081311131811.htm' AND source_class IN ('S1','S2','S3','S4','S5') ORDER BY created_at, id LIMIT 1;
  IF v_nov IS NULL OR v_col IS NULL OR v_hin IS NULL OR v_hun IS NULL OR v_mar IS NULL OR v_jkk IS NULL OR v_chi IS NULL
     OR (SELECT count(*) FROM public.geo_entities WHERE iso_code IN ('CN','CO','FR','HU','IN','IT','KR','MX','MY','PH','PT','SG','TH','VN') AND entity_type = 'country') <> 14 THEN
    RAISE EXCEPTION 'gus-281: a source or a place it needs is missing (is gus-279 applied?)';
  END IF;

  -- 1. The new sources.
  INSERT INTO public.sources
    (id, source_type, title, authors, year, publisher, url, citation_text, language, source_class)
  VALUES
    ('bba97c83-4823-5c13-8a91-4662a9582e6d', 'book', 'Aklat ng Pagluluto', ARRAY['Rosendo Ignacio'], 1919, 'Manila', 'https://archive.org/details/aklat-ng-pagluluto-hinango',
     'Ignacio, Rosendo. Aklat ng Pagluluto. Manila, 1919.', 'tl', 'S1'),
    ('b5d08a06-d3af-5674-9a5b-2938bfaddd68', 'article', 'Diário de Lisboa, 24 September 1928', NULL, 1928, 'Diário de Lisboa', 'https://archive.org/details/cc_dl_05746.010.02698',
     'Diário de Lisboa, 24 September 1928, advertisement of the restaurant Paco.', 'pt', 'S1'),
    ('c98670f7-f63a-5899-b25f-2a9bdb572ef9', 'article', 'Bibimbap: constructing its meaning as intangible cultural heritage in two communities, Jeonju and Jinju', ARRAY['Oh Semina'], NULL, 'International Journal of Intangible Heritage', 'https://www.ijih.org/retrieve/volumeDtl/1251',
     'Oh, Semina. “Bibimbap: constructing its meaning as intangible cultural heritage in two communities, Jeonju and Jinju.” International Journal of Intangible Heritage.', 'en', 'S2'),
    ('d2113d89-e0d8-5f0b-bf82-3580f437b3b8', 'book', 'Guide de la bonne cuisinière', ARRAY['C. Durandeau'], NULL, 'Paris', 'https://archive.org/details/b28054805',
     'Durandeau, C. Guide de la bonne cuisinière. Paris, about 1880.', 'fr', 'S1'),
    ('2b89315c-d298-58f6-a4a5-840aca323d1f', 'book', 'Guida gastronomica d''Italia', NULL, 1931, 'Touring Club Italiano (Milano)', 'https://archive.org/details/guida-tci-1931',
     'Touring Club Italiano. Guida gastronomica d''Italia. Milan, 1931, p. 316.', 'it', 'S1'),
    ('2cc73386-b17f-561a-bff6-628b2fd0f884', 'book', '負曝閒談', ARRAY['歐陽鉅源 (Ouyang Juyuan)'], 1903, NULL, 'https://zh.wikisource.org/wiki/負曝閒談/21',
     'Ouyang Juyuan. Fupu xiantan (負曝閒談), novel, 1903–1904, chapter 21. Read on Wikisource.', 'zh', 'S1'),
    ('6efec206-407c-5db9-9a69-48f20da79163', 'web', 'Hainanese Chicken Rice in Singapore', NULL, 2021, 'SG101, Government of Singapore', 'https://www.sg101.gov.sg/resources/archives/heritage-hainanese-chicken-rice-in-singapore/',
     'SG101, Government of Singapore. “Hainanese Chicken Rice in Singapore.” 21 October 2021.', 'en', 'S3'),
    ('986fc95b-0b29-58f8-b021-3492c288d819', 'web', 'Halo-Halo: The Surprising Origin of Philippines’ Beloved Dessert', NULL, NULL, 'FilipiKnow', 'https://filipiknow.net/halo-halo-origin-dessert/',
     'FilipiKnow. “Halo-Halo: The Surprising Origin of Philippines’ Beloved Dessert.” With quotations from food historians.', 'en', 'S5'),
    ('d0f7af4c-077c-54f9-92bf-2233ff6ba3a9', 'web', '김치찌개', ARRAY['윤덕인'], 1995, '한국민족문화대백과사전 (Encyclopedia of Korean Culture)', 'https://encykorea.aks.ac.kr/Article/E0010836',
     '“김치찌개.” Encyclopedia of Korean Culture, Academy of Korean Studies, 1995.', 'ko', 'S3'),
    ('5a399615-8eae-5760-8100-7d510c8a6a47', 'article', 'The Bombay Chronicle, 6 May 1949', NULL, 1949, 'The Bombay Chronicle', 'https://archive.org/details/india.history.resource.13073',
     '“Mixed Grill.” The Bombay Chronicle, 6 May 1949.', 'en', 'S1'),
    ('df7eef23-3ae6-5c41-ae98-0b5b9a3ebf2f', 'web', 'Tomyum Kung, Representative List of the Intangible Cultural Heritage of Humanity', NULL, 2024, 'UNESCO', 'https://ich.unesco.org/en/RL/tomyum-kung-01879',
     'UNESCO. “Tomyum Kung.” Representative List of the Intangible Cultural Heritage of Humanity, no. 01879, inscribed 2024.', 'en', 'S1'),
    ('07e5f849-d489-5f28-b94a-81d2c7f8966b', 'web', 'Laksa, Intangible Cultural Heritage', NULL, NULL, 'National Heritage Board, Singapore', 'https://www.roots.gov.sg/ich-landing/ich/laksa',
     'National Heritage Board, Singapore. “Laksa.” Intangible Cultural Heritage inventory, ICH-070.', 'en', 'S3')
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 2. Withdraw the unsourced rows. Nothing about them is erased.
  UPDATE public.dish_place_associations SET publication_state = 'withdrawn', updated_at = now()
   WHERE id IN ('5da1d079-fdf2-43d2-b544-86774461b8fa', 'e19c3dd9-8c16-41ae-9e52-4548782c1bdc', '3b6c1a58-3b9d-432b-b223-96ac2c7c2413', '1d0a0d39-ae13-4960-ae7f-daa9b9555461', '889eb7cf-928c-4fe1-acfd-05f8bae5f205', '17fb9d2c-0b1e-48e6-93c4-0030de8d1dab', 'c9767899-42b8-442f-bf8d-f6f252063329', '51c7ff6c-59ad-4564-b5da-fc876eefc31c', '8013a2d2-4970-4167-ad07-c6d54f9bbe14', 'a5e14f92-fbd0-45cd-b616-9c42cf0399b3', '49fa0852-601e-4c70-905c-8f422e79efbb', 'c166b610-fbeb-4aa4-9d2d-8c87984b25a1', '13ef9801-fe6a-4497-985b-dec919c6f569', 'a408cec0-6712-477f-b95e-266e3879b4c9', '39d2f1fc-9ceb-4e21-8d8f-60a8aca4e07c', '06a3b763-5f88-4415-ba47-f474b5a68993', '6ef04486-ad47-4af8-b6e0-7a04783bd8ed', 'c98fcbd6-2c24-49f6-8d82-4b8c0497155a')
     AND publication_state = 'published';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 3. The places, each with its source.
  INSERT INTO public.dish_place_associations
    (id, dish_id, relationship_type, entity_kind, entity_id, explanation, provenance,
     evidence_status, research_outcome, review_state, publication_state)
  VALUES
    ('3957ce7b-a993-5c45-aff1-5e2132b71e3b', 'e188d7e0-ead3-421b-9ac3-b9086e028042', 'earliest_documentation', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'PH' AND entity_type = 'country'),
     'The oldest recipe read for this page is in a Tagalog cookbook printed in Manila in 1919: pork or beef in a little water and vinegar, with salt and pounded garlic.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('1965f1ec-b60b-5edc-91e5-c8aa3c09f069', '6e48fa42-7245-50c5-a416-147d3d449521', 'earliest_documentation', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'PT' AND entity_type = 'country'),
     'The oldest text read for this page is an advertisement of a Lisbon restaurant in a newspaper of 1928.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('04296022-16bc-521b-9cbb-e35e2032c856', '150fa252-bb02-43d6-8c7d-ea70063c5d26', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'CO' AND entity_type = 'country'),
     'Colombia’s tourism portal calls few dishes as traditionally Colombian as this one.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('e036ae1f-83b9-58c3-ba2a-8704458b87b7', '5aad5862-56e9-43e4-998d-e6ebc7e86fbb', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'KR' AND entity_type = 'country'),
     'A study finds the name in a Korean text of 1810 and describes how two cities, Jeonju and Jinju, keep the dish as heritage.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('25fa0dd3-25bc-5fa2-86c0-578ee61396d3', 'e3187604-124a-4fac-824f-87ed42f3bed9', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'IN' AND entity_type = 'country'),
     'A connoisseur of Hyderabad’s cooking says that raw meat and raw rice are cooked together only there.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('5514f155-0059-5753-ae00-bec0e328c230', '5c732eec-ffac-4479-83c7-afc27bfabb20', 'earliest_documentation', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'FR' AND entity_type = 'country'),
     'The oldest recipe read for this page is in a Paris cookbook of about 1880.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('37776f9c-9b34-56ff-8b93-06835319f4b7', 'f828cca2-32e7-4165-b946-cf208d470b76', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'FR' AND entity_type = 'country'),
     'The tourist office of Marseille calls it an emblem of the city.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('08ba9901-106a-5e6a-ac29-4e295769337c', '405a9c69-d62d-470e-992c-6cb4fc61b346', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'IT' AND entity_type = 'country'),
     'A food guide of 1931 lists it among the spaghetti that Rome eats in quantity.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('da021c15-bbe2-549c-aaad-10561fa40e6a', '9b5aacee-9520-4640-ba5a-7b7f416d8bda', 'earliest_documentation', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'CN' AND entity_type = 'country'),
     'The oldest text read for this page that names it is a novel of 1903 and 1904, in a chapter set in Guangdong.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('19062d4e-1836-5207-83f5-69c5c13dcfc9', 'a7cd55b5-fd07-4be0-949d-703bcb12d663', 'earliest_documentation', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'MX' AND entity_type = 'country'),
     'The oldest recipe read for this page is in a cookbook printed in Mexico City in 1831: stuffed chiles under a thick walnut sauce.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('171497f9-2fc3-56fc-998f-596b948015c1', '3ec1ea8c-a3e3-4b85-93dc-d36d2111980f', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'HU' AND entity_type = 'country'),
     'Goulash soup is in the official collection of Hungarikums since 2017.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('18f93f9c-68f3-5c6f-99b6-b7e6248ab2c2', '4fdd73f9-09ed-4a86-b50c-95f2fc98a3bc', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'SG' AND entity_type = 'country'),
     'The government of Singapore describes how cooks from Hainan brought a chicken rice, and what Singapore made of it.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('fb64329e-70eb-5ef2-958a-bf21e25802e1', 'dfd747a8-0b11-41a4-9ecf-624091a730c7', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'PH' AND entity_type = 'country'),
     'An article on its history, with quotations from food historians, follows it from a Japanese sweet of beans and ice to the Philippine glass.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('b103548a-9eba-55cb-8f71-6300a22e3990', '985a120f-7e09-45e9-be22-81828956472a', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'KR' AND entity_type = 'country'),
     'The Encyclopedia of Korean Culture has an entry for it.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('3e022c28-7d6e-5bd8-8411-19287101631c', '11c79d7b-4bfc-5791-8fd6-091802fa45ba', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'SG' AND entity_type = 'country'),
     'Laksa is in Singapore’s inventory of intangible heritage.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('111fd5a4-7747-5f61-9ff9-288e35f300d2', '11c79d7b-4bfc-5791-8fd6-091802fa45ba', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'MY' AND entity_type = 'country'),
     'Malaysia’s department for culture has Penang laksa in its cultural map.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('069990a2-0643-57bf-8bef-47aaab2e7577', '598b2b2f-4b34-423d-8344-fe2f39d17be7', 'earliest_documentation', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'IN' AND entity_type = 'country'),
     'The oldest text read for this page is a Bombay newspaper of 1949, which calls masala dosa the symbol of Karnataka.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('cebf0f57-16d6-590d-980b-68beb9e23cdb', 'ed87c09c-fb03-4c2c-af75-0f3835321923', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'VN' AND entity_type = 'country'),
     'The pho of Hanoi is on Vietnam’s national list of intangible heritage since 2024.', 'editorial', 'evidenced', 'completed', 'accepted', 'published'),
    ('43732a12-f1d4-5a7b-b639-3dbb06be519e', '38faac1f-67f5-43c1-a2cb-77d702cb8068', 'established_tradition', 'place',
     (SELECT id FROM public.geo_entities WHERE iso_code = 'TH' AND entity_type = 'country'),
     'UNESCO has the version with prawns, tomyum kung, on its list of the intangible heritage of humanity since 2024.', 'editorial', 'evidenced', 'completed', 'accepted', 'published')
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  INSERT INTO public.association_sources (association_id, source_id, locator, is_primary)
  VALUES
    ('3957ce7b-a993-5c45-aff1-5e2132b71e3b', 'bba97c83-4823-5c13-8a91-4662a9582e6d', 'titigasan sa kaunting tubig at suza na may asin at dinikdik na bawang', true),
    ('1965f1ec-b60b-5edc-91e5-c8aa3c09f069', 'b5d08a06-d3af-5674-9a5b-2938bfaddd68', 'não esquecendo o bacalhau á Braz', true),
    ('04296022-16bc-521b-9cbb-e35e2032c856', v_col, 'Few dishes are as traditionally Colombian as the bandeja paisa', true),
    ('e036ae1f-83b9-58c3-ba2a-8704458b87b7', 'c98670f7-f63a-5899-b25f-2a9bdb572ef9', 'Since its appearance as beubwi-eum in the 1810 Mongyupyeon', true),
    ('25fa0dd3-25bc-5fa2-86c0-578ee61396d3', v_hin, 'only in Hyderabad, biryani is cooked in a unique style', true),
    ('5514f155-0059-5753-ae00-bec0e328c230', 'd2113d89-e0d8-5f0b-bf82-3580f437b3b8', 'Bœuf à la bourguignonne. — Prenez un morceau de faux-filet ou de rumsteck', true),
    ('37776f9c-9b34-56ff-8b93-06835319f4b7', v_mar, 'La bouillabaisse est un plat emblématique de notre belle ville', true),
    ('08ba9901-106a-5e6a-ac29-4e295769337c', '2b89315c-d298-58f6-a4a5-840aca323d1f', 'spaghetti a cacio e pepe, cioè conditi copiosamente di pepe e pecorino', true),
    ('da021c15-bbe2-549c-aaad-10561fa40e6a', '2cc73386-b17f-561a-bff6-628b2fd0f884', '什麼排骨、叉燒肉、香腸、鹹魚之類', true),
    ('19062d4e-1836-5207-83f5-69c5c13dcfc9', v_nov, 'no. 26: quedará hecha una nogada espesa', true),
    ('171497f9-2fc3-56fc-998f-596b948015c1', v_hun, 'Goulash is one of the most popular foods of Hungarian origin', true),
    ('18f93f9c-68f3-5c6f-99b6-b7e6248ab2c2', '6efec206-407c-5db9-9a69-48f20da79163', 'slices of poached chicken served atop flavourful rice', true),
    ('fb64329e-70eb-5ef2-958a-bf21e25802e1', '986fc95b-0b29-58f8-b021-3492c288d819', 'Philippine variations climaxed in halo-halo', true),
    ('b103548a-9eba-55cb-8f71-6300a22e3990', 'd0f7af4c-077c-54f9-92bf-2233ff6ba3a9', '김치를 넣고 끓인 찌개', true),
    ('3e022c28-7d6e-5bd8-8411-19287101631c', '07e5f849-d489-5f28-b94a-81d2c7f8966b', 'Laksa is a popular dish in Singapore', true),
    ('111fd5a4-7747-5f61-9ff9-288e35f300d2', v_jkk, 'The famous Penang Laksa', true),
    ('069990a2-0643-57bf-8bef-47aaab2e7577', '5a399615-8eae-5760-8100-7d510c8a6a47', 'symbol-Masala Dosa', true),
    ('cebf0f57-16d6-590d-980b-68beb9e23cdb', v_chi, 'Phở Hà Nội đã được đưa vào danh mục Di sản văn hóa phi vật thể quốc gia', true),
    ('43732a12-f1d4-5a7b-b639-3dbb06be519e', 'df7eef23-3ae6-5c41-ae98-0b5b9a3ebf2f', 'Tomyum Kung is a traditional prawn soup from Thailand', true)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  IF v_changed > 0 THEN
    UPDATE public.dishes SET updated_at = now()
     WHERE id IN (SELECT dish_id FROM public.dish_place_associations WHERE id IN ('3957ce7b-a993-5c45-aff1-5e2132b71e3b', '1965f1ec-b60b-5edc-91e5-c8aa3c09f069', '04296022-16bc-521b-9cbb-e35e2032c856', 'e036ae1f-83b9-58c3-ba2a-8704458b87b7', '25fa0dd3-25bc-5fa2-86c0-578ee61396d3', '5514f155-0059-5753-ae00-bec0e328c230', '37776f9c-9b34-56ff-8b93-06835319f4b7', '08ba9901-106a-5e6a-ac29-4e295769337c', 'da021c15-bbe2-549c-aaad-10561fa40e6a', '19062d4e-1836-5207-83f5-69c5c13dcfc9', '171497f9-2fc3-56fc-998f-596b948015c1', '18f93f9c-68f3-5c6f-99b6-b7e6248ab2c2', 'fb64329e-70eb-5ef2-958a-bf21e25802e1', 'b103548a-9eba-55cb-8f71-6300a22e3990', '3e022c28-7d6e-5bd8-8411-19287101631c', '111fd5a4-7747-5f61-9ff9-288e35f300d2', '069990a2-0643-57bf-8bef-47aaab2e7577', 'cebf0f57-16d6-590d-980b-68beb9e23cdb', '43732a12-f1d4-5a7b-b639-3dbb06be519e'));
  END IF;
  RAISE NOTICE 'gus-281: % change(s) landed this run', v_changed;

  -- THE PROOFS. Each one raises, so a failure rolls everything back.
  IF EXISTS (SELECT 1 FROM public.dish_place_associations a, LATERAL public.visible_associations_for_dish(a.dish_id) v
              WHERE a.id IN ('5da1d079-fdf2-43d2-b544-86774461b8fa', 'e19c3dd9-8c16-41ae-9e52-4548782c1bdc', '3b6c1a58-3b9d-432b-b223-96ac2c7c2413', '1d0a0d39-ae13-4960-ae7f-daa9b9555461', '889eb7cf-928c-4fe1-acfd-05f8bae5f205', '17fb9d2c-0b1e-48e6-93c4-0030de8d1dab', 'c9767899-42b8-442f-bf8d-f6f252063329', '51c7ff6c-59ad-4564-b5da-fc876eefc31c', '8013a2d2-4970-4167-ad07-c6d54f9bbe14', 'a5e14f92-fbd0-45cd-b616-9c42cf0399b3', '49fa0852-601e-4c70-905c-8f422e79efbb', 'c166b610-fbeb-4aa4-9d2d-8c87984b25a1', '13ef9801-fe6a-4497-985b-dec919c6f569', 'a408cec0-6712-477f-b95e-266e3879b4c9', '39d2f1fc-9ceb-4e21-8d8f-60a8aca4e07c', '06a3b763-5f88-4415-ba47-f474b5a68993', '6ef04486-ad47-4af8-b6e0-7a04783bd8ed', 'c98fcbd6-2c24-49f6-8d82-4b8c0497155a') AND v.id = a.id) THEN
    RAISE EXCEPTION 'P1: an unsourced row is still visible';
  END IF;
  v_passed := v_passed + 1;

  SELECT count(*) INTO v_n FROM public.dish_place_associations a, LATERAL public.visible_associations_for_dish(a.dish_id) v
   WHERE a.id IN ('3957ce7b-a993-5c45-aff1-5e2132b71e3b', '1965f1ec-b60b-5edc-91e5-c8aa3c09f069', '04296022-16bc-521b-9cbb-e35e2032c856', 'e036ae1f-83b9-58c3-ba2a-8704458b87b7', '25fa0dd3-25bc-5fa2-86c0-578ee61396d3', '5514f155-0059-5753-ae00-bec0e328c230', '37776f9c-9b34-56ff-8b93-06835319f4b7', '08ba9901-106a-5e6a-ac29-4e295769337c', 'da021c15-bbe2-549c-aaad-10561fa40e6a', '19062d4e-1836-5207-83f5-69c5c13dcfc9', '171497f9-2fc3-56fc-998f-596b948015c1', '18f93f9c-68f3-5c6f-99b6-b7e6248ab2c2', 'fb64329e-70eb-5ef2-958a-bf21e25802e1', 'b103548a-9eba-55cb-8f71-6300a22e3990', '3e022c28-7d6e-5bd8-8411-19287101631c', '111fd5a4-7747-5f61-9ff9-288e35f300d2', '069990a2-0643-57bf-8bef-47aaab2e7577', 'cebf0f57-16d6-590d-980b-68beb9e23cdb', '43732a12-f1d4-5a7b-b639-3dbb06be519e') AND v.id = a.id
     AND EXISTS (SELECT 1 FROM public.association_sources s JOIN public.sources src ON src.id = s.source_id
                  WHERE s.association_id = a.id AND src.source_class IN ('S1','S2','S3','S4','S5'));
  IF v_n <> 19 THEN RAISE EXCEPTION 'P2: % of 19 sourced places are visible', v_n; END IF;
  v_passed := v_passed + 1;

  IF EXISTS (SELECT 1 FROM public.dish_place_associations
              WHERE id IN ('3957ce7b-a993-5c45-aff1-5e2132b71e3b', '1965f1ec-b60b-5edc-91e5-c8aa3c09f069', '04296022-16bc-521b-9cbb-e35e2032c856', 'e036ae1f-83b9-58c3-ba2a-8704458b87b7', '25fa0dd3-25bc-5fa2-86c0-578ee61396d3', '5514f155-0059-5753-ae00-bec0e328c230', '37776f9c-9b34-56ff-8b93-06835319f4b7', '08ba9901-106a-5e6a-ac29-4e295769337c', 'da021c15-bbe2-549c-aaad-10561fa40e6a', '19062d4e-1836-5207-83f5-69c5c13dcfc9', '171497f9-2fc3-56fc-998f-596b948015c1', '18f93f9c-68f3-5c6f-99b6-b7e6248ab2c2', 'fb64329e-70eb-5ef2-958a-bf21e25802e1', 'b103548a-9eba-55cb-8f71-6300a22e3990', '3e022c28-7d6e-5bd8-8411-19287101631c', '111fd5a4-7747-5f61-9ff9-288e35f300d2', '069990a2-0643-57bf-8bef-47aaab2e7577', 'cebf0f57-16d6-590d-980b-68beb9e23cdb', '43732a12-f1d4-5a7b-b639-3dbb06be519e') AND relationship_type = 'historical_emergence') THEN
    RAISE EXCEPTION 'P3: a place is called the origin';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS281_PLACES_WITH_A_SOURCE_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
