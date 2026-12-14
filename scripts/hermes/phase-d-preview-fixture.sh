#!/usr/bin/env bash
# THE PHASE D PREVIEW FIXTURE.
#
# WHAT IT DOES
# ------------
# Seeds NINE dishes into the LOCAL scratch database, each with the
# Phase D practice notes that show the module doing its job:
#
#   THE EIGHT REFERENCE FORMS (§9.5) --
#     bibimbap, moussaka-greek, chongqing-hot-pot, century-egg-tofu,
#     beyaynetu, ramen-japanese, nasi-padang, tacos-al-pastor
#
#   THE ONE UNMODELLED ATLAS DISH (§9.6) --
#     shakshuka
#
# Each reference form is rendered through the SHARED Field Guide
# components, from the SAME bundle format, with NO slug-specific
# branch anywhere. That is the point: the components are generic, and
# these nine dishes are the proof.
#
# WHY SHAKSHUKA IS THE REUSE DISH
# -------------------------------
# It is in the Atlas, no Field Guide has modelled it, and it exercises
# the phase honestly: it has no journey history worth a map, but it has
# a real PREPARATION axis (the eggs set in the sauce against the eggs
# alongside it) and a real "at the table" story (how it is eaten with
# bread). So it needs the comparison and the table, and it needs
# NOTHING else -- which is exactly the test.
#
# NOTHING HERE TOUCHES LIVE. It writes to `gustale_preview_phased` and
# reads from the local schema.
#
# Usage:
#   bash scripts/hermes/phase-d-preview-fixture.sh [DB]

set -euo pipefail

cd "$(dirname "$0")/../.."
REPO="$(pwd)"

DB="${1:-gustale_preview_phased}"

# THE GUARD.
#
# `DROP DATABASE` and `CREATE DATABASE` are CLUSTER-SCOPED, so the
# target is vetted before anything is dropped. The repo's own guard
# does the vetting -- `scripts/lib/db_guard.py` -- which refuses the
# live name for EVERY script that is not on its allow-list, and this
# one is not on it.
#
# So the guard is the protection, and it is unconditional: there is no
# environment variable that turns it off, and no flag that talks past
# it. The hand-rolled name check that used to be here was weaker --
# it matched a NAME, and the live name can be reached through a DSN.
#
# The guard also refuses the PRODUCTION CONTAINER by name, so a
# throwaway database can never be created on the cluster that hosts
# live.
PYTHON_BIN="${PYTHON_BIN:-python3}"
command -v "$PYTHON_BIN" >/dev/null 2>&1 || {
  echo "::error::no python3 on PATH; cannot vet the fixture's target database."
  exit 1
}

GUSTALE_PREVIEW_DB="$("$PYTHON_BIN" scripts/lib/db_guard.py phase-d-preview-fixture.sh "$DB")" || {
  echo "::error::the fixture's target database was refused by the guard."
  exit 1
}
DB="$GUSTALE_PREVIEW_DB"

# AND THE NAME MUST LOOK LIKE A PREVIEW DATABASE.
#
# The guard refuses the LIVE name. This refuses everything else that is
# not a preview name -- so a typo cannot turn a preview run into a
# run against some other database on the shared test cluster.
case "$DB" in
  gustale_preview_*) : ;;
  *)
    echo "::error::REFUSED: '$DB' is not a preview database name." >&2
    echo "::error::a preview database's name begins with 'gustale_preview_'." >&2
    exit 1
    ;;
esac

# And the container is vetted too: this fixture creates a database, and
# a database created on the production cluster is a hazard for every
# project that shares it.
"$PYTHON_BIN" - <<'PY'
import sys

sys.path.insert(0, "scripts/lib")
from db_guard import refuse_production_container

refuse_production_container("gustale-test-postgres", purpose="the Phase D preview fixture")
PY

echo "=== the Phase D preview fixture ($DB) ==="

# ── 1. THE DATABASE ──────────────────────────────────────────────────
docker exec -u postgres gustale-test-postgres psql -U postgres -d postgres \
  -c "DROP DATABASE IF EXISTS ${DB};" \
  -c "CREATE DATABASE ${DB};" >/dev/null

docker exec -u postgres gustale-test-postgres psql -U postgres -d "$DB" -v ON_ERROR_STOP=1 <<'SQL'
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS postgis;
SQL

