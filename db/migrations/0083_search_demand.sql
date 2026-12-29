-- 0083_search_demand.sql
-- What readers search for, counted: so the most wanted missing dishes
-- can be researched first.
--
-- WHAT THIS MIGRATION DOES
-- ------------------------
-- It creates ONE table -- `public.search_demand` -- and writes no rows.
-- It reads no domain data and touches no existing row.
--
-- WHAT THE TABLE HOLDS, AND WHAT IT MUST NEVER HOLD
-- -------------------------------------------------
-- One row per search word, page language and DAY, with two counters:
-- how often it was searched, and how often a reader pressed "Ask for
-- this dish". There is no reader in it: no account, no address, no
-- session, no time of day, no browser. Two searches by one person
-- cannot be linked, because nothing in the table could link them.
--
-- `term` is what `apps/api/src/lib/search-demand.ts` lets through: lower
-- case, single spaces, at most 60 characters, and never something that
-- looks like an email address, a web address or a phone number. The
-- CHECKs below repeat the part the database can hold.
--
-- `outcome` is what the search page could show for the term on its last
-- search that day:
--   good -- a dish, family, ingredient, route or place that fits
--   weak -- only results that merely look similar ("lasagna" -> Laksa)
--   none -- nothing at all
--
-- Old rows are deleted by the API (`purgeSearchDemand`): a word that
-- stayed rare after 30 days, and everything after 400 days.
--
-- No ledger row is written here (docs/RULES.md Rule 1a).
-- Rollback: db/migrations/rollback/0083_search_demand.down.sql

BEGIN;

CREATE TABLE IF NOT EXISTS public.search_demand (
  term text NOT NULL,
  locale text NOT NULL DEFAULT 'en',
  day date NOT NULL DEFAULT CURRENT_DATE,
  searches integer NOT NULL DEFAULT 0,
  requests integer NOT NULL DEFAULT 0,
  outcome text NOT NULL,
  CONSTRAINT search_demand_pkey PRIMARY KEY (term, locale, day),
  CONSTRAINT search_demand_term_check
    CHECK (char_length(term) BETWEEN 2 AND 60 AND position('@' in term) = 0),
  CONSTRAINT search_demand_locale_check
    CHECK (locale ~ '^[a-z]{2}$'),
  CONSTRAINT search_demand_counts_check
    CHECK (searches >= 0 AND requests >= 0),
  CONSTRAINT search_demand_outcome_check
    CHECK (outcome IN ('good', 'weak', 'none'))
);

CREATE INDEX IF NOT EXISTS search_demand_day_idx
  ON public.search_demand (day);

COMMENT ON TABLE public.search_demand IS
  'Search words counted per day and language. Holds nothing about the reader.';

-- ── The proofs ─────────────────────────────────────────────────────────
DO $$
DECLARE
  v_passed integer := 0;
  v_columns text;
  v_refused boolean;
BEGIN
  -- P1: exactly these columns. An extra one is how a reader would get in.
  SELECT string_agg(column_name, ',' ORDER BY column_name)
    INTO v_columns
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'search_demand';
  IF v_columns IS DISTINCT FROM 'day,locale,outcome,requests,searches,term' THEN
    RAISE EXCEPTION '0083 P1: search_demand has the columns %', v_columns;
  END IF;
  v_passed := v_passed + 1;

  -- P2: a day has no time of day in it.
  IF (SELECT data_type FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'search_demand'
         AND column_name = 'day') <> 'date' THEN
    RAISE EXCEPTION '0083 P2: search_demand.day is not a date';
  END IF;
  v_passed := v_passed + 1;

  -- P3: an email address is refused.
  v_refused := false;
  BEGIN
    INSERT INTO public.search_demand (term, outcome) VALUES ('a@b.example', 'none');
  EXCEPTION WHEN check_violation THEN v_refused := true;
  END;
  IF NOT v_refused THEN
    RAISE EXCEPTION '0083 P3: search_demand accepted an email address';
  END IF;
  v_passed := v_passed + 1;

  -- P4: an unknown outcome is refused.
  v_refused := false;
  BEGIN
    INSERT INTO public.search_demand (term, outcome) VALUES ('proof', 'maybe');
  EXCEPTION WHEN check_violation THEN v_refused := true;
  END;
  IF NOT v_refused THEN
    RAISE EXCEPTION '0083 P4: search_demand accepted an unknown outcome';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE '0083_SEARCH_DEMAND_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
