# Atlas — the blocked records, in one place

**2026-11-24.** One file for the owner's review. It gathers the
Atlas records that are finished but **not published**, and for each one
states the wording, the membership, the evidence, and the exact path it
takes to live. It replaces three separate conversations with one
decision.

**Nothing here is published.** All the records sit at **review state
A5**. The Atlas writer's gates are working as specified — these
records are complete and *held*, not complete and *stuck*.

**There are now SIX blocked records, in two groups.**

- **The three pilot records** (§1–§3) — `nasi-goreng`, `stuffed-leaves`,
  `moussaka-greek`. These came out of the Phase 5 research pilot.
- **The three verify-stage cards** (§4–§6) — `family-fried-rice`,
  `family-moussaka`, `lineage-layered-baked-casserole`. These are
  **different records**, not the same decisions under other names.
  They were on the `gustale-atlas` kanban board, blocked at the
  verify stage.

**The two groups are related but NOT interchangeable.** §7 maps each
card to the section it touches, and says plainly where the relationship
is only a shared member. **Publishing one does not publish the other**,
and the two groups have different blockers.

---

## The one-line version — the three pilot records

| record | what it is | proposed | sources | the blocker |
|---|---|---|---|---|
| `nasi-goreng` | dish | MEDIUM | 10 | the owner's publish decision |
| `stuffed-leaves` | lineage | MEDIUM | 7 | the owner's publish decision |
| `moussaka-greek` | dish | HIGH | 5 | the owner's publish decision **+** its origin framing contradicts live data |

**The agent's recommendation: publish `nasi-goreng` and `stuffed-leaves`
together** — they are mutually reinforcing — **and hold `moussaka`**
until its origin framing is reviewed, because it is the one that
contradicts what live says.

## The one-line version — the three verify-stage cards

| card | record | what it is | proposed | sources | the blocker |
|---|---|---|---|---|---|
| `t_fcd0bf97` | `fried-rice` | family (FORM) | **HIGH** | 13 | the owner's publish decision **+** it proposes no origin date and drops live's South-Asian placement |
| `t_8fd3d2b5` | `moussaka` | family (CONTENT TYPE) | MEDIUM | 5 | the owner's publish decision **+** it proposes a new family `eggplant-dish` and a new technique `layering` |
| `t_0a0efa77` | `layered-baked-casserole` | lineage | MEDIUM | 6 | the owner's publish decision **+** it proposes a new technique `layering` and a new historical force `naming-after-vessel` |

**The agent's recommendation: publish `fried-rice` with the pilot pair.**
It is the only **HIGH** record in either group, it is the only one
whose confidence needs no downgrade, and it is the family that
**contains** `nasi-goreng` — so it and the pilot pair reinforce each
other in the way a lineage and its member do. **Hold `moussaka` and
`layered-baked-casserole` together**: they both propose vocabulary
that does not exist yet (`layering`, `eggplant-dish`,
`naming-after-vessel`), and the owner's decision on that vocabulary
should be taken once, for both.

---

## 1. `nasi-goreng` — proposed MEDIUM

### The wording

Ten sources, eleven statements, six history chapters, 245 words of
`about`.

The pilot's finding is the most consequential of the phase, and it came
from **two sources that were still downloading when the first draft of
the sheet was written**:

- **s22 — *Kuliner Jawa dalam Serat Centhini*** (BPNB, Yogyakarta,
  2014). A government heritage edition cataloguing the culinary content
  of the Javanese *Serat Centhini* manuscript. It lists **nasi goreng
  by that name** among the rice preparations of a **kenduri** (a
  communal feast) and of a **morning meal** — Volume V, Pucuk 356
  (Dha.; bait 303 and bait 71–78) and Volume VII, Pucuk 381 (Puc.;
  bait 1–17). Complete at 21,095,749 bytes / 171 pages, read directly.
- **s23 — *Groot Nieuw Volledig Indisch Kookboek*** (Catenius-van der
  Meijden, Van Goor Zonen, Den Haag). A colonial Dutch cookbook of
  1,381 recipes "voor de volledige Indische rijsttafel". Its preface
  names **nasi goreng** as one of the two tastes peculiar to the
  country, set beside satay; the index carries "Tiram dl goreng".
  Complete at 15,118,371 bytes / 505 pages, read directly. The edition
  is the **sixth printing** of the post-1942 *Indisch* title (first
  edition 1942; the 8th printing is 1968), i.e. **c. 1955–1965**.

