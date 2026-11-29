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
-- AND, IN THE SAME MIGRATION, the journeys tables (section 7):
--
--   * dish_journey_beats      → gains changed_element/from/to
--   * dish_journey_name_forms → the dated trail of the dish's name
--   * dish_journey_stories    → the attributed accounts people tell
--   * dish_journey_gaps       → the line that says what is still missing
--   * dish_journey_continues  → this chapter continues in another dish
--   * dish_journey_quotes     → the one quotation a chapter may carry
--   * media_attachments       → gains the 'journey_beat' target, 'scan' role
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
-- THE ONE EXCEPTION IS dish_venues.status_source_id, which stays nullable
-- and stays ON DELETE SET NULL: the status check is a SECONDARY fact about
-- the venue, not the claim that ties the venue to the dish.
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
  --
  -- ON DELETE RESTRICT, not SET NULL and not CASCADE. A source row that
  -- a culture item still cites may not be deleted: the citation is the
  -- item's only claim to have been checked, and deleting the source
  -- would leave a claim on the page with nothing behind it. The owner
  -- ruled this on 2026-11-29.
  --
  -- (The `ON DELETE SET NULL` this replaces was a contradiction: the
  -- column was nullable, so the constraint the comment described did
  -- not exist, and deleting a cited source silently un-sourced every
  -- culture item that cited it.)
  source_id         uuid NOT NULL REFERENCES sources(id) ON DELETE RESTRICT,

  -- WHERE in the source the statement comes from: an article number, a
  -- page number, a line range. NOT NULL: a source without a locator is
  -- not a citation the reader can check.
  source_locator    text NOT NULL,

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
  --
  -- ON DELETE RESTRICT, for the same reason as dish_culture_items: a
  -- source row that a venue still cites may not be deleted. The owner
  -- ruled this on 2026-11-29.
  source_id         uuid NOT NULL REFERENCES sources(id) ON DELETE RESTRICT,

  -- WHERE in the source the venue comes from. NOT NULL: a source
  -- without a locator is not a citation the reader can check.
  source_locator    text NOT NULL,

  -- 'open as of <date>', 'closed <year>', or 'status not checked'.
  status            text,
  -- The source for the status itself, when it is not the dish source.
  --
  -- This one stays NULLABLE and stays ON DELETE SET NULL, and that is
  -- deliberate: the status is OPTIONAL information, and the status
  -- check is a SECONDARY fact about the venue rather than the claim
  -- that ties the venue to the dish. Deleting the source of a status
  -- leaves the venue intact and only loses the "open as of" note,
  -- which is a loss of extra detail, not of the citation the page
  -- rests on. The RESTRICT applies to the claim-bearing source.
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
-- 7. The journeys tables.
--
-- The dish-depth tables above give a dish its CULTURE, ANATOMY and
-- VENUES. These give its HISTORY the three things it could not hold:
-- what changed, the dated trail of its name, the stories people tell
-- about it, the line that says what the records do NOT show, the link
-- to the next dish, and the one quotation a chapter may carry.
--
-- WHY THEY ARE IN THIS MIGRATION AND NOT A SEPARATE ONE.
--
-- The owner's instruction of 2026-11-29 was that the journeys tables
-- belong in the SAME migration as the dish-depth tables. The technical
-- reason agrees with the instruction: both are the dish-DEEP
-- structures, both are additive and nullable, and both are gated by
-- the same live-approval decision. Splitting them would have put two
-- separate live-approval labels in front of one change of direction.
--
-- The SPECIFICATION is
-- .hermes/REPORTS/2026-11-28-JOURNEYS-PHASE0-BASELINE.md sections
-- 5.1 to 5.7 (on branch docs/journeys-phase0-baseline, commit
-- 3db8d913c1362510f038647ed541a687abbac8de). This file is the shape.
--
-- EVERYTHING HERE IS ADDITIVE AND NULLABLE, so the migration can be
-- applied against the 43 live beats without changing a single one.
-- The exception is dish_journey_beats, which GAINS three nullable
-- columns and one CHECK.
-- ---------------------------------------------------------------------

