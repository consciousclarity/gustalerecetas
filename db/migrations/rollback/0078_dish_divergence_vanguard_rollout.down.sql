-- =====================================================================
-- rollback/0078_dish_divergence_vanguard_rollout.down.sql
--
-- Reversible rollback for db/migrations/0078_dish_divergence_vanguard_rollout.sql.
-- Resets Phase 3 divergence metadata on the 10 Vanguard rollout clusters
-- without touching Phase 2 pilot rows (ramen, pindang, ayam-betutu).
-- =====================================================================

BEGIN;

DELETE FROM public.dish_identities
 WHERE identity_kind = 'historically_related'
   AND evidence_status = 'unevidenced'
   AND from_dish_id IN (SELECT id FROM public.dishes WHERE slug IN ('moussaka-greek', 'moussaka-levant', 'musakka-turkish'))
   AND to_dish_id IN (SELECT id FROM public.dishes WHERE slug IN ('moussaka-greek', 'moussaka-levant', 'musakka-turkish'));

DELETE FROM public.dish_locations
 WHERE location_type = 'variation_point'
   AND dish_id IN (
     SELECT id FROM public.dishes
      WHERE slug IN (
        'laksa', 'soto-ayam', 'rendang', 'bakso', 'ceviche-peruvian',
        'pho-vietnamese', 'moussaka-greek', 'moussaka-levant', 'musakka-turkish',
        'paella-valenciana', 'empanada', 'goulash-hungarian'
      )
   );

DELETE FROM public.dish_practice_notes
 WHERE kind = 'preparation'
   AND dimension = 'regional_style'
   AND divergence_axes <> '{}'::jsonb
   AND dish_id IN (
     SELECT id FROM public.dishes
      WHERE slug IN (
        'laksa', 'soto-ayam', 'rendang', 'bakso', 'ceviche-peruvian',
        'pho-vietnamese', 'paella-valenciana', 'empanada', 'goulash-hungarian'
      )
   );

UPDATE public.dishes
   SET divergence_tier = NULL,
       entity_role = 'CANONICAL',
       modeling_pattern = NULL,
       disambiguation_summary = NULL,
       divergence_evidence_status = 'unevidenced',
       updated_at = now()
 WHERE slug IN (
   'laksa', 'soto-ayam', 'rendang', 'bakso', 'ceviche-peruvian',
   'pho-vietnamese', 'moussaka-greek', 'moussaka-levant', 'musakka-turkish',
   'paella-valenciana', 'empanada', 'goulash-hungarian'
 );

COMMIT;