Both are **S1** class. Neither appears in any Wikipedia reference list,
so both count for **G3** independently. Together they moved the earliest
attestation of the dish's *modern name* from "1918, reported at second
hand" to a **directly-read Javanese literary attestation**.

### The membership

One dish record: `nasi-goreng`. Eleven statements across it. Six
history chapters.

### The evidence

**G1** pass · **G2** pass · **G3** pass (5 of 10 sources are S1–S5 and
absent from both the English and the dish-language article refs) ·
**G4** pass · **G5** pass — **the gate that earned its keep**:
Indonesian-language searching produced s12, s13, s21 and s22, and
Dutch-language searching produced s23. An English-only search would
have missed all three and left the dish looking like a Wikipedia entry
with a date on it · **G6** pass · **§7 rights** — one exception, see
below.

### What the record refuses to claim

- **No place of origin.** No S1–S5 source states one. The 10th-century
  Chinese-trader story is a magazine retelling with no primary record;
  the "4,000 years" claim is about *fried rice*, not this dish. The live
  country-level pin is **not carried forward**. Java by the seventeenth
  century is a documented attestation, **not** an origin.
- **No ingredient list.** The live prose names kecap manis, shallots,
  garlic, tamarind, chilli and a fried egg. No S1–S5 source found
  supports that list; **tamarind appears in no source read at all**, and
  the early Javanese form used **no kecap** at all.
- **No Persia-first framing.** The live lineage data's "Persia-first"
  framing is not carried forward.
- **No technique change applied.** Live says `steaming`, which is wrong
  for a stir-fried dish. The replacement value `stir-frying` is
  confirmed in `docs/ATLAS-VOCABULARY-SNAPSHOT.md`, but the change is a
  live write and was not made.

### The path to live

1. The owner publishes by a **migration PR** — the records are written
   through SQL, not through the API. The PR carries the record data and
   the migration that writes it.
2. That PR needs the `approved-live` label **and** the owner's merge,
   **in that order, and the apply waits for both** (Rule 1).
3. The apply procedure writes the **ledger row** — the migration does
   not (Rule 1a) — and then `scripts/check-live-ledger.py --live` must
   pass.
4. The `technique` change (`steaming` → `stir-frying`) rides in the
   same migration, or a second one. It is a confirmed vocabulary
   value.

---

## 2. `stuffed-leaves` — proposed MEDIUM

### The wording

Seven sources, six members, 70-word concept summary, 69-word origin
summary, 273-word long description, 47-word uncertainty note.

**The pilot's first choice was the wrong one, and the record says so.**
The initial lineage was built from the live `filled-dough` grouping,
which groups dishes by a shared **technique**. The corrected build
groups them by a shared **preparation of a leaf-wrapped parcel** — the
thing the sources actually document.

### The membership

Six members, **all database-backed slugs**, each with its own
`changed_elements` explaining what makes it distinct — the mechanism
that makes a lineage a lineage rather than a list.

Representative dishes are a **strict subset** of the members, so the
record cannot name a dish the lineage does not contain.

### The evidence

**G1** pass · **G2** pass · **G3** pass (7 sources) · **G4** pass
(25 located specifics) · **G5** n/a · **G6** pass · **§7 rights** pass.

### The path to live

The same four steps as `nasi-goreng`. The agent recommends the two
travel together in **one** migration PR, because the lineage's members
and the dish's statements are mutually reinforcing — a lineage that
names a dish, and a dish that names its lineage.

---

## 3. `moussaka-greek` — proposed HIGH

### The wording

Five sources, five statements, five history chapters, 249 words of
`about` across five sentences.

The live record already described the dish accurately but with nothing
behind it, **and with a country-level origin pin that no source
supports**. The pilot's work was to find out *where the dish comes
from*, and the honest answer turned out to be uncomfortable: **the
sources do not support "Greece" as a point of invention.** What they
do support is a long-standing Ottoman, Balkan and Levantine
trajectory, with the name arriving in Europe through al-Baghdadi's
13th-century cookbook and the form crystallising in the Ottoman and
Balkan kitchens.

The record keeps the dish's *techniques* and *cuisine* while refusing
to assert a place of invention the sources do not carry. The
**"Persia-first"** framing in the live lineage data was **not** carried
forward.

