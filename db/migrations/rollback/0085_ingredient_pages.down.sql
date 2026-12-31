-- rollback/0085_ingredient_pages.down.sql
--
-- Removes the table 0085 created, with the pages in it. Nothing else
-- refers to it. The API answers `page: null` while the table is absent.

BEGIN;
DROP TABLE IF EXISTS public.ingredient_pages;
COMMIT;
