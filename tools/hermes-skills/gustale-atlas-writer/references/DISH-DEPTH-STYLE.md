# Dish depth — the standard for a full-depth dish page

**For:** gustale.com — dishes · **Owner:** Alejandro ·
**Written:** 2026-11-29 (Hermes) · **Companion to:** `ATLAS-STYLE.md` (the voice, the wording rules, the
evidence labels) and `RESEARCH-SOURCES.md` (the lanes, the tiers, G1–G6) ·
**Ships with:** the Hermes skill `gustale-atlas-writer` and `check_atlas.py`

`ATLAS-STYLE.md` says how to write a dish page. It does not yet say how to write a dish page that answers
**culture, anatomy, and where to eat it** — and, more importantly, how to write one that reads as if a person
who cares about *this particular dish* wrote it.

This document adds that. It does not change anything `ATLAS-STYLE.md` already fixes: the voice, the four
evidence labels, the claims model, the banned words, the zero-inference rule, the date precision rule, and
the image rules all stay exactly as they are.

**Two kinds of copy are banned, and they are different from each other.**

| | What it is | What kills it |
|---|---|---|
| **Template copy** | Pages that share the same sentences, the same *shape* of sentence and the same emphasis | The sameness check (§1.0a) — a warning on the intro's shape, an error on a repeated sentence frame |
| **Duplicate copy** | Two pages for one dish | The identity audit (Lane 2) — one page per dish; variants live on it or link from it |

---

## 1.0 The dish brief — before any writing

**Every dish gets a brief, and the brief is written BEFORE the page.** Not after, to explain the page. Before,
to decide it. The brief is not published; it is kept with the source sheet, and it is what the owner's review
reads first.

**Why the brief exists.** A template copy is what you get when you write from a template. The brief is the
thing that breaks the template: it forces the writer to answer, for *this* dish, what makes it different, how
much it varies, and which part carries it. A page whose emphasis follows a brief cannot be the same page as
one whose emphasis follows a different brief, because the briefs differ.

**The brief has five parts.**

### 1. What makes this dish itself

The one or two things that set it apart from its nearest relatives — **from the sources, not from taste.** A
nearest relative is named, and the difference is stated in the sources' terms.

> ✅ "The recorded difference from the Levantine falafel is the pita: the Levantine form is stuffed, the
> Egyptian and Sudanese forms are flattened and fried."
>
> ❌ "What makes falafel special is its delicious combination of flavors."

The second version is a sentence anyone could write about any dish, and it says nothing the sources establish.

**If the sources do not establish a difference, that is the answer.** "No sourced difference from its nearest
relative is recorded" is a legitimate brief line, and it changes the page: the page must then find its own
ground somewhere else (the journey, the culture, the making).

### 2. Its strongest real story

The sourced detail or moment a curious visitor would retell. One thing. It has a date, a place, a name or an
object in it. **Not a summary of the dish's history** — a moment.

> ✅ "In 1908 the Bombay Gazette noted a 'vegetable pie' sold at a vegetarian restaurant on Sprott Road, which
> the proprietor called a 'lobster fish pie'."
>
> ❌ "The dish travelled along trade routes and was adapted in many regions."

The second version is true of every dish, which is precisely the problem.

### 3. How much it varies

A three-step scale. **It shapes the page**, so it is decided from the sources, not chosen for convenience.

| Scale | When | What the page does |
|---|---|---|
| **settled** | One documented form | Goes deep on that form. **No invented variants.** The anatomy draws that one form. |
| **some forms** | A few documented variants, each named for what differs | The anatomy shows the main form with the differing parts noted in the variants. Each variant is named for **what differs**, not for where it is. |
| **a world of forms** | The variation is the dish (ramen, curry, tacos, nasi padang) | The variation is the centrepiece. The anatomy shows **the constant core and marks the parts that vary**, or draws **up to 3 documented forms** side by side. The variants become the main way into the dish. |

**"Up to 3" is a ceiling and a floor of taste, not a quota.** Three forms side by side that a reader can
compare is a good diagram. Four is a table, and the page already has a Variants table.

**The scale is a claim, so it is sourced.** A dish is "settled" because the sources document one form, and the
brief says which sources. A dish is "a world of forms" because the sources document the variation, and the
brief names the axis it varies on.

### 4. What leads

Which part carries this dish best: **culture, the journey, the variants, or the anatomy.** That part gets the
lead in the intro and the most room in the page.

**The section order stays the same for every page, for navigation.** The emphasis and depth follow the brief.
A dish whose lead is the variants gets a long Variants section and a short History; a dish whose lead is the
journey gets the opposite. The reader's path through the page is predictable; the depth is not.