### The membership

One dish record: `moussaka-greek`. Five statements. Five history
chapters.

### The evidence

**G1** pass · **G2** pass · **G3** pass (5 sources) · **G4** pass ·
**G5** n/a (Greek) · **G6** pass · **§7 rights** pass.

### The caution, recorded in the record itself

al-Baghdadi's 13th-century attestation of *moussakka* is an attestation
of the **name and a dish of that name**, not proof that it is
identical to every modern moussaka.

### Why it is held rather than published

It is the one record that **contradicts live data** — it drops a
country-level origin pin that live carries. Dropping a pin is a
visible change to the map, so it should be the owner's explicit
decision rather than the agent's.

### The path to live

The same four steps — **plus** the owner's decision on the origin pin:
either the pin is dropped (the record as written), or the record is
rewritten to carry it, which would need a source that does not exist
today.

---

## 4. `fried-rice` (card `t_fcd0bf97`) — proposed HIGH

**A family record, not a dish.** `kind: family`, `family_class: FORM`,
nearest family `rice-dish`. Verified 2026-11-21. Card status:
**blocked / needs_input**, no live run.

### The wording

Three sentences (d1–d3), thirteen sources, six representative dishes.

### The membership

The live `fried-rice` family holds **one** dish: `nasi-goreng`. The
record's representative dishes are six — `nasi-goreng`, `fried-rice`,
`burmese-fried-rice`, `javanese-fried-rice`, `java-rice`,
`american-fried-rice` — and **`yin-yang-fried-rice` was removed during
verification**, because the source sheet's claim that it sits in the
`dish` family was wrong.

### The evidence

**Confidence HIGH** — the only HIGH-confidence record in this file
outside the pilot pair. Thirteen sources.

### The corrections verification made

- **d2 was a misreading.** The write stage had said the neighbouring
  `rice-dish` family holds "rice that is boiled or steamed". That
  description is of the rice **inside fried rice** — the pre-cooking
  step — not of the sibling family. No source describes `rice-dish` at
  all; its live definition is "Rice as the primary base". The claim
  now rests on the live definition and is stated as a **boundary**, not
  as a source fact.
- **d3's citations were wrong.** The write stage cited `s1-lachoy` and
  `s1-lear` for the wok. Neither supports it: `lachoy` uses a very hot
  greased **skillet** with butter and says nothing about a wok, and
  `lear`'s 1876 recipe fries boiled rice in butter. The sentence
  survived on the two S2 papers, which do describe the dish as
  wok-fried; the two S1 citations were removed. **The checker does not
  test citation-to-source agreement, so this defect passed it.**

### What the record refuses to claim

- **No origin date.** The "at least 4,000 years BC" figure traces to a
  book that was **not read**; the record writes no origin.
- **No South-Asian placement.** No source read places the form in
  South Asian cooking, so live's placement of the `fried-rice` dish is
  **not carried forward**.
- **No frying duration.** The 1914 cookbook says ten minutes, the 1932
  booklet about three, Cambridge says "fried quickly". These are
  recipes at different scales, not a contradiction — so **no duration
  is quoted**.
- **No wok requirement.** The wok is recorded as the *usual* instrument
  and explicitly not a requirement.

### The open disputes (4)

Whether "nasi goreng" names the form or one member of it (Davidson:
"there is more to nasi goreng than fried rice"); how old the form is;
how long the frying takes; and whether the wok belongs to the form.

### The path to live

The same four steps as the pilot records. **The `technique` change
(`steaming` → `stir-frying`) rides with it** — this family is the
`rice-dish`/`fried-rice` class the dish belongs to, and that value is
a confirmed vocabulary entry in `docs/ATLAS-VOCABULARY-SNAPSHOT.md`.

---

## 5. `moussaka` (card `t_8fd3d2b5`) — proposed MEDIUM

**A family record.** `kind: family`, `family_class: CONTENT TYPE`,
nearest family `casserole`. Five sources. Card status: **blocked /
needs_input**, no live run.

### The wording

Three sentences (d1–d3). The class is defined by its **construction**
— aubergine cut into rings, layered in a pan, baked — and the three
members are the Greek béchamel form, the Turkish *musakka*, and a cold
vegetable version.

### The membership

