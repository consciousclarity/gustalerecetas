# Publish nasi-goreng, stuffed-leaves and fried-rice

Migration `0071_atlas_publication_batch.sql` publishes three Atlas records in one
atomic batch. It writes **no ledger row**: the apply procedure writes that, with
this file's SHA-256, and then runs `scripts/check-live-ledger.py --live`
(`docs/RULES.md` Rule 1a).

**Read the wording below before labelling.** The public text is what the site
will say the moment this is applied.

---

## 1. nasi-goreng — the dish page

### Short description (the card, the list, the summary)

> Fried rice with garlic, shallot and chilli, tossed in a wok or frying pan and
> served with egg, prawns or chicken.

### Long description (the body of the page)

> The dish is rice tossed in a little hot oil with aromatics and seasonings until
> the grains take on colour and a smokiness, then given a protein, most often
> egg, chicken or prawns. The method is consistent across Indonesia, while the
> ingredient list is not: Java carries Semarangan, Javanese, Betawi and Sundanese
> forms, and Sumatra a form built on rendang. A version with dried anchovies and
> a red version in Sulawesi are named alongside them. The pan is heated over
> charcoal, and the standard garnish is crackers and pickles. The commercial
> logic of the dish is the use of cold or leftover rice rather than its loss.
> Vendors in Bandung learn the trade by apprenticeship, and name the frying of
> the rice as the most important part of the work. The name was in ordinary
> Dutch-language use in the Indies by 1906, listed among everyday food words;
> five years earlier a reader in Soerabaja could use it as an unglossed
> household metaphor. In 1924 a Dutch weekly defined it for its readership as
> fried rice with meat or the flesh of the young coconut, and described it eaten
> at five in the morning. By 1960 the dish had reached North American kitchens,
> where an American community cookbook printed a version in its Javanese section
> for a home kitchen. In 2018 the Indonesian government named the dish a
> principal cuisine of the country.

**Technique corrected:** `steaming` → `stir-frying`. Every qualifying source
describes the dish as rice tossed in a wok or frying pan. The live
`dish_preparations` row (method `fried-rice` / "Rice bowl") is **not** touched —
it is the recipe-category slot, used by sixteen live dishes, and it is correct.

**What was dropped, and why.** The live prose named tamarind and "oil or
margarine", and claimed the dish is "distinguished from Chinese fried rice by
its aromatic and smoky flavour". None of those appears in any qualifying
source, so none is carried. They are recorded in the writer's gaps — not
deleted as false.

**Seven new history chapters**, from seven new sources: six Dutch archival
records at S1 (primary, `language = nl`) and one American community cookbook
at S5 (secondary, `language = en`):

| # | Place | Year | The record | Source |
|---|---|---|---|---|
| 1 | The Hague | 1888 | a classified advertisement puts nasi goreng on a priced list for dine-in guests, beside a rice table, at Elandstraat 70 | Haagsche courant, 17 jan 1888, Art. 26 |
| 2 | Batavia | 1888 | an advertisement offers nasi goreng with bamie and tjaptjaij from a Chinese-quarter premises, served by a Chinese cook to a mixed clientele | Bataviaasch handelsblad, 14 jul 1888, Art. 17 |
| 3 | Soerabaja | 1901 | a newspaper editorial uses the dish as a household metaphor, its seasoning the sambal that a novelist mixed in too sparingly | De Soerabaajasche Courant, 14 dec 1901 |
| 4 | Padang | 1903 | a Dutch-style restaurant named Tjaij Ting Lau lists nasi goreng as number 9 of sixteen dishes, priced per plate beside Chinese preparations | Sumatra-bode, 5 en 10 okt 1903 |
| 5 | Batavia | 1906 | a language handbook taught in Batavia lists nasi-goreng among the food words already in ordinary use in the Indies | Neerlands taal in 't verre Oosten |
| 6 | Batavia | 1924 | a Dutch weekly defines the dish as fried rice with meat or young-coconut flesh, and describes it eaten at five in the morning | De Haagsche vrouwenkroniek, jrg 11, no. 33 |
| 7 | New York | 1960 | a community cookbook prints a version for a home kitchen: rice fried with onion, garlic, meat and egg, served with fried shrimp and cucumber | Simple Oriental Cookery |

Six of the seven are `documented`; the New York cookbook is `likely`.

