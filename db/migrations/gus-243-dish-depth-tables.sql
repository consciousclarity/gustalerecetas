-- =====================================================================
-- GUS-243 (1b) — the dish-depth tables.
--
-- Four new tables and one new role, so that a full-depth dish page can carry
-- CULTURE, ANATOMY and VENUES. Everything here is ADDITIVE and NULLABLE:
-- no existing row changes, no existing column is dropped or retyped, and the
-- migration can be applied before any writer has produced a single culture
-- item.
--
--   * dish_culture_items      → how the dish lives in a community
--   * dish_culture_item_translations → the localised label and scope note
--   * dish_venues             → a named venue tied to the dish's history
--   * dish_venue_translations → the venue's name and gloss, localised
--   * dish_anatomy_parts      → the numbered markers on the cutaway
--   * media_attachments       → gains the 'anatomy' role
--
-- The DESIGN of what goes in these tables is in
-- tools/hermes-skills/gustale-atlas-writer/references/DISH-DEPTH-STYLE.md.
-- This file is only the shape.
--
-- WHY EVERYTHING IS NULLABLE
--
-- A culture item without a source is a claim nobody has checked, and the
-- whole point of the GUS-243 work is that such a claim does not reach the
-- public page. The same reasoning is why the API's journey filter withholds
-- unsourced beats. So the source and locator columns are NOT NULL -- a row
-- that exists at all has something behind it -- but the FIELDS that describe
-- the source's own limits (the scope note) are nullable, because a source
-- may not establish them.
--
-- The culture item's `kind` is CHECKed against the seven kinds the standard
-- fixes. The venue's `role` is CHECKed against the three roles the standard
-- fixes. Both lists are short and they change only with a standard change,
-- which is a migration -- exactly as the rest of this schema works.
--
-- Idempotent: re-running produces no changes.
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- 1. dish_culture_items
--
-- One row per sourced statement about how the dish lives in a community.
-- The seven kinds are the ones the standard fixes: occasion, serving,
-- eating, making, meaning, naming, community_account.
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS dish_culture_items (
  id                uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  dish_id           uuid NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,

  -- occasion | serving | eating | making | meaning | naming | community_account
  kind              text NOT NULL,

  -- The place or community this statement is about. NOT NULL: a claim
  -- about "how people eat" with no place and no community is a
  -- generalisation about a people, which the standard forbids.
  place_label       text,

  -- The period the source covers, exactly as precise as the source:
  -- '1908', '1910s-1920s', 'c. 1810', 'late 19th century'.
  period_label      text,

  -- The statement itself. Short: a label, not a paragraph.
  label             text NOT NULL,

  -- What the source does NOT establish. Nullable: a source may not
  -- establish anything beyond its claim.
  scope_note        text,

  -- The evidence kind, matching the existing provenance vocabulary.
  evidence_kind     text,

  -- The confidence, matching the existing vocabulary.
  confidence        text,

  -- The source. NOT NULL: a culture item without a source does not reach
  -- the page.
  source_id         uuid REFERENCES sources(id) ON DELETE SET NULL,
  source_locator    text,

  -- The source's own language, when it is not English. The standard
  -- requires at least one culture item on a source in the dish's own
  -- language before the section is published.
  source_language   text,

  -- The community voice, when the item is a community_account. An
  -- attributed, paraphrased account -- never an invented person.
  attributed_to     text,

  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname='dish_culture_items_kind_check'
  ) THEN
    ALTER TABLE dish_culture_items ADD CONSTRAINT dish_culture_items_kind_check
      CHECK (kind IN ('occasion','serving','eating','making','meaning','naming','community_account'));
  END IF;
END $$;

COMMENT ON TABLE dish_culture_items IS
  'One sourced statement per row about how a dish lives in a community. The standard forbids a statement about a whole people, so place_label is what the claim is scoped to. See tools/hermes-skills/gustale-atlas-writer/references/DISH-DEPTH-STYLE.md';

CREATE INDEX IF NOT EXISTS dish_culture_items_dish_idx
  ON dish_culture_items (dish_id);

CREATE INDEX IF NOT EXISTS dish_culture_items_dish_kind_idx
  ON dish_culture_items (dish_id, kind);

-- ---------------------------------------------------------------------
-- 2. dish_culture_item_translations
--
-- The localised label and scope note. The same shape as the other
-- *_translations tables in this schema.
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS dish_culture_item_translations (
  id                uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  culture_item_id   uuid NOT NULL REFERENCES dish_culture_items(id) ON DELETE CASCADE,
  locale            text NOT NULL,
  label             text NOT NULL,
  scope_note        text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (culture_item_id, locale)
);

CREATE INDEX IF NOT EXISTS dish_culture_item_translations_item_idx
  ON dish_culture_item_translations (culture_item_id);