Four representative dishes: `moussaka-greek`, `musakka-turkish`,
`moussaka-levant`, `moussaka`.

### The béchamel claim — resolved, as a member distinction only

The load-bearing claim: the Greek form sits under béchamel.
**Grigoriadou 2024 ¶15** names *moussaka* directly among the béchamel
dishes of Greek gastronomic heritage. The record does **not** say
béchamel came from anywhere, and does not attach it to the Turkish or
Levantine members — the Turkish member is "a tomato and pepper meat
sauce or chickpeas", and the sources say so. **Verdict: SUPPORTED,
as a member distinction only.**

### The correction verification made

The write stage's d3 ended with "it takes any layered baked dish,
whatever its ingredients." **That sentence was not supported by its own
citations and it was removed.** CNRTL defines the class by the
wide-shallow-pan arrangement, which is what the record now says.

### What the record refuses to claim

- **No S1 source was reachable.** No period cookbook, manuscript or
  archival record for the dish could be read from this host. The
  earliest dated evidence is a dictionary's report of an **1862**
  occurrence of the English word.
- **The Nasrallah body was not read** — abstract only. Its footnotes
  and its treatment of the béchamel question are unverified.
- **The OED's "Meaning & use" tab was not read** (paywalled). The OED
  supports the word's **history** only.

### The open disputes (2)

The immediate source of the name (CNRTL: Turkish *musaka* → Egyptian
Arabic *musaqqa'a*; OED: partly Turkish, probably partly modern Greek,
probably partly Balkan) and whether the class is one dish spreading or
several dishes converging — left **open**, because a family is a
classification.

### What it proposes that does not exist yet

- **`technique: layering`** — the defining construction of this class
  has no value in `dish_techniques`.
- **`family: eggplant-dish` or `aubergine-dish`** — this class is
  keyed to an ingredient, and no CONTENT TYPE family in the approved
  0051 ledger is named for a vegetable by its ingredient.
- **`family: moussaka`** itself — the record proposes creating the
  family, not updating one.

**This is why it is held.** It does not just need a publish decision;
it needs the owner's decision on **new vocabulary**, and the same
`layering` value is proposed by `layered-baked-casserole` (§6).

---

## 6. `layered-baked-casserole` (card `t_0a0efa77`) — proposed MEDIUM

**A lineage record.** `kind: lineage`, name "Layered baked casseroles",
`confidence_level: likely`. Six sources (five independent S1–S5, one
S6-discovery only). Card status: **blocked / needs_input**, no live
run.

### The wording

Twelve prose fields: concept summary, origin summary, long description,
uncertainty note, cultural-practice note.

### The membership — seven members

| member | role | confidence | sources |
|---|---|---|---|
| `moussaka-greek` | descendant | likely | 2 |
| `musakka-turkish` | ancestor | likely | 1 |
| `moussaka-levant` | cousin | possible | 1 |
| `moussaka` | cousin | possible | 1 |
| `kaalilaatikko` | parallel_evolution | parallel_evolution | **0** |
| `macaroni-schotel` | parallel_evolution | parallel_evolution | **0** |
| `tamale-pie` | parallel_evolution | parallel_evolution | **0** |

**The last three have no source at all.** Their inclusion rests
entirely on Gustale's own live short descriptions. That, plus the fact
that **not one of the six sources uses the words 'layer', 'layers' or
'layered'**, is why this is MEDIUM and not HIGH — the lineage's
defining feature is stated by none of its own sources.

### The evidence — and the five wrong citations verification found

This is the record with the **most citation defects** — five fields
cited a source that does not contain the claim:

| field | cited | the finding |
|---|---|---|
| `ld5` | `celenk-ulema-2026` | the source contains **none** of the three examples it was cited for (`Finland`, `Finland`/`macaroni`/`schotel`/`tamale`/`United States`/`America`/`cabbage`/`corn` are all absent) |
| `ld2` | `cnrtl-casserole` | CNRTL contributes nothing to the sentence; the whole claim is Nasrallah's |
| `os2` | `celenk-ulema-2026` | the source's stuffed vegetable is **simmered**, not baked ("In both cases, simmering is central") |
| `ld3` | `nasrallah-2010-musakka` | the source names both dishes in both places without pairing them |
| `cp` | `grigoriadou-2024-bechamel` | "cut into blocks and served hot" is not in the source |

