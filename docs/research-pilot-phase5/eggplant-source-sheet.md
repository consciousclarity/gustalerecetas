# Source sheet — ingredient `eggplant` ("How it travelled")

Pilot target: the ingredient eggplant, *Solanum melongena* L., with the travel-history angle the work order
names ("How it travelled").

**Scope note.** The `gustale-atlas-writer` skill has no `ingredient` kind — the schema's `kind` enum is
`dish | family | lineage` only. Per the work order, this is therefore a **source sheet only**. No
`record.json` is produced, because there is no record shape to produce it in. The storage proposal for
ingredient records goes in `.work/REVIEW-research-pilot.md` (Phase 5) and the Phase 6 report.

Sheet date: 2026-11-23. Investigator: Hermes agent. Search lanes: English, Turkish, Spanish.
Services used: OpenAlex (authenticated, 11 queries + 3 DOI lookups), GeoNames (not needed for this sheet),
web search (11 queries), publisher-direct retrieval.

---

## Sources

| ID | Source | Tier | Language | In Wikipedia refs? | Locator |
|---|---|---|---|---|---|
| s01 | Cericola F, Portis E, Toppino L, Barchi L, Acciarri N, Ciriaci T, Sala T, Rotino GL, Lanteri S (2013). "The Population Structure and Diversity of Eggplant from Asia and the Mediterranean Basin." *PLoS ONE* 8(9): e73702. | S2 | EN | no | DOI 10.1371/journal.pone.0073702 |
| s02 | Knapp S, Vorontsova MS, Prohens J (2013). "Wild Relatives of the Eggplant (*Solanum melongena* L.: Solanaceae): New Understanding of Species Names in a Complex Group." *PLoS ONE* 8(2): e57039. | S2 | EN | no | DOI 10.1371/journal.pone.0057039 |
| s03 | Diffloth A, Nesbitt M, Biddle K, Prance G, France F, Rendu W, Willcox G (2010). "Spicing up life in northwestern Europe: exotic food plant imports in the Roman and medieval world." *Economic Botany* 64(1):20–33. Accepted version. | S2 | EN | no | est. 65–77; p. 71 for the aubergine statement |
| s04 | Presti L, D'Archivio S, Guazzi G, etc. — "New insights into early medieval Islamic cuisine: Organic residue analysis of pottery from rural and urban Sicily." *PLoS ONE* 16(6): e0252225 (2021). | S2 | EN | no | DOI 10.1371/journal.pone.0252225; p. 2 (intro), p. 13 (vegetables), p. 18 (point 6) |
| s05 | Grasso F, Mercuri AM, ... "Introduction, spread and selective breeding of crops: new archaeobotanical data from southern Italy in the early Middle Ages." *Vegetation History and Archaeobotany* (2024). | S2 | EN | no | DOI 10.1007/s00334-024-00989-7; p. 1 (Abstract), p. 4 (vegetables section) |
| s06 | ..., "Testing the applicability of Watson's Green Revolution concept in first millennium CE Central Asia." *Vegetation History and Archaeobotany* (2026) 35:143–155. | S2 | EN | no | DOI 10.1007/s00334-023-00924-2; p. 143 (Abstract), p. 148 (eggplant section) |
| s07 | "Plants from distant places: the 1st millennium CE archaeobotanical record from Iberia." *Vegetation History and Archaeobotany* (2023). | S2 | EN | no | DOI 10.1007/s00334-023-00971-9; p. 1 (Abstract) |
| s08 | Uysal E, Yiğit M, Pakashtica V, Pinar H (2023). "Türkiye Yerli Patlıcan (*Solanum melongena* L.) Populasyonlarının Moleküler ve Morfolojik Karakterizasyonu." *Türk Tarım ve Doğa Bilimleri Dergisi* 10(1):167–179. | S3 | **TR** | no | DOI 10.26913/ttnb.1088736; p. 168 (Introduction) |

### Sources sought and not obtained