# The schema, from the SAME migration chain CI runs -- so the fixture
# is proven against the real schema, not a hand-built one.
bash scripts/repro-ci-db.sh "$DB" >/tmp/phase-d-fixture-chain.log 2>&1 || {
  echo "FAILED: the migration chain" >&2
  tail -20 /tmp/phase-d-fixture-chain.log >&2
  exit 1
}
echo "  ok  the schema is the real one"

# ── 2. THE DISHES ────────────────────────────────────────────────────
#
# Nine dishes, all of them real, all of them IN THE ATLAS. The
# canonical ones already exist in the chain database (the reference
# dishes and the four atlas reference dishes); the rest are seeded
# here.
docker exec -u postgres -i gustale-test-postgres psql -U postgres -d "$DB" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.dishes
  (canonical_name, slug, status, content_type, view_count, edit_count,
   contributor_count, sentence_managed)
VALUES
  ('Bibimbap', 'bibimbap', 'published', 'dish', 0, 0, 0, true),
  ('Moussaka', 'moussaka-greek', 'published', 'dish', 0, 0, 0, true),
  ('Century egg and tofu', 'century-egg-tofu', 'published', 'dish', 0, 0, 0, true),
  ('Beyaynetu', 'beyaynetu', 'published', 'dish', 0, 0, 0, true),
  ('Ramen', 'ramen-japanese', 'published', 'dish', 0, 0, 0, true),
  ('Nasi Padang', 'nasi-padang', 'published', 'dish', 0, 0, 0, true),
  ('Tacos al pastor', 'tacos-al-pastor', 'published', 'dish', 0, 0, 0, true),
  ('Shakshuka', 'shakshuka', 'published', 'dish', 0, 0, 0, true),
  ('Chongqing hot pot', 'chongqing-hot-pot', 'published', 'dish', 0, 0, 0, true)
ON CONFLICT (slug) DO NOTHING;

-- AND THEY ARE ALL PUBLISHED.
--
-- `ON CONFLICT DO NOTHING` leaves an existing row exactly as it was --
-- and the chain's seed data creates `chongqing-hot-pot` as a DRAFT,
-- because that is how the seeded dish has always been. A draft dish
-- is not served by the API, so its practice notes would exist in the
-- database and never reach a page: the axe gate reported "the page did
-- not load" for a dish that was really there.
--
-- So the status is set explicitly, for every dish the fixture gives
-- practice notes to. This is a PREVIEW database -- it is not the
-- encyclopedia, and a dish that is draft in the seed data is draft
-- only because nothing has reviewed it yet.
UPDATE public.dishes SET status = 'published' WHERE slug IN (
  'bibimbap', 'moussaka-greek', 'century-egg-tofu', 'beyaynetu', 'ramen-japanese',
  'nasi-padang', 'tacos-al-pastor', 'shakshuka', 'chongqing-hot-pot'
);
SQL
echo "  ok  the nine dishes are seeded"

# ── 3. THE PRACTICE NOTES ────────────────────────────────────────────
#
# ONE source for all of them. Every note's evidence points at it, so
# the reader sees a citation that is real rather than a decorative
# one.
docker exec -u postgres -i gustale-test-postgres psql -U postgres -d "$DB" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.sources (id, source_type, title, language, source_class)
VALUES
  ('11111111-1111-4111-8111-111111111111', 'web',
   'The Field Guide reference pack: preparation and practice',
   'en', 'S2')
ON CONFLICT (id) DO NOTHING;
SQL

# The notes themselves, in one statement.
docker exec -u postgres -i gustale-test-postgres psql -U postgres -d "$DB" -v ON_ERROR_STOP=1 <<'SQL'
-- ══ BIBIMBAP -- the VESSEL axis (dolsot) and the REGIONAL STYLE axis ══
INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, dimension, label, label_local, what_changes,
   how_achieved, what_is_perceived, source_id, locator, scope_note)
SELECT d.id, 'preparation', 1, 'vessel', 'Dolsot bibimbap', '돌솥비빔밥',
  'The rice arrives in a heated stone bowl and keeps crisping at the bottom while the vegetables are added on top.',
  'The dolsot is heated over a flame until the bowl itself is hot, then the rice is pressed into it and the seasoned vegetables are arranged in colour.',
  'A crackling rice crust at the bottom, a very hot bowl, and a sweetness that comes from caramelising the vegetables in sesame oil.',
  '11111111-1111-4111-8111-111111111111', 'the dolsot section',
  'This describes the Jeonju and Jeonju-style preparation. Other regional styles do not use the stone bowl.'
