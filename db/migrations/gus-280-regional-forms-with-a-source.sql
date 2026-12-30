-- gus-280: the regional forms of empanada and soto ayam get a source.
--
-- THE DEFECT
-- ----------
-- Migration 0078 wrote five notes without a source: three for empanada, two
-- for soto ayam. The page marks them as unverified. Some of it is wrong or
-- not found anywhere: the Argentine note mixes Salta and Tucuman (potato
-- belongs to Salta only), and nothing we read says that koya thickens the
-- broth or that Soto Kudus has sweet soy sauce.
--
-- WHAT CHANGES
-- ------------
--   1. Four sources come in.
--   2. The five notes say what their source says, and carry it with a quote.
--      The Colombian note is about Cali, because its source is.
--   3. The summaries at the top of both pages say the same.
--   4. The notes get ids made from a key, the way the importer makes them, so
--      that a later bundle can declare the same notes. The importer never
--      deletes; an old row in the same place blocks a bundle (see gus-278).
--
-- The study on soto (Canrea Journal 2023) has the id it has in the bundle of
-- the soto family page, which will find it here.
--
-- Rollback: db/migrations/rollback/gus-280-regional-forms-with-a-source.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
  v_passed  integer := 0;
BEGIN
  CREATE TEMP TABLE gus280 (old_id uuid, new_id uuid, dish uuid, src uuid, w0 text, h0 text, p0 text, r0 text, w1 text, h1 text, p1 text, r1 text, loc text) ON COMMIT DROP;
  INSERT INTO gus280 VALUES
    ('021761a9-43f2-4e54-b03b-2fcf81528f2a'::uuid, 'dd8abba2-0722-5a96-9aa0-cfe40d1f15a0'::uuid, '3ff7bd06-8c52-5d00-82c9-ae416e111690'::uuid, '750808f6-9744-5035-bc12-40876415d7e0'::uuid,
      $gus280$Large rectangular or round double-crusted baked pie made with olive-oil or lard yeast dough and filled with tuna, pork, or shellfish in onion-pepper sofrito, cut into squares.$gus280$, $gus280$Baked whole in a large tray rather than folded into individual hand pies.$gus280$, $gus280$Tender, savory bread-like crust soaked with paprika-onion sofrito.$gus280$, $gus280$Galicia$gus280$,
      $gus280$One large pie, baked on an oven tray: a sheet of dough, the filling spread over it, and a second sheet on top with the edges closed. Meat, fish or seafood goes in, on a base of fried onion, green pepper and tomato.$gus280$, $gus280$Oil from frying the vegetables is kneaded into the dough.$gus280$, NULL, $gus280$Galicia$gus280$, $gus280$se estira la mitad de la masa y se coloca como base en una placa de horno … se tapa con la otra mitad y se cierran los bordes.$gus280$), -- empanada:p-empanada-gallega
    ('2fdb5cfa-0029-4ac3-8d00-4912a78d0aa5'::uuid, 'ae5ba960-775c-5022-84b0-46a6e4abaed1'::uuid, '3ff7bd06-8c52-5d00-82c9-ae416e111690'::uuid, 'bb17ce8e-f3e2-5393-a051-8b4e5d46b3f7'::uuid,
      $gus280$Individual half-moon wheat pastry sealed with a decorative crimped edge (repulgue) and filled with knife-cut beef, cumin, paprika, boiled egg, and potato or scallion.$gus280$, $gus280$Baked in a hot clay oven (horno de barro) or fried in beef tallow.$gus280$, $gus280$Juicy, spiced knife-cut beef inside a crisp-tender crimped pocket.$gus280$, $gus280$Salta & Tucumán$gus280$,
      $gus280$Meat cut with a knife, not minced. In Salta potato and spring onion go in. In Tucumán it is plenty of white onion, boiled egg, spring onion and cumin, in a thicker dough.$gus280$, $gus280$Salta bakes them in a clay oven by tradition. In Tucumán they are fried or baked.$gus280$, $gus280$So juicy that people in Salta say you eat them with your legs apart.$gus280$, $gus280$Salta & Tucumán$gus280$, $gus280$jugoso relleno de carne cortada a cuchillo, papa, cebolla de verdeo y especias … las tucumanas se caracterizan por tener carne cortada a cuchillo, cebolla blanca abundante, huevo duro, verdeo y comino$gus280$), -- empanada:p-empanada-salta-tucuman
    ('90df8127-b527-4130-9bb4-2d3936a4a6f6'::uuid, '2f0491ef-d5ac-5928-9673-d2c89d0cea70'::uuid, '3ff7bd06-8c52-5d00-82c9-ae416e111690'::uuid, '37ce7ed2-ce2d-5ebd-9817-f0a7002b6e5c'::uuid,
      $gus280$Deep-fried handheld crescent formed from precooked yellow cornmeal (masarepa) rather than wheat flour, filled with shredded beef and seasoned potato, served with fresh ají.$gus280$, $gus280$Pressed corn dough folded around beef-potato guiso and deep-fried until blistered and crisp.$gus280$, $gus280$Shatteringly crisp toasted-corn shell with savory soft filling and bright herb-chili ají.$gus280$, $gus280$Andean & Caribbean Colombia$gus280$,
      $gus280$A half-moon of maize dough, filled with potato, meat and hogao, a cooked seasoning.$gus280$, $gus280$Fried until the edge is crisp. Homemade ají goes with it.$gus280$, NULL, $gus280$Cali$gus280$, $gus280$hecha de maíz con bordes crujientes, rellena de hogao, carne y papa$gus280$), -- empanada:p-empanada-colombia
    ('c8025d3b-458a-4855-bca5-64e548d0121a'::uuid, '81a35868-df78-586e-b172-3b7fbd941b3c'::uuid, 'ba0f4361-a550-5865-b954-974e77a9ba6f'::uuid, '2ad87981-577e-5b04-ab7f-1185cf9fa5e3'::uuid,
      $gus280$Golden turmeric chicken broth enriched at the table with koya — a finely ground powder of fried prawn crackers (kerupuk udang) and crispy garlic.$gus280$, $gus280$Chicken simmered with turmeric, candlenut, lemongrass, and lime leaf; koya stirred into the hot bowl thickens and deepens the broth.$gus280$, $gus280$Savory, slightly thickened golden broth with pronounced roasted-garlic and prawn umami.$gus280$, $gus280$Lamongan, East Java$gus280$,
      $gus280$Yellow broth, usually served with a sprinkle of powdered prawn crackers, often called koya.$gus280$, NULL, NULL, $gus280$Lamongan, East Java$gus280$, $gus280$Soto with yellow soup is Soto Lamongan. … this Soto is usually served with a sprinkle of shrimp cracker powder, often called koya powder.$gus280$), -- soto-ayam:p-soto-lamongan
    ('bc62bf1f-8494-45b4-b5a6-dc815105d2b0'::uuid, 'ec971468-e067-5252-9221-ae136f88f275'::uuid, 'ba0f4361-a550-5865-b954-974e77a9ba6f'::uuid, '2ad87981-577e-5b04-ab7f-1185cf9fa5e3'::uuid,
      $gus280$Light, transparent, gently spiced broth served in petite porcelain bowls with rice already inside (campur), bean sprouts, fried garlic, and sweet soy sauce.$gus280$, $gus280$Simmered without heavy candlenut or koya, keeping the broth delicate and clear.$gus280$, $gus280$Clean, fragrant, lightly sweet-savory broth in small traditional portions.$gus280$, $gus280$Kudus, Central Java$gus280$,
      $gus280$The rice is mixed straight into the soup instead of being served beside it.$gus280$, NULL, NULL, $gus280$Kudus, Central Java$gus280$, $gus280$served separately or mixed directly into the soup such as in Soto Kudus.$gus280$); -- soto-ayam:p-soto-kudus

  -- THE GUARD: the five live notes, under the old ids or the new ones.
  SELECT count(*) INTO v_n FROM public.dish_practice_notes n JOIN gus280 g ON n.dish_id = g.dish AND n.id IN (g.old_id, g.new_id);
  IF v_n = 0 THEN
    RAISE NOTICE 'gus-280: none of the live notes is in this database -- skipped cleanly';
    RETURN;
  ELSIF v_n <> 5 THEN
    RAISE EXCEPTION 'gus-280: found % of the five notes', v_n;
  END IF;

  INSERT INTO public.sources (id, source_type, title, year, publisher, url, citation_text, language, source_class) VALUES
    ('750808f6-9744-5035-bc12-40876415d7e0', 'web', $gus280$Las empanadas gallegas$gus280$, 2004, $gus280$Eroski Consumer$gus280$, $gus280$https://www.consumer.es/alimentacion/las-empanadas-gallegas.html$gus280$, $gus280$Eroski Consumer. “Las empanadas gallegas.” 19 October 2004.$gus280$, 'es', 'S4'),
    ('bb17ce8e-f3e2-5393-a051-8b4e5d46b3f7', 'web', $gus280$Sabores del Norte: una guía gastronómica para recorrer el Norte argentino$gus280$, 2026, $gus280$Visit Argentina$gus280$, $gus280$https://www.argentina.travel/es/novedades/sabores-del-norte-una-guia-gastronomica-para-recorrer-el-norte-argentino$gus280$, $gus280$Visit Argentina. “Sabores del Norte: una guía gastronómica para recorrer el Norte argentino.” 21 January 2026.$gus280$, 'es', 'S3'),
    ('37ce7ed2-ce2d-5ebd-9817-f0a7002b6e5c', 'web', $gus280$Una mirada al delicioso mundo de su majestad, la empanada$gus280$, 2019, $gus280$El País (Cali)$gus280$, $gus280$https://www.elpais.com.co/entretenimiento/una-mirada-al-delicioso-mundo-de-su-majestad-la-empanada.html$gus280$, $gus280$Martínez, Valeria. “Una mirada al delicioso mundo de su majestad, la empanada.” El País (Cali), 18 February 2019.$gus280$, 'es', 'S5'),
    ('2ad87981-577e-5b04-ab7f-1185cf9fa5e3', 'web', $gus280$Cempaka et al., Characteristics of Soto$gus280$, 2023, NULL, $gus280$https://doi.org/10.20956/canrea.v6i1.680$gus280$, $gus280$Cempaka, Laras, et al. “Characteristics of Soto, an ethnic food that reflects Indonesian diversity.” Canrea Journal 6, no. 1, 2023.$gus280$, 'en', 'S2')
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- Only a note that still has the old text is changed.
  UPDATE public.dish_practice_notes n
     SET id = g.new_id, source_id = g.src, locator = g.loc, what_changes = g.w1, how_achieved = g.h1,
         what_is_perceived = g.p1, region = g.r1, updated_at = now()
    FROM gus280 g
   WHERE n.id = g.old_id AND n.dish_id = g.dish AND n.source_id IS NULL
     AND n.what_changes = g.w0 AND n.how_achieved IS NOT DISTINCT FROM g.h0
     AND n.what_is_perceived IS NOT DISTINCT FROM g.p0 AND n.region IS NOT DISTINCT FROM g.r0;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  UPDATE public.dishes SET disambiguation_summary = $gus280$Three regional forms stand side by side here. In Galicia an empanada is one large pie, baked on an oven tray. In Salta and Tucumán, in the north of Argentina, it is a juicy pie with meat cut by knife. In Colombia it is a fried half-moon of maize dough.$gus280$, updated_at = now()
   WHERE id = '3ff7bd06-8c52-5d00-82c9-ae416e111690' AND disambiguation_summary = $gus280$Empanada spans two fundamentally different formats across Iberia and Latin America: Galicia's large baked yeast-dough pie sliced into squares vs. handheld individual turnovers in Argentina (wheat pastry, crimped repulgue) and Colombia (crisp fried cornmeal masa).$gus280$;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes SET disambiguation_summary = $gus280$Two regional forms stand side by side here. Soto Lamongan has a yellow broth and is usually served with powdered prawn crackers. In Soto Kudus the rice is mixed straight into the soup.$gus280$, updated_at = now()
   WHERE id = 'ba0f4361-a550-5865-b954-974e77a9ba6f' AND disambiguation_summary = $gus280$Across Java, Soto Ayam shifts in broth clarity, thickener, and bowl scale: East Javanese Soto Lamongan thickens its golden turmeric broth with savory koya (prawn-cracker and fried-garlic powder), whereas Central Javanese Soto Kudus serves a light, clear aromatic broth in small bowls.$gus280$;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  RAISE NOTICE 'gus-280: % change(s) landed this run', v_changed;

  -- THE PROOFS. Each one raises, so a failure rolls everything back.
  IF (SELECT count(*) FROM public.dish_practice_notes n JOIN gus280 g ON n.id = g.new_id AND n.dish_id = g.dish
       WHERE n.source_id = g.src AND n.locator = g.loc AND n.what_changes = g.w1) <> 5 THEN
    RAISE EXCEPTION 'P1: not all five notes have the new text and its source; were they edited?';
  END IF;
  v_passed := v_passed + 1;

  IF EXISTS (SELECT 1 FROM public.dish_practice_notes n JOIN gus280 g ON n.dish_id = g.dish WHERE n.source_id IS NULL) THEN
    RAISE EXCEPTION 'P2: a note without a source is left on one of the two pages';
  END IF;
  v_passed := v_passed + 1;

  IF (SELECT count(*) FROM public.dishes WHERE (id, disambiguation_summary) IN (
      ('3ff7bd06-8c52-5d00-82c9-ae416e111690', $gus280$Three regional forms stand side by side here. In Galicia an empanada is one large pie, baked on an oven tray. In Salta and Tucumán, in the north of Argentina, it is a juicy pie with meat cut by knife. In Colombia it is a fried half-moon of maize dough.$gus280$),
      ('ba0f4361-a550-5865-b954-974e77a9ba6f', $gus280$Two regional forms stand side by side here. Soto Lamongan has a yellow broth and is usually served with powdered prawn crackers. In Soto Kudus the rice is mixed straight into the soup.$gus280$))) <> 2 THEN
    RAISE EXCEPTION 'P3: a summary was edited; not the text I know';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS280_REGIONAL_FORMS_WITH_A_SOURCE_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