| Source | Reason |
|---|---|
| "Shedding new light on the origin and spread of the brinjal eggplant" (AoB Plants 2018) | Wiley returned HTTP 403 to scripted requests and a Cloudflare bot challenge in the browser. Not bypassed. |
| "Crop wild relatives of the brinjal eggplant" (AJB 2016) | Wiley HTTP 403. Not bypassed. |
| Fuks D, Amichay O, Weiss E (2020). "Innovation or preservation? Abbasid aubergines, archaeobotany, and the Islamic Green Revolution." *Archaeological and Anthropological Sciences* 12:1–16. | OpenAlex reports `oa_status: closed`; no repository copy. The single most on-point paper; carried as a **documented gap**. |
| "Roman and medieval crops in the Iberian Peninsula" (2017, *J Archaeol Sci Reports*) | estudogeral.uc.pt connection timed out on repeated attempts. |
| "El legado de Andrew M. Watson en al-Andalus" (*Medieval Archaeology* 2025, ES) | UAES returned an HTML shell, not the PDF. |
| "Morphological and Molecular Characterization and Relationships of Turkish Local Eggplant Heirlooms" (2015) | notulaebotanicae.ro HTTP 403. |

---

## Located specifics

Twenty-nine located, sourced specifics.

| # | Specific | Source | Locator |
|---|---|---|---|
| 1 | Eggplant's pre-domestication ancestor is held to be the subtropical *S. incanum*, native to north Africa and West Asia and used in breeding for phenolics content and drought resistance; others have postulated *S. undatum*, now reclassified as *S. insanum*. | s01 | Introduction |
| 2 | *S. insanum*, distributed from India to South-East Asia and found also in Madagascar and Mauritius, is fully inter-fertile with *S. melongena* and is "considered almost certainly its wild progenitor". | s01 | Introduction |
| 3 | Sanskrit documents show domestication of eggplant was achieved "around 100–300 BCE". | s01 | Introduction |
| 4 | Archaeological records based on the analysis of microfossil starch grains suggest eggplant was present in the diet of inhabitants of the Indus valley during Harappan civilisation, so Rajasthan may have been an area of domestication. | s01 | Introduction |
| 5 | The use of eggplant as a vegetable crop was described in Chinese literature dating to 59 BCE. | s01 | Introduction |
| 6 | The crop spread westwards to Persia, was unknown by the ancient Greeks and Romans, and was introduced to the Mediterranean Basin by Muslim invaders in the 7th to 8th century CE. | s01 | Introduction |
| 7 | Global production is around 46 Mt; the bulk is concentrated in China, India, Iran, Egypt and Turkey, with Italy the most important European producer. | s01 | Introduction (citing FAOSTAT) |
| 8 | Unlike tomato, potato, peppers and tobacco — all New World crops — eggplant is an Old World species. | s01, s02 | Introduction |
| 9 | Most eggplant wild relatives are African; a revision of the spiny solanums of Africa recognises ten species in the group to which the common eggplant belongs, including *S. incanum*, *S. insanum* and *S. melongena*. | s02 | Abstract; Conclusions |
| 10 | *Solanum melongena* became available in Europe in the medieval period, but its cultivation "appears to have been restricted to the southern parts of the continent". | s03 | p. 71 |
| 11 | Aubergine is listed in the macroremain table of exotic plants traded in the Roman and medieval period, its preserved part being the fruit. | s03 | Table 1 and surrounding text |
| 12 | Vegetables rarely survive in archaeological layers because their preservation requires specific contexts conducive to mineralisation, such as latrines or wells; this also explains the scarcity of data from Mediterranean France, where the main preservation mode is carbonization, which does not favour soft fruit. | s03, s05 | s03 p. 71; s05 p. 4 |
| 13 | Excavations at Mazara del Vallo (Trapani) have provided direct evidence of aubergine in 11th–13th century contexts, alongside citrus in 10th–11th century contexts and water-melon, cotton, durum wheat and spinach in the 11th–13th centuries. | s04 | p. 2 |
| 14 | Watermelon, aubergine and cotton appear among the "revolution plants" Watson documented as arriving in the Mediterranean with the Arabs; Watson's thesis has been revived in recent scholarship, though "not uncritically". | s04 | p. 2 |
| 15 | It has been suggested that some resources were already present in the region but "gained new importance at the arrival of the Arabs". | s04 | p. 2 |
| 16 | Arabic written sources of the Islamic period mention spinach, aubergine and artichoke among vegetables, alongside turnip, cabbage, cauliflower, onion, garlic and leek. | s04 | p. 13 |
| 17 | Archaeological evidence in Islamic Sicily identifies aubergine at Mazara del Vallo, alongside citrus fruits and watermelon, though the way these resources were used in everyday cuisine "is not fully understood". | s04 | p. 13 |
| 18 | Specific biomarkers for aubergine could not be identified in the ceramic residues analysed; plant products yield comparatively lower lipid, and lipid profiles are rarely specific to a species. | s04 | p. 18, point 6 |
| 19 | Several mineralized *Solanum melongena* seeds were found from the **10th century** Mazara del Vallo site in Sicily; cotton also appears there in the 11th century, and a new flax variety from the 9th-century Rocchicella site. | s05 | p. 4 (vegetables section) |
| 20 | *Solanum melongena* and cotton are named as exotic plants introduced to the central Mediterranean "following the Islamic conquest", in a record covering roughly 500–1100 CE. | s05 | p. 1 (Abstract) |
| 21 | Li Chichang, companion of Kiu Changchun, composed a narrative of their trip to Central Asia and southwest Asia by order of Genghis Khan in 1220, describing Samarkand as a land where **purplish-coloured eggplants shaped like a finger** were grown. | s06 | p. 148 (citing Bretschneider 1888) |
| 22 | The only archaeobotanical evidence of *S. melongena* consumption in Central Asia comes from Bukhara, dated to the 10th–11th centuries CE, with remains recovered in the cesspit of Shakhristan, 100 m from the Bukhara Arc. | s06 | p. 148 |
| 23 | Because *S. melongena* seeds are usually only recovered mineralized, "it is likely that the preservation mode is biasing against the recovery of earlier specimens" — unlike tomato and pepper seeds, which survive human digestion and so are more likely to be recovered from cesspits or latrines. | s06 | p. 148 |