FROM public.dishes d WHERE d.slug = 'bibimbap';

INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, dimension, label, what_changes, how_achieved,
   what_is_perceived, source_id, locator)
SELECT d.id, 'preparation', 2, 'regional_style', 'Jeonju bibimbap',
  'The seasoning is gochujang and beef with a rare centre; the vegetables are dressed separately and the bowl is mixed at the table.',
  'The beef is grilled rare and the vegetables are blanched, then seasoned each in its own bowl and brought to the table with the rice.',
  'A sharper, hotter seasoning than the milder southern style, and the vegetables still keep their own character.',
  '11111111-1111-4111-8111-111111111111', 'the regional styles section'
FROM public.dishes d WHERE d.slug = 'bibimbap';

INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, dimension, label, what_changes, how_achieved,
   what_is_perceived, source_id, locator)
SELECT d.id, 'preparation', 3, 'regional_style', 'Jinju bibimbap',
  'The namul is salted more heavily, and the beef is well done and thin rather than rare.',
  'The vegetables are brined rather than simply blanched, which draws off water and concentrates the seasoning.',
  'A drier, saltier bowl, and a firmer texture in the vegetables.',
  '11111111-1111-4111-8111-111111111111', 'the regional styles section'
FROM public.dishes d WHERE d.slug = 'bibimbap';

INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, dimension, label, what_changes, how_achieved,
   what_is_perceived, source_id, locator)
SELECT d.id, 'preparation', 4, 'regional_style', 'Tongyeong bibimbap',
  'The dolsot is replaced by a brass bowl, and the beef is grilled in a thin sauce with a pronounced sweetness.',
  'The traditional brass bowl is warmed and the beef is grilled with a sweet soy-based marinade.',
  'A warmer, sweeter bowl, and the brass bowl keeps the rice steaming without crisping it.',
  '11111111-1111-4111-8111-111111111111', 'the regional styles section'
FROM public.dishes d WHERE d.slug = 'bibimbap';

-- ══ MOUSSAKA -- the COOKING METHOD, the REGION and the MODERN ADAPTATION ══
INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, dimension, label, what_changes, how_achieved,
   what_is_perceived, source_id, locator)
SELECT d.id, 'preparation', 1, 'cooking_technique', 'Greek baked moussaka',
  'The aubergines are fried before they are layered, and the whole dish is baked until the béchamel is set and browned.',
  'Each layer is fried or stewed separately, the béchamel is poured over, and the tray goes into the oven for a long bake.',
  'A dense, set top under a browned crust, with the vegetables distinctly layered.',
  '11111111-1111-4111-8111-111111111111', 'the preparation section'
FROM public.dishes d WHERE d.slug = 'moussaka-greek';

INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, dimension, label, what_changes, how_achieved,
   what_is_perceived, source_id, locator)
SELECT d.id, 'preparation', 2, 'regional_style', 'Afyon moussaka',
  'The filling is more seasoned with minced meat and the béchamel carries more garlic and dill.',
  'The meat is cooked down with the vegetables and the béchamel is seasoned heavily with the local herbs.',
  'A sharper, more savoury dish than the plain vegetable version.',
  '11111111-1111-4111-8111-111111111111', 'the regional variations section'
FROM public.dishes d WHERE d.slug = 'moussaka-greek';

INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, dimension, label, what_changes, how_achieved,
   what_is_perceived, source_id, locator)
SELECT d.id, 'preparation', 3, 'modern_adaptation', 'Lentil moussaka',
  'The aubergine is replaced by lentil and carrot, and the whole dish is baked in a single tray rather than layered.',
  'The lentils are cooked with the vegetables and tomato and the béchamel is poured over the whole thing.',
  'A softer, less layered dish, and the lentils hold the sauce where the aubergine used to.',
  '11111111-1111-4111-8111-111111111111', 'the adaptations section'
FROM public.dishes d WHERE d.slug = 'moussaka-greek';

-- ══ CHONGQING HOT POT -- the VESSEL axis ══
INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, dimension, label, what_changes, how_achieved,
   what_is_perceived, source_id, locator)
