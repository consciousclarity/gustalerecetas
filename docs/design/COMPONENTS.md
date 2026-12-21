# Components — the building blocks

**Status:** approved 2026-12-17. Every value comes from `tokens.json` by its CSS variable. A component that is not in
this file does not exist yet: propose it (DESIGN.md §6) before building it. Planned files live in
`apps/web/src/components/dish/` and `apps/web/src/styles/dish-page.css` (class prefix `dp-`, BEM).

## Marks and chips

| Component | Look | States / rules |
|---|---|---|
| **EvidenceLabel** (exists: `EvidenceLabel.tsx`, `lib/evidenceLabel.ts`) | mono 11 px caps, radius 4px, padding 2px 7px | Documented: filled `--evidence-documented`, `--bg` text · Likely: 1px `--evidence-likely` outline · Disputed: `--evidence-disputed-bg` ground, `--evidence-disputed` text and border · Unverified: 1px **dashed** `--evidence-unverified`. Exactly these four; "documented"/"verified" never appear in other copy. |
| **EvidenceKindTag** | mono 11 px caps, 1px `--line-strong` outline, `--sub` text | Primary record · Scholarly interpretation · Reported account · Reference work. Always quieter than the label. |
| **IngredientChip** | Work Sans 15 px, `--card` ground, 1px `--line`, radius 999px, min-height 36 px (44 px < 900 px) | Links to `/ingredients/<slug>`. `+N` chip in `--sub`. |
| **ChapterNumber** | 28 px circle, `--influence` fill, `--accent-ink` mono "01" | Active on the journey map: 34 px with a soft halo. Inactive on the map: `--bg` fill, 1.5px `--influence` ring and text. Never by opacity. |
| **AnatomyMarker** | 28 px circle, `--ink` fill, 2px `--bg` ring, `--bg` mono "1"; hit target 44 px | Selected: an extra 3px `--accent` ring. `aria-label="‹n›: ‹component›"`. |
| **SourceRef** | mono `[n]` | Links to `#source-‹n›`. |
| **RelationshipMark** (exists: `RelationshipKey.tsx`) | Associated with: `--association` dot · Resembles: dashed `--sub` line · Influenced: `--influence` arrow | `aria-hidden` glyphs beside text, never inside a heading text. Same family has no mark. |

## Text patterns

| Pattern | Rule |
|---|---|
| **Kicker / meta row** | mono `--fs-meta`, caps, `--tracking-caps`, `--sub`. Parts joined with " · ". |
| **Native name** | `--script` stack, `lang` + `dir`, `--sub` under the H1, Instrument Serif-size elsewhere. |
| **Lede** | `--fs-lede`, `--sub`, ≤ 40em. |
| **Scope note** | `--fs-small`, `--sub`, directly under the claim it limits. |
| **Placeholder** | Fixtures only: "FIXTURE —" prefix. `validate-build.mjs` fails a live build that contains it. |

## Layout pieces

| Component | Spec |
|---|---|
| **Section** | `<section>` with `id` on the H2; props `kicker`, `title`, `lede`, `density: empty \| sparse \| rich`. Rich/sparse: kicker, H2 `--fs-display-2`, lede, content; top hairline; `padding-block: --space-8`. Empty: compact form (DISH-PAGE.md §5). |
| **EmptyState** | One sentence, optional gap line, optional "Add it →" link to `/contribute?dish=<slug>&section=<id>`. The only empty pattern on the site. |
| **DishRail** | `nav[aria-label="On this page"]` + `<ol>` of anchors; vertical sticky ≥ 1200 px, horizontal sticky bar below; scroll-spy sets `aria-current="location"`; empty sections in `--sub`. |
| **FactList** | `<dl>`, 9rem label column, `--sub` labels, hairline between rows, no outer border. Rows never dropped; empty = "No evidence". |
| **Card** | `--card` ground, 1px `--line`, radius `--radius-lg`, no shadow. Hover: border `--line-strong`, title underlined. |
| **ListItem (claims)** | Not boxed: 1px top rule (`--ink` for culture items, `--line-strong` for venues), then the content. |
| **DarkBand** | `--ink` ground, `--bg` text, `#cbbfa9`-equivalent muted text via a token (`--sub-on-ink`, planned), radius `--radius-lg`. Used once per page at most (dish: Find it near you; home: the thread band). |
| **MapFrame** | radius `--radius-lg`, 1px `--line`, "Skip the map" link first, OSM credit bottom-right, `role="region"` + `aria-label`, cooperative gestures, a text fallback. |

## Direction 2 pieces