The coordinates are **not** written — no source gives them. The places are
given by name only, so these chapters read as a dated sequence rather than as
map pins. Each of the seven places is placed in the editorial review queue
because no place association covers it.

---

## 2. stuffed-leaves — the lineage

### Short description

> Leaves or vegetables hollowed and filled with grain, meat or herbs, then
> braised, baked or fried across the Ottoman, Levantine and Balkan foodways.

### Long description

> Hans Dernschwam, a German merchant travelling in Istanbul between 1552 and
> 1555, found dolma and sarma commonly eaten, vine leaves sold for preparing
> them, a filling made from meat, and the leaves cooked with unripe sour plums.
> Other records place cabbage sarma on sale in the city in 1640 and on the menu
> of dinner parties for wealthy men in 1660. Ottoman palace kitchens of the
> fifteenth to seventeenth centuries are listed as serving stuffed grape leaves,
> stuffed kebab and stuffed green apples, and stuffed mussels were recorded in
> the palace from the reign of Suleyman, when a 1539 to 1540 ordinance required
> sea-food recipes to be written down so that later generations could inherit
> them. Sultans at Topkapi asked for stuffed cabbage leaves as a mark of power
> and refinement, because the work was slow and needed many hands, and Selim
> III, ruling late in the eighteenth century, wrote a poem about cabbage eaten
> with a sweet.
>
> Vegetables were stuffed beside leaves rather than instead of them. In Cyprus a
> thirteenth-century Arabic cookbook already lists moussaka, a layered dish of
> aubergine, potato and minced meat, and scholars there read dishes now called
> typically Turkish or Greek as Semitic, Persian or Arabic in lineage. Turkish
> cooking distinguishes a vegetable filled with rice, bulgur, meat, nuts and
> spice from a leaf rolled around the same materials, and knows a third,
> meatless version built from rice with onion, currants and pine nuts, whose
> name calls it false. The Greek meatless vine-leaf parcel is likewise named for
> orphans and for what means fake, marking the meat recipe as the ordinary one,
> and is eaten through Lent.

The line's confidence stays `likely` and its display order stays 50 — nothing
here makes it more or less certain than it was.

### Four new members (the lineage threading)

| Dish | Role | Confidence | Order |
|---|---|---|---|
| `dolma` | descendant | likely | 6 |
| `dolmadaki` | descendant | likely | 7 |
| `sarmale` | descendant | likely | 8 |
| `sogan-dolma` | descendant | likely | 9 |

The two existing members — `hummus` (uncertain) and `moussaka-greek` (cousin) —
are **not touched**. Their rows, roles, confidence and sort order all stay
exactly as they are.

---

## 3. fried-rice — the family, and the new fried-rice-spread lineage

### The family fix

The fried-rice family listed six representative dishes but held **one** member
on live (`nasi-goreng`). Every one of the six exists and is published, so the
memberships are made true rather than the list cut down.

| Dish | Was in | Now in |
|---|---|---|
| `nasi-goreng` | fried-rice | fried-rice (unchanged) |
| `fried-rice` | rice-dish | **fried-rice** |
| `american-fried-rice` | rice-dish | **fried-rice** |
| `burmese-fried-rice` | dish (placeholder) | **fried-rice** |
| `javanese-fried-rice` | dish (placeholder) | **fried-rice** |
| `java-rice` | dish (placeholder) | **fried-rice** |

`dish_dish_families` has `UNIQUE (dish_id)`, so each move is a delete-then-insert
inside the one transaction. The moved rows carry `provenance =
'curator-verified'` (they are a curator's decision, not a carried-over Wikidata
class) and `is_primary = true`.

The `dish` placeholder is **not** emptied — it holds 397 dishes, three of which
now have a real family.

### The new lineage: fried-rice-spread

Eight members, `display_order = 150` (the next free slot after 140):

| Dish | Role |
|---|---|
| `fried-rice` | ancestor |
| `nasi-goreng` | diaspora_adaptation |
| `burmese-fried-rice` | regional_variant |
| `javanese-fried-rice` | regional_variant |
| `java-rice` | cousin |
| `american-fried-rice` | regional_variant |
| `yin-yang-fried-rice` | regional_variant |
| `chow-mein` | technique_relative |