SELECT d.id, 'preparation', 1, 'vessel', 'Red pot',
  'The broth is red and heavily spiced with dried chilli and Sichuan pepper, and it is what the pot is named for.',
  'The aromatic paste is fried in beef fat until the oil turns red, and the stock is poured in to cook off the raw paste.',
  'A numb, numbing heat that coats the lips, and a broth that keeps building in intensity as it cooks.',
  '11111111-1111-4111-8111-111111111111', 'the pot types section'
FROM public.dishes d WHERE d.slug = 'chongqing-hot-pot';

INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, dimension, label, what_changes, how_achieved,
   what_is_perceived, source_id, locator)
SELECT d.id, 'preparation', 2, 'vessel', 'Split pot (yuanyang)',
  'The pot is divided: one side is the red broth, the other a clear pork-and-chicken broth for the mild and the young.',
  'A metal divider runs down the middle of the pot and the two broths are seasoned separately.',
  'A choice at the table -- you can move between a numbing broth and a clear one with the same ingredients.',
  '11111111-1111-4111-8111-111111111111', 'the pot types section'
FROM public.dishes d WHERE d.slug = 'chongqing-hot-pot';

INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, dimension, label, what_changes, how_achieved,
   what_is_perceived, source_id, locator)
SELECT d.id, 'preparation', 3, 'vessel', 'Nine-grid pot',
  'The pot is divided into a grid of small sections, so several kinds of broth can be kept apart at once.',
  'A lattice of dividers is welded into the pot, making nine separate compartments.',
  'Each ingredient is cooked in its own broth, and the diner controls the heat of each one.',
  '11111111-1111-4111-8111-111111111111', 'the pot types section'
FROM public.dishes d WHERE d.slug = 'chongqing-hot-pot';

-- ══ CENTURY EGG AND TOFU -- the RELATED USE and the COMPONENT DISH ══
INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, dimension, label, what_changes, how_achieved,
   what_is_perceived, source_id, locator)
SELECT d.id, 'preparation', 1, 'related_use', 'Century egg and congee',
  'The century egg is cut into the congee as it is served, so the diner decides how much of the dense, dark yolk goes in.',
  'The congee is ladled out first and the egg is cut over the top at the table.',
  'A soft porridge with the egg''s jelly-like white and its crumbly yolk softening in the heat.',
  '11111111-1111-4111-8111-111111111111', 'the related uses section'
FROM public.dishes d WHERE d.slug = 'century-egg-tofu';

INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, dimension, label, what_changes, how_achieved,
   what_is_perceived, source_id, locator)
SELECT d.id, 'preparation', 2, 'component_dish', 'Pídàn',
  'The century egg on its own, dressed with soy and sesame oil, without the tofu.',
  'The preserved egg is opened, cut into wedges and dressed at the table.',
  'The yolk is creamy and almost custard-like, and the white is translucent and jelly-firm.',
  '11111111-1111-4111-8111-111111111111', 'the component dishes section'
FROM public.dishes d WHERE d.slug = 'century-egg-tofu';

-- ══ BEYAYNETU -- the COMPONENT DISH axis ══
INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, dimension, label, what_changes, how_achieved,
   what_is_perceived, source_id, locator)
SELECT d.id, 'preparation', 1, 'component_dish', 'With the whole injera',
  'The injera is served whole on a platter, and the stews and vegetables are laid onto it rather than spooned over it.',
  'A large round injera is laid on a tray, the stews are ladled into the wells of the bread, and the vegetables are arranged around them.',
  'A communal plate, and the bread is torn and used to pick up the stew rather than cut.',
  '11111111-1111-4111-8111-111111111111', 'the serving section'
FROM public.dishes d WHERE d.slug = 'beyaynetu';

INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, dimension, label, what_changes, how_achieved,
   what_is_perceived, source_id, locator)
SELECT d.id, 'preparation', 2, 'component_dish', 'With cut injera',
  'The injera is cut into pieces and the stews are served in bowls, for a diner eating alone or in a hurry.',
  'The bread is cut and the stews are ladled into separate bowls.',
  'The same food, but no tearing and no shared plate.',
  '11111111-1111-4111-8111-111111111111', 'the serving section'
FROM public.dishes d WHERE d.slug = 'beyaynetu';

-- ══ RAMEN -- the COOKING TECHNIQUE axis ══
INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, dimension, label, what_changes, how_achieved,
   what_is_perceived, source_id, locator)
