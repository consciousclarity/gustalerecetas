/**
 * THE SHELVES OF /ingredients — docs/design/PAGES.md "Ingredients".
 *
 * The catalogue has 434 categories, named the way food scientists sort.
 * A reader looks where things stand in a kitchen, so every category
 * belongs to one of twelve shelves. A new ingredient finds its shelf by
 * its category; nobody has to add it here.
 *
 * A shelf is shown once something stands on it.
 */

export interface Shelf {
  id: string;
  name: string;
  /** Whose drawing the shelf's tile shows, if it has one. */
  face: string;
}

export const SHELVES = [
  {
    id: "vegetables",
    name: "Vegetables, mushrooms and pickles",
    face: "tomato",
  },
  { id: "herbs", name: "Garlic, onions and herbs", face: "garlic" },
  { id: "fruit", name: "Fruit", face: "lemon" },
  { id: "spices", name: "Salt and spices", face: "table-salt" },
  { id: "beans", name: "Beans, nuts and seeds", face: "fabes-de-la-granja" },
  {
    id: "grains",
    name: "Rice, noodles, flour and bread",
    face: "white-bread",
  },
  { id: "meat", name: "Meat and poultry", face: "chorizo" },
  { id: "fish", name: "Fish and seafood", face: "squid" },
  { id: "dairy", name: "Eggs, milk and cheese", face: "whole-egg" },
  { id: "sauces", name: "Oils, sauces and broths", face: "olive-oil" },
  { id: "sweet", name: "Sugar, honey and sweets", face: "honey" },
  { id: "drinks", name: "Tea, coffee and cocoa", face: "green-tea" },
  { id: "more", name: "More ingredients", face: "" },
] as const satisfies readonly Shelf[];

export type ShelfId = (typeof SHELVES)[number]["id"];

/**
 * Where the category says something else than a cook would: the category
 * holds what a thing is made of, the shelf says where one looks for it.
 */
const BY_INGREDIENT: Record<string, ShelfId> = {
  "coconut-milk": "sauces",
  kansui: "grains",
  "land-snails": "meat",
  "potato-crisps": "grains",
  "sourdough-starter": "grains",
  yeast: "grains",
};

/** The first line that fits a category's slug decides. */
const BY_CATEGORY: [ShelfId, RegExp][] = [
  // Names that a later line would take for something else.
  [
    "more",
    /^(vitamin|gelatine|collagen|home-preparation|other-ingredients|micro-phyte)/,
  ],
  [
    "vegetables",
    /sprouts|wheatgrass|with-pods|sweet-corn|edible-flower|vegetable-(puree|products)|^dried-vegetables|sugar-preserved-vegetables|fruiting-vegetables|^vegetables|^starchy-roots|^additional-not-listed-root/,
  ],
  ["beans", /^legumes/],
  ["drinks", /coffee|cocoa|tea-|infusion|hot-drink/],
  ["herbs", /^(allium|garlic|onions|shallots|spring-onions|leeks|other-bulb)/],
  ["herbs", /^(aromatic|herb$|dried-herbs|cresses|mosses)/],
  ["fish", /fish|seafood|shrimp|crab|lobster|krill|crustacean|mollusc|squid/],
  [
    "fish",
    /^(abalones|amphibians|clams|mussels|octopus|oysters|scallops|sea-|shellfish)/,
  ],
  ["dairy", /cheese|milk|dairy|whey|butter|cream-(and|products)|egg(s|-|$)/],
  ["meat", /carcase|mammals|birds|poultry|meat|sausage|offal|liver|pork|game/],
  ["meat", /^(beef|chicken|ciccioli|edible-casings|luncheon|terrestrial)/],
  [
    "sweet",
    /sugar|sweet|honey|syrup|chocolate|dessert|ice-cream|cand(y|ies)|apiculture|royal-jelly|pollen/,
  ],
  [
    "sweet",
    /^(acesulfame|advantame|aspartame|cyclamate|dextrin|maltodextrin|neo|polydextrose|saccharine|steviol|sucralose|thaumatine|fudge)/,
  ],
  ["fruit", /fruit(?!-(spices|sauce))|^(berries|citrus|coconut|oil-fruits)/],
  [
    "sauces",
    /sauce|(^|-)(oils?|fat|fats)(-|$)|margarine|broth|stock|gravy|dressing|relish|condiment|paste$|tomato-products|savoury|aromatic-base/,
  ],
  ["sauces", /^(beverage|liquid|vinegar|fermented$|extracts|essences|flavour)/],
  ["spices", /spice|^(salt$|seasonings|chili)/],
  ["beans", /legume|pulses|lentil|soya|nuts?(-|$)|^(oilseeds|seed$)/],
  [
    "grains",
    /grain|cereal|bread|flour|dough|pasta|pastry|pies|noodle|rice|semolina|starch(?!y)|cakes|biscuits|crackers|rusk|groats|gluten|wrapper|raising/,
  ],
  [
    "vegetables",
    /vegetable|brassica|broccoli|cauliflower|leaf|leaves|lettuces|algae|fungi|root|tuber|potato|pickle|radish|turnip|swede|carrot|parsnip|parsley|celer|beetroot|salsif|fennel|asparagus|artichoke|cardoon|bamboo|palm|rhubarb|ginger|kohlrab|produce|solanacea/,
  ],
];

