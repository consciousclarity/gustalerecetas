-- Gustale — the C2 CONTENT FIXTURES. CI and local development ONLY.
--
-- ⚠ THIS FILE MUST NEVER BE APPLIED TO THE LIVE DATABASE. ⚠
--
-- WHY IT EXISTS
-- -------------
-- Migration 0066 (the C2 content batch) rewrites SIX specific dishes:
-- ayam-pansuh, biryani-hyderabadi, knife-cut-noodles, kuksi, luwombo
-- and moussaka-greek. It asserts that the rewrites happened.
--
-- The CI database carries SEVEN dishes, and only ONE of those six
-- (moussaka-greek) is among them. So without this seed, migration 0066
-- on CI would have nothing to rewrite and its assertions would never
-- run.
--
-- That is not a hypothetical. The migration as it was written FAILED
-- on CI, and the failure was a false one: its UPDATE guard matched the
-- live text ('Considered the national dish of Greece.') while the CI
-- seed carried the shorter variant ('The national dish of Greece.'), so
-- the UPDATE matched zero rows and the assertion then fired on a row
-- that had never been touched. The bug was invisible to CI because the
-- CI seed did not carry the rows the migration was written against.
--
-- So the rows are here now, carrying the SAME pre-migration text the
-- live database carries. The assertions in 0066 then run for real on
-- CI, and they will keep running for every future change to those six
-- descriptions.
--
-- IT IS A SEED, NOT A MIGRATION
-- ------------------------------
-- The live gate applies ONE file at a time, by path, from
-- db/migrations/ — see scripts/apply-migration-live.sh. A file in
-- packages/db/ is never picked up by that gate, exactly like
-- seed-atlas-fixtures.sql and seed-moussaka.sql. That is the whole
-- point of this file's existence: the six dishes are REAL content on
-- live, and CI needs to see them to test the migration that rewrites
-- them. Putting them in a migration would have put them on live.
--
-- THE TEXT IS THE PRE-MIGRATION TEXT
-- ----------------------------------
-- Every description below is the text as it stands on live BEFORE
-- 0066 runs, so the migration has something real to rewrite. Do not
-- "fix" these to the post-migration text: that would make the
-- migration's UPDATEs no-ops and its assertions vacuous.
--
-- IDEMPOTENT. Every insert uses ON CONFLICT DO NOTHING.

\set ON_ERROR_STOP on

BEGIN;

-- The author. The C2 dishes are published content, so they need one.
INSERT INTO users (id, email, display_name, role)
VALUES ('00000000-0000-0000-0000-000000000001'::uuid, 'alex@example.com', 'Alejandro Aguilar', 'admin')
ON CONFLICT (id) DO NOTHING;

-- ─────────────────────────────────────────────────────────────────────
-- The two dishes whose text lives in `description_sentences`
-- ─────────────────────────────────────────────────────────────────────
--
-- These two are `sentence_managed`: the sentence table is the source of
-- truth and the column is rendered from it. That is why 0066 writes
-- the sentences first and the column second.

-- biryani-hyderabadi — "raita" and "among the most famous" go.
--
-- The long description below is live's, verbatim. It is NOT a
-- placeholder: the migration asserts that "raita" appears in NEITHER
-- the short nor the long description, so a fixture that put "raita" in
-- the long text would have failed the assertion for a reason that had
-- nothing to do with the migration.
INSERT INTO dishes (
  id, slug, canonical_name, short_description, long_description,
  status, created_by, last_edited_by
)
VALUES (
  'e3187604-124a-4fac-824f-87ed42f3bed9'::uuid,
  'biryani-hyderabadi',
  'Hyderabadi biryani',
  'A mixed rice dish of layered basmati rice, marinated meat (typically chicken, mutton, or goat), fried onions, saffron, and whole spices. The Hyderabadi version is among the most famous.',
  'Hyderabadi biryani is a layered rice-and-meat dish from Hyderabad, in southern India. Unlike the Lucknowi style, where meat and rice are cooked separately before layering, the Hyderabadi method marinates the meat in yogurt and spices, partially cooks the basmati rice, then seals the pot with dough and slow-cooks over a low flame so the flavors steam together ("dum" cooking). The dish is traditionally made with goat, though chicken and vegetarian versions are common. Saffron, fried onions, mint, and whole spices like cardamom, cloves, and bay leaves give the rice its characteristic aroma and pale gold color.

The dish traces to the kitchens of the Nizam of Hyderabad, the princely rulers who patronized a hybrid cuisine blending Mughal Persian techniques with local Telugu and Deccani ingredients. Today it is served across South India, in Hyderabadi restaurants worldwide, and at weddings and Eid celebrations as a celebratory dish. The distinct accompaniments — mirchi ka salan (a tangy green-chili curry) and dahi chutney — are part of what defines "Hyderabadi" biryani specifically, rather than the broader Indian biryani family.

There are two main Hyderabadi styles: "kachi" biryani, where raw marinated meat is layered with par-cooked rice and cooked together (the more traditional method), and "pakki" biryani, where the meat is fully cooked before being layered with rice. The choice of fat is also a marker — some cooks insist on goat fat or ghee for the deep flavor it imparts. Today, Hyderabadi biryani is a protected geographical indication in India, and is widely considered one of the country''s most distinctive regional rice dishes.',
  'published',
  '00000000-0000-0000-0000-000000000001'::uuid,
  '00000000-0000-0000-0000-000000000001'::uuid
)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO description_sentences (dish_id, position, field, locale, text)
VALUES
  ('e3187604-124a-4fac-824f-87ed42f3bed9'::uuid, 1, 'short', 'en',
   'A mixed rice dish of layered basmati rice, marinated meat (typically chicken, mutton, or goat), fried onions, saffron, and whole spices. '),
  ('e3187604-124a-4fac-824f-87ed42f3bed9'::uuid, 2, 'short', 'en',
   'The Hyderabadi version is among the most famous.')