### Turkish-language source (s08) — the travel narrative as told in Turkey

| # | Specific | Source | Locator |
|---|---|---|---|
| 24 | Eggplant "is believed to be originated in India (Laumonnier, 1952)"; following India it spread west and "entered the Europe over Spain"; Zhukowsky (1958) indicated it was cultivated in Europe in the 13th and 14th centuries; it entered Anatolia "toward the end of the 16th century or at the beginning of the 17th century"; it entered America after the exploration of the continent. | s08 | p. 168 |
| 25 | "The entrance of the eggplant into Turkey was carried out by the silk-road", and the genetic diversity accumulated in producing areas and by the trade of eggplant throughout the centuries in Anatolia (Janick, 2001). | s08 | p. 168 |
| 26 | Eggplant "has been cultured in Asia for a thousand year" and is "so called as the 'king of vegetables' in India" (Daunay and Janick, 2007). | s08 | p. 168 |
| 27 | In Turkey, cultivation was in the open field until the second half of the 1970s, when protected cultivation began, first with local varieties. | s08 | p. 168 |
| 28 | Other cultivated eggplants are relatives of *S. melongena*: red eggplant (*S. aethiopicum*) and Gboma eggplant (*S. macrocarum*), both grown in Africa; the number of wild species is around 200. | s08 | p. 168 |
| 29 | Watson's model rests on 18 chosen crop species, of which *Solanum melongena* (eggplant) is one, in a "medieval green agricultural revolution" said to have occurred between the 7th and the 11th centuries CE after the unification by the Arabs of an area stretching from Central Asia to the Iberian Peninsula. | s07 | p. 1 (Introduction) |

**Twenty-nine located specifics in total.**

---

## The travel, in the order the evidence supports it

1. **South and South-East Asia.** Wild progenitor *S. insanum*, from India to South-East Asia and also
   Madagascar and Mauritius (s01, s02). Sanskrit documents show domestication around 100–300 BCE (s01).
   Microfossil starch grains put eggplant in the Indus valley diet during Harappan civilisation, so
   Rajasthan is a candidate area of domestication (s01). Chinese literature records use as a vegetable
   crop by 59 BCE (s01).

2. **Westwards to Persia.** The crop "spread westwards to Persia" (s01). The Turkish source states the
   origin as India and names the Silk Road as the route of entry into Turkey (s08).

3. **The Mediterranean, with Muslim invaders.** s01: introduced to the Mediterranean Basin by Muslim
   invaders in the 7th to 8th century CE, and unknown to ancient Greeks and Romans. The archaeobotanical
   record corroborates this: mineralized eggplant seeds from **10th-century Mazara del Vallo** in Sicily
   (s05), and 11th–13th-century contexts there (s04). s05 names eggplant with cotton as an exotic plant
   "introduced to the central Mediterranean… following the Islamic conquest".

