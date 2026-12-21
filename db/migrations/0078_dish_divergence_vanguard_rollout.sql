-- =====================================================================
-- 0078_dish_divergence_vanguard_rollout.sql
--
-- Culinary Polysemy & Geographic Divergence — Phase 3 Vanguard Rollout.
--
-- Scales Tiers 1-4 divergence modeling, regional dish_practice_notes
-- (with structured divergence_axes JSONB), dish_locations variation
-- pins, and cross-dish historical identity edges across 10 major
-- polysemous / regionally divergent Vanguard 100 dishes:
--
--   1. laksa (Tier 3 HUB: Singapore Lemak vs. Penang Asam vs. Sarawak)
--   2. soto-ayam (Tier 2 HUB: Lamongan koya vs. Kudus clear)
--   3. rendang (Tier 2 HUB: Padang dry dedak vs. Kalio vs. Malaysian Tok)
--   4. bakso (Tier 2 HUB: Malang komplet vs. Solo beef-broth bowl)
--   5. ceviche-peruvian (Tier 2 HUB: Lima clásico vs. Piura/Chiclayo)
--   6. pho-vietnamese (Tier 2 HUB: Hà Nội clear vs. Sài Gòn herb-platter)
--   7. moussaka-greek / moussaka-levant / musakka-turkish (Tier 3 cluster
--      with symmetric historically_related dish_identities edges)
--   8. paella-valenciana (Tier 2 HUB: Huerta classic vs. coastal marisco)
--   9. empanada (Tier 3 HUB: Galician pie vs. Argentine vs. Colombian)
--  10. goulash-hungarian (Tier 2 HUB: Alföld soup vs. Central European stew)
--
-- Strictly additive & idempotent: zero deletes, zero slug renames,
-- zero redirects, zero writes to public.gus_migrations_applied (Rule 1a).
-- All divergence claims are honestly marked `unevidenced` until primary
-- S1-S5 citations are attached.
--
-- Reversible via db/migrations/rollback/0078_dish_divergence_vanguard_rollout.down.sql.
-- =====================================================================

BEGIN;

DO $$
DECLARE
  v_id uuid;
  v_greek_id uuid;
  v_levant_id uuid;
  v_turkish_id uuid;
  v_a uuid;
  v_b uuid;
  v_updated_dishes int := 0;
  v_notes_count int := 0;
  v_pins_count int := 0;
  v_pass int := 0;
  v_fail int := 0;
