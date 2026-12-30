-- gus-269: pizza, the page of the whole family, as a DRAFT; and the
-- ingredients of pizza-margherita.
--
-- WHAT THIS IS
-- ------------
-- One new dish, `pizza`, with its names, texts, place, three main sources and
-- the link to `pizza-margherita`. Its history, disputes and forms come from
-- docs/bundles/pizza.depth.yaml, applied after it. The row is a draft: not in
-- the API, the sitemap or the search. It goes public in a last, separate step.
--
-- VISIBLE AT ONCE, on the published page of pizza-margherita, which has no
-- ingredients today:
--   * twelve ingredients from the rules of the Neapolitan pizza makers;
--   * "Beer or southern Italian red/white wine" goes: the rules it names as its
--     source mention neither;
--   * the tags "smoky" and "charred" go: the same rules want a golden-brown
--     edge without burned spots.
--
-- WHAT IT DOES NOT DO
-- -------------------
--   * It does not change the text of pizza-margherita, nor its photo.
--   * It names no origin. Italy is an established tradition, with a source.
--   * It invents no quantities, times or serving profile.
--
-- THE CATALOGUE. An ingredient that live already has under one of the names
-- listed below is used as it is; only a missing one is created, as a draft.
--
-- THE GUARD is the live row of pizza-margherita, by id and slug. If a dish called
-- pizza exists that this file did not make, or pizza-margherita has
-- ingredients already, it stops.
--
-- Rollback: db/migrations/rollback/gus-269-pizza-family-draft.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  c_child CONSTANT uuid := '58854b46-fa55-441e-b53b-c24bd4f70118';
  c_dish  CONSTANT uuid := 'cb0d0992-ad84-507c-b560-34ce99f23057';
  v_geo     uuid;
  v_type    uuid;
  v_new     boolean;
  v_n       integer;
  v_changed integer := 0;
  v_passed  integer := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.dishes WHERE id = c_child AND slug = 'pizza-margherita') THEN
    RAISE NOTICE 'gus-269: the live pizza-margherita page is not in this database -- skipped cleanly';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM public.dishes WHERE slug = 'pizza' AND id <> c_dish) THEN
    RAISE EXCEPTION 'gus-269: a dish called pizza exists already, under another id';
  END IF;

  -- Everything the new rows point at must exist BEFORE anything is written.
  SELECT id INTO v_geo FROM public.geo_entities WHERE iso_code = 'IT' AND entity_type = 'country';
  SELECT id INTO v_type FROM public.relation_types WHERE slug = 'regional_variant_of';
  IF v_geo IS NULL OR v_type IS NULL
     OR (SELECT count(*) FROM public.dish_families WHERE slug = 'bread') <> 1
     OR (SELECT count(*) FROM public.dish_cuisines WHERE slug = 'italian') <> 1
     OR (SELECT count(*) FROM public.dish_courses WHERE slug = 'main-course') <> 1
     OR (SELECT count(*) FROM public.dish_techniques WHERE slug = 'baking') <> 1 THEN
    RAISE EXCEPTION 'gus-269: the country, the relation type, or a category it needs is missing';
  END IF;

  -- 1. THE DISH, as a draft. A second run leaves it alone, also when it has
  --    been published in the meantime.
  --    No point on the map: the evidence places the family in a country,
  --    not in a city. Its forms carry their own places.
  INSERT INTO public.dishes
    (id, canonical_name, slug, short_description, long_description, origin_geo_id, origin_location,
     status, content_type, entity_role, modeling_pattern, divergence_tier, divergence_evidence_status)
  VALUES (c_dish, $gus269$Pizza$gus269$, 'pizza',
     $gus269$A flat piece of leavened wheat dough, topped and baked: in Naples a soft round with a raised edge, in Rome also a thin round or a large tray. Tomato, mozzarella and basil make a Margherita. Italian cooks have used the word pizza for sweet cakes and tarts too, and the oldest record read here, a lease from Gaeta, dates from May 997.$gus269$,
     $gus269$The word has covered more than one kind of food. In 997 a watermill near Gaeta was leased for a yearly rent that included twenty-four pizze, twelve at Christmas and twelve at Easter. A Naples cookbook of 1847 bakes a pizza of chocolate and almonds. In 1891 Pellegrino Artusi gave the name to two sweet tarts.

The savoury pizza of Naples is described in detail by 1858. Emmanuele Rocco names one kind with oil, garlic and oregano, and one with cheese, lard and basil; tomato comes on only now and then. In 1884 Matilde Serao writes of slices sold in the street for one soldo. Older still is a list of 54 pizzerias from 1807, found in the State Archive of Naples and reported by Donatella Mattozzi.

For New York, Peter Regas's research names a pizzeria of 1894. In 1953 the magazine Collier's counted at least 15,000 in the United States. By the end of the 1960s there were pizzerias in Tokyo, London, Melbourne and Sweden. Some places changed the dish: ham and pineapple in Ontario, kebab in Sweden, and in Japan a base of pounded rice cake instead of dough.$gus269$,
     v_geo, NULL, 'draft', 'dish', 'HUB', 'UMBRELLA_PARENT_WITH_CHILD_ENTITIES', 1, 'unevidenced')
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_new := v_n = 1;
  v_changed := v_changed + v_n;

  IF NOT v_new THEN
    RAISE NOTICE 'gus-269: the dish is here already; nothing is written over it';
  ELSE
    IF EXISTS (SELECT 1 FROM public.dish_ingredients WHERE dish_id = c_child) THEN
      RAISE EXCEPTION 'gus-269: pizza-margherita has ingredients already; not the page I know';
    END IF;
    INSERT INTO public.description_sentences (id, dish_id, field, locale, position, text) VALUES
    ('6ae80f83-8e3f-5b87-9568-3926971a89c8', c_dish, 'short', 'en', 1, $gus269$A flat piece of leavened wheat dough, topped and baked: in Naples a soft round with a raised edge, in Rome also a thin round or a large tray. $gus269$),
    ('f0a9d28c-278a-5091-b60e-4387438565e5', c_dish, 'short', 'en', 2, $gus269$Tomato, mozzarella and basil make a Margherita. $gus269$),
    ('81d18545-fc0c-55bc-87d6-d8710dd2a21b', c_dish, 'short', 'en', 3, $gus269$Italian cooks have used the word pizza for sweet cakes and tarts too, and the oldest record read here, a lease from Gaeta, dates from May 997.$gus269$),
    ('feccb6e8-ebdb-5eb2-b9b0-31360b8ff753', c_dish, 'long', 'en', 1, $gus269$The word has covered more than one kind of food. $gus269$),
    ('be3531c6-6768-56d2-925c-73b4c3145aad', c_dish, 'long', 'en', 2, $gus269$In 997 a watermill near Gaeta was leased for a yearly rent that included twenty-four pizze, twelve at Christmas and twelve at Easter. $gus269$),
    ('1fd418d1-5e6f-556b-9787-fbfe4e603f4e', c_dish, 'long', 'en', 3, $gus269$A Naples cookbook of 1847 bakes a pizza of chocolate and almonds. $gus269$),
    ('5923079e-8bec-5e2e-92e5-213fcb61b103', c_dish, 'long', 'en', 4, $gus269$In 1891 Pellegrino Artusi gave the name to two sweet tarts.

$gus269$),
    ('c0537fef-b7d7-5dde-b6a6-703b88efacc4', c_dish, 'long', 'en', 5, $gus269$The savoury pizza of Naples is described in detail by 1858. $gus269$),
    ('c934c0af-2d50-5eb7-9a10-38459476863f', c_dish, 'long', 'en', 6, $gus269$Emmanuele Rocco names one kind with oil, garlic and oregano, and one with cheese, lard and basil; tomato comes on only now and then. $gus269$),
    ('4c6d226c-d234-5bfd-bbb6-e163d62ae213', c_dish, 'long', 'en', 7, $gus269$In 1884 Matilde Serao writes of slices sold in the street for one soldo. $gus269$),
    ('85ccfbc6-293f-5d2e-92ef-530de6f70f22', c_dish, 'long', 'en', 8, $gus269$Older still is a list of 54 pizzerias from 1807, found in the State Archive of Naples and reported by Donatella Mattozzi.

$gus269$),
    ('27d3a319-4531-52a0-ad6b-b1a3a1acec89', c_dish, 'long', 'en', 9, $gus269$For New York, Peter Regas's research names a pizzeria of 1894. $gus269$),
    ('28cd92e7-63d0-538d-9bf1-94913272ddb9', c_dish, 'long', 'en', 10, $gus269$In 1953 the magazine Collier's counted at least 15,000 in the United States. $gus269$),
    ('3e468938-290a-5270-a55b-11d528b514cc', c_dish, 'long', 'en', 11, $gus269$By the end of the 1960s there were pizzerias in Tokyo, London, Melbourne and Sweden. $gus269$),
    ('461c116d-437e-569a-88a8-5e87914fcdf0', c_dish, 'long', 'en', 12, $gus269$Some places changed the dish: ham and pineapple in Ontario, kebab in Sweden, and in Japan a base of pounded rice cake instead of dough.$gus269$);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;

    INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary) VALUES
      (c_dish, 'it', 'Latn', $gus269$pizza$gus269$, 'endonym', true),
      (c_dish, 'en', 'Latn', $gus269$Pizza$gus269$, 'exonym', true),
      (c_dish, 'de', 'Latn', $gus269$Pizza$gus269$, 'exonym', true),
      (c_dish, 'fr', 'Latn', $gus269$pizza$gus269$, 'exonym', true),
      (c_dish, 'es', 'Latn', $gus269$pizza$gus269$, 'exonym', true),
      (c_dish, 'pt', 'Latn', $gus269$pizza$gus269$, 'exonym', true),
      (c_dish, 'id', 'Latn', $gus269$piza$gus269$, 'exonym', true),
      (c_dish, 'el', 'Grek', $gus269$πίτσα$gus269$, 'exonym', true),
      (c_dish, 'ru', 'Cyrl', $gus269$пицца$gus269$, 'exonym', true),
      (c_dish, 'ar', 'Arab', $gus269$بيتزا$gus269$, 'exonym', true),
      (c_dish, 'ja', 'Jpan', $gus269$ピザ$gus269$, 'exonym', true);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;

    INSERT INTO public.dish_dish_families (dish_id, value_id, is_primary) SELECT c_dish, id, true FROM public.dish_families WHERE slug = 'bread';
    INSERT INTO public.dish_dish_cuisines (dish_id, value_id, is_primary) SELECT c_dish, id, true FROM public.dish_cuisines WHERE slug = 'italian';
    INSERT INTO public.dish_dish_courses (dish_id, value_id) SELECT c_dish, id FROM public.dish_courses WHERE slug = 'main-course';
    INSERT INTO public.dish_dish_techniques (dish_id, value_id) SELECT c_dish, id FROM public.dish_techniques WHERE slug = 'baking';
    v_changed := v_changed + 4;

    -- 2. THE INGREDIENTS of pizza-margherita.
    CREATE TEMP TABLE gus269_ing (position integer, name text, slugs text[], category text, optional boolean, note text) ON COMMIT DROP;
    INSERT INTO gus269_ing VALUES
    (1, $gus269$Wheat flour$gus269$, ARRAY['wheat-flour'], 'cereal-and-cereal-like-flours', false, $gus269$Type 00 or 0.$gus269$),
    (2, $gus269$Water$gus269$, ARRAY['water', 'drinking-water'], 'liquid', false, NULL::text),
    (3, $gus269$Salt$gus269$, ARRAY['table-salt', 'salt', 'sea-salt'], 'seasonings', false, $gus269$Coarse sea salt is preferred.$gus269$),
    (4, $gus269$Yeast$gus269$, ARRAY['yeast', 'brewers-yeast', 'bakers-yeast'], 'major-isolated-ingredients-additives-flavours-baking-and-processing-aids', false, $gus269$Fresh or dry.$gus269$),
    (5, $gus269$Tomato$gus269$, ARRAY['tomato'], 'produce', false, $gus269$Peeled and crushed by hand, or fresh and chopped.$gus269$),
    (6, $gus269$Mozzarella$gus269$, ARRAY['mozzarella', 'fresh-mozzarella'], 'fresh-uncured-cheese', false, $gus269$Or fior di latte.$gus269$),
    (7, $gus269$Basil$gus269$, ARRAY['basil', 'fresh-basil'], 'aromatic-herbs', false, $gus269$Fresh leaves.$gus269$),
    (8, $gus269$Olive oil$gus269$, ARRAY['olive-oil'], 'vegetable-fats-and-oils-edible', false, $gus269$Extra virgin, poured on before baking.$gus269$),
    (9, $gus269$Grated cheese$gus269$, ARRAY['grated-cheese'], 'cheese', true, $gus269$A hard cheese; the rules do not say which.$gus269$),
    (10, $gus269$Wheat flour type 1$gus269$, ARRAY['wheat-flour-type-1'], 'cereal-and-cereal-like-flours', true, $gus269$A little, in the dough.$gus269$),
    (11, $gus269$Sourdough starter$gus269$, ARRAY['sourdough-starter', 'sourdough'], 'major-isolated-ingredients-additives-flavours-baking-and-processing-aids', true, $gus269$Instead of yeast.$gus269$),
    (12, $gus269$Semolina$gus269$, ARRAY['semolina'], 'semolina', true, $gus269$For shaping.$gus269$);
    INSERT INTO public.ingredients (canonical_name, slug, category, status, created_by)
    SELECT x.name, x.slugs[1], x.category, 'draft', 'gus-269' FROM gus269_ing x
     WHERE NOT EXISTS (SELECT 1 FROM public.ingredients i WHERE i.slug = ANY (x.slugs));
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;
    RAISE NOTICE 'gus-269: % ingredient(s) added to the catalogue, % found there', v_n, 12 - v_n;
    INSERT INTO public.dish_ingredients (dish_id, ingredient_id, position, is_optional, role, preparation_note)
    SELECT c_child, (SELECT i.id FROM public.ingredients i WHERE i.slug = ANY (x.slugs) ORDER BY array_position(x.slugs, i.slug) LIMIT 1),
           x.position, x.optional, CASE WHEN x.optional THEN 'optional' ELSE 'core' END, x.note
      FROM gus269_ing x;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;

    -- 3. THE SOURCES these rows need. The bundle declares the same rows.
    INSERT INTO public.sources (id, source_type, title, url, year, language, citation_text, source_class) VALUES
    ('b01baa3c-f18f-5a70-8877-eeaa7119cd4d', 'web', $gus269$Codex diplomaticus Cajetanus — a lease of May 997$gus269$, $gus269$https://archive.org/details/00073451bsb$gus269$, 1887, 'la', $gus269$Codex diplomaticus Cajetanus, vol. 1. Montecassino, 1887. Doc. XCVI, pp. 179–181.$gus269$, 'S1'),
    ('13ecca42-7ac4-5ee2-b45a-682a295533d9', 'web', $gus269$Emmanuele Rocco, Il pizzajuolo$gus269$, $gus269$https://archive.org/details/rcin.org.pl.WA248_143354_F-24166-2_neapol2_o_116709$gus269$, 1858, 'it', $gus269$Rocco, Emmanuele. “Il pizzajuolo.” In Usi e costumi di Napoli, ed. Francesco de Bourcard, vol. 2, 1858, pp. 123–127.$gus269$, 'S1'),
    ('088ef141-1724-5521-a370-b7475b571410', 'web', $gus269$Herbert Mitgang, For the Love of Pizza (Collier's)$gus269$, $gus269$https://archive.org/details/1-colliers-v-131-n-10-1953-03-07-0065$gus269$, 1953, 'en', $gus269$Mitgang, Herbert. “For the Love of Pizza.” Collier's 131, no. 10, 7 March 1953, pp. 66–69.$gus269$, 'S1'),
    ('9e33d3fd-4772-5547-ba6a-55bef9f1da64', 'web', $gus269$Art of Neapolitan 'Pizzaiuolo' — UNESCO Intangible Cultural Heritage$gus269$, $gus269$https://ich.unesco.org/en/RL/art-of-neapolitan-pizzaiuolo-00722$gus269$, 2017, 'en', $gus269$Art of Neapolitan 'Pizzaiuolo', Representative List of the Intangible Cultural Heritage of Humanity, UNESCO$gus269$, 'S3'),
    ('fbc0cba7-1c17-5dd6-8eed-5b5586fc319c', 'web', $gus269$AVPN International Regulations — Regulations for obtaining use of the collective trade mark Verace Pizza Napoletana (Il Disciplinare)$gus269$, $gus269$https://www.pizzanapoletana.org/public/pdf/Disciplinare-2024-ENG.pdf$gus269$, 2024, 'en', $gus269$AVPN International Regulations (Il Disciplinare), Associazione Verace Pizza Napoletana$gus269$, 'S3')
    ON CONFLICT (id) DO NOTHING;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;
    INSERT INTO public.citations (id, source_id, target_type, target_id, claim_text, location) VALUES
    ('904be660-7667-5d2c-b59a-4508622cf571', 'b01baa3c-f18f-5a70-8877-eeaa7119cd4d', 'dish', c_dish, $gus269$The oldest record read here, a lease from Gaeta, May 997.$gus269$, $gus269$duodecim pizze et una spatula de porco; et unum lumbulum;$gus269$),
    ('9352a7c0-34a8-55e8-8a2c-11ef640743f5', '13ecca42-7ac4-5ee2-b45a-682a295533d9', 'dish', c_dish, $gus269$The savoury pizza of Naples in 1858: oil, garlic and oregano, or cheese, lard and basil.$gus269$, $gus269$Le pizze più ordinarie, dette coll'aglio e l'oglio$gus269$),
    ('32f2bab2-4dd8-5fbb-ac0a-612b2394619d', '088ef141-1724-5521-a370-b7475b571410', 'dish', c_dish, $gus269$At least 15,000 pizzerias in the United States in 1953.$gus269$, $gus269$There are at least 15,000 pizzerias in the United States which bake and sell pizza on the premises$gus269$),
    ('435de0b0-fc13-5444-92f3-9c993db363f2', 'fbc0cba7-1c17-5dd6-8eed-5b5586fc319c', 'dish', c_child, $gus269$The ingredients of a pizza Margherita, with amounts.$gus269$, $gus269$Buffalo or cow mozzarella/ fiordilatte 80 – 100 g$gus269$);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;

    -- 4. THE PLACE, and the link to pizza-margherita.
    INSERT INTO public.dish_place_associations
      (id, dish_id, relationship_type, entity_kind, entity_id, explanation, provenance,
       evidence_status, research_outcome, review_state, publication_state)
    VALUES ('57717265-71b4-5256-a586-dc81a99d2829', c_dish, 'established_tradition', 'place', v_geo,
       $gus269$The craft of the pizza makers of Naples is on UNESCO’s list of intangible heritage.$gus269$, 'editorial',
       'evidenced', 'completed', 'accepted', 'published');
    INSERT INTO public.association_sources (association_id, source_id, locator, is_primary)
    VALUES ('57717265-71b4-5256-a586-dc81a99d2829', '9e33d3fd-4772-5547-ba6a-55bef9f1da64', $gus269$The element originates in Naples, the capital of the Campania Region, where about 3,000 Pizzaiuoli now live and perform.$gus269$, true);
    INSERT INTO public.dish_relations (id, from_dish_id, to_dish_id, relation_type, relation_type_id, reason, is_symmetric, status, direction_known)
    VALUES ('4741db0d-bf3e-5f12-87ee-e9271ffc01b9', c_dish, c_child, 'regional_variant_of', v_type,
       $gus269$The Neapolitan form with tomato, mozzarella and basil.$gus269$, false, 'active', true);
    v_changed := v_changed + 3;
  END IF;

  -- 5. WRONG on pizza-margherita today, against its own source.
  UPDATE public.dish_sensory_profiles SET flavor_tags = array_remove(flavor_tags, 'smoky'), texture_tags = array_remove(texture_tags, 'smoky'), updated_at = now()
   WHERE dish_id = c_child AND ('smoky' = ANY (flavor_tags) OR 'smoky' = ANY (texture_tags));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dish_sensory_profiles SET flavor_tags = array_remove(flavor_tags, 'charred'), texture_tags = array_remove(texture_tags, 'charred'), updated_at = now()
   WHERE dish_id = c_child AND ('charred' = ANY (flavor_tags) OR 'charred' = ANY (texture_tags));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  -- The rules it names as its source mention neither beer nor wine.
  DELETE FROM public.dish_accompaniments WHERE id = '0d2a774e-cb7a-4c29-9222-f9730ada35ca' AND dish_id = c_child AND label = $gus269$Beer or southern Italian red/white wine$gus269$;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  RAISE NOTICE 'gus-269: % row(s) landed this run', v_changed;

  -- THE PROOFS. Each one raises, so a failure rolls everything back.
  IF v_new AND (SELECT status FROM public.dishes WHERE id = c_dish) <> 'draft' THEN
    RAISE EXCEPTION 'P1: the new dish is visible';
  END IF;
  v_passed := v_passed + 1;

  IF v_new AND ((SELECT count(*) FROM public.dish_ingredients WHERE dish_id = c_child) <> 12
                OR EXISTS (SELECT 1 FROM public.dish_ingredients WHERE dish_id = c_dish)) THEN
    RAISE EXCEPTION 'P2: the ingredient list is not complete, or stands on the wrong page';
  END IF;
  v_passed := v_passed + 1;

  IF EXISTS (SELECT 1 FROM public.dishes d WHERE d.id = c_dish
              AND (d.short_description IS DISTINCT FROM (SELECT string_agg(s.text, '' ORDER BY s.position) FROM public.description_sentences s
                     WHERE s.dish_id = c_dish AND s.field::text = 'short' AND s.locale = 'en')
                OR d.long_description IS DISTINCT FROM (SELECT string_agg(s.text, '' ORDER BY s.position) FROM public.description_sentences s
                     WHERE s.dish_id = c_dish AND s.field::text = 'long' AND s.locale = 'en'))) THEN
    RAISE EXCEPTION 'P3: the texts disagree with their sentences';
  END IF;
  v_passed := v_passed + 1;

  IF NOT EXISTS (SELECT 1 FROM public.dish_relations WHERE from_dish_id = c_dish AND to_dish_id = c_child AND relation_type = 'regional_variant_of') THEN
    RAISE EXCEPTION 'P4: the link to pizza-margherita is missing';
  END IF;
  v_passed := v_passed + 1;

  IF EXISTS (SELECT 1 FROM public.dish_place_associations WHERE dish_id = c_dish AND relationship_type = 'historical_emergence') THEN
    RAISE EXCEPTION 'P5: a place is called the origin';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS269_PIZZA_FAMILY_DRAFT_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