SELECT d.id, 'preparation', 1, 'cooking_technique', 'Shoyu ramen',
  'The broth is a clear brown stock built on soy sauce, and the tare is the dominant seasoning.',
  'A chicken and pork stock is combined with a soy tare and the noodles are added to finish.',
  'A clear, brown, deeply savoury broth with the seasoning sitting on the surface.',
  '11111111-1111-4111-8111-111111111111', 'the broth types section'
FROM public.dishes d WHERE d.slug = 'ramen-japanese';

INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, dimension, label, what_changes, how_achieved,
   what_is_perceived, source_id, locator)
SELECT d.id, 'preparation', 2, 'cooking_technique', 'Shio ramen',
  'The broth is pale and lightly seasoned, and the salt comes from the kombu and the dried shellfish rather than from soy.',
  'A light dashi is strained and finished with salt, and the tare is minimal.',
  'A clear, pale broth in which the noodles and the topping are the point.',
  '11111111-1111-4111-8111-111111111111', 'the broth types section'
FROM public.dishes d WHERE d.slug = 'ramen-japanese';

INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, dimension, label, what_changes, how_achieved,
   what_is_perceived, source_id, locator)
SELECT d.id, 'preparation', 3, 'cooking_technique', 'Miso ramen',
  'The broth is cloudy and reddish-brown, because the miso is not strained out before it is added.',
  'The dashi is prepared separately and the miso paste is dissolved into it off the heat.',
  'A thick, opaque, sweet-sharp broth with a strong aroma.',
  '11111111-1111-4111-8111-111111111111', 'the broth types section'
FROM public.dishes d WHERE d.slug = 'ramen-japanese';

INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, dimension, label, what_changes, how_achieved,
   what_is_perceived, source_id, locator)
SELECT d.id, 'preparation', 4, 'cooking_technique', 'Tonkotsu ramen',
  'The broth is opaque and pale from pork bone fat, and it is heavy rather than clear.',
  'Pork bones are boiled hard for hours, and the emulsified fat is what makes it white.',
  'A thick, creamy broth that coats the noodles, with a richness nothing else in the four has.',
  '11111111-1111-4111-8111-111111111111', 'the broth types section'
FROM public.dishes d WHERE d.slug = 'ramen-japanese';

-- ══ NASI PADANG -- the ORDERING METHOD axis ══
INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, dimension, label, what_changes, how_achieved,
   what_is_perceived, source_id, locator)
SELECT d.id, 'preparation', 1, 'ordering_method', 'Hidang',
  'A fixed set of dishes is brought to the table, and the diner pays for the whole set.',
  'The cook chooses the dishes and they arrive together on the table, each in its own bowl.',
  'The dishes arrive all at once, and the bill is for the set rather than for what you ate.',
  '11111111-1111-4111-8111-111111111111', 'the ordering methods section'
FROM public.dishes d WHERE d.slug = 'nasi-padang';

INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, dimension, label, what_changes, how_achieved,
   what_is_perceived, source_id, locator)
SELECT d.id, 'preparation', 2, 'ordering_method', 'Pesan',
  'The diner points at the dishes on display and orders only those.',
  'The curries and vegetables are kept in separate trays, and the diner points at the ones they want.',
  'A plate of exactly what was pointed at, and a bill for exactly that.',
  '11111111-1111-4111-8111-111111111111', 'the ordering methods section'
FROM public.dishes d WHERE d.slug = 'nasi-padang';

INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, dimension, label, what_changes, how_achieved,
   what_is_perceived, source_id, locator)
SELECT d.id, 'preparation', 3, 'ordering_method', 'Bungkus',
  'Everything is packed into a single takeaway box, and the sauces are packed separately.',
  'The rice and the chosen dishes are packed in one container, with the gravy in small sealed pots.',
  'The same food as eaten in, but assembled for the journey home.',
  '11111111-1111-4111-8111-111111111111', 'the ordering methods section'
FROM public.dishes d WHERE d.slug = 'nasi-padang';

-- ══ TACOS AL PASTOR -- the COOKING TECHNIQUE axis ══
INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, dimension, label, what_changes, how_achieved,
   what_is_perceived, source_id, locator)
SELECT d.id, 'preparation', 1, 'cooking_technique', 'Al pastor',
  'The meat is spit-roasted with pineapple on top, and it is a pork shoulder rather than a steak.',
  'A vertical spit is layered with pork and pineapple and roasted slowly, turning against the heat.',
  'The edges are charred and the pineapple is sweet and caramelised against the smoky meat.',
  '11111111-1111-4111-8111-111111111111', 'the technique comparison section'