ON CONFLICT (dish_id, field, locale, "position") DO NOTHING;

-- moussaka-greek — the standing claim goes. The live text is the
-- 'Considered the national dish of Greece.' variant; it is written
-- here in that form so the CI text matches the live text exactly.
--
-- The dish row and its sentences already exist from
-- packages/db/seed-moussaka.sql, so this file only corrects the ONE
-- sentence that 0066 rewrites, and only when the seed left the
-- shorter variant in place.
UPDATE description_sentences
   SET text = 'Considered the national dish of Greece.'
 WHERE dish_id = '00000000-0000-0000-0000-000000000020'::uuid
   AND field = 'short'
   AND locale = 'en'
   AND "position" = 2
   AND text = 'The national dish of Greece.';

-- The column is rendered from the sentences, so it follows.
UPDATE dishes d
   SET short_description = (
       SELECT string_agg(s.text, '' ORDER BY s."position")
         FROM description_sentences s
        WHERE s.dish_id = d.id
          AND s.field = 'short'
          AND s.locale = 'en'
   )
 WHERE d.slug = 'moussaka-greek';

-- ─────────────────────────────────────────────────────────────────────
-- The four dishes whose text lives in the column
-- ─────────────────────────────────────────────────────────────────────
--
-- These four have no 'short' sentences, so `sentence_managed` is false
-- and the column is the source of truth.

INSERT INTO dishes (
  id, slug, canonical_name, short_description, long_description,
  status, created_by, last_edited_by
)
VALUES
  ('22af9e21-2502-453f-b4b5-51c3a63d451b'::uuid,
   'ayam-pansuh',
   'Ayam pansuh',
   'A Malaysian chicken dish of Sarawak''s Dayaks, cooked in a water-filled bamboo stalk with seasonings and covered with leaves from the cassava plant. It is often served to guests during the festive season.',
   'It is the most common traditional food often served to guests in Sarawak, especially during the ethnic festive season.',
   'published',
   '00000000-0000-0000-0000-000000000001'::uuid,
   '00000000-0000-0000-0000-000000000001'::uuid),
  ('ade15dba-5ba7-4364-ad56-79739c34b172'::uuid,
   'knife-cut-noodles',
   'Knife-cut noodles',
   'A Chinese noodle associated with Shanxi, made by thinly slicing a block of dough directly into boiling water. The cooked ribbons are fairly thick and chewy; Datong’s variation is the most famous.',
   'As the name implies, unlike pulled noodles, they are prepared by thinly cutting a block of dough directly into boiling water. The resulting noodles are ribbon-shaped, fairly thick, and chewy when cooked. Among the knife-cut noodle variations in Shanxi, the style from Datong became the most famous.',
   'published',
   '00000000-0000-0000-0000-000000000001'::uuid,
   '00000000-0000-0000-0000-000000000001'::uuid),
  ('0d6a9df7-7067-4c33-bd03-128fbd5ec844'::uuid,
   'kuksi',
   'Kuksi',
   'A cold, often spicy noodle dish with beef from the Koryo-saram cuisine of ethnic Koreans in the former Soviet Union, a variation on janchi-guksu.',
   'It is served cold and often spicy with beef. It is the Koryo-saram version of janchi-guksu.',
   'published',
   '00000000-0000-0000-0000-000000000001'::uuid,
   '00000000-0000-0000-0000-000000000001'::uuid),
  ('be786c23-6112-41ef-abee-4639eb6de844'::uuid,
   'luwombo',
   'Luwombo',
   'A Ugandan stew or sauce made with smoked young leaves of the Ndiizi banana plant. Reserved for Buganda’s kings and princes from 1887, it is now eaten by the Baganda generally and other Ugandan ethnic groups.',
   'Starting in 1887 in pre-colonial Buganda, the dish was reserved for kings and princes, but has since become eaten by the general Baganda populace, and by other ethnic groups in Uganda.',
   'published',
   '00000000-0000-0000-0000-000000000001'::uuid,
   '00000000-0000-0000-0000-000000000001'::uuid)
ON CONFLICT (slug) DO NOTHING;

COMMIT;