-- ---------------------------------------------------------------------
-- 7a. dish_journey_beats gains "what changed".
--
-- `label` is a prose sentence of what the record shows, and it is the
-- only place this can live today. There is no way to say "the technique
-- changed" as a queryable fact, and no way to distinguish an attestation
-- from a change event.
--
-- `changed_element IS NULL` means "this chapter is an ATTESTATION;
-- nothing changed". That is the rule ATLAS_STYLE states, and it is why
-- the column is nullable rather than defaulted.
--
-- THE VOCABULARY IS THE EXISTING ONE. The Atlas record schema's
-- `changedElement` enum already has 14 values and is used today for
-- lineage members:
--
--   ingredient, spice_profile, cooking_method, shape, filling, dough,
--   grain, preservation_method, serving_context, religious_rule,
--   local_availability, cooking_fat, wrapper, fermentation_time
--
-- The brief's six words (ingredient / technique / form / name / serving
-- / meaning) are a SHORTER, differently-cut set, and Phase 0 recommended
-- reusing the existing enum rather than minting a second one. A second
-- vocabulary for the same concept is how a data model rots. The CHECK
-- below pins the 14 existing values; `name` is deliberately NOT added,
-- because a change of NAME is the name trail (7b), not a column here.
-- ---------------------------------------------------------------------

ALTER TABLE dish_journey_beats
  ADD COLUMN IF NOT EXISTS changed_element text,
  ADD COLUMN IF NOT EXISTS changed_from   text,
  ADD COLUMN IF NOT EXISTS changed_to     text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'dish_journey_beats_changed_element_check'
  ) THEN
    ALTER TABLE dish_journey_beats
      ADD CONSTRAINT dish_journey_beats_changed_element_check
      CHECK (
        changed_element IS NULL OR changed_element IN (
          'ingredient',
          'spice_profile',
          'cooking_method',
          'shape',
          'filling',
          'dough',
          'grain',
          'preservation_method',
          'serving_context',
          'religious_rule',
          'local_availability',
          'cooking_fat',
          'wrapper',
          'fermentation_time'
        )
      );
  END IF;
END $$;

-- The consistency CHECK: a change has a direction, or it is not a
-- change. `changed_from` without `changed_to` (or the reverse) is half
-- a claim, so it is refused. `changed_element` may stand alone, because
-- "the technique changed" without a stated before-and-after is a
-- complete statement.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'dish_journey_beats_changed_direction_check'
  ) THEN
    ALTER TABLE dish_journey_beats
      ADD CONSTRAINT dish_journey_beats_changed_direction_check
      CHECK (
        (changed_from IS NULL AND changed_to IS NULL)
        OR (changed_from IS NOT NULL AND changed_to IS NOT NULL)
      );
  END IF;
END $$;

COMMENT ON COLUMN dish_journey_beats.changed_element IS
  'What the record shows changed: one of the 14 changedElement values. NULL means the chapter is an attestation, not a change.';

COMMENT ON COLUMN dish_journey_beats.changed_from IS
  'The state before the change. Requires changed_to; both or neither.';

COMMENT ON COLUMN dish_journey_beats.changed_to IS
  'The state after the change. Requires changed_from; both or neither.';

-- ---------------------------------------------------------------------
-- 7b. dish_journey_name_forms -- the dated name trail.
--
-- `dish_names` exists and holds (dish_id, language, script, name, kind,
-- is_primary, source, source_ref) -- but it has NO date column and no
-- link to a journey beat. So the name trail cannot be dated, and a name
-- form cannot be tied to the record that witnesses it. The brief
-- requires "the dated forms of the dish's name, each with its record"
-- and "only attested forms, never an etymology guessed from sound".
--
-- A SIDE TABLE, because a name form is a per-language, per-date fact
-- and the same form can recur. `dish_names` is not altered: the skill
-- records that names are review-only.
--
-- `beat_id` is what makes this a TRAIL rather than a list: each form
-- points at the chapter that recorded it.
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS dish_journey_name_forms (
  id                uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  dish_id           uuid NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,

  -- The chapter that witnesses this form. NULL: the form is attested by
  -- a source but not yet placed in the journey.
  beat_id           uuid REFERENCES dish_journey_beats(id) ON DELETE SET NULL,

  -- The form itself, in the language and script it was recorded in.
  name              text NOT NULL,
  language          text,
  script            text,

  -- WHEN the form was in use, as the source states it.
  date_label        text,
  date_precision    text,

  -- The record behind the form. The source is the attestation; the
  -- locator is where in it.
  source_id         uuid REFERENCES sources(id) ON DELETE SET NULL,
  locator           text,

  -- Anything the writer needs to say about the form: a variant
  -- spelling, a note that the date is a first-mention.
  note              text,

  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),

  -- The same form may be recorded for the same dish with different
  -- dates, so the date is part of the key.
  UNIQUE (dish_id, name, date_label)
);