FROM public.dishes d WHERE d.slug = 'tacos-al-pastor';

INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, dimension, label, what_changes, how_achieved,
   what_is_perceived, source_id, locator)
SELECT d.id, 'preparation', 2, 'cooking_technique', 'Carnitas',
  'The meat is braised and crisped in its own fat, with no fruit and no vertical spit.',
  'Pork is cooked slowly in fat until it is tender, and the pieces are crisped under a grill.',
  'A rich, salty, deeply savoury meat with crisp edges and no sweetness.',
  '11111111-1111-4111-8111-111111111111', 'the technique comparison section'
FROM public.dishes d WHERE d.slug = 'tacos-al-pastor';

INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, dimension, label, what_changes, how_achieved,
   what_is_perceived, source_id, locator)
SELECT d.id, 'preparation', 3, 'cooking_technique', 'Pescado',
  'The filling is fish, poached in its own sauce rather than roasted.',
  'Fish is gently poached with tomato and onion, and it is used in the same tortillas with the same accompaniments.',
  'A lighter, moister filling, and the sauce is brighter and less spiced.',
  '11111111-1111-4111-8111-111111111111', 'the technique comparison section'
FROM public.dishes d WHERE d.slug = 'tacos-al-pastor';

INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, dimension, label, what_changes, how_achieved,
   what_is_perceived, source_id, locator)
SELECT d.id, 'preparation', 4, 'cooking_technique', 'Guisado',
  'The filling is stewed in a sauce, and the taco is finished with a little cheese and lettuce.',
  'The meat is braised slowly in a tomato and chilli sauce until it is very tender.',
  'A saucy, soft filling, eaten more as a stew than as a grilled meat.',
  '11111111-1111-4111-8111-111111111111', 'the technique comparison section'
FROM public.dishes d WHERE d.slug = 'tacos-al-pastor';

-- ══ THE THREE STUDIES ═══════════════════════════════════════════
--
-- The optional study is rendered ONLY when it is authored and it is
-- genuinely instructive -- so at least one has to be authored, or the
-- module would never be seen at all.
--
-- Each of the three kinds goes on the dish the blueprint names for it:
-- the before/after on century egg and tofu, the first-bite chooser on
-- beyaynetu, the ordering guide on nasi padang.
--
-- The payload is what the study OPERATES on, so it carries the real
-- content -- not a placeholder.

-- THE BEFORE AND AFTER -- century egg and tofu.
--
-- The point of the study is that preservation CHANGES the egg, and the
-- reader can compare the two states side by side.
INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, label, sensory_text, study_kind, study_payload,
   source_id, locator)
SELECT d.id, 'study', 1, 'What preservation does to an egg',
  'A fresh egg and a preserved one, side by side.',
  'before_after_preservation',
  '{"before": {"label": "A fresh egg", "text": "The white is opaque and firm, the yolk is a soft yellow, and it holds its shape when you cut it."}, "after": {"label": "A century egg", "text": "The white has turned dark and jelly-firm, and the yolk has become a firm green-grey cream that crumbles."}}'::jsonb,
  '11111111-1111-4111-8111-111111111111', 'the preservation study section'
FROM public.dishes d WHERE d.slug = 'century-egg-tofu';

-- THE FIRST-BITE CHOOSER -- beyaynetu.
--
-- The reader has to choose, because the order of the bites changes
-- the meal -- so the study is only instructive if it makes the
-- choice.
INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, label, sensory_text, study_kind, study_payload,
   source_id, locator)
SELECT d.id, 'study', 1, 'Where would you start?',
  'Beyaynetu is eaten with the hands, and the order changes what you taste.',
  'first_bite_chooser',
  '{"prompt": "Which would you start with?", "options": [{"label": "The injera alone", "text": "The bread is warm and faintly sour, and it soaks up the first sauce you touch it with."}, {"label": "The tibs", "text": "The stew is the richest thing on the tray, and the bread is there to carry it."}, {"label": "The vegetables", "text": "The cabbage and salad are sharp and cold against everything warm."}]}'::jsonb,
  '11111111-1111-4111-8111-111111111111', 'the first-bite study section'
FROM public.dishes d WHERE d.slug = 'beyaynetu';