### 5. Eat it or cook it

What a visitor would need in order to want either. Not a recipe — the question is what would make someone
decide to go and eat this dish, or to make it at home. A dish that lives in a ritual, or on one street, has
an answer here that a supermarket dish does not.

**Budgets are ceilings, never targets.** A section has as much as the sources give for this dish, and no more.
A settled weekday dish may honestly have two culture items. A dish that lives mostly in its culture may need
all eight. **The brief is where that is decided, and it is decided from the sources.**

---

## 1.0a It must read human — the sameness check

**Write from the specific.** Real names, places, dates, objects, and people's own words — attributed and
paraphrased, never invented. Every page passes the **surprise test**: reading it as a reader who has never
heard of the dish, is there something in it you did not expect? If not, it is not ready.

**Vary the writing the way a person does.** No fixed opening formula. And no stock phrases:

> "is a popular" · "is a traditional dish" · "is often served" · "is enjoyed" · "is known for" · "can be found in"

**The sameness check, added to `check_atlas.py`.** It compares a page against every published page.

| Check | Threshold | Severity |
|---|---|---|
| **Intro shape.** The intro's first sentence with the dish name swapped out, compared against every published intro's first sentence with its dish name swapped out. | the same shape as **more than 2%** of published intros | **WARN** |
| **Sentence frame.** A sentence with the names, places and numbers removed, so only its shape remains. | the frame recurs across **3 or more dishes** | **ERROR** |
| **Catalogue report.** The most repeated frames across the whole catalogue, with the dishes they affect. | – | reported each week |

**The 2% threshold is a WARN, not an ERROR, on purpose.** Two percent of 1,438 published pages is about 29
pages. A frame shared with 29 other dishes is a real problem, but it is a problem to fix by rewriting, not a
reason to block the page. The **ERROR** is the one that recurs across three or more dishes — a frame that
appears three times is a template, and a template is the banned thing.

**The catalogue report is how existing sameness gets fixed.** The check is not only about the page being
written now: it reports the most repeated frames across all published pages, so the old pages with the same
problem are found and rewritten one at a time, in their own deep pass. **Never in bulk.**

**Human voices come from sources.** Community accounts, oral history, cooks in interviews. **Never invented
people, never a persona.** A quote is attributed to a person or a community, and paraphrased if need be.

---

## 1.1 Culture

**Its own section, near the top of the dish page.**

**What a culture item is.** One sourced statement about how the dish lives in a community. **One row each.**

### The seven kinds

| Kind | Covers |
|---|---|
| `occasion` | Everyday food, street food, festival, season, religious observance, life event |
| `serving` | How it comes to the table: shared or individual, hot or cold, what it is served with or in |
| `eating` | How it is eaten: by hand, utensils, order, customs at the table |
| `making` | Who makes it and where: home cooks, a specialist trade, vendors, a household task |
| `meaning` | Symbolism, sayings, what it stands for (attributed) |
| `naming` | What the name means or tells, when a source states it |
| `community_account` | What people who make or eat it say, from oral history, interviews or community sources (attributed, paraphrased) |

### The fields

Kind · place or community · period label · label (≤ 40 words) · scope note (≤ 25 words, saying what the
source does **not** establish) · evidence kind · confidence · source and locator.

### The rules

- **Scope every statement to the community, place and period the source covers.** "Accounts from Chongqing in
  the 2000s describe…", never "Chinese people eat…". **No statement about a whole people.**
- **Present tense needs a recent source** — one published in the last 20 years. **Anything older is written in
  the past tense with its date.**
- **Religious and community practices are stated as practitioners describe them**, attributed, and never as the
  writer's judgement.
- **Shared dishes follow the Levant rule:** every community's practice is shown, and **none is ranked**.
- **The section is published** when it has **at least 2 items** and **at least one source in the dish's own
  language**. Otherwise it shows an honest empty state plus the gap line naming where you looked.
- **Budget:** at most 8 items, plus an optional lead of at most 30 words that only summarises the items.

### Lane F — living practice

A new source lane, alongside Lanes A–E:

- ethnographies and food-studies journals;
- oral-history collections in national and regional libraries and archives;
- culinary-heritage registers and museum collections;
- **local press and magazines in the dish's own language**;
- documentaries with a timestamp as the locator (a reported account);
- community and cultural organisations.

**Social media is never the only source for an item.** **UNESCO ICH listings give facts only** — a practice was
inscribed, by whom, when — and never prose.

---

## 1.2 Anatomy — the drawn cutaway

**What it shows, by the brief's variation scale.**