BEGIN
  -- ── 1. laksa (Tier 3 HUB) ────────────────────────────────────────────
  SELECT id INTO v_id FROM public.dishes WHERE slug = 'laksa' LIMIT 1;
  IF v_id IS NOT NULL THEN
    UPDATE public.dishes
       SET divergence_tier = 3,
           entity_role = 'HUB',
           modeling_pattern = 'UMBRELLA_PARENT_WITH_CHILD_ENTITIES',
           disambiguation_summary = 'Laksa is a maritime Southeast Asian noodle-soup umbrella whose broth base flips across the Malay Peninsula and Borneo: southern Laksa Lemak uses rich coconut milk, Penang Asam Laksa uses sour tamarind-mackerel broth with no coconut milk, and Sarawak Laksa builds a belacan-coriander-prawn stock.',
           divergence_evidence_status = 'unevidenced',
           updated_at = now()
     WHERE id = v_id;
    v_updated_dishes := v_updated_dishes + 1;

    INSERT INTO public.dish_practice_notes (
      dish_id, kind, sequence, dimension, label, label_local,
      what_changes, how_achieved, what_is_perceived,
      country, region, divergence_axes
    )
    VALUES
      (
        v_id, 'preparation', 1, 'regional_style',
        'Laksa Lemak / Katong Laksa (Singapore & Southern Malaysia)', 'Laksa Lemak',
        'Rich coconut-milk broth tinted orange by a pounded dried-shrimp, candlenut, galangal, and chili rempah, finished with Vietnamese coriander (daun kesum).',
        'Simmered spice paste enriched with thick coconut milk and served over thick rice noodles (often cut short in Katong style).',
        'Creamy, aromatic, gently spicy coconut broth with bright herbal lift.',
        'Singapore', 'Singapore & Johor',
        jsonb_build_object(
          'geographic_granularity', 'city_region',
          'cooking_method', 'simmered rempah coconut broth',
          'structure_assembly', 'thick rice noodles in opaque spiced coconut soup',
          'base_thickener', 'coconut milk and pounded candlenut rempah',
          'fat_sweetener_acid', 'coconut fat, dried shrimp umami, chili sambal',
          'protein_grain_nut', 'prawns, cockles, fish cake, thick rice noodles'
        )
      ),
      (
        v_id, 'preparation', 2, 'regional_style',
        'Penang Asam Laksa (Northern Malaysia)', 'Asam Laksa Pulau Pinang',
        'Sharp, sour-spicy poached-mackerel and tamarind broth with zero coconut milk, garnished with torch ginger flower (bunga kantan), mint, pineapple, and hae ko shrimp paste.',
        'Flaked boiled mackerel simmered into a tamarind-asam gelugor stock with lemongrass and polygonum leaf.',
        'Tangy, pungent, light-bodied fish broth balanced by sweet-salty fermented prawn paste.',
        'Malaysia', 'Penang',
        jsonb_build_object(
          'geographic_granularity', 'state',
          'cooking_method', 'poached-fish tamarind stock',
          'structure_assembly', 'springy rice noodles in translucent sour fish broth',
          'base_thickener', 'flaked mackerel and tamarind stock (no coconut milk)',
          'fat_sweetener_acid', 'tamarind, asam gelugor, pineapple, hae ko shrimp paste',
          'protein_grain_nut', 'flaked mackerel (kembung), rice noodles'
        )
      ),
      (
        v_id, 'preparation', 3, 'regional_style',
        'Sarawak Laksa (Borneo)', 'Laksa Sarawak',
        'Complex spiced prawn-and-chicken stock built on a roasted coriander, cumin, belacan, and lemongrass paste with only a light splash of coconut milk, served over thin rice vermicelli (bee hoon).',
        'Prawn-shell stock infused with Sarawak laksa paste, lightly enriched with coconut milk and finished with calamansi lime.',
        'Earthy, deeply savory, spiced-herbal broth rather than heavy curry or sharp tamarind.',
        'Malaysia', 'Kuching, Sarawak',
        jsonb_build_object(
          'geographic_granularity', 'state',
          'cooking_method', 'prawn-shell and roasted-spice stock',
          'structure_assembly', 'thin rice vermicelli topped with shredded omelette, chicken, and prawns',
          'base_thickener', 'belacan-coriander-tamarind prawn stock with light coconut milk',
          'fat_sweetener_acid', 'belacan, calamansi lime, tamarind, sambal belacan',
          'protein_grain_nut', 'prawns, shredded chicken, egg strips, bee hoon'
        )
      )
    ON CONFLICT (dish_id, kind, dimension, sequence) DO UPDATE
      SET label = EXCLUDED.label,
          label_local = EXCLUDED.label_local,
          what_changes = EXCLUDED.what_changes,
          how_achieved = EXCLUDED.how_achieved,
          what_is_perceived = EXCLUDED.what_is_perceived,
          country = EXCLUDED.country,
          region = EXCLUDED.region,
          divergence_axes = EXCLUDED.divergence_axes,
          updated_at = now();

    IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_id AND label = 'Singapore (Laksa Lemak)') THEN
      INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
      VALUES (v_id, 'variation_point', 1.3048, 103.9052, 'Singapore (Laksa Lemak)', 'SG', 'Katong', 'Coconut-milk rempah broth over thick rice noodles.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_id AND label = 'George Town, Penang (Asam Laksa)') THEN
      INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
      VALUES (v_id, 'variation_point', 5.4141, 100.3288, 'George Town, Penang (Asam Laksa)', 'MY', 'Penang', 'Sour tamarind-and-mackerel broth with no coconut milk.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_id AND label = 'Kuching, Sarawak (Sarawak Laksa)') THEN
      INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
      VALUES (v_id, 'variation_point', 1.5533, 110.3592, 'Kuching, Sarawak (Sarawak Laksa)', 'MY', 'Sarawak', 'Spiced belacan-coriander prawn stock over bee hoon.');
    END IF;
  END IF;

  -- ── 2. soto-ayam (Tier 2 HUB) ────────────────────────────────────────
  SELECT id INTO v_id FROM public.dishes WHERE slug = 'soto-ayam' LIMIT 1;
  IF v_id IS NOT NULL THEN
    UPDATE public.dishes
       SET divergence_tier = 2,
           entity_role = 'HUB',
           modeling_pattern = 'SINGLE_ENTITY_WITH_VARIANTS',
           disambiguation_summary = 'Across Java, Soto Ayam shifts in broth clarity, thickener, and bowl scale: East Javanese Soto Lamongan thickens its golden turmeric broth with savory koya (prawn-cracker and fried-garlic powder), whereas Central Javanese Soto Kudus serves a light, clear aromatic broth in small bowls.',
           divergence_evidence_status = 'unevidenced',
           updated_at = now()
     WHERE id = v_id;
    v_updated_dishes := v_updated_dishes + 1;

    INSERT INTO public.dish_practice_notes (
      dish_id, kind, sequence, dimension, label, label_local,
      what_changes, how_achieved, what_is_perceived,
      country, region, divergence_axes
    )
    VALUES
      (
        v_id, 'preparation', 1, 'regional_style',
        'Soto Ayam Lamongan (East Java)', 'Soto Lamongan',
        'Golden turmeric chicken broth enriched at the table with koya — a finely ground powder of fried prawn crackers (kerupuk udang) and crispy garlic.',
        'Chicken simmered with turmeric, candlenut, lemongrass, and lime leaf; koya stirred into the hot bowl thickens and deepens the broth.',
        'Savory, slightly thickened golden broth with pronounced roasted-garlic and prawn umami.',
        'Indonesia', 'Lamongan, East Java',
        jsonb_build_object(
          'geographic_granularity', 'regency',
          'cooking_method', 'simmered spiced chicken broth',
          'structure_assembly', 'shredded chicken, glass noodles, cabbage, egg, and koya powder',
          'base_thickener', 'koya (ground prawn cracker and fried garlic)',
          'fat_sweetener_acid', 'turmeric, candlenut, key lime (jeruk nipis)',
          'protein_grain_nut', 'free-range chicken (ayam kampung), vermicelli'
        )
      ),
      (
        v_id, 'preparation', 2, 'regional_style',
        'Soto Kudus (Central Java)', 'Soto Kudus',
        'Light, transparent, gently spiced broth served in petite porcelain bowls with rice already inside (campur), bean sprouts, fried garlic, and sweet soy sauce.',
        'Simmered without heavy candlenut or koya, keeping the broth delicate and clear.',
        'Clean, fragrant, lightly sweet-savory broth in small traditional portions.',
        'Indonesia', 'Kudus, Central Java',
        jsonb_build_object(
          'geographic_granularity', 'regency',
          'cooking_method', 'gentle clear simmer',
          'structure_assembly', 'small bowl with rice submerged in clear broth and bean sprouts',
          'base_thickener', 'clear aromatic broth (no koya)',
          'fat_sweetener_acid', 'kecap manis, fried shallots, lime',
          'protein_grain_nut', 'shredded chicken (or buffalo in non-ayam Kudus), rice'
        )
      )
    ON CONFLICT (dish_id, kind, dimension, sequence) DO UPDATE
      SET label = EXCLUDED.label,
          what_changes = EXCLUDED.what_changes,
          divergence_axes = EXCLUDED.divergence_axes,
          updated_at = now();

    IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_id AND label = 'Lamongan (Soto Lamongan)') THEN
      INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
      VALUES (v_id, 'variation_point', -7.1190, 112.4167, 'Lamongan (Soto Lamongan)', 'ID', 'East Java', 'Turmeric chicken soup thickened with koya powder.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_id AND label = 'Kudus (Soto Kudus)') THEN
      INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
      VALUES (v_id, 'variation_point', -6.8048, 110.8405, 'Kudus (Soto Kudus)', 'ID', 'Central Java', 'Clear, light broth served in small bowls.');
    END IF;
  END IF;

  -- ── 3. rendang (Tier 2 HUB) ──────────────────────────────────────────
  SELECT id INTO v_id FROM public.dishes WHERE slug = 'rendang' LIMIT 1;
  IF v_id IS NOT NULL THEN
    UPDATE public.dishes
       SET divergence_tier = 2,
           entity_role = 'HUB',
           modeling_pattern = 'SINGLE_ENTITY_WITH_VARIANTS',
           disambiguation_summary = 'In Minangkabau cooking, rendang denotes a reduction continuum rather than one sauce: true Padang dry rendang cooks down until dark, dry, oil-separated spice crumbs (dedak) coat the meat, whereas kalio stops at the moist mahogany-gravy stage and Malaysian festive rendang adds toasted coconut paste (kerisik) and palm sugar.',
           divergence_evidence_status = 'unevidenced',
           updated_at = now()
     WHERE id = v_id;
    v_updated_dishes := v_updated_dishes + 1;

    INSERT INTO public.dish_practice_notes (
      dish_id, kind, sequence, dimension, label, label_local,
      what_changes, how_achieved, what_is_perceived,
      country, region, divergence_axes
    )
    VALUES
      (
        v_id, 'preparation', 1, 'regional_style',
        'Minangkabau Dry Rendang (West Sumatra)', 'Randang Dagiang',
        'Reduced over hours until all liquid evaporates and the coconut milk breaks into oil and dark, dry caramelized spice crumbs (dedak) clinging to the beef.',
        'Slow continuous stirring in a wide wok (kuali) through gulai, kalio, and final dry caramelization without added sugar.',
        'Intensely roasted, savory-spicy, deeply caramelized dry-coated meat.',
        'Indonesia', 'Padang & Bukittinggi, West Sumatra',
        jsonb_build_object(
          'geographic_granularity', 'province',
          'cooking_method', 'long dry-reduction caramelization in open wok',
          'structure_assembly', 'dry dark-brown beef coated in toasted coconut-spice dedak',
          'base_thickener', 'reduced coconut milk solids (no kerisik shortcut)',
          'fat_sweetener_acid', 'rendered coconut oil, asam kandis, zero palm sugar',
          'protein_grain_nut', 'beef chuck or water buffalo'
        )
      ),
      (
        v_id, 'preparation', 2, 'regional_style',
        'Malaysian / Negeri Sembilan Festive Rendang', 'Rendang Tok / Rendang Daging',
        'Moister, darker spice-coated braise enriched with pre-toasted grated coconut paste (kerisik), palm sugar (gula melaka), and warm dry spices like cinnamon and star anise.',
        'Braised with kerisik and aromatics until thick and glossy rather than bone-dry.',
        'Warmly spiced, subtly sweet-savory, toasted-coconut richness.',
        'Malaysia', 'Perak & Negeri Sembilan',
        jsonb_build_object(
          'geographic_granularity', 'state',
          'cooking_method', 'thick spiced coconut braise',
          'structure_assembly', 'moist spice-coated meat with thick toasted-coconut paste',
          'base_thickener', 'coconut milk plus toasted kerisik',
          'fat_sweetener_acid', 'coconut oil, gula melaka, tamarind',
          'protein_grain_nut', 'beef or chicken, toasted grated coconut'
        )
      )
    ON CONFLICT (dish_id, kind, dimension, sequence) DO UPDATE
      SET label = EXCLUDED.label,
          what_changes = EXCLUDED.what_changes,
          divergence_axes = EXCLUDED.divergence_axes,
          updated_at = now();

    IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_id AND label = 'Padang, West Sumatra (Dry Randang)') THEN
      INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
      VALUES (v_id, 'variation_point', -0.9471, 100.4172, 'Padang, West Sumatra (Dry Randang)', 'ID', 'West Sumatra', 'Long-reduced dry dark rendang coated in dedak.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_id AND label = 'Ipoh, Perak (Rendang Tok)') THEN
      INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
      VALUES (v_id, 'variation_point', 4.5975, 101.0901, 'Ipoh, Perak (Rendang Tok)', 'MY', 'Perak', 'Festive Malaysian rendang with kerisik and warm whole spices.');
    END IF;
  END IF;

  -- ── 4. bakso (Tier 2 HUB) ────────────────────────────────────────────
  SELECT id INTO v_id FROM public.dishes WHERE slug = 'bakso' LIMIT 1;
  IF v_id IS NOT NULL THEN
    UPDATE public.dishes
       SET divergence_tier = 2,
           entity_role = 'HUB',
           modeling_pattern = 'SINGLE_ENTITY_WITH_VARIANTS',
           disambiguation_summary = 'Indonesian bakso splits primarily between East Javanese Bakso Malang (an assorted bowl pairing meatballs with fried wontons, steamed siomay, and stuffed tofu) and Central Javanese Bakso Solo (a focused, clear beef-bone broth centered on textured tendon meatballs and noodles).',
           divergence_evidence_status = 'unevidenced',
           updated_at = now()
     WHERE id = v_id;
    v_updated_dishes := v_updated_dishes + 1;

    INSERT INTO public.dish_practice_notes (
      dish_id, kind, sequence, dimension, label, label_local,
      what_changes, how_achieved, what_is_perceived,
      country, region, divergence_axes
    )
    VALUES
      (
        v_id, 'preparation', 1, 'regional_style',
        'Bakso Malang (East Java)', 'Bakso Malang',
        'Assorted bowl combining smooth and coarse beef meatballs with crisp fried wontons (pangsit goreng), steamed siomay, fried meatballs, and stuffed tofu in light garlic-beef broth.',
        'Each component is prepared separately and assembled to order into hot bone broth.',
        'Contrasting crisp, spongy, and bouncy textures in one varied bowl.',
        'Indonesia', 'Malang, East Java',
        jsonb_build_object(
          'geographic_granularity', 'city',
          'cooking_method', 'poached meatballs with fried and steamed accompaniments',
          'structure_assembly', 'assorted bowl: bakso, pangsit goreng, siomay, tahu isi',
          'base_thickener', 'clear garlic-celery beef broth',
          'fat_sweetener_acid', 'fried shallots, sambal, kecap manis, vinegar',
          'protein_grain_nut', 'beef-tapioca meatballs, tofu, wonton skins'
        )
      ),
      (
        v_id, 'preparation', 2, 'regional_style',
        'Bakso Solo (Central Java)', 'Bakso Solo',
        'Focused beef-broth bowl highlighting bouncy tendon-studded meatballs (bakso urat) alongside yellow egg noodles and rice vermicelli without fried wonton assortments.',
        'Rich marrow-bone stock simmered with garlic and white pepper; meatballs poached to a firm snap.',
        'Clean, deeply beefy broth and springy meatball bite.',
        'Indonesia', 'Surakarta (Solo), Central Java',
        jsonb_build_object(
          'geographic_granularity', 'city',
          'cooking_method', 'poached beef meatballs in marrow stock',
          'structure_assembly', 'beef meatballs with yellow noodles, bihun, and mustard greens',
          'base_thickener', 'rich clear beef-marrow broth',
          'fat_sweetener_acid', 'white pepper, garlic, kecap manis, sambal rawit',
          'protein_grain_nut', 'beef and tendon meatballs (bakso urat)'
        )
      )
    ON CONFLICT (dish_id, kind, dimension, sequence) DO UPDATE
      SET label = EXCLUDED.label,
          what_changes = EXCLUDED.what_changes,
          divergence_axes = EXCLUDED.divergence_axes,
          updated_at = now();

    IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_id AND label = 'Malang (Bakso Malang)') THEN
      INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
      VALUES (v_id, 'variation_point', -7.9666, 112.6326, 'Malang (Bakso Malang)', 'ID', 'East Java', 'Assorted bowl with pangsit goreng, siomay, and stuffed tofu.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_id AND label = 'Surakarta / Solo (Bakso Solo)') THEN
      INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
      VALUES (v_id, 'variation_point', -7.5755, 110.8243, 'Surakarta / Solo (Bakso Solo)', 'ID', 'Central Java', 'Focused marrow-broth bowl with bakso urat and noodles.');
    END IF;
  END IF;

  -- ── 5. ceviche-peruvian (Tier 2 HUB) ─────────────────────────────────
  SELECT id INTO v_id FROM public.dishes WHERE slug = 'ceviche-peruvian' LIMIT 1;
  IF v_id IS NOT NULL THEN
    UPDATE public.dishes
       SET divergence_tier = 2,
           entity_role = 'HUB',
           modeling_pattern = 'SINGLE_ENTITY_WITH_VARIANTS',
           disambiguation_summary = 'Peruvian ceviche shifts along the Pacific coast: Lima favors flash-cured firm white fish tossed seconds before serving in sharp key-lime leche de tigre with choclo and sweet potato, while northern Piura and Chiclayo pair warm-water fish with zarandaja beans and crisp plantain chifles.',
           divergence_evidence_status = 'unevidenced',
           updated_at = now()
     WHERE id = v_id;
    v_updated_dishes := v_updated_dishes + 1;

    INSERT INTO public.dish_practice_notes (
      dish_id, kind, sequence, dimension, label, label_local,
      what_changes, how_achieved, what_is_perceived,
      country, region, divergence_axes
    )
    VALUES
      (
        v_id, 'preparation', 1, 'regional_style',
        'Lima Coastal Ceviche Clásico', 'Ceviche Limeño',
        'Cubed firm white fish cured to order for moments in freshly squeezed key-lime juice, salt, ají limo, and red onion, served with boiled choclo corn and glazed sweet potato (camote).',
        'Minimal acid contact keeps the fish core translucent while creating a chilled milky leche de tigre.',
        'Electric citrus brightness, crisp chili heat, and cool tender fish.',
        'Peru', 'Lima',
        jsonb_build_object(
          'geographic_granularity', 'city',
          'cooking_method', 'instant acid cure to order',
          'structure_assembly', 'cubed white fish in leche de tigre with choclo, cancha, and camote',
          'base_thickener', 'chilled lime and fish-juice emulsion (leche de tigre)',
          'fat_sweetener_acid', 'limón sutil key lime, ají limo, sweet camote contrast',
          'protein_grain_nut', 'flounder (lenguado) or sea bass (corvina), giant corn'
        )
      ),
      (
        v_id, 'preparation', 2, 'regional_style',
        'Northern Coast Style (Piura & Chiclayo)', 'Ceviche Norteño',
        'Serves warm-water coastal fish with boiled zarandaja (hyacinth beans), yuca, and crunchy green-plantain chifles instead of relying only on cancha and camote.',
        'Often paired with local ají mochero and served alongside chifles and zarandaja.',
        'Bright citrus-chili punch paired with starchy beans and salty plantain crunch.',
        'Peru', 'Piura & Lambayeque',
        jsonb_build_object(
          'geographic_granularity', 'region',
          'cooking_method', 'fresh citrus cure',
          'structure_assembly', 'cured fish flanked by zarandaja beans, yuca, and chifles',
          'base_thickener', 'bright lime-chili curing liquid',
          'fat_sweetener_acid', 'key lime, ají mochero or ají limo',
          'protein_grain_nut', 'coastal white fish, zarandaja beans, fried green plantain'
        )
      )
    ON CONFLICT (dish_id, kind, dimension, sequence) DO UPDATE
      SET label = EXCLUDED.label,
          what_changes = EXCLUDED.what_changes,
          divergence_axes = EXCLUDED.divergence_axes,
          updated_at = now();

    IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_id AND label = 'Lima (Ceviche Limeño)') THEN
      INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
      VALUES (v_id, 'variation_point', -12.0464, -77.0428, 'Lima (Ceviche Limeño)', 'PE', 'Lima', 'Flash-cured white fish in leche de tigre with choclo and camote.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_id AND label = 'Piura (Ceviche Norteño)') THEN
      INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
      VALUES (v_id, 'variation_point', -5.1945, -80.6328, 'Piura (Ceviche Norteño)', 'PE', 'Piura', 'Northern coastal ceviche with zarandaja beans and plantain chifles.');
    END IF;
  END IF;

  -- ── 6. pho-vietnamese (Tier 2 HUB) ───────────────────────────────────
  SELECT id INTO v_id FROM public.dishes WHERE slug = 'pho-vietnamese' LIMIT 1;
  IF v_id IS NOT NULL THEN
    UPDATE public.dishes
       SET divergence_tier = 2,
           entity_role = 'HUB',
           modeling_pattern = 'SINGLE_ENTITY_WITH_VARIANTS',
           disambiguation_summary = 'Vietnamese phở splits cleanly along a north-south axis: Hà Nội phở centers on a restrained, crystal-clear savory bone broth with wider flat noodles and scallions, while Sài Gòn phở builds a slightly sweeter, more heavily spiced broth served with a full side platter of fresh herbs, bean sprouts, hoisin, and chili sauce.',
           divergence_evidence_status = 'unevidenced',
           updated_at = now()
     WHERE id = v_id;
    v_updated_dishes := v_updated_dishes + 1;

    INSERT INTO public.dish_practice_notes (
      dish_id, kind, sequence, dimension, label, label_local,
      what_changes, how_achieved, what_is_perceived,
      country, region, divergence_axes
    )
    VALUES
      (
        v_id, 'preparation', 1, 'regional_style',
        'Northern Style (Hà Nội)', 'Phở Bắc / Phở Hà Nội',
        'Restrained, crystal-clear beef-bone broth lightly perfumed with charred ginger and onion, wider flat rice noodles, and minimal garnish (scallions, cilantro, garlic vinegar, fresh chili — no bean sprouts or hoisin).',
        'Long gentle simmering of beef bones without rock-sugar sweetness; clarity and pure beef aroma are prized.',
        'Clean, delicate, savory bone broth where beef and rice noodle lead.',
        'Vietnam', 'Hà Nội',
        jsonb_build_object(
          'geographic_granularity', 'city',
          'cooking_method', 'gentle clear bone-broth simmer',
          'structure_assembly', 'wider flat bánh phở noodles, sliced beef, scallions, no herb platter',
          'base_thickener', 'crystal-clear unsweetened beef-bone broth',
          'fat_sweetener_acid', 'fish sauce, charred ginger, pickled garlic vinegar (giấm tỏi)',
          'protein_grain_nut', 'beef brisket/rare slices, wide flat rice noodles'
        )
      ),
      (
        v_id, 'preparation', 2, 'regional_style',
        'Southern Style (Sài Gòn)', 'Phở Nam / Phở Sài Gòn',
        'Richer, slightly sweeter broth seasoned with rock sugar and toasted warm spices, served with thinner rice noodles and a generous side plate of Thai basil, sawtooth coriander, bean sprouts, lime, hoisin (tương đen), and chili sauce.',
        'Broth simmered with beef bones, charred aromatics, star anise, cinnamon, and rock sugar; customized extensively at the table.',
        'Fuller, aromatic, sweet-savory broth layered with crisp raw herbs and sauces.',
        'Vietnam', 'Ho Chi Minh City (Sài Gòn)',
        jsonb_build_object(
          'geographic_granularity', 'city',
          'cooking_method', 'spiced aromatic bone-broth simmer',
          'structure_assembly', 'thinner bánh phở noodles plus full table platter of herbs and bean sprouts',
          'base_thickener', 'richer lightly sweet spiced bone broth',
          'fat_sweetener_acid', 'rock sugar, lime, hoisin (tương đen), chili sauce',
          'protein_grain_nut', 'multiple beef cuts (tái, nạm, gầu, bò viên), rice noodles'
        )
      )
    ON CONFLICT (dish_id, kind, dimension, sequence) DO UPDATE
      SET label = EXCLUDED.label,
          what_changes = EXCLUDED.what_changes,
          divergence_axes = EXCLUDED.divergence_axes,
          updated_at = now();

    IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_id AND label = 'Hà Nội (Phở Bắc)') THEN
      INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
      VALUES (v_id, 'variation_point', 21.0285, 105.8542, 'Hà Nội (Phở Bắc)', 'VN', 'Hà Nội', 'Clear, savory beef-bone broth with minimal garnish.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_id AND label = 'Ho Chi Minh City (Phở Nam)') THEN
      INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
      VALUES (v_id, 'variation_point', 10.8231, 106.6297, 'Ho Chi Minh City (Phở Nam)', 'VN', 'Ho Chi Minh City', 'Richer, lightly sweet broth with full herb platter and sauces.');
    END IF;
  END IF;

  -- ── 7. moussaka-greek / moussaka-levant / musakka-turkish (Tier 3 cluster)
  SELECT id INTO v_greek_id FROM public.dishes WHERE slug = 'moussaka-greek' LIMIT 1;
  SELECT id INTO v_levant_id FROM public.dishes WHERE slug = 'moussaka-levant' LIMIT 1;
  SELECT id INTO v_turkish_id FROM public.dishes WHERE slug = 'musakka-turkish' LIMIT 1;

  IF v_greek_id IS NOT NULL THEN
    UPDATE public.dishes
       SET divergence_tier = 3,
           entity_role = 'HUB',
           modeling_pattern = 'UMBRELLA_PARENT_WITH_CHILD_ENTITIES',
           disambiguation_summary = 'Greek moussaka shares an Arabic-Ottoman etymological root (musaqqa''a) with Turkish musakka and Levantine maghmour, but diverged structurally in the 1920s into a layered oven-baked casserole topped with a thick golden béchamel custard.',
           divergence_evidence_status = 'unevidenced',
           updated_at = now()
     WHERE id = v_greek_id;
    v_updated_dishes := v_updated_dishes + 1;

    IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_greek_id AND label = 'Athens (Baked Béchamel Moussaka)') THEN
      INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
      VALUES (v_greek_id, 'variation_point', 37.9838, 23.7275, 'Athens (Baked Béchamel Moussaka)', 'GR', 'Attica', 'Layered baked eggplant, minced meat, and thick béchamel.');
    END IF;
  END IF;

  IF v_turkish_id IS NOT NULL THEN
    UPDATE public.dishes
       SET divergence_tier = 3,
           entity_role = 'VARIANT',
           modeling_pattern = 'UMBRELLA_PARENT_WITH_CHILD_ENTITIES',
           disambiguation_summary = 'Unlike Greek baked béchamel moussaka, Turkish patlıcan musakka is an unlayered stovetop braise of sautéed eggplant, minced meat, tomatoes, and green peppers with no dairy custard.',
           divergence_evidence_status = 'unevidenced',
           updated_at = now()
     WHERE id = v_turkish_id;
    v_updated_dishes := v_updated_dishes + 1;

    IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_turkish_id AND label = 'Istanbul (Stovetop Patlıcan Musakka)') THEN
      INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
      VALUES (v_turkish_id, 'variation_point', 41.0082, 28.9784, 'Istanbul (Stovetop Patlıcan Musakka)', 'TR', 'Istanbul', 'Unlayered stovetop braised eggplant and minced meat without béchamel.');
    END IF;
  END IF;

  IF v_levant_id IS NOT NULL THEN
    UPDATE public.dishes
       SET divergence_tier = 3,
           entity_role = 'VARIANT',
           modeling_pattern = 'UMBRELLA_PARENT_WITH_CHILD_ENTITIES',
           disambiguation_summary = 'Levantine musaqqa''a (maghmour) is an olive-oil stew of eggplant, tomatoes, onions, and chickpeas — typically meatless, without béchamel, and often served cool or at room temperature.',
           divergence_evidence_status = 'unevidenced',
           updated_at = now()
     WHERE id = v_levant_id;
    v_updated_dishes := v_updated_dishes + 1;

    IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_levant_id AND label = 'Beirut (Levantine Musaqqa''a / Maghmour)') THEN
      INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
      VALUES (v_levant_id, 'variation_point', 33.8938, 35.5018, 'Beirut (Levantine Musaqqa''a / Maghmour)', 'LB', 'Beirut', 'Olive-oil eggplant and chickpea stew served warm or chilled.');
    END IF;
  END IF;

  -- Link any present pairs in the Moussaka cluster as historically_related
  IF v_greek_id IS NOT NULL AND v_turkish_id IS NOT NULL THEN
    v_a := LEAST(v_greek_id, v_turkish_id);
    v_b := GREATEST(v_greek_id, v_turkish_id);
    INSERT INTO public.dish_identities (from_dish_id, to_dish_id, identity_kind, explanation, evidence_status)
    VALUES (v_a, v_b, 'historically_related', 'Shared Ottoman-Arabic musaqqa''a root diverged into Greek baked béchamel casserole vs. Turkish unlayered stovetop braise.', 'unevidenced')
    ON CONFLICT (from_dish_id, to_dish_id, identity_kind) DO NOTHING;
  END IF;
  IF v_greek_id IS NOT NULL AND v_levant_id IS NOT NULL THEN
    v_a := LEAST(v_greek_id, v_levant_id);
    v_b := GREATEST(v_greek_id, v_levant_id);
    INSERT INTO public.dish_identities (from_dish_id, to_dish_id, identity_kind, explanation, evidence_status)
    VALUES (v_a, v_b, 'historically_related', 'Shared musaqqa''a etymology diverged into Greek baked meat-and-béchamel casserole vs. Levantine olive-oil eggplant and chickpea stew.', 'unevidenced')
    ON CONFLICT (from_dish_id, to_dish_id, identity_kind) DO NOTHING;
  END IF;
  IF v_turkish_id IS NOT NULL AND v_levant_id IS NOT NULL THEN
    v_a := LEAST(v_turkish_id, v_levant_id);
    v_b := GREATEST(v_turkish_id, v_levant_id);
    INSERT INTO public.dish_identities (from_dish_id, to_dish_id, identity_kind, explanation, evidence_status)
    VALUES (v_a, v_b, 'historically_related', 'Both retain an unlayered, béchamel-free eggplant braise structure while diverging in meat vs. olive-oil chickpea composition.', 'unevidenced')
    ON CONFLICT (from_dish_id, to_dish_id, identity_kind) DO NOTHING;
  END IF;

  -- ── 8. paella-valenciana (Tier 2 HUB) ────────────────────────────────
  SELECT id INTO v_id FROM public.dishes WHERE slug = 'paella-valenciana' LIMIT 1;
  IF v_id IS NOT NULL THEN
    UPDATE public.dishes
       SET divergence_tier = 2,
           entity_role = 'HUB',
           modeling_pattern = 'SINGLE_ENTITY_WITH_VARIANTS',
           disambiguation_summary = 'In Valencia, Paella Valenciana refers specifically to the inland huerta recipe of rabbit, chicken, garrofó butter beans, bajoqueta green beans, and saffron rice cooked to a crisp socarrat — distinct from coastal seafood paella de marisco.',
           divergence_evidence_status = 'unevidenced',
           updated_at = now()
     WHERE id = v_id;
    v_updated_dishes := v_updated_dishes + 1;

    INSERT INTO public.dish_practice_notes (
      dish_id, kind, sequence, dimension, label, label_local,
      what_changes, how_achieved, what_is_perceived,
      country, region, divergence_axes
    )
    VALUES
      (
        v_id, 'preparation', 1, 'regional_style',
        'Huerta de Valencia Classic', 'Paella Valenciana Clásica',
        'Inland orchard-and-lagoon formula built on rabbit, chicken, flat green beans (bajoqueta), large butter beans (garrofó), tomato, paprika, saffron, and rosemary — zero shellfish.',
        'Cooked in a wide shallow steel pan over orange-wood fire until the rice dries into a toasted bottom crust (socarrat).',
        'Dry, separate, deeply savory saffron rice with smoky toasted socarrat.',
        'Spain', 'Huerta de Valencia',
        jsonb_build_object(
          'geographic_granularity', 'region',
          'cooking_method', 'shallow-pan dry rice reduction over wood fire',
          'structure_assembly', 'thin even layer of short-grain rice with crisp socarrat',
          'base_thickener', 'meat-and-bean sofrito stock (zero seafood)',
          'fat_sweetener_acid', 'olive oil, sweet paprika, saffron, rosemary',
          'protein_grain_nut', 'rabbit, chicken, garrofó beans, bomba/senia rice'
        )
      ),
      (
        v_id, 'preparation', 2, 'regional_style',
        'Valencian Coastal Seafood Style', 'Paella de Marisco',
        'Replaces land meats and legumes with fish fumet stock, prawns, mussels, squid, and clams while keeping the shallow-pan dry-rice technique.',
        'Short-grain rice absorbs concentrated rockfish-and-shellfish fumet in a wide paella pan.',
        'Briny, saffron-perfumed dry rice with caramelized seafood edges.',
        'Spain', 'Valencian Coast & Alicante',
        jsonb_build_object(
          'geographic_granularity', 'region',
          'cooking_method', 'shallow-pan dry rice reduction',
          'structure_assembly', 'thin layer of seafood-infused rice',
          'base_thickener', 'rockfish and shellfish fumet',
          'fat_sweetener_acid', 'olive oil, ñora pepper, saffron',
          'protein_grain_nut', 'prawns, squid, mussels, clams, short-grain rice'
        )
      )
    ON CONFLICT (dish_id, kind, dimension, sequence) DO UPDATE
      SET label = EXCLUDED.label,
          what_changes = EXCLUDED.what_changes,
          divergence_axes = EXCLUDED.divergence_axes,
          updated_at = now();

    IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_id AND label = 'Valencia (Huerta Paella Valenciana)') THEN
      INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
      VALUES (v_id, 'variation_point', 39.4699, -0.3763, 'Valencia (Huerta Paella Valenciana)', 'ES', 'Valencian Community', 'Inland rabbit, chicken, garrofó, and bajoqueta formula.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_id AND label = 'Alicante (Coastal Paella de Marisco)') THEN
      INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
      VALUES (v_id, 'variation_point', 38.3452, -0.4810, 'Alicante (Coastal Paella de Marisco)', 'ES', 'Valencian Community', 'Coastal seafood and rockfish-fumet rice.');
    END IF;
  END IF;

  -- ── 9. empanada (Tier 3 HUB) ─────────────────────────────────────────
  SELECT id INTO v_id FROM public.dishes WHERE slug = 'empanada' LIMIT 1;
  IF v_id IS NOT NULL THEN
    UPDATE public.dishes
       SET divergence_tier = 3,
           entity_role = 'HUB',
           modeling_pattern = 'UMBRELLA_PARENT_WITH_CHILD_ENTITIES',
           disambiguation_summary = 'Empanada spans two fundamentally different formats across Iberia and Latin America: Galicia''s large baked yeast-dough pie sliced into squares vs. handheld individual turnovers in Argentina (wheat pastry, crimped repulgue) and Colombia (crisp fried cornmeal masa).',
           divergence_evidence_status = 'unevidenced',
           updated_at = now()
     WHERE id = v_id;
    v_updated_dishes := v_updated_dishes + 1;

    INSERT INTO public.dish_practice_notes (
      dish_id, kind, sequence, dimension, label, label_local,
      what_changes, how_achieved, what_is_perceived,
      country, region, divergence_axes
    )
    VALUES
      (
        v_id, 'preparation', 1, 'regional_style',
        'Galician Pie Style (Spain)', 'Empanada Gallega',
        'Large rectangular or round double-crusted baked pie made with olive-oil or lard yeast dough and filled with tuna, pork, or shellfish in onion-pepper sofrito, cut into squares.',
        'Baked whole in a large tray rather than folded into individual hand pies.',
        'Tender, savory bread-like crust soaked with paprika-onion sofrito.',
        'Spain', 'Galicia',
        jsonb_build_object(
          'geographic_granularity', 'region',
          'cooking_method', 'baked whole tray pie',
          'structure_assembly', 'large two-crust pie sliced into squares',
          'base_thickener', 'yeast wheat dough enriched with sofrito oil',
          'fat_sweetener_acid', 'olive oil, sweet paprika (pimentón)',
          'protein_grain_nut', 'bonito tuna, pork loin, or cockles; wheat flour'
        )
      ),
      (
        v_id, 'preparation', 2, 'regional_style',
        'Argentine Handheld Style (Salta & Tucumán)', 'Empanada Salteña / Tucumana',
        'Individual half-moon wheat pastry sealed with a decorative crimped edge (repulgue) and filled with knife-cut beef, cumin, paprika, boiled egg, and potato or scallion.',
        'Baked in a hot clay oven (horno de barro) or fried in beef tallow.',
        'Juicy, spiced knife-cut beef inside a crisp-tender crimped pocket.',
        'Argentina', 'Salta & Tucumán',
        jsonb_build_object(
          'geographic_granularity', 'province',
          'cooking_method', 'baked in clay oven or fried in tallow',
          'structure_assembly', 'individual handheld crescent with crimped repulgue',
          'base_thickener', 'wheat dough laminated or bound with beef fat',
          'fat_sweetener_acid', 'beef tallow, cumin, ají molido',
          'protein_grain_nut', 'knife-cut beef, potato, hard-boiled egg, wheat flour'
        )
      ),
      (
        v_id, 'preparation', 3, 'regional_style',
        'Colombian Cornmeal Style', 'Empanada Colombiana',
        'Deep-fried handheld crescent formed from precooked yellow cornmeal (masarepa) rather than wheat flour, filled with shredded beef and seasoned potato, served with fresh ají.',
        'Pressed corn dough folded around beef-potato guiso and deep-fried until blistered and crisp.',
        'Shatteringly crisp toasted-corn shell with savory soft filling and bright herb-chili ají.',
        'Colombia', 'Andean & Caribbean Colombia',
        jsonb_build_object(
          'geographic_granularity', 'country',
          'cooking_method', 'deep-fried',
          'structure_assembly', 'individual fried cornmeal crescent',
          'base_thickener', 'precooked yellow cornmeal (masarepa) — gluten-free crust',
          'fat_sweetener_acid', 'hogao tomato-scallion base, lime-cilantro ají',
          'protein_grain_nut', 'shredded beef, yellow potato, cornmeal'
        )
      )
    ON CONFLICT (dish_id, kind, dimension, sequence) DO UPDATE
      SET label = EXCLUDED.label,
          what_changes = EXCLUDED.what_changes,
          divergence_axes = EXCLUDED.divergence_axes,
          updated_at = now();

    IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_id AND label = 'Santiago de Compostela (Empanada Gallega)') THEN
      INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
      VALUES (v_id, 'variation_point', 42.8782, -8.5448, 'Santiago de Compostela (Empanada Gallega)', 'ES', 'Galicia', 'Large baked two-crust yeast-dough pie.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_id AND label = 'Salta (Empanada Salteña)') THEN
      INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
      VALUES (v_id, 'variation_point', -24.7821, -65.4232, 'Salta (Empanada Salteña)', 'AR', 'Salta', 'Individual crimped wheat turnover with knife-cut beef and potato.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_id AND label = 'Bogotá (Empanada Colombiana)') THEN
      INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
      VALUES (v_id, 'variation_point', 4.7110, -74.0721, 'Bogotá (Empanada Colombiana)', 'CO', 'Cundinamarca', 'Deep-fried yellow cornmeal turnover with beef, potato, and ají.');
    END IF;
  END IF;

  -- ── 10. goulash-hungarian (Tier 2 HUB) ───────────────────────────────
  SELECT id INTO v_id FROM public.dishes WHERE slug = 'goulash-hungarian' LIMIT 1;
  IF v_id IS NOT NULL THEN
    UPDATE public.dishes
       SET divergence_tier = 2,
           entity_role = 'HUB',
           modeling_pattern = 'SINGLE_ENTITY_WITH_VARIANTS',
           disambiguation_summary = 'In Hungary, gulyás (gulyásleves) is a brothy paprika beef soup with potatoes and pinched csipetke noodles, whereas outside Hungary "goulash" usually refers to a thick braised paprika stew (closer to Hungarian pörkölt) served over dumplings or noodles.',
           divergence_evidence_status = 'unevidenced',
           updated_at = now()
     WHERE id = v_id;
    v_updated_dishes := v_updated_dishes + 1;

    INSERT INTO public.dish_practice_notes (
      dish_id, kind, sequence, dimension, label, label_local,
      what_changes, how_achieved, what_is_perceived,
      country, region, divergence_axes
    )
    VALUES
      (
        v_id, 'preparation', 1, 'regional_style',
        'Hungarian Great Plain Soup (Alföld)', 'Gulyásleves',
        'Brothy, spoonable paprika beef soup studded with potatoes, carrots, caraway, and hand-pinched csipetke dumplings — never thickened with flour.',
        'Onions sweated in lard, bloomed off-heat with sweet Hungarian paprika, then simmered with beef shin and abundant broth.',
        'Warm, clear-ruby, deeply savory paprika-caraway soup.',
        'Hungary', 'Alföld (Great Hungarian Plain)',
        jsonb_build_object(
          'geographic_granularity', 'region',
          'cooking_method', 'cauldron-simmered soup (bogrács)',
          'structure_assembly', 'brothy beef-and-potato soup with csipetke noodles',
          'base_thickener', 'unthickened onion-paprika broth',
          'fat_sweetener_acid', 'pork lard, sweet Kalocsa/Szeged paprika, caraway',
          'protein_grain_nut', 'beef shin/chuck, potatoes, egg-flour csipetke'
        )
      ),
      (
        v_id, 'preparation', 2, 'regional_style',
        'Central European / Viennese Stew Style', 'Wiener Saftgulasch',
        'Thick, concentrated braised beef stew built on an equal weight of onions to beef, reduced to a glossy sauce and served with bread rolls or dumplings rather than as a soup.',
        'Slowly braised in minimal liquid until the onions dissolve completely into a rich paprika gravy.',
        'Velvety, intensely concentrated paprika-onion stew.',
        'Austria', 'Vienna',
        jsonb_build_object(
          'geographic_granularity', 'city',
          'cooking_method', 'slow low-liquid braise',
          'structure_assembly', 'thick sauce-coated beef served beside Semmelknödel or bread',
          'base_thickener', '1:1 dissolved caramelized onions',
          'fat_sweetener_acid', 'lard, sweet paprika, marjoram, splash of vinegar',
          'protein_grain_nut', 'beef chuck/shank, bread dumplings'
        )
      )
    ON CONFLICT (dish_id, kind, dimension, sequence) DO UPDATE
      SET label = EXCLUDED.label,
          what_changes = EXCLUDED.what_changes,
          divergence_axes = EXCLUDED.divergence_axes,
          updated_at = now();

    IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_id AND label = 'Szeged / Alföld (Gulyásleves)') THEN
      INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
      VALUES (v_id, 'variation_point', 46.2530, 20.1414, 'Szeged / Alföld (Gulyásleves)', 'HU', 'Csongrád-Csanád', 'Brothy Hungarian paprika beef soup with csipetke.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_locations WHERE dish_id = v_id AND label = 'Vienna (Wiener Saftgulasch)') THEN
      INSERT INTO public.dish_locations (dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
      VALUES (v_id, 'variation_point', 48.2082, 16.3738, 'Vienna (Wiener Saftgulasch)', 'AT', 'Vienna', 'Thick 1:1 onion-braised paprika stew.');
    END IF;
  END IF;

  -- ── Self-verification proofs ─────────────────────────────────────────
  -- Proof 1: every dish updated by 0078 carries valid tier + unevidenced honesty
  IF EXISTS (
    SELECT 1 FROM public.dishes
     WHERE slug IN (
       'laksa', 'soto-ayam', 'rendang', 'bakso', 'ceviche-peruvian',
       'pho-vietnamese', 'moussaka-greek', 'moussaka-levant', 'musakka-turkish',
       'paella-valenciana', 'empanada', 'goulash-hungarian'
     )
       AND (divergence_tier IS NULL OR divergence_evidence_status <> 'unevidenced')
  ) THEN
    v_fail := v_fail + 1;
  ELSE
    v_pass := v_pass + 1;
  END IF;

  -- Proof 2: practice notes with divergence_axes exist for updated hubs
  SELECT count(*) INTO v_notes_count
    FROM public.dish_practice_notes n
    JOIN public.dishes d ON d.id = n.dish_id
   WHERE d.slug IN (
     'laksa', 'soto-ayam', 'rendang', 'bakso', 'ceviche-peruvian',
     'pho-vietnamese', 'paella-valenciana', 'empanada', 'goulash-hungarian'
   )
     AND n.dimension = 'regional_style'
     AND n.divergence_axes <> '{}'::jsonb;
  IF v_updated_dishes = 0 OR v_notes_count > 0 THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
  END IF;

  -- Proof 3: variation_point pins exist for updated dishes
  SELECT count(*) INTO v_pins_count
    FROM public.dish_locations l
    JOIN public.dishes d ON d.id = l.dish_id
   WHERE d.slug IN (
     'laksa', 'soto-ayam', 'rendang', 'bakso', 'ceviche-peruvian',
     'pho-vietnamese', 'moussaka-greek', 'moussaka-levant', 'musakka-turkish',
     'paella-valenciana', 'empanada', 'goulash-hungarian'
   )
     AND l.location_type = 'variation_point';
  IF v_updated_dishes = 0 OR v_pins_count > 0 THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
  END IF;

  RAISE NOTICE 'DISH_DIVERGENCE_0078_PROOFS: % passed, % failed (dishes=%, notes=%, pins=%)',
    v_pass, v_fail, v_updated_dishes, v_notes_count, v_pins_count;

  IF v_fail > 0 THEN
    RAISE EXCEPTION '0078 dish divergence rollout proofs failed (% failures)', v_fail;
  END IF;
END
$$;

COMMIT;