| Component | Spec |
|---|---|
| **SabiNote** | `<div class="sabi">`: Sabi drawing (34–58 px, `alt` "Sabi the swallow" or empty if decorative) + one line in `--font-hand` (Kalam) 18–21 px, `--sabi`. Props: `text` (an interface string), `size: sm \| md \| hero`, `onInk`. One per screen region; never inside a claim, label, fact row or source. Rules: `SABI.md`. |
| **InkRule** | The hand-inked terracotta stroke under an H2: a 120×9 px SVG background at the bottom-left of the heading (90×8 px on phones). Decorative, `aria-hidden` by being a background. |
| **SpotIllustration** | Archival-ink drawing in a `--archival-well` frame, radius 8px, fixed aspect ratio, caption "Illustration" where shown with content. Lazy-loaded; never evidence; no text in the image. |
| **ScrollStory** (thread pages) | A sticky map (7fr) + steps (5fr). An IntersectionObserver sets the active step: its point grows, others become outlined circles, Sabi moves to it. "Skip the story, show the list" link first. Below 1200 px and under reduced motion: static steps with locators, no scroll-driven map. |
| **SmallMultiples** | A grid of mini maps (3:2, same scale and key), one per dish, each with `‹n› · ‹place›` and the name. |
| **SourcingRating** (recipes) | Per ingredient, for the reader's country: Easy (herb outline) · Moderate · Hard (`--line-strong` outline) · Unknown (dashed). Mono 11 px caps. |
| **RecipeStep** | Number in Instrument Serif; done steps struck through in `--sub` with "✓ done"; the current step on `--card` with a 1.5px herb border, a "Now" kicker, its key quantity in bold, and a timer button when the step waits. |

## Dish blocks

| Component | Spec |
|---|---|
| **DishCard** | One component, three sizes. `standard` (grids): 4:3 image (no cover → quiet `--card` tile with the native name in `--script`; never a stand-in image), name Instrument Serif 1.5rem, native name, meta `‹Place› · ‹Family›` (place only when Documented or Likely). `mini`: 56 px square + name (+ one-line reason where used). `row`: 72 px square, name, native name, meta. No counts, no "published", no ratings. |
| **CultureItem** | meta · label ≤ 40 words · scope note · footer (label, kind tag, source). Community-account variant: accent rule on the inline-start side, Instrument Serif italic, attribution line. |
| **SpectrumStrip** | Quiet hairline-bordered strip (`--card` ground, 1px `--line`, radius `--radius-lg`, no shadow) inside Overview for structured sensory (flavor tags, heat level, texture) and serving context (temperature, format, timing, seasonality, typical prep/cook range). Each block carries its inline `EvidenceLabel` and source citation; omitted when empty. |
| **DishDivergenceBanner** | Calm hairline notice inside Overview above the facts table for Tier 1–4 divergence hubs, child parent-hub backlinks, and Tier 4 lexical homonym false-friend warnings (`--evidence-disputed-bg` ground + `--evidence-disputed` border), linking directly to distinct homonym dishes with an inline `EvidenceLabel`. Omitted on non-divergent dishes. |
| **DishDivergenceCards** | Flat hairline grid (`--card` tiles, 1px `--line`, radius `--radius`) inside Variants displaying regional preparation deltas across the divergence axes (Method, Structure, Base & thickener, Fat/Acid/Sweet, Protein/Grain), inline `EvidenceLabel`, relative links to independent regional dishes, and recorded micro-regional coordinate pins. |
| **ServedWith** | Flat grid (`--card` tiles, 1px `--line`, radius `--radius`) inside Culture for accompaniments ("Served with"): mono-caps role kicker (`Side`, `Condiment`, `Carrier`, `Beverage`, `Garnish`), linked dish/ingredient name when published, native name, optional region note, and inline `EvidenceLabel` + source. |
| **AnatomyFigure** | 4:3 plate on `--archival-well`, markers absolutely positioned at percentages, caption "‹what it shows› · Illustration", synced `<ol>` legend. Plates follow the archival monograph house style (`apps/api/src/lib/illustration-prompt.ts`): no text or numbers in the image. |
| **TierTwoStack** | For dishes without a plate: four layers, empty layers not rendered. |
| **VenueEntry** | Name in its script (Instrument Serif `--fs-display-3`), place · years, role in words (mono caps), status line, source. |
| **Chapter** | ChapterNumber on a vertical hairline · date · title · meta · label · what-changed chips · footer · `<details>` scope · continues link. |
| **NameTrail** | Name forms joined by 60 px hairlines, never arrows; each links to its chapter or source. |
| **VariantCard** | `standard`-style card with kicker `‹place› · ‹identity›`, name, native name, what differs, label. |
| **ThreadRow** | Grid: name (Instrument Serif 22 px link) · role + explanation · label. |
| **EditLine** | mono 12 px `--sub`: "Edited by Alejandro · ‹n› edits · last updated ‹date›" + "Suggest a correction or a source →". |

## Never

Modals, pop-ups, newsletter prompts, star ratings, badges, streaks, autoplay, "trending", share counts, view counts,
shadows on cards, gradient washes, emoji as icons, a second filled button colour, bold Instrument Serif, a per-dish
style, or a colour outside `tokens.json`.