export function shelfOf(slug: string, category: string | null): ShelfId {
  const own = BY_INGREDIENT[slug];
  if (own) return own;
  const line = category
    ? BY_CATEGORY.find(([, pattern]) => pattern.test(category))
    : undefined;
  return line?.[0] ?? "more";
}

export interface ShelfItem {
  slug: string;
  name: string;
  category: string | null;
  /** What it is, in one sentence. Only a researched ingredient has one. */
  short: string | null;
  /** Its names in other languages, for the search field. */
  names: string[];
  drawn: boolean;
}

export interface FilledShelf {
  id: ShelfId;
  name: string;
  /** The ingredient whose drawing stands for the shelf, or null. */
  face: string | null;
  /** With a drawing: a card. */
  cards: ShelfItem[];
  /** Without one yet: its name. */
  names: ShelfItem[];
}

const byName = (a: ShelfItem, b: ShelfItem) =>
  a.name.localeCompare(b.name, "en");

/** Every ingredient on its shelf, and only the shelves that hold one. */
export function fillShelves(items: ShelfItem[]): FilledShelf[] {
  return SHELVES.flatMap(({ id, name, face }) => {
    const here = items
      .filter((item) => shelfOf(item.slug, item.category) === id)
      .sort(byName);
    if (here.length === 0) return [];
    const cards = here.filter((item) => item.drawn);
    const front = cards.find((item) => item.slug === face) ?? cards[0];
    return [
      {
        id,
        name,
        face: front?.slug ?? null,
        cards,
        names: here.filter((item) => !item.drawn),
      },
    ];
  });
}

/** A letter without its accents: "Béchamel" is found by "bechamel". */
export const fold = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/\p{Mn}/gu, "")
    .toLowerCase()
    .trim();

export function byLetter(
  items: ShelfItem[],
): { letter: string; items: ShelfItem[] }[] {
  const letters = new Map<string, ShelfItem[]>();
  for (const item of [...items].sort(byName)) {
    const letter = fold(item.name).charAt(0).toUpperCase();
    letters.set(letter, [...(letters.get(letter) ?? []), item]);
  }
  return [...letters].map(([letter, list]) => ({ letter, items: list }));
}

/** What the search field looks through, one name per line. */
export const searchWords = (item: ShelfItem): string =>
  [item.name, ...item.names].map(fold).join("\n");

/**
 * Two Latin letters match only the beginning of a word, or "ri" would
 * find half the kitchen. A Chinese or Arabic name has no such rule.
 */
export function matchesSearch(words: string, query: string): boolean {
  const wanted = fold(query);
  if (wanted === "") return true;
  // biome-ignore lint/suspicious/noControlCharactersInRegex: ASCII or not
  if (wanted.length > 2 || /[^\x00-\x7f]/.test(wanted)) {
    return words.includes(wanted);
  }
  return words.split(/[\s(-]+/).some((word) => word.startsWith(wanted));
}