| Scale | The drawing |
|---|---|
| **settled** | Its one documented form |
| **some forms** | The main form, with the differing parts noted in the variants |
| **a world of forms** | The constant core with the varying parts marked, or up to 3 documented forms side by side |

**Components come only from the record's sourced ingredients and prepared components** (D21-10), and the
structure — layers and their order, filling, broth — **only as a source describes it.** Nothing in the drawing
is inferred.

### Gustale anatomy style

One visual language for every dish, but **each drawing composed for its own dish** — its vessel, its way of
being served, what is hidden inside.

- **An illustration, not a photo.** A **cutaway** for layered, baked or filled dishes; an **exploded view**
  for assembled or shared ones (bibimbap, hot pot).
- **Three-quarter view**, a plain warm paper-toned background, even line weight, a restrained palette taken from
  the design tokens.
- **No text and no numbers in the image.** No hands or faces, no brands.
- **No utensils**, unless the vessel is part of the dish (a hot pot's divided pot, a clay pot).
- **Garnish only when it is sourced.** Components at plausible relative sizes.
- **Size:** 1600 × 1200 (4:3), **WebP at most 200 KB**, named `<dish-slug>-anatomy`. Credited **"Illustration"**.

### The pipeline

1. **The writer briefs the image** from the component list and the sourced structure.
2. **The image pipeline you already use generates it.**
3. **A vision check, by an agent that did not write the brief:** every component is present and recognisable,
   nothing is extra, and the layer order matches the source. **On a fail: regenerate, at most 3 times, then
   send it to review.**
4. **Markers:** the vision agent places **one numbered marker per component**, stored as percentage coordinates.
   **Markers do not overlap, and each tap target is at least 44 px.**
5. **Labels are page text,** written per locale. **The same numbered list sits under the image**, so nothing
   depends on hover.

**In the pilots, every anatomy stops at review.**

---

## 1.3 Where to eat it

### Places

These come from `dish_place_associations` — the established tradition, regional adaptation and other existing
types: the cities and regions where sources say the dish is eaten.

**Each place shows, in at most 20 words, what the source establishes and the source's year.** Each links to
its place page.

### Historic venues

**A named venue appears only when a source ties it to the dish's history**, with one of these roles:

| Role | Needs |
|---|---|
| `credited_with` | A source crediting the venue with the dish or a form of it. **If the claim is contested, the label is Disputed and every claimant is shown.** If only the venue itself makes the claim, the label is **Unverified**. |
| `early_recorded` | The earliest record found of the dish being sold or served there, "in the collections searched" |
| `long_standing` | A source documenting the venue's long association with the dish, with years |

**Fields:** name in its original script (plus a gloss) · place · role · years · source and locator · status ·
status source · the date the status was checked.

**Status** is "open as of \<date\>" **only** on the evidence of a current primary source: the venue's own site,
an official business register, or press from the last 12 months. **Otherwise it is "status not checked".**
**Recheck every 12 months.**

**A closed venue stays on the page as history:** "closed in 2019, per …".

**A venue's own site or menu is only a reported account of its own claims, never Documented for an origin.**

**Never:** ratings, rankings, "best", reviews, prices, booking or affiliate links, or Google Maps data. A link
to the venue's own site is fine. **Coordinates come from OpenStreetMap (credited)**, or the venue sits on its
city.

**Budget:** at most 5 venues per dish.

---

## 1.4 The verification order

**Research → source sheet → write → `check_atlas.py` → independent verifier → G6 distance check → publish rules.**

The new checks:

| What | The check |
|---|---|
| **Culture** | A **scope check** — every item names a place or community and a period. A **recency check** for present tense. The verifier **flags any generalisation about a people**. |
| **Venues** | The role matches what the source says. Status freshness. Contested claims are labelled Disputed. |
| **Anatomy** | The vision check from §1.2. |
| **Language** | Culture needs at least one source in the dish's own language, **cited in its original script**. |
| **A different model for the verifier**, where one is available (`ask_kimi` is allowed as a helper). **Measure in the pilots whether it catches more than a same-model verifier, and report it.** |

---

## 1.5 The data

Four new tables, plus a role on an existing one. **Everything is additive and nullable.**

| Table | Holds |
|---|---|
| `dish_culture_items` (+ translations) | One row per culture item: kind, place/community, period, label, scope note, evidence kind, confidence, source, locator |
| `dish_venues` (+ translations) | One row per venue: name, gloss, place, role, years, source, locator, status, status source, status checked |
| `dish_anatomy_parts` | dish, media, number, component reference, x_pct, y_pct, citation |
| `media_attachments` | the `anatomy` **role** |

**Until the migration is applied, these parts stop at review.**