**On `chow-mein`:** it is noodles, not rice, so it is carried as a
`technique_relative` and it is given **no family**. It has a
`dish_dimension_unset` row for `family`, and `ddu_guard_value` refuses a family
value for a dish whose family is recorded as unset. This migration does not
touch `dish_dimension_unset`, so chow-mein keeps its unset family.

**On `yin-yang-fried-rice`:** the writer's diff removed it from the
representative list on the premise that it was not in the Atlas. It **is**, and
it is published. It is not one of the six dishes named, so it is not added to
the family — it is a member of the fried-rice-spread lineage instead.

### Lineage short description

> Cooked rice put in a hot pan with egg and aromatics, then re-seasoned
> wherever it is made.

---

## The CI chain

0071 is in all three lists CI compares: `scripts/ci-migration-chain.sh`
(Nightly), `scripts/repro-ci-db.sh` (local reproduction) and
`.github/workflows/ci.yml` (CI). The `ci.yml` step rides along in this PR, so
there is nothing separate to apply.

---

## Held — not in this migration

`moussaka-greek`, the `moussaka` family and `layered-baked-casserole` are **not**
touched. The vocabulary decision (layering / eggplant-dish / naming-after-vessel)
and the moussaka-greek origin statement are in
`.hermes/REPORTS/VOCABULARY-DECISION-0071.md`, for a separate decision.

---

## Verification

| Check | Result |
|---|---|
| `scripts/repro-ci-db.sh` (the full chain, from empty) | `CI_DB_REPRO_OK=1`, `ATLAS_0071_PROOFS: 27 passed, 0 failed` |
| Live-snapshot dry run (`scripts/dryrun-remote-migration.sh`) | `DRYRUN_OK=1`, `ATLAS_0071_PROOFS: 27 passed, 0 failed` |
| `scripts/check-migrations-do-not-write-the-ledger.py` | no ledger writer; RC=0 |
| `scripts/check-migrations-are-transactional.py` | wrapped in BEGIN/COMMIT; RC=0 |
| `scripts/check-no-live-db-defaults.py` | RC=0 |
| `scripts/validate-ci-migration-chain.py` | 70 migrations, all three lists agree |
| the `ci.yml` step, applied to a fresh `main` clone | the three lists agree, RC=0 |
| the vocabulary of every value written | checked against the schema's lists in the applied database; no violations |

**The guard was proved on the path that matters.** The
`description_sentences_guard_short_description_trg` trigger reads
`OLD.sentence_managed`, and on live nasi-goreng is `sentence_managed = TRUE`
— so the guard is armed for exactly the row this migration rewrites. The
chain-built CI database does **not** exercise that path (the seed row carries
`sentence_managed = false`, so the guard returns early), so a green CI run
proves nothing about it. Checked separately against a **copy of live**: psql
exit 0, `ATLAS_0071_PROOFS: 27 passed, 0 failed`, and afterwards the stored
`short_description` equals the guard's own
`string_agg(text,'' ORDER BY position)` of the short sentences.

**The `edit_history` rule does not apply here.** The rule that a publish
leaves a matching `edit_history` row lives in the API route
`POST /api/dishes/:slug/publish`, in one transaction with the status flip;
no database trigger reads `edit_history`. This migration publishes nothing —
every dish it touches is already published and it writes no `status` column.
The house content batch `0068` does the same and writes no audit row either.

**Every vocabulary value was checked.** `dish_lineages.role`,
`.confidence_level`, `.changed_elements` and `lineages.historical_forces`
have **no database CHECK constraint** — the database would accept a typo.
Every value this migration writes was checked against the schema's lists in
the applied database: no violations.

The live schema reference these checks were made against is
`docs/ATLAS-SCHEMA-REFERENCE-0071.md` (1,106 lines, read-only from the live
production database), with the receipt in `docs/MIGRATION-RECEIPT-0071.md`.

**The atomicity is proved, not asserted.** A copy of the live database was
restored on the test Postgres and the migration applied with its last
assertion replaced by a deliberate `RAISE EXCEPTION`. psql exited 3, and every
count was identical to the baseline — 7 nasi-goreng sentences, 1486 sources,
1 fried-rice family member, 36 journey beats, 2 stuffed-leaves lineage
members, and the technique still `steaming`. Nothing survived: one
transaction, one rollback, the batch cannot half-publish.