-- THE ORDERING GUIDE -- nasi padang.
--
-- Nasi Padang is ordered by the DISH, not the diner, so the guide is
-- how the order itself works -- what hidang, pesan and bungkus mean,
-- and what happens when the plate is brought.
INSERT INTO public.dish_practice_notes
  (dish_id, kind, sequence, label, sensory_text, study_kind, study_payload,
   source_id, locator)
SELECT d.id, 'study', 1, 'How the order works',
  'At a Padang restaurant the food is chosen for you, and the order is
how it is served.',
  'ordering_guide',
  '{"steps": [{"label": "Hidang -- the display", "text": "The dishes are laid out in a row at the front, and you point at the ones you want."}, {"label": "Pesan -- the ordered plate", "text": "What you point at is cooked to order and brought to the table on a plate."}, {"label": "Bungkus -- the takeaway", "text": "The same food is packed into a box, with the gravy in separate pots so it does not soak the rice."}]}'::jsonb,
  '11111111-1111-4111-8111-111111111111', 'the ordering study section'
FROM public.dishes d WHERE d.slug = 'nasi-padang';

SQL
echo "  -- the reuse dish, through the real importer"
# THE TEST CONTAINER, NOT PRODUCTION.
#
# This used to be `export DATABASE_URL="postgres://postgres@localhost:5432/${DB}"`,
# and it was wrong in BOTH halves:
#
#   * 5432 is where PRODUCTION lives. The dedicated test Postgres is
#     on 5434, and `scripts/lib/test_pg.sh` is where that number
#     comes from.
#
#   * `DATABASE_URL` is not what the importer reads. `scripts/lib/
#     bundle_db.py` reads `PGHOST`/`PGPORT`/`PGUSER`/`PGPASSWORD`, or
#     `GUSTALE_PG_CONTAINER` -- so a `DATABASE_URL` set here was
#     ignored, the importer fell back to `PGPORT=5432`, and the
#     rehearsal tried to connect to the PRODUCTION cluster. It failed
#     on the password, which is the only reason this was ever
#     noticed; with a matching password it would have written to
#     production.
#
# So the importer is pointed at the TEST CONTAINER, which is how the
# other rehearsals do it (`rehearse-laksa.sh`, `rehearse-pho.sh`,
# `rehearse-tomyum.sh` all export `GUSTALE_PG_CONTAINER`). With the
# container set, `bundle_db.py` runs `psql` INSIDE it, so the host
# port does not matter at all -- and there is no port to get wrong.
export GUSTALE_PG_CONTAINER="${GUSTALE_PG_CONTAINER:-gustale-test-postgres}"
export GUSTALE_SAMENESS_CATALOGUE="${GUSTALE_SAMENESS_CATALOGUE:-${REPO}/.work/catalogue/catalogue.jsonl}"
# The catalogue is a WORKING FILE, not a committed one -- it lives in
# the main checkout. So a worktree has no catalogue of its own, and
# the rehearsal must be pointed at the main checkout's copy rather
# than skipped: skipping would leave the reuse dish out of the
# preview, which is the whole point of the fixture.
if [ ! -f "$GUSTALE_SAMENESS_CATALOGUE" ] && [ -f "/home/alex/projects/gustale.com/.work/catalogue/catalogue.jsonl" ]; then
  GUSTALE_SAMENESS_CATALOGUE="/home/alex/projects/gustale.com/.work/catalogue/catalogue.jsonl"
  export GUSTALE_SAMENESS_CATALOGUE
fi
if [ ! -f "$GUSTALE_SAMENESS_CATALOGUE" ]; then
  echo "  note  no sameness catalogue at $GUSTALE_SAMENESS_CATALOGUE -- skipping the importer rehearsal"
else
  bash scripts/rehearse-shakshuka.sh "$DB" || {
    echo "  FAIL the importer rehearsal" >&2
    exit 1
  }
fi

# ── 4. THE COUNTS ───────────────────────────────────────────────────
COUNTS=$(docker exec -u postgres gustale-test-postgres psql -U postgres -d "$DB" -t -A -c \
  "SELECT (SELECT count(*) FROM public.dish_practice_notes) || ' notes on ' || (SELECT count(DISTINCT dish_id) FROM public.dish_practice_notes) || ' dishes';")
echo "  ok  $COUNTS"

echo "=== the fixture is ready ==="