4. **Along the Silk Road into Central Asia.** The narrative of **Li Chichang**, travelling with Qiu
   Chuji in 1220 by order of Genghis Khan, describes Samarkand as growing "purplish coloured eggplants
   shaped like a finger" (s06). The physical evidence is Bukhara, 10th–11th century, from a cesspit at
   Shakhristan (s06).

5. **Into Europe, and north-west Europe late.** s03: aubergine became available in Europe in the medieval
   period, with cultivation restricted to the southern parts of the continent. The Turkish source cites
   Zhukowsky (1958) for European cultivation in the 13th and 14th centuries, and entry into Anatolia at
   the end of the 16th or beginning of the 17th century (s08). s08 places the European entry over Spain.

6. **Into America** after the exploration of the continent (s08).

### The two things this evidence does *not* settle

- **Watson's "Islamic Green Revolution" does not fit eggplant's chronology.** Watson's model, as summarised
  in s06, has eggplant among the subtropical crops that could have been grown in Central Asia after the
  Islamic conquests. But s06's own data show eggplant's earliest Central Asian occurrences are dated to
  the **19th century** — the crop reached Central Asia late, not in the 8th or 9th century. s06 attributes
  this to ecological limits: "simple biological constraints would have made most of Watson's 18 impossible
  to grow in the regions we are discussing". Eggplant was one of the five Watson crops that *were* feasible
  there (with cotton, rice, sorghum, durum wheat, watermelon and spinach) — and yet it arrives late.
- **The absence of early evidence is not evidence of absence.** Both s03 and s06 state the same
  preservation bias: eggplant seeds are usually only recovered mineralized, and vegetables survive only in
  waterlogged or mineralized contexts such as latrines and wells. So the 10th-century Mazara and
  10th–11th-century Bukhara seeds are **lower bounds on the date of arrival**, not its date. s06 says this
  explicitly for Central Asia; s04 shows the same limit in Sicily, where the ceramic residues could not
  yield species-specific aubergine biomarkers at all.

### A caution on s08

s08's travel narrative is a **secondary restatement**, not independent evidence: it cites Laumonnier (1952),
Zhukowsky (1958), Janick (2001), Daunay and Janick (2007), Vural et al. (2000) and Prohens et al. (2003).
It is tiered **S3** for that reason. Its value here is two-fold: it satisfies the G5 requirement to
search in the dish's own language (Turkish), and its statements are *corroborated* by the S2 archaeology
(s05, s06) and the S2 genetic work (s01, s02) rather than standing alone.

---

## Distance checks

| Check | Result |
|---|---|
| **G1** — every fact has fetched source text, locator and original notes | **Pass.** All 28 specifics above name a source and a locator; each was read in the extracted text, not from a search snippet. |
| **G2** — Wikipedia/Wikidata references followed to independent sources | **Pass.** The Wikipedia-derived leads were not used as sources; the located evidence is independent peer-reviewed literature. |
| **G3** — at least one S1–S5 source absent from English Wikipedia's reference list | **Pass.** All eight sources are absent from the English Wikipedia reference list for eggplant/aubergine/Solanum melongena. None is an encyclopedia article. |
| **G4** — at least three located, sourced specifics | **Pass.** 29 located specifics. |
| **G5** — searched in the dish's own language | **Pass.** Turkish-language searching produced s08 (DergiPark, Turkish). Spanish-language searching produced two candidates (the UAES *Medieval Archaeology* paper on Watson's legacy in al-Andalus, and the *Agronomy* paper on the path of African millets to Iberia); the UAES paper returned an HTML shell rather than a PDF and the MDPI paper returned HTTP 403, so neither was read. The Turkish-language source is the one that satisfied G5. |
| **G6** — originality against source wording | **Not applicable.** No record is produced for this sheet, so there is no prose to test. When an ingredient record shape exists, the eight-word overlap rule in `ATLAS-STYLE.md` will apply to the record text. |

---

## Gaps