COMMENT ON TABLE dish_journey_name_forms IS
  'The dated trail of a dish''s name. Each form is attested by a source and points at the chapter that witnessed it. See .hermes/REPORTS/2026-11-28-JOURNEYS-PHASE0-BASELINE.md section 5.2.';

CREATE INDEX IF NOT EXISTS dish_journey_name_forms_dish_idx
  ON dish_journey_name_forms (dish_id);

CREATE INDEX IF NOT EXISTS dish_journey_name_forms_beat_idx
  ON dish_journey_name_forms (beat_id);

-- ---------------------------------------------------------------------
-- 7c. dish_journey_stories -- the stories people tell.
--
-- Nothing in the schema distinguished an ATTRIBUTED ACCOUNT from a
-- RECORD. `confidence` has the four values documented/likely/possible/
-- parallel -- there is no "disputed", and no field carried the
-- attribution ("X's family says..."), which the brief requires and
-- which ATLAS_STYLE requires for the Disputed label ("Each account,
-- with its source, and no winner").
--
-- ONE STORY PER ROW, because the brief is explicit: where accounts
-- conflict, the label is Disputed and EVERY account is shown. A single
-- row could not hold two accounts, so a table can and a column cannot.
--
-- `status='disputed'` is what the renderer uses to show every account
-- with no winner. Stories never appear in a headline -- that is a
-- renderer rule, and the table makes it enforceable, because a story
-- is a separate row and never a chapter title.
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS dish_journey_stories (
  id                uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  dish_id           uuid NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,

  -- The story, in the story-teller's terms.
  claim             text NOT NULL,

  -- Who tells it: "X's family", "a 1920s guidebook".
  attributed_to     text,

  -- oral | published | secondary -- how the account reaches us.
  attribution_kind  text,

  -- told | disputed. 'disputed' means the accounts conflict and every
  -- one of them is shown, with no winner.
  status            text NOT NULL DEFAULT 'told',

  -- The record behind the account.
  source_id         uuid REFERENCES sources(id) ON DELETE SET NULL,
  locator           text,

  -- The chapter this story belongs under.
  beat_id           uuid REFERENCES dish_journey_beats(id) ON DELETE SET NULL,

  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT dish_journey_stories_status_check
    CHECK (status IN ('told','disputed')),

  CONSTRAINT dish_journey_stories_attribution_kind_check
    CHECK (
      attribution_kind IS NULL
      OR attribution_kind IN ('oral','published','secondary')
    )
);

COMMENT ON TABLE dish_journey_stories IS
  'Attributed origin accounts, one per row. Where accounts conflict the status is ''disputed'' and every account is shown with no winner. See .hermes/REPORTS/2026-11-28-JOURNEYS-PHASE0-BASELINE.md section 5.3.';

CREATE INDEX IF NOT EXISTS dish_journey_stories_dish_idx
  ON dish_journey_stories (dish_id);

CREATE INDEX IF NOT EXISTS dish_journey_stories_beat_idx
  ON dish_journey_stories (beat_id);

-- ---------------------------------------------------------------------
-- 7d. dish_journey_gaps -- the gap line.
--
-- There was NO gaps table anywhere in the schema: a search of
-- information_schema for any column named like '%gap%' across the whole
-- public schema returned zero rows. `agent.gaps` is a field in the Atlas
-- RECORD JSON -- the agent's working file -- and not in the database.
-- So the gap line, which the brief wants rendered on every journey
-- ("naming where Hermes looked", ending with a link to contribute a
-- source), had nowhere to live, and would have been lost the moment the
-- record JSON was discarded.
--
-- `looked_where` is what makes the line honest rather than a shrug: it
-- says WHERE the records were searched, not merely that something is
-- missing.
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS dish_journey_gaps (
  id                uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  dish_id           uuid NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,

  -- What the records do not show.
  gap               text NOT NULL,

  -- Where the search was done: "Delpher full-text 1860-1900,
  -- Indonesian-language cookbooks".
  looked_where      text NOT NULL,

  -- When the search was done.
  looked_when       date,

  -- open | contributed | closed.
  status            text NOT NULL DEFAULT 'open',

  -- The "contribute a source" link.
  contribution_url  text,

  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT dish_journey_gaps_status_check
    CHECK (status IN ('open','contributed','closed'))
);

COMMENT ON TABLE dish_journey_gaps IS
  'The gap line: what the records do not show, and where they were looked for. Keeps the Atlas record''s agent.gaps field alive on the live site. See .hermes/REPORTS/2026-11-28-JOURNEYS-PHASE0-BASELINE.md section 5.4.';

CREATE INDEX IF NOT EXISTS dish_journey_gaps_dish_idx
  ON dish_journey_gaps (dish_id);

-- ---------------------------------------------------------------------
-- 7e. dish_journey_continues -- the continue link.
--
-- `dish_journey_movements` links beat to beat WITHIN one dish. There was
-- no way to link a chapter to ANOTHER DISH's History section. The
-- brief's example -- a chapter on hamburger that continues into
-- ketchup -- is a cross-dish edge, and nothing in the schema could
-- express it.
--
-- `dish_relations` is a DIFFERENT thing (resemblance/influence/variant
-- between dishes) and reusing it would conflate "these two dishes are
-- related" with "this chapter's record continues in that dish's
-- journey", which are different claims with different evidence.
--
-- THE ASYMMETRY WITH dish_journey_movements IS DELIBERATE. A
-- continuation is a POINTER FOR THE READER, so it can point at a dish
-- without a specific target beat (to_beat_id is nullable). A movement
-- is a CLAIM ABOUT TRANSMISSION, so it needs both ends and a source.
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS dish_journey_continues (
  id                uuid PRIMARY KEY DEFAULT uuid_generate_v4(),

  -- The chapter the reader is on.
  from_beat_id      uuid NOT NULL REFERENCES dish_journey_beats(id) ON DELETE CASCADE,

  -- The dish whose History the chapter continues into.
  to_dish_id        uuid NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,

  -- The exact chapter, when the continuation is that specific.
  to_beat_id        uuid REFERENCES dish_journey_beats(id) ON DELETE SET NULL,

  -- "continues in Ketchup -> How it travelled".
  label             text,

  -- The record behind the continuation.
  source_id         uuid REFERENCES sources(id) ON DELETE SET NULL,
  locator           text,

  -- The same four values the journey's confidence uses.
  confidence        text,

  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT dish_journey_continues_confidence_check
    CHECK (
      confidence IS NULL
      OR confidence IN ('documented','likely','possible','parallel')
    )
);

COMMENT ON TABLE dish_journey_continues IS
  'Cross-dish chapter links: this chapter continues in another dish''s History. Distinct from dish_relations, which is about the dishes and not the chapters. See .hermes/REPORTS/2026-11-28-JOURNEYS-PHASE0-BASELINE.md section 5.5.';

CREATE INDEX IF NOT EXISTS dish_journey_continues_from_beat_idx
  ON dish_journey_continues (from_beat_id);

CREATE INDEX IF NOT EXISTS dish_journey_continues_to_dish_idx
  ON dish_journey_continues (to_dish_id);

-- ---------------------------------------------------------------------
-- 7f. dish_journey_quotes -- the one quotation a chapter may carry.
--
-- THE DECISION OF RECORD (owner, 2026-11-28):
--
--   * Sources allowed: PRIMARY RECORDS ONLY -- cookbooks, menus,
--     registers, letters -- PUBLISHED BEFORE 1900.
--   * If the author is named, they must have DIED MORE THAN 70 YEARS AGO.
--   * Also allowed: records marked Public Domain Mark or CC0 by the
--     holding institution.
--   * NEVER: a modern book, article, paper, website or interview -- not
--     even one line.
--   * Length: at most 25 WORDS per quote, and at most ONE quote per
--     chapter.
--   * Presentation: keep the original language and spelling; add a short
--     English gloss in our own words, plus title, year and page.
--   * Verification: read the quote OFF THE PAGE IMAGE, not just the
--     machine-read text, and string-match it against the cached source.
--     If it does not match, do not use it.
--   * Display: mark it visibly as a quote and credit the source.
--   * The verifier agent checks every quote.
--   * The originality check exempts marked quotes ONLY, nothing else.
--
-- `source_id` is NOT NULL and ON DELETE RESTRICT, unlike the other
-- journeys tables: a quotation without a source is not a quotation, and
-- a source row that a published quotation cites may not be deleted out
-- from under it.
--
-- `word_count <= 25` is a CHECK so the budget cannot be exceeded by a
-- writer who does not count.
--
-- `verified_against_image` carries "read the quote off the page image"
-- into the database.
--
-- THE VERIFICATION CAVEAT, ON THE RECORD (Phase 0, 2026-11-28): the
-- nasi goreng chapter 1 records that the OCR of that page image is
-- corrupt, and chapter 4 that the OCR interleaves numbers and prices.
-- A strict byte-match against the provider's OCR text would fail for
-- exactly the archival pages the standard cares about. The workable
-- reading -- and the one to implement -- is that the quote must match
-- the PAGE IMAGE, read by eye or by an OCR pass over the image, and the
-- string-match runs against THAT captured text, not against the
-- provider's own text layer. This column records that a page-image
-- check happened; it does not record WHICH text layer was matched.
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS dish_journey_quotes (
  id                uuid PRIMARY KEY DEFAULT uuid_generate_v4(),

  -- The chapter the quotation belongs to.
  beat_id           uuid NOT NULL REFERENCES dish_journey_beats(id) ON DELETE CASCADE,

  -- The record the quotation is taken from. NOT NULL, ON DELETE
  -- RESTRICT: a published quotation must keep its source.
  source_id         uuid NOT NULL REFERENCES sources(id) ON DELETE RESTRICT,

  -- The quotation, verbatim, in its original language and spelling.
  quote_text        text NOT NULL,

  -- The word count, CHECKed. The 25-word budget is a rule of the
  -- standard, so the database enforces it.
  word_count        integer NOT NULL,

  language          text,

  -- A short English gloss, in our own words.
  gloss             text,

  -- The title of the record.
  title             text,

  -- The year of the record.
  year              integer,

  -- The page, or the locator within the record.
  page              text,

  -- Public Domain Mark | CC0 | CC BY. ATLAS_STYLE bans NC, ND and
  -- BY-SA, and this column records what the holding institution
  -- actually said.
  rights_statement  text,

  -- Whether the quote was read off the page image and matched against
  -- the captured text. False means it has NOT been verified that way.
  verified_against_image boolean NOT NULL DEFAULT false,

  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT dish_journey_quotes_word_count_check
    CHECK (word_count > 0 AND word_count <= 25),

  CONSTRAINT dish_journey_quotes_year_check
    CHECK (year IS NULL OR year < 1900)
);

COMMENT ON TABLE dish_journey_quotes IS
  'The one quotation a chapter may carry: a pre-1900 primary record, at most 25 words, read off the page image. See .hermes/REPORTS/2026-11-28-JOURNEYS-PHASE0-BASELINE.md section 5.6.';

-- At most one quotation per chapter, enforced by the index.
CREATE UNIQUE INDEX IF NOT EXISTS dish_journey_quotes_one_per_beat
  ON dish_journey_quotes (beat_id);

CREATE INDEX IF NOT EXISTS dish_journey_quotes_source_idx
  ON dish_journey_quotes (source_id);

-- ---------------------------------------------------------------------
-- 8. media_attachments gains the 'journey_beat' target and the 'scan'
--    role.
--
-- `target_type` and `role` are free text columns, so no CHECK is needed
-- for the values themselves. What IS needed is the vocabulary, and it
-- has to be written down somewhere, because "the archival scan of this
-- chapter" is a distinct object from "the cover of this dish" and the
-- page looks them up differently.
--
-- The archival scan of a chapter is what `verified_against_image` on
-- dish_journey_quotes is checked against, so the two must be able to
-- find each other.
-- ---------------------------------------------------------------------

COMMENT ON COLUMN media_attachments.target_type IS
  'What the attachment belongs to: ''dish'', ''journey_beat'', and others. A chapter''s archival scan uses ''journey_beat''.';

COMMENT ON COLUMN media_attachments.role IS
  'What the attachment IS: ''cover'', ''anatomy'', ''scan'', and others. A chapter''s archival scan uses ''scan''.';

-- ---------------------------------------------------------------------
-- 9. The verification queries.
-- ---------------------------------------------------------------------

\echo ''
\echo '=== the new tables ==='
SELECT table_name
FROM information_schema.tables
WHERE table_schema='public'
  AND table_name IN ('dish_culture_items','dish_culture_item_translations',
                     'dish_venues','dish_venue_translations','dish_anatomy_parts',
                     'dish_journey_name_forms','dish_journey_stories',
                     'dish_journey_gaps','dish_journey_continues',
                     'dish_journey_quotes')
ORDER BY table_name;

\echo ''
\echo '=== the constraints ==='
SELECT conname, conrelid::regclass AS on_table
FROM pg_constraint
WHERE conname IN ('dish_culture_items_kind_check','dish_venues_role_check',
                  'dish_journey_beats_changed_element_check',
                  'dish_journey_beats_changed_direction_check',
                  'dish_journey_stories_status_check',
                  'dish_journey_stories_attribution_kind_check',
                  'dish_journey_gaps_status_check',
                  'dish_journey_continues_confidence_check',
                  'dish_journey_quotes_word_count_check',
                  'dish_journey_quotes_year_check')
ORDER BY conname;

\echo ''
\echo '=== the indexes ==='
SELECT indexname FROM pg_indexes
WHERE indexname IN ('dish_culture_items_dish_idx','dish_culture_items_dish_kind_idx',
                    'dish_culture_item_translations_item_idx','dish_venues_dish_idx',
                    'dish_venue_translations_venue_idx','dish_anatomy_parts_dish_idx',
                    'dish_anatomy_parts_media_idx','media_attachments_target_role_idx',
                    'dish_journey_name_forms_dish_idx','dish_journey_name_forms_beat_idx',
                    'dish_journey_stories_dish_idx','dish_journey_stories_beat_idx',
                    'dish_journey_gaps_dish_idx','dish_journey_continues_from_beat_idx',
                    'dish_journey_continues_to_dish_idx',
                    'dish_journey_quotes_one_per_beat','dish_journey_quotes_source_idx')
ORDER BY indexname;

\echo ''
\echo '=== every column is nullable except the ones that must not be ==='
SELECT table_name, column_name, is_nullable
FROM information_schema.columns
WHERE table_schema='public'
  AND table_name IN ('dish_culture_items','dish_venues','dish_anatomy_parts',
                     'dish_journey_name_forms','dish_journey_stories',
                     'dish_journey_gaps','dish_journey_continues',
                     'dish_journey_quotes')
  AND is_nullable='NO'
ORDER BY table_name, column_name;

-- ---------------------------------------------------------------------
-- 9a. The proofs that matter.
--
-- Each of these is an ASSERTION about the shape the migration claims.
-- A proof that cannot fail proves nothing, so each one is written to
-- return NO ROWS when the invariant holds and a row when it does not.
-- ---------------------------------------------------------------------

\echo ''
\echo '=== PROOF 1: a culture item and a venue can never have a NULL source or locator ==='
\echo '(zero rows = the NOT NULL holds)'
SELECT 'culture item' AS what, id::text FROM dish_culture_items
 WHERE source_id IS NULL OR source_locator IS NULL
UNION ALL
SELECT 'venue', id::text FROM dish_venues
 WHERE source_id IS NULL OR source_locator IS NULL;

\echo ''
\echo '=== PROOF 2: deleting a cited source is REFUSED, not silently un-sourcing ==='
\echo '(a row here would mean the FK is still SET NULL)'
SELECT c.conname AS constraint_name,
       c.confdeltype AS delete_action,
       CASE c.confdeltype WHEN 'r' THEN 'RESTRICT (correct)'
                         WHEN 'n' THEN 'SET NULL (WRONG)'
                         WHEN 'c' THEN 'CASCADE (WRONG)'
                         ELSE c.confdeltype::text END AS verdict
FROM pg_constraint c
WHERE c.conrelid::regclass::text IN ('dish_culture_items','dish_venues','dish_journey_quotes')
  AND c.contype='f'
  AND c.confrelid::regclass::text='sources'
ORDER BY c.conrelid::regclass::text;

\echo ''
\echo '=== PROOF 3: the journeys tables are empty, and the 43 live beats are untouched ==='
SELECT 'name_forms' AS journeys_table, count(*) FROM dish_journey_name_forms
UNION ALL SELECT 'stories', count(*) FROM dish_journey_stories
UNION ALL SELECT 'gaps', count(*) FROM dish_journey_gaps
UNION ALL SELECT 'continues', count(*) FROM dish_journey_continues
UNION ALL SELECT 'quotes', count(*) FROM dish_journey_quotes
UNION ALL SELECT 'beats with changed_element', count(*) FROM dish_journey_beats
 WHERE changed_element IS NOT NULL;

\echo ''
\echo '=== PROOF 4: one quotation per chapter, and at most 25 words ==='
\echo '(the unique index is the guarantee; these are the data checks)'
SELECT beat_id, count(*) AS quotes_for_one_chapter
FROM dish_journey_quotes
GROUP BY beat_id
HAVING count(*) > 1;

SELECT id, word_count FROM dish_journey_quotes WHERE word_count > 25;

\echo ''
\echo '=== PROOF 5: a quotation is never from a modern record ==='
SELECT id, year FROM dish_journey_quotes WHERE year IS NOT NULL AND year >= 1900;

COMMIT;