**Five of them were wrong or incomplete.** The local checker validates
form, originality, vocabulary and budgets — **not attribution**. This
is the class of defect a checker cannot catch.

### Two deliberate exceptions, both declared

`Finland` and `United States` in `related_regions` (live place names,
not yet lineage region values — first proposal), and
`stuffed-vegetable` (a real live family with 0 dishes, not yet in any
lineage's related-families list).

### A live contradiction left for the owner

The live `macaroni-schotel` record **contradicts itself**: its short
description calls it a northern-European baked-pasta staple, while its
place rows name Indonesia and Indonesian cuisine, both with unevidenced
legacy status. The record asserts no region for it, and the conflict
is **left for Alejandro**.

### What it proposes that does not exist yet

- **`technique: layering`** — the same value §5 proposes.
- **`historical force: naming-after-vessel`** — the move by which a
  dish takes the name of its container, which is the mechanism this
  lineage turns on. No existing force expresses it.

---

## 7. The card → section map

**The three cards are NOT the three pilot records.** They are different
records. Here is the exact relationship, one line each.

| card | record | maps to | the relationship |
|---|---|---|---|
| `t_fcd0bf97` | family `fried-rice` | **§1** (`nasi-goreng`) + §4 | **`nasi-goreng` is the family `fried-rice`'s only live member.** The card is the family that *contains* the pilot dish. Publishing `nasi-goreng` without `fried-rice` leaves the dish in a family with no definition; publishing `fried-rice` without the dish leaves a family whose one live member has no record. **Publish them together.** |
| `t_8fd3d2b5` | family `moussaka` | **§3** (`moussaka-greek`) + §5 | The family **contains** `moussaka-greek` (one of four representative dishes) and the pilot dish is one of the family's members. But the family record is a **different statement**: §3 is about where the dish comes from, §5 is about what the class is and how it is built. **They contradict live in different places** — §3 drops a country-level origin pin, §5 adds a family that does not exist. Related, not the same decision. |
| `t_0a0efa77` | lineage `layered-baked-casserole` | **§6** + a member link to §3 | The lineage **contains** `moussaka-greek` (as `descendant`) and `musakka-turkish` (as `ancestor`), which are also `moussaka-greek` (§3) and a member of the family `moussaka` (§5). So the three blocked moussaka-family records are **a dish, a family, and a lineage over the same class** — but each is a different record with a different confidence and a different set of claims. |

### The short answer

**No, they are not the same decisions under other names.** They are
**six distinct records** in two groups, and they overlap in three
places:

1. **`nasi-goreng` is the only live member of `fried-rice`** — the
   tightest link, and the one that argues for publishing them together.
2. **`moussaka-greek` appears in all three moussaka records** — as the
   pilot dish (§3), as a representative dish of the family (§5), and
   as the lineage's `descendant` (§6). The three records describe the
   same class from three angles and **can all be published together**,
   but only if the owner's decision on the origin pin (§3) and on the
   new vocabulary (§5, §6) is taken as one.
3. **`stuffed-leaves` (§2) has NO card counterpart.** It is not in
   either group — it is a pilot record only, and its own six members
   are untouched by any of the three cards.

### The one decision that spans two cards

`technique: layering` is proposed by **both** `family moussaka` (§5)
and `lineage layered-baked-casserole` (§6). The owner's decision on
that vocabulary value therefore covers both cards, and should be taken
once.

---

## The rights exception — one photograph, one ruling

The 1969 Tropenmuseum photograph (**s18**) is **CC BY-SA 3.0**. The
allowlist in RESEARCH-SOURCES §7 is **PDM / CC0 / CC BY**. **BY-SA is
not on it.**

The photograph is **cited as a source** and its provenance is recorded,
but it is **not attached as a scan**, and the record says so. That is
the correct handling under the current allowlist — and it is why the
question is open rather than resolved.

**The agent's recommendation: extend the allowlist to BY-SA**, with
the share-alike obligation recorded in the media-rights fields added by
migration **0070** (PR #311). **0070 is live** (applied 2026-11-24
06:44 UTC — see `docs/MIGRATION-RECEIPT-0070.md`), so those fields
already exist to carry the attribution and the share-alike term. The
machinery is in place; only the licensing decision is outstanding.

**The alternative** is to leave the allowlist alone and keep s18 as a
cited-but-unattached source. That is the status quo and it is safe.

**This is a licensing decision, not a technical one.** The agent has
not made it.

---

## The migration-PR write path — the same for all six

The records are **written through SQL**, in a migration, under the
full Rule 1 procedure:

1. **The PR.** A branch with the migration file and the record data.
   The migration is transactional — one `BEGIN;` … `COMMIT;` — which
   `scripts/check-migrations-are-transactional.py` enforces.
2. **The gate.** The CI `Live approval gate` fails the PR without the
   `approved-live` label. The label is **owner-only**; the agent
   cannot apply it and does not try.
3. **The merge.** The owner merges. Only then may the apply happen.
4. **The apply.** The procedure applies the migration to live with
   `ON_ERROR_STOP=1`, takes a backup first, and **writes the ledger
   row itself** — the migration never does (Rule 1a). Then
   `scripts/check-live-ledger.py --live` must pass.
5. **The receipt.** `docs/MIGRATION-RECEIPT-00NN.md` records the
   backup, the dry run, the apply, the checksum, and the verification.
   It must record the **label time** and the **merge time**, not just
   the apply time — see `docs/MIGRATION-RECEIPT-0069.md`, which got
   that wrong and has been corrected.

**Two rules make step 4 safe.** The migration cannot write its own
ledger row (Rule 1a, enforced by
`scripts/check-migrations-do-not-write-the-ledger.py` from 0070 on),
and a migration that has been applied is frozen (Rule 11).

---

## What the agent needs from the owner

| # | decision | recommendation |
|---|---|---|
| 1 | The **Tropenmuseum** licence ruling (BY-SA on the allowlist, or s18 stays unattached) | extend the allowlist to BY-SA — 0070's fields carry the obligation, and **0070 is now live** |
| 2 | **Phase 3's A/B/C decision** | **option A**, with the documented-origin gate intact |
| 3 | ~~**Migration 0070** (PR #311)~~ | **DONE** — labelled, merged, applied to live 2026-11-24 06:44 UTC. See `docs/MIGRATION-RECEIPT-0070.md` |
| 4 | **Publish the pilot records?** | publish `nasi-goreng` and `stuffed-leaves` together; hold `moussaka` |
| 5 | **Publish the three verify-stage cards?** | publish `fried-rice` (HIGH) with the pilot pair; hold `moussaka` and `layered-baked-casserole` together |
| 6 | The **`technique` value** `steaming` → `stir-frying` | confirm — it is in the vocabulary snapshot |
| 7 | The **new vocabulary** the two held cards propose: `technique: layering`, `family: eggplant-dish`, `historical force: naming-after-vessel` | decide **once, for both cards** — `layering` is proposed by each |

**On #2, the Phase 5 evidence sharpens the question rather than
softening it.** The three pilots produced **11 distinct places across 3
records, and every one of them is an `associated_with`, not an
`originated_in`.** Under the design in
`.work/inbox/PHASE3-MAP-DESIGN.md` that distinction is the difference
between a marker that can be drawn and a pin that claims invention.
The pilot evidence supports **option A with the documented-origin gate
intact**: association markers are exactly what the sources support, and
the origin gate is what keeps the map honest.

**On #4 and #5 together:** the two groups are different records, so
they get two decisions — but the *moussaka* records share one. §3
(`moussaka-greek`), §5 (family `moussaka`) and §6 (lineage
`layered-baked-casserole`) are a dish, a family and a lineage over the
same class, and **all three can go together** once the owner has
settled the origin pin (§3) and the new vocabulary (§5, §6).

---

## One incident, reported honestly

On 2026-11-23 a failed write in the agent's own tooling truncated
`.work/atlas/dish-nasi-goreng/source-sheet.md` to **0 bytes**. The
`.work/` tree is git-excluded, so there was no committed copy.

The file was **reconstructed** from the agent's session store (which
retains the patch diffs verbatim), the validated `record.json`, and the
source files on disk — 259 lines, 27 KB, analytical conclusions
unchanged, with the *Serat Centhini* attestation now recorded in its
**directly-read** form.

**What was not recovered verbatim:** the wording of some explanatory
paragraphs, because the `write_file` arguments in the session store are
themselves truncated. The analysis is the same; some prose is the
agent's new writing. The other three sheets were untouched.

**This is why the research records live in the repository now** and not
only in `.work/`.