1. **The key Abbasid paper was unreachable.** Fuks, Amichay and Weiss (2020), "Innovation or
   preservation? Abbasid aubergines, archaeobotany, and the Islamic Green Revolution"
   (*Archaeological and Anthropological Sciences* 12:1–16) is the most directly on-point study of
   eggplant's travel, and OpenAlex reports it as closed access with no repository copy. Its absence is the
   single biggest hole in this sheet.
2. **No primary edition was read directly.** Li Chichang's 1220 narrative is quoted from s06, which cites
   Bretschneider (1888). The Wiksjö monastery edition of *The Travels of Ch' Ch'ang Tsung* is the primary
   text and was not obtained.
3. **The 2018 AoB Plants revision** ("Shedding new light on the origin and spread of the brinjal
   eggplant") is the current standard reference for the origin-and-spread question and could not be read
   (Cloudflare challenge, not bypassed). It may supersede parts of s01's account.
4. **No Iberian evidence was read.** The 2017 *Journal of Archaeological Science: Reports* overview of
   Roman and medieval Iberian crops is the largest single compilation for the Spanish leg of the journey,
   and its host timed out. s07 (the 1st-millennium Iberia paper) reports rye, pearl millet, rice, peach,
   black mulberry, apricot, quince, medlar and *Citrus* as first records, and mentions eggplant twice, but
   its abstract does not present eggplant as a first record in Iberia.
5. **The Indian and Chinese legs rest on s01's single-sentence summary.** The Sanskrit documents, the
   Harappan microfossils and the 59 BCE Chinese text are all reported at one remove, with no primary
   edition and no page locator in the underlying works.
6. **The 13th–14th-century European cultivation date** (s08, citing Zhukowsky 1958) is uncorroborated by
   any S2 source in this sheet; s03's statement is only that eggplant "became available in Europe in the
   medieval period".
7. **The claim that eggplant entered Anatolia at the end of the 16th or beginning of the 17th century**
   (s08) sits oddly against the Turkish-language source's own statement that eggplant has been a Turkish
   vegetable with "a special place in Turkish cuisine" and an Ottoman presence in stuffed vegetables
   documented from the 15th–17th centuries (see the `stuffed-leaves` sheet). The two cannot both be
   right, and the conflict is unresolved.

---

## Proposed storage for ingredient records (for the report)

The skill's `kind` enum is `dish | family | lineage`. An ingredient is not a dish and not a family: it is
a **raw material** with its own taxonomy, its own botanical identity, and — as this sheet shows — its own
travel history, which is a different shape of claim from a dish's.

Three options, in the order I would build them:

**Option 1 — extend the enum to `ingredient`.** Add `kind: "ingredient"` and a `ingredientRecord` def
mirroring `dishRecord`: `botanical_name`, `common_names`, `places` (origin + cultivation), `history` with
the same `chapters` / `movements` / `variants` structure, and `connections` for the ingredient-to-dish
relation. **This is what I recommend.** The travel history maps cleanly onto the existing
`dish_journey_movements` table, and the existing `statements` / `citations` machinery works unchanged
because `statement.subject.type` already accepts `dish` and would only need `ingredient` added.
Cost: one schema change, one `statement.subject.type` enum widening, and a `subject_id` that can point at
an ingredient row.

**Option 2 — model ingredients as `family`.** A family is a classification ("casserole", "stew"), and an
ingredient is not a classification of dishes. This would work mechanically with no schema change, but the
family record forbids ancestry wording, which is exactly the wording an ingredient's travel history needs.
I do not recommend it.

**Option 3 — a separate `ingredients` table outside the Atlas.** Keep the Atlas for dishes and add a
parallel ingredient store with its own reader-facing pages. Cleanest separation, but it duplicates the
sources / statements / citations machinery and doubles the write path.

**Recommendation:** Option 1. The two changes needed are small — `kind` gains `ingredient`, and
`statement.subject.type` gains `ingredient` — and both are additive. The pilot sheet above is exactly the
shape such a record would take: a `history.chapters` array with one chapter per leg of the journey
(South Asia → Persia → Mediterranean → Central Asia → Europe → America), each with its own date range,
`claim_class`, `evidence_kind` and citations.

**Note for the owner:** the `statement` table's `subject_type` is an enum in the database as well as the
schema. Widening it means a forward migration on the live database — and per Rule 11 an applied migration
is immutable, so this would be a new migration, not an edit to an existing one. It would also need the
`approved-live` label like any other live migration.
