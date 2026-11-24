# Atlas — the three blocked records, in one place

**2026-11-24.** One file for the owner's review. It gathers the three
Atlas records that are finished but **not published**, and for each one
states the wording, the membership, the evidence, and the exact path it
takes to live. It replaces three separate conversations with one
decision.

**Nothing here is published.** All three records sit at **review state
A5**. The Atlas writer's gates are working as specified — these
records are complete and *held*, not complete and *stuck*.

---

## The one-line version

| record | what it is | proposed | sources | the blocker |
|---|---|---|---|---|
| `nasi-goreng` | dish | MEDIUM | 10 | the owner's publish decision |
| `stuffed-leaves` | lineage | MEDIUM | 7 | the owner's publish decision |
| `moussaka-greek` | dish | HIGH | 5 | the owner's publish decision **+** its origin framing contradicts live data |

**The agent's recommendation: publish `nasi-goreng` and `stuffed-leaves`
together** — they are mutually reinforcing — **and hold `moussaka`**
until its origin framing is reviewed, because it is the one that
contradicts what live says.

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
migration **0070** (PR #311). Those fields exist precisely to carry
the attribution and the share-alike term, so the machinery for it
would be in place the moment 0070 is live.

**The alternative** is to leave the allowlist alone and keep s18 as a
cited-but-unattached source. That is the status quo and it is safe.

**This is a licensing decision, not a technical one.** The agent has
not made it.

---

## The migration-PR write path — the same for all three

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
| 1 | The **Tropenmuseum** licence ruling (BY-SA on the allowlist, or s18 stays unattached) | extend the allowlist to BY-SA — 0070's fields carry the obligation |
| 2 | **Phase 3's A/B/C decision** | **option A**, with the documented-origin gate intact |
| 3 | **Migration 0070** (PR #311) | label it — it is green and ready |
| 4 | **Publish the pilot records?** | publish `nasi-goreng` and `stuffed-leaves` together; hold `moussaka` |
| 5 | The **`technique` value** `steaming` → `stir-frying` | confirm — it is in the vocabulary snapshot |

**On #2, the Phase 5 evidence sharpens the question rather than
softening it.** The three pilots produced **11 distinct places across 3
records, and every one of them is an `associated_with`, not an
`originated_in`.** Under the design in
`.work/inbox/PHASE3-MAP-DESIGN.md` that distinction is the difference
between a marker that can be drawn and a pin that claims invention.
The pilot evidence supports **option A with the documented-origin gate
intact**: association markers are exactly what the sources support, and
the origin gate is what keeps the map honest.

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