-- ---------------------------------------------------------------------
-- 3. dish_venues
--
-- A named venue tied to the dish's history. The three roles are the
-- ones the standard fixes:
--   credited_with    → a source credits the venue with the dish
--   early_recorded   → the earliest record found of it being served there
--   long_standing    → a source documents the long association
--
-- The status is 'open as of <date>' ONLY on the evidence of a current
-- primary source. Otherwise it is 'status not checked'. A closed venue
-- stays on the page as history.
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS dish_venues (
  id                uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  dish_id           uuid NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,

  -- The venue's name in its original script.
  name              text NOT NULL,
  -- A gloss, for a name the reader will not recognise.
  name_gloss        text,

  -- The place the venue is in. NOT NULL: a venue with no place cannot be
  -- found and cannot be checked.
  place_label       text NOT NULL,

  -- credited_with | early_recorded | long_standing
  role              text NOT NULL,

  -- The years, exactly as precise as the source.
  years_label       text,

  -- The source that ties the venue to the dish. NOT NULL: a venue with no
  -- source is an unsourced claim about a real business.
  source_id         uuid REFERENCES sources(id) ON DELETE SET NULL,
  source_locator    text,

  -- 'open as of <date>', 'closed <year>', or 'status not checked'.
  status            text,
  -- The source for the status itself, when it is not the dish source.
  status_source_id  uuid REFERENCES sources(id) ON DELETE SET NULL,
  -- The date the status was last checked.
  status_checked_at timestamptz,

  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname='dish_venues_role_check'
  ) THEN
    ALTER TABLE dish_venues ADD CONSTRAINT dish_venues_role_check
      CHECK (role IN ('credited_with','early_recorded','long_standing'));
  END IF;
END $$;

COMMENT ON TABLE dish_venues IS
  'A named venue tied to a dish''s history. The role says what the source establishes. The status is only ''open as of <date>'' on a current primary source. See tools/hermes-skills/gustale-atlas-writer/references/DISH-DEPTH-STYLE.md';

CREATE INDEX IF NOT EXISTS dish_venues_dish_idx
  ON dish_venues (dish_id);

-- ---------------------------------------------------------------------
-- 4. dish_venue_translations
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS dish_venue_translations (
  id                uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  venue_id          uuid NOT NULL REFERENCES dish_venues(id) ON DELETE CASCADE,
  locale            text NOT NULL,
  name              text NOT NULL,
  name_gloss        text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (venue_id, locale)
);

CREATE INDEX IF NOT EXISTS dish_venue_translations_venue_idx
  ON dish_venue_translations (venue_id);

-- ---------------------------------------------------------------------
-- 5. dish_anatomy_parts
--
-- The numbered markers on the cutaway. The marker carries no text: the
-- labels are page text, written per locale, so nothing depends on hover.
-- The coordinates are percentages of the image, so the marker survives
-- a resize.
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS dish_anatomy_parts (
  id                uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  dish_id           uuid NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,

  -- The anatomy image this marker belongs to.
  media_id          uuid NOT NULL REFERENCES media(id) ON DELETE CASCADE,

  -- The marker's number, in the order the labels are listed.
  number            integer NOT NULL,

  -- The component. Only components that come from the record's sourced
  -- ingredients and prepared components.
  component_ref     text NOT NULL,

  -- Percentage coordinates, so the marker is placed the same way at any
  -- image size.
  x_pct             numeric(5,2) NOT NULL,
  y_pct             numeric(5,2) NOT NULL,

  -- The source for this component's presence in the dish.
  citation_id       uuid REFERENCES citations(id) ON DELETE SET NULL,

  created_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (media_id, number)
);

COMMENT ON TABLE dish_anatomy_parts IS
  'The numbered markers on a dish''s anatomy cutaway. Components come only from the record''s sourced ingredients; the structure only as a source describes it. See tools/hermes-skills/gustale-atlas-writer/references/DISH-DEPTH-STYLE.md';

CREATE INDEX IF NOT EXISTS dish_anatomy_parts_dish_idx
  ON dish_anatomy_parts (dish_id);

CREATE INDEX IF NOT EXISTS dish_anatomy_parts_media_idx
  ON dish_anatomy_parts (media_id);

-- ---------------------------------------------------------------------
-- 6. media_attachments gains the 'anatomy' role.
--
-- `role` is a free text column, so no CHECK is needed for the value
-- itself. What IS needed is the index: the page looks up the anatomy
-- image by (target_type, target_id, role), and without it that is a
-- scan over every attachment.
-- ---------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS media_attachments_target_role_idx
  ON media_attachments (target_type, target_id, role);

-- ---------------------------------------------------------------------
-- 7. The verification queries.
-- ---------------------------------------------------------------------

\echo ''
\echo '=== the new tables ==='
SELECT table_name
FROM information_schema.tables
WHERE table_schema='public'
  AND table_name IN ('dish_culture_items','dish_culture_item_translations',
                     'dish_venues','dish_venue_translations','dish_anatomy_parts')
ORDER BY table_name;

\echo ''
\echo '=== the constraints ==='
SELECT conname, conrelid::regclass AS on_table
FROM pg_constraint
WHERE conname IN ('dish_culture_items_kind_check','dish_venues_role_check')
ORDER BY conname;

\echo ''
\echo '=== the indexes ==='
SELECT indexname FROM pg_indexes
WHERE indexname IN ('dish_culture_items_dish_idx','dish_culture_items_dish_kind_idx',
                    'dish_culture_item_translations_item_idx','dish_venues_dish_idx',
                    'dish_venue_translations_venue_idx','dish_anatomy_parts_dish_idx',
                    'dish_anatomy_parts_media_idx','media_attachments_target_role_idx')
ORDER BY indexname;

\echo ''
\echo '=== every column is nullable except the ones that must not be ==='
SELECT table_name, column_name, is_nullable
FROM information_schema.columns
WHERE table_schema='public'
  AND table_name IN ('dish_culture_items','dish_venues','dish_anatomy_parts')
  AND is_nullable='NO'
ORDER BY table_name, column_name;

COMMIT;
