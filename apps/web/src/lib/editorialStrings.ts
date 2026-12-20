/**
 * INTERFACE STRINGS FOR THE EDITORIAL PAGES (WP-V4 Step 7).
 *
 * Covers `/about`, `/about/evidence`, `/contribute`, and `/404`.
 * Every Sabi line lives here as an interface string (docs/design/SABI.md §3).
 */

export const ABOUT_KICKER = "About Gustale";
export const ABOUT_TITLE = "An atlas that shows its working.";
export const ABOUT_LEDE =
  "An open culinary atlas of the world's dishes — where every claim carries an evidence label, every connection names its kind, and what is not known is said plainly.";
export const ABOUT_SABI =
  "I'm Sabi. I'll show you the way round, and tell you when something isn't known yet.";

export const SABI_WILL_SAY: readonly string[] = [
  "Point you to a starting place, a family, or a thread.",
  "Say plainly when a dish has no verified origin, history, or recipe yet.",
  "Remind you that a recipe has not been cooked and checked by a person yet.",
  "Tell you when a contribution waits for moderator review.",
];

export const SABI_WONT_SAY: readonly string[] = [
  "State a historical fact, an origin, or a date as authority.",
  "Pick a winner when two sources or communities disagree.",
  "Appear inside a claim, an evidence label, a fact row, or a source citation.",
  "Cheerlead, flatter a dish, or use exclamation marks.",
];

export const CONTRIBUTE_KICKER = "Add a dish";
export const CONTRIBUTE_TITLE = "Help document the world's dishes";
export const CONTRIBUTE_LEDE =
  "Every entry starts with someone who knows the dish and one reliable source. No account is needed to browse; a free account is needed to send a draft for review.";
export const CONTRIBUTE_SABI =
  "Your dish waits for a moderator before it goes live. Name one real source, and we'll check it with you.";

export const CONTRIBUTE_STEPS = [
  {
    num: "01",
    title: "Name the dish and its own script",
    body: "Give the common name plus the name in its own language and script, and say where it belongs.",
  },
  {
    num: "02",
    title: "Attach one real source (not Wikipedia)",
    body: "A cookbook, regional survey, monograph, or institutional record. Wikipedia is not accepted as a primary source.",
  },
  {
    num: "03",
    title: "Send for moderator review",
    body: "A moderator checks the source and evidence labels before the dish goes live on the atlas.",
  },
] as const;

export const NOT_FOUND_TITLE = "This page isn't on the map.";
export const NOT_FOUND_SABI =
  "I flew too far. Let's go back to somewhere we know.";
export const NOT_FOUND_LEDE =
  "The link may be outdated, or the dish may have moved. Search the catalogue or head back to the atlas.";
