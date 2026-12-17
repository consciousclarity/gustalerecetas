# Every page except the dish page

**Status:** approved 2026-12-17 (direction 2). The dish page is in `DISH-PAGE.md`. Sabi's rules are in `SABI.md`.
Renders: `reference/v2-*.jpg`. All pages share the masthead (Sabi mark + wordmark, Atlas · Dishes · Threads ·
Ingredients · Recipes, search, "Add a dish"), the footer, the tokens and the components in `COMPONENTS.md`.
Every page works at 390 px and 1440 px; "‹…›" below means data from the API.

## Home `/`
1. **Hero** (two columns ≥ 900 px): kicker "An open atlas of food · ‹n› dishes · every claim sourced"; H1 "Every dish
   has a place, a path and a *paper trail.*"; lede; the big search; a Sabi guide line. Right: a spot illustration and
   the "Dish of the week" card (cover, place, one sourced line with its label).
2. **Thread band** (ink ground): one featured thread, its dishes as a dotted timeline, a Sabi line, "Follow the thread →".
3. **Start with a dish:** 4 `DishCard`s, "All ‹n› dishes →".
4. **Three ways in:** By place (atlas) · By form (families) · By ingredient — cards with a spot illustration each.
5. **Evidence strip:** "Every claim carries one label." + the four labels + Sabi: "And when nobody knows yet, I'll say so."
Phone: one column; the menu is a full-screen sheet with search, quick results and the nav.

## Dishes `/dishes`
H1, lede with the count, a Sabi line ("Not sure where to start? Try a family, or a place you know."). A sticky filter
bar: search (names, native scripts, also-called), Family · Course · Place, the live count, sort (A–Z, Recently updated,
never popularity). `standard` card grid (4 / 3 / `row` cards < 900 px). "Load more" plus crawlable `?page=n`.

## Atlas `/atlas`
H1 "The atlas", lede ("…at the precision its source gives. An area stays an area."), Sabi line. Left: filters (find a
place, show associated / venues / recorded movements, family, evidence labels) and the key. Right: the map (MapLibre,
etched-paper tint) with a place card on selection, and **every place in view listed as text** below it.

## Thread `/history/<slug>` — the scroll story
Header: kicker "Thread · ‹n› dishes · ‹label›", H1, the definition, a Sabi line, and the note "A thread records a
shared idea… a resemblance never becomes an arrow." Body ≥ 1200 px: a **sticky map** (7fr) and the **steps** (5fr). As
a step enters the viewport its point grows, the others become outlined circles, and Sabi flies to it. Lines only
for recorded movements. Between two steps with no source linking them, Sabi says so. "Skip the story, show the list"
link above. Then **"The thread at a glance"**: small multiples, one mini map per dish, same scale and key.
< 1200 px: steps stacked, each with a static locator; no scroll-driven map. Reduced motion: no flying, no camera moves.

## Search `/search?q=`
The query in a large field, result-type chips with counts (All · Dishes · Ingredients · Places · Threads · Families),
grouped results with the match highlighted (`--accent-soft`). An empty group gets a Sabi suggestion.

## Ingredient `/ingredients/<slug>`
Breadcrumb, kicker, H1, other names in their scripts, intro, a fact list (category, in ‹n› dishes, families), a
botanical plate (archival ink, no text). "Dishes with ‹ingredient›" card grid. "How it travelled": the ingredient's
journey chapters, or Sabi's gap line with "Add a source".

## Family `/family/<slug>`
H1, the definition and the fixed sentence "A family groups dishes by what they are. It says nothing about where they
came from." Sabi: "Looking for history? Families don't carry any. Follow a thread instead." Card grid, then related
families and threads as chips.

## Place `/places/<slug>`
H1 with its kind (country, region, historical state with dates), a map at the source's precision, a Sabi line when
most associations are Unverified. Dishes as rows with their evidence label; historic venues here; threads passing
through.

## Recipes `/recipes` and a recipe page — herb-green theme only here
**Hub:** H1 "Cook it", lede, Sabi ("I can't cook, I'm a bird. So every recipe says so until a person has made it and
confirmed it."), filters (dish family, time, "easy to source where I live"), cards with "Not yet cooked by Gustale ·
needs review", and a "Have you cooked one?" card.
**Recipe:** title, one-line description, the review label and "Built from ‹n› sources", serves / prep / cooking. A
sticky ingredient list with a servings stepper and each ingredient's **sourcing rating for the reader's country**
(Easy · Moderate · Hard · Unknown). Method steps: done steps struck through in `--sub`, **the current step
highlighted with "Now" and its key quantity in bold**, a timer button where a step waits. Sources at the end.

## About and evidence `/about`, `/about/evidence`
"An atlas that shows its working." Sabi's portrait and introduction. The four evidence labels, the three
relationships, "What Sabi will and won't say", open data.

## Add a dish `/contribute`, `/dishes/new`
Left (sticky): H1, lede, Sabi on moderation ("Your dish waits for a moderator before it goes live…"), the three steps.
Right: the form — dish name, its own name (own script), where it belongs, **one source (not Wikipedia)**, what it is —
and "Send for review". No account needed to browse; one is needed to send.

## 404
A large Sabi, H1 "This page isn't on the map.", Sabi: "I flew too far. Let's go back to somewhere we know.", search,
links home / all dishes / the atlas.
