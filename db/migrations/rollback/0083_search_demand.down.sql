-- rollback/0083_search_demand.down.sql
--
-- Removes the table 0083 created, with the counts in it. Nothing else
-- refers to it. The API keeps working without it: the counting routes
-- answer "not saved" while the table is absent.

BEGIN;
DROP TABLE IF EXISTS public.search_demand;
COMMIT;
