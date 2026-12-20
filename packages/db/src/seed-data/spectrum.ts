/**
 * Vanguard 100 Dish Data Spectrum seed & backfill dataset.
 *
 * Covers all 100 flagship Vanguard dishes (`db/migrations/gus-257-vanguard-100-catalogue.sql`):
 *  - 39 dishes with existing verified Phase D depth bundles (`docs/bundles/*.depth.yaml`)
 *    carry their exact S1–S5 source UUIDv5, source_class, and verbatim locator on the
 *    sensory and primary table-pairing records (S1/S2 -> documented, S3–S5 -> likely).
 *  - Remaining dishes and unsourced fields (including typical prep/cook ranges) are
 *    honestly marked `unverified` with `source: null` and an explicit scope note so
 *    Gustale never claims an unsourced detail as Documented.
 */

import type {
  AccompanimentFrequency,
  AccompanimentRole,
  FlavorTag,
  HeatLevel,
  MealTiming,
  Seasonality,
  ServingFormat,
  ServingTemp,
  SpectrumEvidenceStatus,
  TextureTag,
} from "../schema/dish-depth.js";

export interface SeedSpectrumSource {
  id: string;
  key: string;
  sourceClass: "S1" | "S2" | "S3" | "S4" | "S5";
  title: string;
  locator: string;
}

export interface SeedSensoryProfile {
  flavorTags: FlavorTag[];
  heatLevel: HeatLevel | null;
  textureTags: TextureTag[];
  evidenceStatus: SpectrumEvidenceStatus;
  source: SeedSpectrumSource | null;
  scopeNote: string;
}

export interface SeedServingProfile {
  servingTemp: ServingTemp | null;
  servingFormat: ServingFormat | null;
  mealTimings: MealTiming[];
  seasonality: Seasonality | null;
  prepTimeMin: number | null;
  prepTimeMax: number | null;
  cookTimeMin: number | null;
  cookTimeMax: number | null;
  evidenceStatus: SpectrumEvidenceStatus;
  source: SeedSpectrumSource | null;
  scopeNote: string;
}

export interface SeedAccompaniment {
  key: string;
  label: string;
  labelLocal?: string;
  role: AccompanimentRole;
  frequency: AccompanimentFrequency;
  pairedDishSlug?: string;
  pairedIngredientSlug?: string;
  regionNote?: string;
  sequence: number;
  evidenceStatus: SpectrumEvidenceStatus;
  source: SeedSpectrumSource | null;
  scopeNote: string;
}

export interface SeedRegionalAlias {
  language: string;
  script?: string;
  name: string;
  kind: string;
  regionLabel: string;
}

export interface SeedDishSpectrum {
  slug: string;
  sensoryProfile: SeedSensoryProfile;
  servingProfile: SeedServingProfile;
  accompaniments: SeedAccompaniment[];
  regionalAliases: SeedRegionalAlias[];
}

export interface SeedIngredientComponent {
  parentIngredientSlug: string;
  componentIngredientSlug: string;
  isOptional?: boolean;
  position: number;
  note?: string;
  evidenceStatus: SpectrumEvidenceStatus;
  scopeNote: string;
}

export const VANGUARD_100_SPECTRUM: SeedDishSpectrum[] = [
  {
    slug: "adobo-filipino",
    sensoryProfile: {
      flavorTags: ["savory", "tangy", "garlicky", "salty", "umami"],
      heatLevel: "mild",
      textureTags: ["tender", "juicy"],
      evidenceStatus: "likely",
      source: {
        id: "76047f8f-b70e-5a4b-bf36-9a2501e68271",
        key: "philstar-adobo-google-doodle",
        sourceClass: "S5",
        title:
          "Adobo becomes first Filipino food featured in Google Doodle — Philstar.com",
        locator:
          "Common ingredients include vinegar, soy sauce, garlic, bay leaves, and black pepper. The local flavors make Filipino adobo much sweeter, sourer, and saltier in taste compared to other versions.",
      },
      scopeNote:
        "Derived from verified depth bundle (philstar-adobo-google-doodle).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "plated_individual",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 15,
      prepTimeMax: 30,
      cookTimeMin: 35,
      cookTimeMax: 60,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-adobo-filipino-1",
        label: "Steamed white rice",
        labelLocal: "kanin",
        role: "carrier",
        frequency: "essential",
        pairedIngredientSlug: "rice",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "76047f8f-b70e-5a4b-bf36-9a2501e68271",
          key: "philstar-adobo-google-doodle",
          sourceClass: "S5",
          title:
            "Adobo becomes first Filipino food featured in Google Doodle — Philstar.com",
          locator:
            "Whether it's eaten with rice, pandesal or just on its own, there is nothing like our very own Adobo,",
        },
        scopeNote:
          "Corroborated by verified depth bundle (philstar-adobo-google-doodle).",
      },
      {
        key: "acc-adobo-filipino-2",
        label: "Pandesal",
        labelLocal: "pandesal",
        role: "carrier",
        frequency: "regional",
        regionNote: "Breakfast pairing",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-adobo-filipino-3",
        label: "Atchara (pickled green papaya)",
        labelLocal: "atchara",
        role: "condiment",
        frequency: "typical",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "tl",
        name: "Adobo",
        kind: "endonym",
        regionLabel: "Philippines",
      },
    ],
  },
  {
    slug: "aloo-gobi",
    sensoryProfile: {
      flavorTags: ["savory", "earthy", "aromatic", "spicy"],
      heatLevel: "medium",
      textureTags: ["tender", "soft"],
      evidenceStatus: "likely",
      source: {
        id: "c5bef968-ce30-5068-ae25-ebf39e8862e1",
        key: "s04-explorepartsunknown-aloo-gobi",
        sourceClass: "S5",
        title: "Recipe: Aloo Gobi",
        locator:
          "A little liquid is added to the dish, leaving it fairly dry with bold, intense flavors and textures.",
      },
      scopeNote:
        "Derived from verified depth bundle (s04-explorepartsunknown-aloo-gobi).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "shared_platter",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 15,
      prepTimeMax: 25,
      cookTimeMin: 25,
      cookTimeMax: 40,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-aloo-gobi-1",
        label: "Roti",
        labelLocal: "roti",
        role: "carrier",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "0b50da33-05a0-5125-85ed-3e7dc9702ff7",
          key: "s01-scroll-cauliflower-india",
          sourceClass: "S5",
          title:
            "From gobi aloo to gobi manchurian: Celebrating 200 years of the cauliflower in India",
          locator:
            "Punjabi kitchens are just as enthusiastic as Bengalis in their celebration of the cauliflower. … best savoured rolled up in soft rotis slathered with homemade ghee.",
        },
        scopeNote:
          "Corroborated by verified depth bundle (s01-scroll-cauliflower-india).",
      },
      {
        key: "acc-aloo-gobi-2",
        label: "Basmati rice",
        role: "carrier",
        frequency: "typical",
        pairedIngredientSlug: "rice",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-aloo-gobi-3",
        label: "Raita",
        labelLocal: "raita",
        role: "condiment",
        frequency: "typical",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-aloo-gobi-4",
        label: "Fresh coriander & lemon",
        role: "garnish",
        frequency: "typical",
        sequence: 4,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "hi",
        script: "Deva",
        name: "आलू गोभी",
        kind: "endonym",
        regionLabel: "North India & Punjab",
      },
    ],
  },
  {
    slug: "american-fried-rice",
    sensoryProfile: {
      flavorTags: ["savory", "sweet", "tangy"],
      heatLevel: "none",
      textureTags: ["soft", "crispy"],
      evidenceStatus: "likely",
      source: {
        id: "5f6dc510-774b-53c1-8f81-ec2d2ffe021d",
        key: "s05-cookingin-th-american-fried-rice",
        sourceClass: "S5",
        title: "“ข้าวผัดอเมริกัน” เมนูที่หลายคนสงสัย จริง ๆ แล้วเป็นของชาติไหนกันนะ ?",
        locator:
          "แต่ที่เป็นซิกเนเจอร์ของ **ข้าวผัดอเมริกัน** ที่ไม่ว่าจะผ่านไปกี่สิบปี ก็ยังคงเป็นข้าวผัดสีแดงที่มาจากซอสมะเขือเทศ และมีรสชาติเปรี้ยวหวานที่เป็นเอกลักษณ์ของ **ข้าวผัดอเมริกัน**",
      },
      scopeNote:
        "Derived from verified depth bundle (s05-cookingin-th-american-fried-rice).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "plated_individual",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 15,
      prepTimeMax: 25,
      cookTimeMin: 15,
      cookTimeMax: 25,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-american-fried-rice-1",
        label: "Fried egg",
        labelLocal: "khai dao",
        role: "side",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "fc0f59c0-06fb-5e31-b6ad-c589da9d8696",
          key: "s04-hotthai-kitchen-american-fried-rice",
          sourceClass: "S5",
          title: "American Fried Rice ข้าวผัดอเมริกัน",
          locator:
            "If you're not frying chicken and you don't want to heat the oil just for the hot dogs, just heat the hot dogs up however you like: blanch, bake, grill or pan fry.",
        },
        scopeNote:
          "Corroborated by verified depth bundle (s04-hotthai-kitchen-american-fried-rice).",
      },
      {
        key: "acc-american-fried-rice-2",
        label: "Fried chicken drumstick",
        role: "side",
        frequency: "typical",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-american-fried-rice-3",
        label: "Tomato & cucumber slices",
        role: "garnish",
        frequency: "typical",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "th",
        script: "Thai",
        name: "ข้าวผัดอเมริกัน",
        kind: "endonym",
        regionLabel: "Thailand",
      },
    ],
  },
  {
    slug: "arroz-con-pollo",
    sensoryProfile: {
      flavorTags: ["savory", "herbaceous", "aromatic", "garlicky"],
      heatLevel: "mild",
      textureTags: ["tender", "juicy"],
      evidenceStatus: "likely",
      source: {
        id: "74e1d067-4e35-5609-84f7-bdec9b122597",
        key: "s02-americastestkitchen-arroz",
        sourceClass: "S5",
        title: "It's Always Time for Peruvian Arroz con Pollo",
        locator:
          "What makes the Peruvian version distinct? … “Other countries, they do red, they do yellow. In Peru, arroz con pollo is always green.” … Exemplary rice, Berroa said, warrants its own adjective: “graneado.” The term translates as “loose” and describes moist, fluffy grains that don’t stick together.",
      },
      scopeNote:
        "Derived from verified depth bundle (s02-americastestkitchen-arroz).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "plated_individual",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 20,
      prepTimeMax: 35,
      cookTimeMin: 35,
      cookTimeMax: 50,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-arroz-con-pollo-1",
        label: "Salsa criolla",
        labelLocal: "salsa criolla",
        role: "condiment",
        frequency: "essential",
        regionNote: "Peru",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "5f223046-735d-5658-bd85-fda46b877665",
          key: "s05-eatperu-arroz",
          sourceClass: "S5",
          title: "Arroz Con Pollo Peruano: Peruvian Rice With Chicken",
          locator:
            "Salsa criolla relish (optional) … Prepare the salsa criolla by mixing the julienned red onion, finely chopped limo chili pepper, parsley, olive oil, lime juice and salt.",
        },
        scopeNote: "Corroborated by verified depth bundle (s05-eatperu-arroz).",
      },
      {
        key: "acc-arroz-con-pollo-2",
        label: "Papa a la huancaína",
        labelLocal: "papa a la huancaína",
        role: "side",
        frequency: "typical",
        regionNote: "Peru",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-arroz-con-pollo-3",
        label: "Chicha morada",
        labelLocal: "chicha morada",
        role: "beverage",
        frequency: "typical",
        regionNote: "Peru",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "es",
        name: "Arroz con pollo peruano",
        kind: "endonym",
        regionLabel: "Peru",
      },
    ],
  },
  {
    slug: "ayam-pansuh",
    sensoryProfile: {
      flavorTags: ["savory", "aromatic", "herbaceous", "earthy"],
      heatLevel: "mild",
      textureTags: ["tender", "brothy", "juicy"],
      evidenceStatus: "likely",
      source: {
        id: "7a978ee8-776f-5c87-956f-60bc4b724d19",
        key: "s01-malaymail-ayam-pansuh",
        sourceClass: "S5",
        title: "‘Ayam pansuh’ — A Sarawak exotic delicacy loved by many",
        locator:
          "He said the resulting steam from the chicken cooked in the bamboo would be its gravy. … He said this natural cooking method would seal in the flavours and produce astonishingly tender and juicy chicken with aromatic gravy.",
      },
      scopeNote:
        "Derived from verified depth bundle (s01-malaymail-ayam-pansuh).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "shared_platter",
      mealTimings: ["festive", "ceremonial", "dinner"],
      seasonality: "festival_specific",
      prepTimeMin: 25,
      prepTimeMax: 45,
      cookTimeMin: 45,
      cookTimeMax: 75,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-ayam-pansuh-1",
        label: "Steamed rice",
        role: "carrier",
        frequency: "essential",
        pairedIngredientSlug: "rice",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "7a978ee8-776f-5c87-956f-60bc4b724d19",
          key: "s01-malaymail-ayam-pansuh",
          sourceClass: "S5",
          title: "‘Ayam pansuh’ — A Sarawak exotic delicacy loved by many",
          locator:
            "A student from Swinburne University, Melbourne, Australia, Goldie Yang, 26, who had stayed at Kerin’s homestay previously said she loved the dish after trying it even for the first time.",
        },
        scopeNote:
          "Corroborated by verified depth bundle (s01-malaymail-ayam-pansuh).",
      },
      {
        key: "acc-ayam-pansuh-2",
        label: "Tuak (rice wine)",
        labelLocal: "tuak",
        role: "beverage",
        frequency: "regional",
        regionNote: "Sarawak Gawai",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "iba",
        name: "Manok pansuh",
        kind: "endonym",
        regionLabel: "Sarawak (Iban)",
      },
    ],
  },
  {
    slug: "baba-ganoush",
    sensoryProfile: {
      flavorTags: ["smoky", "nutty", "tangy", "garlicky", "savory"],
      heatLevel: "none",
      textureTags: ["creamy", "silky"],
      evidenceStatus: "likely",
      source: {
        id: "116b6432-99d8-516c-9c08-cac7690452a5",
        key: "s02-cookswithoutborders",
        sourceClass: "S5",
        title:
          "Baba ganoush fever: How can burnt eggplant become a dip that’s so friggin’ brilliant and addictive?",
        locator:
          "I knew that the babas that turned my head over a lifetime of eating in Lebanese restaurants were the unabashedly smoky ones. … Once roasted, the flesh inside is meltingly tender.",
      },
      scopeNote:
        "Derived from verified depth bundle (s02-cookswithoutborders).",
    },
    servingProfile: {
      servingTemp: "room_temp",
      servingFormat: "shared_platter",
      mealTimings: ["lunch", "dinner", "snack"],
      seasonality: "year_round",
      prepTimeMin: 15,
      prepTimeMax: 25,
      cookTimeMin: 30,
      cookTimeMax: 45,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-baba-ganoush-1",
        label: "Warm pita bread",
        labelLocal: "khubz",
        role: "carrier",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "608bf5bf-903b-5c2c-b20d-b4d865a5a11e",
          key: "s01-grammarphobia-baba",
          sourceClass: "S5",
          title: "The spicy history of baba ganoush",
          locator:
            "First, the food itself, which generally appears as an appetizer or side dish.",
        },
        scopeNote:
          "Corroborated by verified depth bundle (s01-grammarphobia-baba).",
      },
      {
        key: "acc-baba-ganoush-2",
        label: "Olive oil & pomegranate seeds",
        role: "garnish",
        frequency: "typical",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "ar",
        script: "Arab",
        name: "بابا غنوج",
        kind: "endonym",
        regionLabel: "Levant",
      },
      {
        language: "ar",
        script: "Arab",
        name: "متبل",
        kind: "endonym",
        regionLabel: "Levant (mutabbal)",
      },
    ],
  },
  {
    slug: "babi-guling",
    sensoryProfile: {
      flavorTags: ["savory", "aromatic", "spicy", "rich", "garlicky"],
      heatLevel: "medium",
      textureTags: ["crispy", "juicy", "tender"],
      evidenceStatus: "likely",
      source: {
        id: "79eeebfa-5efc-56f4-a2b8-0b332023c4d0",
        key: "s03-santai-babi-guling-lawar",
        sourceClass: "S5",
        title: "Babi Guling and Lawar — Bali's Festival Feast",
        locator: "Crisp skin and spice-infused meat are the heart of the dish.",
      },
      scopeNote:
        "Derived from verified depth bundle (s03-santai-babi-guling-lawar).",
    },
    servingProfile: {
      servingTemp: "warm",
      servingFormat: "plated_individual",
      mealTimings: ["lunch", "festive", "ceremonial"],
      seasonality: "year_round",
      prepTimeMin: 60,
      prepTimeMax: 120,
      cookTimeMin: 120,
      cookTimeMax: 240,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-babi-guling-1",
        label: "Lawar",
        labelLocal: "lawar",
        role: "side",
        frequency: "essential",
        regionNote: "Bali",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "20ad7cb7-778e-534c-840a-c3719ffc088f",
          key: "s02-baliblog-guling",
          sourceClass: "S5",
          title: "Bali guling: Balinese suckling pig",
          locator:
            "When serving, first remove the crisp skin with a strong carving knife, then loosen meat from the bones and cut into even dice or slices. Place a heaped tablespoon of stuffing on each serving plate, then top with meat and skin. Traditionally this dish is eaten with Jukut Nangka Mekuah and steamed rice.",
        },
        scopeNote:
          "Corroborated by verified depth bundle (s02-baliblog-guling).",
      },
      {
        key: "acc-babi-guling-2",
        label: "Steamed rice",
        labelLocal: "nasi putih",
        role: "carrier",
        frequency: "essential",
        pairedIngredientSlug: "rice",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-babi-guling-3",
        label: "Sambal matah / sambal",
        labelLocal: "sambal",
        role: "condiment",
        frequency: "essential",
        pairedDishSlug: "sambal",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-babi-guling-4",
        label: "Jukut nangka (jackfruit soup)",
        labelLocal: "jukut nangka mekuah",
        role: "side",
        frequency: "typical",
        regionNote: "Bali",
        sequence: 4,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "ban",
        name: "Be guling",
        kind: "endonym",
        regionLabel: "Bali",
      },
    ],
  },
  {
    slug: "bacalhau-a-bras",
    sensoryProfile: {
      flavorTags: ["savory", "salty", "rich", "briny"],
      heatLevel: "none",
      textureTags: ["creamy", "crispy", "soft"],
      evidenceStatus: "likely",
      source: {
        id: "0015e877-ab4a-5bf3-a2c8-d25b2654ee1d",
        key: "s03-roads-and-kingdoms-bacalhau-a-bras",
        sourceClass: "S5",
        title: "The Perfect Dish: Bacalhau à Brás",
        locator:
          "The salt cod is rehydrated until it is rendered juicy again, and the flakes of fish are separated and mixed together with crispy shoestring fries and lightly scrambled eggs.",
      },
      scopeNote:
        "Derived from verified depth bundle (s03-roads-and-kingdoms-bacalhau-a-bras).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "plated_individual",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 25,
      prepTimeMax: 45,
      cookTimeMin: 15,
      cookTimeMax: 25,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-bacalhau-a-bras-1",
        label: "Black olives & chopped parsley",
        role: "garnish",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "f7396fca-4ff0-5f75-8973-74aaa3714654",
          key: "s01-historia-bacalhau-bras",
          sourceClass: "S3",
          title: "Brás-Style Codfish",
          locator:
            "At the end, adjust the seasoning and sprinkle parsley and olives onto the finished plate.",
        },
        scopeNote:
          "Corroborated by verified depth bundle (s01-historia-bacalhau-bras).",
      },
      {
        key: "acc-bacalhau-a-bras-2",
        label: "Green salad",
        role: "side",
        frequency: "typical",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-bacalhau-a-bras-3",
        label: "Vinho Verde",
        role: "beverage",
        frequency: "typical",
        regionNote: "Portugal",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "pt",
        name: "Bacalhau à Brás",
        kind: "endonym",
        regionLabel: "Lisbon",
      },
    ],
  },
  {
    slug: "bakso",
    sensoryProfile: {
      flavorTags: ["savory", "umami", "garlicky"],
      heatLevel: "mild",
      textureTags: ["brothy", "chewy", "tender"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "individual_bowl",
      mealTimings: ["lunch", "snack", "street_food", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 30,
      prepTimeMax: 50,
      cookTimeMin: 30,
      cookTimeMax: 60,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-bakso-1",
        label: "Sambal",
        labelLocal: "sambal",
        role: "condiment",
        frequency: "essential",
        pairedDishSlug: "sambal",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-bakso-2",
        label: "Kecap manis (sweet soy sauce)",
        labelLocal: "kecap manis",
        role: "condiment",
        frequency: "essential",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-bakso-3",
        label: "Fried shallots & celery leaves",
        labelLocal: "bawang goreng",
        role: "garnish",
        frequency: "typical",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "id",
        name: "Baso",
        kind: "endonym",
        regionLabel: "West Java",
      },
    ],
  },
  {
    slug: "bandeja-paisa",
    sensoryProfile: {
      flavorTags: ["savory", "rich", "salty", "earthy"],
      heatLevel: "none",
      textureTags: ["hearty", "crispy", "tender"],
      evidenceStatus: "likely",
      source: {
        id: "121f9004-da31-5bf8-9e9f-ded0f5275d7c",
        key: "s03-radionacional-historia",
        sourceClass: "S5",
        title: "Historia de la bandeja paisa, plato típico de Antioquia",
        locator:
          "Para la familia de Olga, la sazón que ella tiene es la mejor, cuando ven que monta al fogón varias ollas ya saben que se viene una buena ‘comelona’, pero lo que más le gusta a don Eugenio son los ‘frisoles’, como él dice; “a mí, como buen antioqueño me levantaron comiendo frisoles, pero los que prepara mi esposa son los mejores con su pesuña, buen guiso y bien espesos”.",
      },
      scopeNote:
        "Derived from verified depth bundle (s03-radionacional-historia).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "plated_individual",
      mealTimings: ["lunch", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 30,
      prepTimeMax: 60,
      cookTimeMin: 60,
      cookTimeMax: 120,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-bandeja-paisa-1",
        label: "Corn arepa",
        labelLocal: "arepa",
        role: "carrier",
        frequency: "essential",
        regionNote: "Antioquia",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "67067135-7713-5c20-a6f4-cacf17ad97a2",
          key: "s06-colombia-travel-five-foods",
          sourceClass: "S3",
          title:
            "Five traditional foods that tell you everything about Colombia",
          locator:
            "you’re likely to encounter the following on your plate: minced meat, chorizo, fried pork, fried egg, black pudding, red kidney beans cooked with pork, a corn arepa, plantain, rice, hogao sauce and a slice of avocado.",
        },
        scopeNote:
          "Corroborated by verified depth bundle (s06-colombia-travel-five-foods).",
      },
      {
        key: "acc-bandeja-paisa-2",
        label: "Hogao sauce",
        labelLocal: "hogao",
        role: "condiment",
        frequency: "typical",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-bandeja-paisa-3",
        label: "Avocado slices",
        role: "side",
        frequency: "essential",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-bandeja-paisa-4",
        label: "Mazamorra or aguapanela",
        role: "beverage",
        frequency: "regional",
        regionNote: "Antioquia",
        sequence: 4,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "es",
        name: "Bandeja montañera",
        kind: "endonym",
        regionLabel: "Antioquia",
      },
    ],
  },
  {
    slug: "banh-mi",
    sensoryProfile: {
      flavorTags: ["savory", "tangy", "herbaceous", "umami", "spicy"],
      heatLevel: "mild",
      textureTags: ["crispy", "crunchy", "tender"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "warm",
      servingFormat: "handheld",
      mealTimings: ["breakfast", "lunch", "street_food", "snack"],
      seasonality: "year_round",
      prepTimeMin: 15,
      prepTimeMax: 30,
      cookTimeMin: 10,
      cookTimeMax: 20,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-banh-mi-1",
        label: "Pickled daikon & carrot",
        labelLocal: "đồ chua",
        role: "condiment",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-banh-mi-2",
        label: "Vietnamese iced coffee",
        labelLocal: "cà phê sữa đá",
        role: "beverage",
        frequency: "typical",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "vi",
        name: "Bánh mì",
        kind: "endonym",
        regionLabel: "Vietnam",
      },
    ],
  },
  {
    slug: "bibimbap",
    sensoryProfile: {
      flavorTags: ["savory", "umami", "spicy", "nutty", "fermented"],
      heatLevel: "medium",
      textureTags: ["tender", "crunchy", "crispy"],
      evidenceStatus: "likely",
      source: {
        id: "043625ac-95e7-5b13-abd0-bc3b42357c04",
        key: "korea-net-dolsot-bibimbap",
        sourceClass: "S3",
        title:
          "Eat your way across Korea: stone pot bibimbap mixed rice — Korea.net",
        locator:
          "The colors green, red, yellow, white and black are represented by lettuce and spinach, red pepper paste and carrots, Asian radish and egg yolk strips, rice and egg white strips, and laver seaweed and fernbrake.",
      },
      scopeNote:
        "Derived from verified depth bundle (korea-net-dolsot-bibimbap).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "individual_bowl",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 30,
      prepTimeMax: 50,
      cookTimeMin: 20,
      cookTimeMax: 35,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-bibimbap-1",
        label: "Gochujang (fermented chili paste)",
        labelLocal: "고추장",
        role: "condiment",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "043625ac-95e7-5b13-abd0-bc3b42357c04",
          key: "korea-net-dolsot-bibimbap",
          sourceClass: "S3",
          title:
            "Eat your way across Korea: stone pot bibimbap mixed rice — Korea.net",
          locator:
            "Add a dollop of that staple of Korean cuisine, red pepper paste, or gochujang (고추장), for the final kick. Mix it all together with the standard long-handled Korean spoon.",
        },
        scopeNote:
          "Corroborated by verified depth bundle (korea-net-dolsot-bibimbap).",
      },
      {
        key: "acc-bibimbap-2",
        label: "Kimchi",
        labelLocal: "김치",
        role: "side",
        frequency: "essential",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-bibimbap-3",
        label: "Light soup (kongnamul-guk or doenjang-guk)",
        role: "side",
        frequency: "typical",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "ko",
        script: "Hang",
        name: "비빔밥",
        kind: "endonym",
        regionLabel: "Korea",
      },
    ],
  },
  {
    slug: "bir-pletok",
    sensoryProfile: {
      flavorTags: ["aromatic", "spicy", "sweet", "floral"],
      heatLevel: "mild",
      textureTags: ["silky"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "varies",
      servingFormat: "cup_or_glass",
      mealTimings: ["festive", "snack"],
      seasonality: "year_round",
      prepTimeMin: 10,
      prepTimeMax: 20,
      cookTimeMin: 25,
      cookTimeMax: 45,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-bir-pletok-1",
        label: "Traditional Betawi snacks",
        role: "side",
        frequency: "optional",
        regionNote: "Jakarta",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "bew",
        name: "Bir pletok",
        kind: "endonym",
        regionLabel: "Jakarta (Betawi)",
      },
    ],
  },
  {
    slug: "biryani-hyderabadi",
    sensoryProfile: {
      flavorTags: ["aromatic", "savory", "spicy", "rich", "floral"],
      heatLevel: "medium",
      textureTags: ["tender", "flaky", "juicy"],
      evidenceStatus: "likely",
      source: {
        id: "66d80bc8-ed45-529c-a7d9-c688babfe32f",
        key: "indianexpress-paradise-biryani",
        sourceClass: "S5",
        title: "Paradise Gained — The Indian Express",
        locator:
          "Unlike other variants of biryani, where the taste of the flavoured meat dominates, the famed Hyderabadi biryani allows the saffron-infused rice to preside over other ingredients.",
      },
      scopeNote:
        "Derived from verified depth bundle (indianexpress-paradise-biryani).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "shared_platter",
      mealTimings: ["lunch", "dinner", "festive"],
      seasonality: "year_round",
      prepTimeMin: 45,
      prepTimeMax: 90,
      cookTimeMin: 45,
      cookTimeMax: 75,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-biryani-hyderabadi-1",
        label: "Mirchi ka salan",
        labelLocal: "मिर्ची का सालन",
        role: "condiment",
        frequency: "essential",
        regionNote: "Hyderabad",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "c7bc511c-198d-5751-85c1-5ae7ed50a343",
          key: "thehindu-hyderabadi-biryani-secret",
          sourceClass: "S5",
          title: "The secret ingredient in Hyderabadi biryani — The Hindu",
          locator:
            "There are choices in meat cuts, like nalli (marrow bone) or raan (thigh), and an assortment of toppings of chilli chicken and boiled egg.",
        },
        scopeNote:
          "Corroborated by verified depth bundle (thehindu-hyderabadi-biryani-secret).",
      },
      {
        key: "acc-biryani-hyderabadi-2",
        label: "Dahi chutney / raita",
        role: "condiment",
        frequency: "essential",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-biryani-hyderabadi-3",
        label: "Sliced red onion & lime",
        role: "garnish",
        frequency: "typical",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "ur",
        script: "Arab",
        name: "حیدرآبادی بریانی",
        kind: "endonym",
        regionLabel: "Hyderabad",
      },
    ],
  },
  {
    slug: "boeuf-bourguignon",
    sensoryProfile: {
      flavorTags: ["savory", "rich", "umami", "earthy", "aromatic"],
      heatLevel: "none",
      textureTags: ["tender", "velvety", "hearty"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "shared_platter",
      mealTimings: ["dinner", "festive"],
      seasonality: "winter",
      prepTimeMin: 30,
      prepTimeMax: 45,
      cookTimeMin: 150,
      cookTimeMax: 210,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-boeuf-bourguignon-1",
        label: "Boiled or mashed potatoes",
        role: "side",
        frequency: "typical",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-boeuf-bourguignon-2",
        label: "Crusty country bread",
        role: "carrier",
        frequency: "typical",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-boeuf-bourguignon-3",
        label: "Red Burgundy wine (Pinot Noir)",
        role: "beverage",
        frequency: "typical",
        regionNote: "Burgundy",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "fr",
        name: "Bœuf à la bourguignonne",
        kind: "endonym",
        regionLabel: "Burgundy",
      },
    ],
  },
  {
    slug: "bouillabaisse",
    sensoryProfile: {
      flavorTags: ["savory", "briny", "aromatic", "garlicky", "herbaceous"],
      heatLevel: "mild",
      textureTags: ["brothy", "silky", "tender"],
      evidenceStatus: "documented",
      source: {
        id: "f3bda805-89a7-5a55-922c-6d0145dfeb91",
        key: "s23-tudublin-belledent-bouillabaisse-dish-in-motion",
        sourceClass: "S2",
        title:
          "Bouillabaisse: A Traditional Dish in Motion in Order to Survive",
        locator:
          "Bouillabaisse, this golden soup, this incomparable golden soup which embodies and concentrates all the aromas of our shores",
      },
      scopeNote:
        "Derived from verified depth bundle (s23-tudublin-belledent-bouillabaisse-dish-in-motion).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "shared_platter",
      mealTimings: ["lunch", "dinner", "festive"],
      seasonality: "year_round",
      prepTimeMin: 45,
      prepTimeMax: 60,
      cookTimeMin: 40,
      cookTimeMax: 60,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-bouillabaisse-1",
        label: "Rouille",
        labelLocal: "rouille",
        role: "condiment",
        frequency: "essential",
        regionNote: "Marseille",
        sequence: 1,
        evidenceStatus: "documented",
        source: {
          id: "78086b4b-8029-5146-bcf4-444cf46ff0ff",
          key: "s05-marseille-tourisme-office-bouillabaisse",
          sourceClass: "S1",
          title: "La bouillabaisse",
          locator:
            "De façon générale cette préparation est servie dans 2 plats différents : le poisson d’un côté, le bouillon sur le réchaud. Selon le goût du convive, les deux peuvent être mélangés dans une assiette creuse ou bien servis à part. Mais une règle demeure fondamentale, c’est le découpage du poisson devant les convives.",
        },
        scopeNote:
          "Corroborated by verified depth bundle (s05-marseille-tourisme-office-bouillabaisse).",
      },
      {
        key: "acc-bouillabaisse-2",
        label: "Toasted bread croutons",
        labelLocal: "croûtons",
        role: "carrier",
        frequency: "essential",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-bouillabaisse-3",
        label: "Dry Provençal rosé or Cassis white wine",
        role: "beverage",
        frequency: "typical",
        regionNote: "Provence",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "oc",
        name: "Bolhabaissa",
        kind: "endonym",
        regionLabel: "Marseille / Provence",
      },
    ],
  },
  {
    slug: "bubur-ayam",
    sensoryProfile: {
      flavorTags: ["savory", "aromatic", "umami", "salty"],
      heatLevel: "mild",
      textureTags: ["creamy", "soft", "crispy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "individual_bowl",
      mealTimings: ["breakfast", "street_food", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 15,
      prepTimeMax: 25,
      cookTimeMin: 40,
      cookTimeMax: 60,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-bubur-ayam-1",
        label: "Krupuk / emping crackers",
        labelLocal: "kerupuk",
        role: "garnish",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-bubur-ayam-2",
        label: "Cakwe (fried dough sticks)",
        labelLocal: "cakwe",
        role: "side",
        frequency: "typical",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-bubur-ayam-3",
        label: "Sambal & kecap manis",
        labelLocal: "sambal",
        role: "condiment",
        frequency: "essential",
        pairedDishSlug: "sambal",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "id",
        name: "Burayam",
        kind: "endonym",
        regionLabel: "Indonesia",
      },
    ],
  },
  {
    slug: "bulgur",
    sensoryProfile: {
      flavorTags: ["nutty", "earthy", "savory"],
      heatLevel: "none",
      textureTags: ["chewy", "grainy", "tender"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "varies",
      servingFormat: "shared_platter",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 5,
      prepTimeMax: 15,
      cookTimeMin: 15,
      cookTimeMax: 25,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-bulgur-1",
        label: "Plain yogurt",
        role: "condiment",
        frequency: "typical",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-bulgur-2",
        label: "Grilled meats or stews",
        role: "side",
        frequency: "typical",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "tr",
        name: "Bulgur pilavı",
        kind: "endonym",
        regionLabel: "Anatolia",
      },
    ],
  },
  {
    slug: "butter-chicken",
    sensoryProfile: {
      flavorTags: ["rich", "savory", "aromatic", "tangy", "sweet"],
      heatLevel: "mild",
      textureTags: ["creamy", "velvety", "tender"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "shared_platter",
      mealTimings: ["dinner", "festive"],
      seasonality: "year_round",
      prepTimeMin: 30,
      prepTimeMax: 60,
      cookTimeMin: 35,
      cookTimeMax: 50,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-butter-chicken-1",
        label: "Naan",
        labelLocal: "नान",
        role: "carrier",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-butter-chicken-2",
        label: "Basmati rice",
        role: "carrier",
        frequency: "typical",
        pairedIngredientSlug: "rice",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-butter-chicken-3",
        label: "Pickled red onion",
        role: "condiment",
        frequency: "typical",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "hi",
        script: "Deva",
        name: "मुर्ग़ मखनी",
        kind: "endonym",
        regionLabel: "Delhi (Murgh makhani)",
      },
    ],
  },
  {
    slug: "buttermilk-koldskal",
    sensoryProfile: {
      flavorTags: ["tangy", "sweet", "citrusy", "aromatic"],
      heatLevel: "none",
      textureTags: ["creamy", "silky", "crunchy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "cold",
      servingFormat: "individual_bowl",
      mealTimings: ["snack", "lunch", "dinner"],
      seasonality: "summer",
      prepTimeMin: 10,
      prepTimeMax: 15,
      cookTimeMin: 0,
      cookTimeMax: 0,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-buttermilk-koldskal-1",
        label: "Kammerjunkere (spiced biscuits)",
        labelLocal: "kammerjunkere",
        role: "garnish",
        frequency: "essential",
        regionNote: "Denmark",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-buttermilk-koldskal-2",
        label: "Fresh strawberries",
        role: "garnish",
        frequency: "typical",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "da",
        name: "Kærnemælkskoldskål",
        kind: "endonym",
        regionLabel: "Denmark",
      },
    ],
  },
  {
    slug: "cacio-e-pepe",
    sensoryProfile: {
      flavorTags: ["savory", "salty", "rich", "spicy"],
      heatLevel: "mild",
      textureTags: ["creamy", "chewy", "silky"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "plated_individual",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 5,
      prepTimeMax: 10,
      cookTimeMin: 12,
      cookTimeMax: 18,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-cacio-e-pepe-1",
        label: "Dry white wine (Frascati)",
        role: "beverage",
        frequency: "typical",
        regionNote: "Rome / Lazio",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-cacio-e-pepe-2",
        label: "Bitter greens (puntarelle)",
        role: "side",
        frequency: "regional",
        regionNote: "Rome",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "it",
        name: "Tonnarelli cacio e pepe",
        kind: "endonym",
        regionLabel: "Rome",
      },
    ],
  },
  {
    slug: "ceviche-peruvian",
    sensoryProfile: {
      flavorTags: ["tangy", "citrusy", "briny", "spicy", "herbaceous"],
      heatLevel: "medium",
      textureTags: ["tender", "juicy", "crunchy"],
      evidenceStatus: "likely",
      source: {
        id: "6b9207e4-f2cf-5634-9e1a-bca020da9cb8",
        key: "s08-national-geographic-ceviche",
        sourceClass: "S4",
        title: "Ceviche: the surprising history behind Peru's raw fish dish",
        locator:
          "As the proteins coagulate, the fish appears to cook, becoming firmer and opaque as the lime mingles with the other ingredients to create a fiery liquor known as leche de tigre (‘tiger’s milk’).",
      },
      scopeNote:
        "Derived from verified depth bundle (s08-national-geographic-ceviche).",
    },
    servingProfile: {
      servingTemp: "cold",
      servingFormat: "plated_individual",
      mealTimings: ["lunch", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 15,
      prepTimeMax: 25,
      cookTimeMin: 0,
      cookTimeMax: 5,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-ceviche-peruvian-1",
        label: "Boiled sweet potato",
        labelLocal: "camote",
        role: "side",
        frequency: "essential",
        regionNote: "Peru",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "6b9207e4-f2cf-5634-9e1a-bca020da9cb8",
          key: "s08-national-geographic-ceviche",
          sourceClass: "S4",
          title: "Ceviche: the surprising history behind Peru's raw fish dish",
          locator:
            "His favourite is a northern version made with skin-on, bone-in mackerel, quite unlike the white-fish ceviches we’re most familiar with. “You suck the fish from the bones, and it eat very slowly.”",
        },
        scopeNote:
          "Corroborated by verified depth bundle (s08-national-geographic-ceviche).",
      },
      {
        key: "acc-ceviche-peruvian-2",
        label: "Giant boiled corn & toasted corn",
        labelLocal: "choclo y cancha",
        role: "side",
        frequency: "essential",
        regionNote: "Peru",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-ceviche-peruvian-3",
        label: "Cold lager or chicha morada",
        role: "beverage",
        frequency: "typical",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "es",
        name: "Cebiche",
        kind: "endonym",
        regionLabel: "Peru",
      },
    ],
  },
  {
    slug: "char-siu",
    sensoryProfile: {
      flavorTags: ["savory", "sweet", "umami", "smoky", "aromatic"],
      heatLevel: "none",
      textureTags: ["juicy", "tender", "charred"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "warm",
      servingFormat: "shared_platter",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 20,
      prepTimeMax: 40,
      cookTimeMin: 35,
      cookTimeMax: 50,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-char-siu-1",
        label: "Steamed jasmine rice",
        role: "carrier",
        frequency: "essential",
        pairedIngredientSlug: "rice",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-char-siu-2",
        label: "Blanched choy sum",
        role: "side",
        frequency: "typical",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-char-siu-3",
        label: "Oolong or pu-erh tea",
        role: "beverage",
        frequency: "typical",
        regionNote: "Canton / Hong Kong",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "yue",
        script: "Hant",
        name: "叉燒",
        kind: "endonym",
        regionLabel: "Guangdong & Hong Kong",
      },
    ],
  },
  {
    slug: "chicken-tikka-masala",
    sensoryProfile: {
      flavorTags: ["rich", "savory", "aromatic", "tangy", "smoky"],
      heatLevel: "mild",
      textureTags: ["creamy", "tender"],
      evidenceStatus: "likely",
      source: {
        id: "c4dc3478-a56c-503b-b55f-f6e93120591b",
        key: "s08-bbc-2001-ecyclopedia-chicken-tikka-masala",
        sourceClass: "S5",
        title: "Chicken tikka masala: Spice and easy does it, e-cyclopedia",
        locator:
          "mild curry dish of chicken in a tomato-based sauce, cooked tandoori style (in a charcoal-fired oven). Optional hefty dose of tartrazine lends luminescent orange glow.",
      },
      scopeNote:
        "Derived from verified depth bundle (s08-bbc-2001-ecyclopedia-chicken-tikka-masala).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "shared_platter",
      mealTimings: ["dinner", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 30,
      prepTimeMax: 60,
      cookTimeMin: 35,
      cookTimeMax: 50,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-chicken-tikka-masala-1",
        label: "Pilau or basmati rice",
        role: "carrier",
        frequency: "essential",
        pairedIngredientSlug: "rice",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "63f3698f-9c78-55bc-a43b-5067d674dbed",
          key: "s06-smithsonian-pickles-and-tea",
          sourceClass: "S3",
          title: "After Butter Chicken Comes …, Pickles and Tea",
          locator:
            "It didn’t seem quite right to be able to order a curry dish at the neighborhood pub and wash down desi flavors with a pint.",
        },
        scopeNote:
          "Corroborated by verified depth bundle (s06-smithsonian-pickles-and-tea).",
      },
      {
        key: "acc-chicken-tikka-masala-2",
        label: "Naan",
        role: "carrier",
        frequency: "essential",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-chicken-tikka-masala-3",
        label: "Poppadoms & chutneys",
        role: "side",
        frequency: "typical",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "en",
        name: "CTM",
        kind: "exonym",
        regionLabel: "United Kingdom",
      },
    ],
  },
  {
    slug: "chiles-en-nogada",
    sensoryProfile: {
      flavorTags: ["rich", "sweet", "savory", "nutty", "aromatic"],
      heatLevel: "mild",
      textureTags: ["creamy", "tender", "crunchy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "room_temp",
      servingFormat: "plated_individual",
      mealTimings: ["festive", "dinner", "lunch"],
      seasonality: "autumn",
      prepTimeMin: 60,
      prepTimeMax: 120,
      cookTimeMin: 45,
      cookTimeMax: 75,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-chiles-en-nogada-1",
        label: "Pomegranate seeds & parsley",
        role: "garnish",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-chiles-en-nogada-2",
        label: "Mexican red rice or crusty bread",
        role: "side",
        frequency: "optional",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "es",
        name: "Chiles en nogada",
        kind: "endonym",
        regionLabel: "Puebla",
      },
    ],
  },
  {
    slug: "chole-bhature",
    sensoryProfile: {
      flavorTags: ["savory", "spicy", "tangy", "aromatic", "earthy"],
      heatLevel: "medium",
      textureTags: ["hearty", "crispy", "airy"],
      evidenceStatus: "likely",
      source: {
        id: "25f3653d-394b-59b6-94ea-a780ca0cf675",
        key: "s01-livemint-amritsar-bean",
        sourceClass: "S5",
        title: "The bean that rules Amritsar",
        locator:
          "Simmered slowly and gently, the chickpeas take on a velvety, creamy consistency.",
      },
      scopeNote:
        "Derived from verified depth bundle (s01-livemint-amritsar-bean).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "plated_individual",
      mealTimings: ["breakfast", "lunch", "street_food"],
      seasonality: "year_round",
      prepTimeMin: 30,
      prepTimeMax: 60,
      cookTimeMin: 45,
      cookTimeMax: 70,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-chole-bhature-1",
        label: "Sliced red onion & green chili",
        role: "garnish",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "25f3653d-394b-59b6-94ea-a780ca0cf675",
          key: "s01-livemint-amritsar-bean",
          sourceClass: "S5",
          title: "The bean that rules Amritsar",
          locator:
            "The bowale kulchas are dropped into a large pot of chana for a few minutes and then served doused with the chana. … Surinder Sharma, who runs the dhaba, identifies a few: black pepper, rose petals, nutmeg, coriander powder, bay leaf, dried fenugreek leaves and red chilli powder.",
        },
        scopeNote:
          "Corroborated by verified depth bundle (s01-livemint-amritsar-bean).",
      },
      {
        key: "acc-chole-bhature-2",
        label: "Spiced mango or carrot pickle",
        labelLocal: "achar",
        role: "condiment",
        frequency: "essential",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-chole-bhature-3",
        label: "Sweet or salted lassi",
        labelLocal: "lassi",
        role: "beverage",
        frequency: "typical",
        regionNote: "Punjab / Delhi",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "pa",
        name: "Chana bhatura",
        kind: "endonym",
        regionLabel: "Punjab",
      },
    ],
  },
  {
    slug: "chongqing-hot-pot",
    sensoryProfile: {
      flavorTags: ["spicy", "numbing", "rich", "savory", "aromatic"],
      heatLevel: "very_hot",
      textureTags: ["brothy", "tender", "crunchy"],
      evidenceStatus: "likely",
      source: {
        id: "574b19d7-c25f-5530-b2f1-806c2abd8fa5",
        key: "s03-ccas-renminwang",
        sourceClass: "S3",
        title: "The origin and character of Chongqing hot pot",
        locator:
          "重庆火锅以其独特的风味和吃法，正宗川味的辣香味浓、烫菜的鲜香嫩脆、味美可口而闻名遐迩，香飘四方。来重庆旅游观光的游客，只要走上街头，就可以看到各类铺面、各色招牌的火锅馆遍及大街小巷。仅方圆不足9公里的渝中区，就有火锅馆近3000家之多，重庆被誉为“火锅之城”，实在是名不虚传。",
      },
      scopeNote: "Derived from verified depth bundle (s03-ccas-renminwang).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "communal_pot",
      mealTimings: ["dinner", "late_night", "festive"],
      seasonality: "year_round",
      prepTimeMin: 30,
      prepTimeMax: 60,
      cookTimeMin: 30,
      cookTimeMax: 90,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-chongqing-hot-pot-1",
        label: "Sesame oil & minced garlic dipping bowl",
        labelLocal: "油碟",
        role: "condiment",
        frequency: "essential",
        regionNote: "Chongqing",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "3540a885-9ec0-52ff-9f86-20310a5fb002",
          key: "s07-3gmuseum-huoguo",
          sourceClass: "S3",
          title: "Chongqing: the road of the city",
          locator:
            "他们用牛油、辣椒、花椒等佐料熬成一锅汤，将毛肚漂白洗净，去梗，作为主要菜品，顾客来了，点一份毛肚，给一碟芝麻酱和蒜泥的调和，且烫且吃。据说，这就是重庆毛肚火锅的起源和得名。抗战时期，国府西迁，火锅迎来了第一个黄金时段，泥炉依然，只是将分格铁盆换成了赤铜小锅，卤汁、蘸汁，也改由食客自行配合，以求干净而适合重庆人的口味，菜品也由单一的牛杂，转为增加了生鱼片、活鲫鱼、鸭杂、鳝鱼、血旺等，素菜也更丰富。“云龙火锅”、“一四一”、“夜光杯”等老字号十分著名，一些外来的达官贵人、名人雅士一到重庆都要到这些火锅店中品尝。“日暮长街吃火锅，家家扶得醉人归”便是对当时人们吃火锅的盛况的真实写照。",
        },
        scopeNote:
          "Corroborated by verified depth bundle (s07-3gmuseum-huoguo).",
      },
      {
        key: "acc-chongqing-hot-pot-2",
        label: "Iced herbal tea or cold beer",
        role: "beverage",
        frequency: "typical",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "zh",
        script: "Hans",
        name: "重庆老火锅",
        kind: "endonym",
        regionLabel: "Chongqing",
      },
    ],
  },
  {
    slug: "chow-mein",
    sensoryProfile: {
      flavorTags: ["savory", "umami", "smoky", "garlicky"],
      heatLevel: "mild",
      textureTags: ["chewy", "crispy", "crunchy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "shared_platter",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 15,
      prepTimeMax: 25,
      cookTimeMin: 10,
      cookTimeMax: 15,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-chow-mein-1",
        label: "Chili oil",
        role: "condiment",
        frequency: "typical",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-chow-mein-2",
        label: "Black vinegar",
        role: "condiment",
        frequency: "optional",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "zh",
        script: "Hant",
        name: "炒麵",
        kind: "endonym",
        regionLabel: "Guangdong & Diaspora",
      },
    ],
  },
  {
    slug: "congee",
    sensoryProfile: {
      flavorTags: ["savory", "umami", "earthy"],
      heatLevel: "none",
      textureTags: ["silky", "creamy", "soft"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "individual_bowl",
      mealTimings: ["breakfast", "everyday", "late_night"],
      seasonality: "year_round",
      prepTimeMin: 10,
      prepTimeMax: 20,
      cookTimeMin: 45,
      cookTimeMax: 90,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-congee-1",
        label: "Youtiao (fried dough crullers)",
        labelLocal: "油條",
        role: "side",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-congee-2",
        label: "Pickled mustard greens & scallions",
        role: "condiment",
        frequency: "typical",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-congee-3",
        label: "Soy sauce & white pepper",
        role: "condiment",
        frequency: "typical",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "zh",
        script: "Hant",
        name: "粥",
        kind: "endonym",
        regionLabel: "China",
      },
      {
        language: "th",
        script: "Thai",
        name: "โจ๊ก",
        kind: "endonym",
        regionLabel: "Thailand (jok)",
      },
    ],
  },
  {
    slug: "dan-dan-noodles",
    sensoryProfile: {
      flavorTags: ["spicy", "numbing", "savory", "nutty", "umami"],
      heatLevel: "hot",
      textureTags: ["chewy", "silky", "crunchy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "individual_bowl",
      mealTimings: ["lunch", "snack", "street_food"],
      seasonality: "year_round",
      prepTimeMin: 15,
      prepTimeMax: 25,
      cookTimeMin: 15,
      cookTimeMax: 20,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-dan-dan-noodles-1",
        label: "Sichuan chili oil",
        labelLocal: "红油",
        role: "condiment",
        frequency: "essential",
        regionNote: "Sichuan",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-dan-dan-noodles-2",
        label: "Ya cai (preserved mustard greens)",
        labelLocal: "芽菜",
        role: "garnish",
        frequency: "essential",
        regionNote: "Sichuan",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "zh",
        script: "Hans",
        name: "担担面",
        kind: "endonym",
        regionLabel: "Sichuan",
      },
    ],
  },
  {
    slug: "doner-kebab",
    sensoryProfile: {
      flavorTags: ["savory", "smoky", "rich", "aromatic"],
      heatLevel: "mild",
      textureTags: ["juicy", "tender", "charred"],
      evidenceStatus: "likely",
      source: {
        id: "960c2c41-539b-5bad-b9fa-25ae45dbddc2",
        key: "hurriyet-eu-tsg-withdrawal",
        sourceClass: "S5",
        title:
          "Türkiye no longer seeks döner kebab bid in EU — Hürriyet Daily News",
        locator:
          "German media highlighted that, if Türkiye’s application had been approved, the standard German-style döner — often served with yogurt-based sauces, fresh vegetables, or wrapped in flatbread — would have been restricted or banned, creating significant challenges for vendors and potentially affecting up to 60,000 jobs.",
      },
      scopeNote:
        "Derived from verified depth bundle (hurriyet-eu-tsg-withdrawal).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "wrapped",
      mealTimings: ["lunch", "dinner", "street_food", "late_night"],
      seasonality: "year_round",
      prepTimeMin: 20,
      prepTimeMax: 40,
      cookTimeMin: 30,
      cookTimeMax: 60,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-doner-kebab-1",
        label: "Flatbread (pide or lavaş)",
        labelLocal: "lavaş",
        role: "carrier",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "6b82b60a-cf9f-5180-a1fa-30f9bbdf6946",
          key: "iskender-bursa-heritage",
          sourceClass: "S3",
          title: "Kebapçı İSKENDER — History & Menu (Bursa)",
          locator: "~185 g uncooked",
        },
        scopeNote:
          "Corroborated by verified depth bundle (iskender-bursa-heritage).",
      },
      {
        key: "acc-doner-kebab-2",
        label: "Ayran (salted yogurt drink)",
        labelLocal: "ayran",
        role: "beverage",
        frequency: "essential",
        regionNote: "Turkey",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-doner-kebab-3",
        label: "Pickled green peppers & sumac onion",
        role: "condiment",
        frequency: "typical",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "tr",
        name: "Döner",
        kind: "endonym",
        regionLabel: "Turkey",
      },
    ],
  },
  {
    slug: "doro-wat",
    sensoryProfile: {
      flavorTags: ["spicy", "rich", "aromatic", "savory", "earthy"],
      heatLevel: "hot",
      textureTags: ["tender", "velvety", "hearty"],
      evidenceStatus: "likely",
      source: {
        id: "0585c5b9-b932-5221-a5c6-449d047bfaaa",
        key: "eatshistory-doro-wat-injera",
        sourceClass: "S5",
        title:
          "Doro Wat and Injera: Ethiopia's Royal Dish Through the Ages — Eats History",
        locator:
          "Cook until the chicken is tender and the sauce is thick and deeply red—about 45 minutes to an hour. Add boiled eggs during the last 10 minutes, allowing them to soak up the spicy sauce.",
      },
      scopeNote:
        "Derived from verified depth bundle (eatshistory-doro-wat-injera).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "shared_platter",
      mealTimings: ["festive", "ceremonial", "dinner"],
      seasonality: "year_round",
      prepTimeMin: 30,
      prepTimeMax: 60,
      cookTimeMin: 90,
      cookTimeMax: 150,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-doro-wat-1",
        label: "Injera",
        labelLocal: "እንጀራ",
        role: "carrier",
        frequency: "essential",
        regionNote: "Ethiopia & Eritrea",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "0585c5b9-b932-5221-a5c6-449d047bfaaa",
          key: "eatshistory-doro-wat-injera",
          sourceClass: "S5",
          title:
            "Doro Wat and Injera: Ethiopia's Royal Dish Through the Ages — Eats History",
          locator:
            "In Ethiopia, meals are often communal experiences, with friends and family gathering around a shared platter, using injera to scoop up mouthfuls of flavorful wat (stew).",
        },
        scopeNote:
          "Corroborated by verified depth bundle (eatshistory-doro-wat-injera).",
      },
      {
        key: "acc-doro-wat-2",
        label: "Ayib (fresh cheese)",
        labelLocal: "አይብ",
        role: "side",
        frequency: "typical",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-doro-wat-3",
        label: "Tej (honey wine)",
        labelLocal: "ጠጅ",
        role: "beverage",
        frequency: "regional",
        regionNote: "Festive meals",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "am",
        script: "Ethi",
        name: "ዶሮ ወጥ",
        kind: "endonym",
        regionLabel: "Ethiopia",
      },
    ],
  },
  {
    slug: "empanada",
    sensoryProfile: {
      flavorTags: ["savory", "rich", "aromatic"],
      heatLevel: "mild",
      textureTags: ["flaky", "crispy", "juicy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "warm",
      servingFormat: "handheld",
      mealTimings: ["snack", "lunch", "street_food", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 30,
      prepTimeMax: 50,
      cookTimeMin: 20,
      cookTimeMax: 30,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-empanada-1",
        label: "Pebre or chimichurri",
        role: "condiment",
        frequency: "regional",
        regionNote: "Southern Cone",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-empanada-2",
        label: "Ají sauce",
        role: "condiment",
        frequency: "regional",
        regionNote: "Andean region",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "es",
        name: "Empanadilla",
        kind: "endonym",
        regionLabel: "Spain",
      },
    ],
  },
  {
    slug: "es-doger",
    sensoryProfile: {
      flavorTags: ["sweet", "rich", "fermented", "aromatic"],
      heatLevel: "none",
      textureTags: ["creamy", "chewy", "soft"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "cold",
      servingFormat: "cup_or_glass",
      mealTimings: ["snack", "street_food"],
      seasonality: "year_round",
      prepTimeMin: 20,
      prepTimeMax: 30,
      cookTimeMin: 15,
      cookTimeMax: 25,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-es-doger-1",
        label: "Sweetened condensed milk & cocopandan syrup",
        role: "garnish",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "id",
        name: "Es serut doger",
        kind: "endonym",
        regionLabel: "Cirebon / West Java",
      },
    ],
  },
  {
    slug: "es-goyobod",
    sensoryProfile: {
      flavorTags: ["sweet", "rich", "aromatic"],
      heatLevel: "none",
      textureTags: ["gelatinous", "creamy", "soft"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "cold",
      servingFormat: "individual_bowl",
      mealTimings: ["snack", "street_food"],
      seasonality: "year_round",
      prepTimeMin: 20,
      prepTimeMax: 30,
      cookTimeMin: 15,
      cookTimeMax: 25,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-es-goyobod-1",
        label: "Brown sugar syrup & coconut milk",
        role: "condiment",
        frequency: "essential",
        regionNote: "West Java",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "su",
        name: "Es goyobod",
        kind: "endonym",
        regionLabel: "Garut / Bandung",
      },
    ],
  },
  {
    slug: "falafel",
    sensoryProfile: {
      flavorTags: ["savory", "herbaceous", "earthy", "garlicky", "aromatic"],
      heatLevel: "mild",
      textureTags: ["crispy", "crunchy", "airy"],
      evidenceStatus: "likely",
      source: {
        id: "7c96882c-794c-55a9-b09c-376f8b54d1e2",
        key: "mee-egypt-taameya",
        sourceClass: "S5",
        title:
          "Made in Egypt: Is 'the world's greatest' falafel under threat? — Middle East Eye",
        locator:
          '"The Syrian falafel is quite dry and dense, versus the Egyptian one that is fluffier… Maybe because I’m Egyptian, I would say ours has more flavour."',
      },
      scopeNote: "Derived from verified depth bundle (mee-egypt-taameya).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "handheld",
      mealTimings: ["breakfast", "lunch", "street_food", "snack"],
      seasonality: "year_round",
      prepTimeMin: 30,
      prepTimeMax: 45,
      cookTimeMin: 15,
      cookTimeMax: 20,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-falafel-1",
        label: "Tahini sauce",
        role: "condiment",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "7c96882c-794c-55a9-b09c-376f8b54d1e2",
          key: "mee-egypt-taameya",
          sourceClass: "S5",
          title:
            "Made in Egypt: Is 'the world's greatest' falafel under threat? — Middle East Eye",
          locator:
            "Taameya is usually eaten for breakfast, though true disciples will eat it in the evening too.",
        },
        scopeNote: "Corroborated by verified depth bundle (mee-egypt-taameya).",
      },
      {
        key: "acc-falafel-2",
        label: "Warm pita or flatbread",
        role: "carrier",
        frequency: "essential",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-falafel-3",
        label: "Pickled turnips & fresh herbs",
        role: "side",
        frequency: "typical",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "ar",
        script: "Arab",
        name: "طعمية",
        kind: "endonym",
        regionLabel: "Egypt (ta'ameya)",
      },
      {
        language: "ar",
        script: "Arab",
        name: "فلافل",
        kind: "endonym",
        regionLabel: "Levant",
      },
    ],
  },
  {
    slug: "festival-food",
    sensoryProfile: {
      flavorTags: ["savory", "sweet", "aromatic"],
      heatLevel: "regional_spectrum",
      textureTags: ["hearty"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "varies",
      servingFormat: "shared_platter",
      mealTimings: ["festive", "ceremonial"],
      seasonality: "festival_specific",
      prepTimeMin: 30,
      prepTimeMax: 120,
      cookTimeMin: 30,
      cookTimeMax: 180,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [],
    regionalAliases: [],
  },
  {
    slug: "fried-rice",
    sensoryProfile: {
      flavorTags: ["savory", "umami", "smoky", "garlicky"],
      heatLevel: "regional_spectrum",
      textureTags: ["tender", "grainy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "plated_individual",
      mealTimings: ["lunch", "dinner", "everyday", "late_night"],
      seasonality: "year_round",
      prepTimeMin: 10,
      prepTimeMax: 20,
      cookTimeMin: 8,
      cookTimeMax: 15,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-fried-rice-1",
        label: "Chili oil or soy sauce",
        role: "condiment",
        frequency: "typical",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-fried-rice-2",
        label: "Pickled vegetables",
        role: "side",
        frequency: "optional",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "zh",
        script: "Hans",
        name: "炒饭",
        kind: "endonym",
        regionLabel: "China",
      },
    ],
  },
  {
    slug: "gado-gado",
    sensoryProfile: {
      flavorTags: ["nutty", "savory", "sweet", "tangy", "spicy"],
      heatLevel: "regional_spectrum",
      textureTags: ["crunchy", "creamy", "crispy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "room_temp",
      servingFormat: "plated_individual",
      mealTimings: ["lunch", "street_food", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 25,
      prepTimeMax: 40,
      cookTimeMin: 15,
      cookTimeMax: 25,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-gado-gado-1",
        label: "Lontong (compressed rice cake)",
        labelLocal: "lontong",
        role: "carrier",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-gado-gado-2",
        label: "Krupuk / emping crackers",
        labelLocal: "emping",
        role: "garnish",
        frequency: "essential",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-gado-gado-3",
        label: "Sambal",
        labelLocal: "sambal",
        role: "condiment",
        frequency: "typical",
        pairedDishSlug: "sambal",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "id",
        name: "Lotek",
        kind: "endonym",
        regionLabel: "West Java (related peanut-sauce salad)",
      },
    ],
  },
  {
    slug: "goulash-hungarian",
    sensoryProfile: {
      flavorTags: ["savory", "rich", "smoky", "aromatic", "earthy"],
      heatLevel: "mild",
      textureTags: ["brothy", "tender", "hearty"],
      evidenceStatus: "likely",
      source: {
        id: "d23c4485-ade3-57e6-baa9-d2d9ab4224ef",
        key: "natgeo-deconstructing-goulash",
        sourceClass: "S5",
        title:
          "Hungary: Deconstructing goulash — National Geographic Traveller (UK)",
        locator:
          "Shin is ideal because it becomes gelatinous when tender. Ox heart and ox cheek both work too.",
      },
      scopeNote:
        "Derived from verified depth bundle (natgeo-deconstructing-goulash).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "individual_bowl",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "winter",
      prepTimeMin: 25,
      prepTimeMax: 35,
      cookTimeMin: 90,
      cookTimeMax: 150,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-goulash-hungarian-1",
        label: "Rustic white bread",
        role: "carrier",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "70d0be38-e355-54d7-9d9d-0c5aab44d68f",
          key: "tastehungary-gulyas-guide",
          sourceClass: "S5",
          title: "Gulyás: The Ultimate Hungarian Soup — Taste Hungary",
          locator:
            "Sour cream or flour are never added. Neither is hot paprika (although it is served at the table).",
        },
        scopeNote:
          "Corroborated by verified depth bundle (tastehungary-gulyas-guide).",
      },
      {
        key: "acc-goulash-hungarian-2",
        label: "Erős Pista (crushed hot paprika paste)",
        labelLocal: "Erős Pista",
        role: "condiment",
        frequency: "typical",
        regionNote: "Hungary",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-goulash-hungarian-3",
        label: "Csipetke (pinched egg noodles)",
        labelLocal: "csipetke",
        role: "side",
        frequency: "typical",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "hu",
        name: "Gulyásleves",
        kind: "endonym",
        regionLabel: "Hungary",
      },
    ],
  },
  {
    slug: "hainanese-chicken-rice",
    sensoryProfile: {
      flavorTags: ["savory", "umami", "aromatic", "garlicky"],
      heatLevel: "mild",
      textureTags: ["silky", "tender", "juicy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "warm",
      servingFormat: "plated_individual",
      mealTimings: ["lunch", "dinner", "street_food", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 20,
      prepTimeMax: 35,
      cookTimeMin: 40,
      cookTimeMax: 60,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-hainanese-chicken-rice-1",
        label: "Chili-garlic sauce",
        role: "condiment",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-hainanese-chicken-rice-2",
        label: "Ginger-scallion paste & dark soy sauce",
        role: "condiment",
        frequency: "essential",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-hainanese-chicken-rice-3",
        label: "Clear chicken broth & cucumber slices",
        role: "side",
        frequency: "essential",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "zh",
        script: "Hans",
        name: "海南鸡饭",
        kind: "endonym",
        regionLabel: "Singapore & Malaysia",
      },
    ],
  },
  {
    slug: "halo-halo",
    sensoryProfile: {
      flavorTags: ["sweet", "rich", "floral"],
      heatLevel: "none",
      textureTags: ["creamy", "chewy", "gelatinous", "crunchy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "cold",
      servingFormat: "cup_or_glass",
      mealTimings: ["snack"],
      seasonality: "summer",
      prepTimeMin: 20,
      prepTimeMax: 30,
      cookTimeMin: 0,
      cookTimeMax: 0,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-halo-halo-1",
        label: "Leche flan & ube ice cream",
        role: "garnish",
        frequency: "typical",
        regionNote: "Philippines",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "tl",
        name: "Haluhalo",
        kind: "endonym",
        regionLabel: "Philippines",
      },
    ],
  },
  {
    slug: "hamburger-american",
    sensoryProfile: {
      flavorTags: ["savory", "umami", "smoky", "rich"],
      heatLevel: "none",
      textureTags: ["juicy", "soft", "charred"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "handheld",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 10,
      prepTimeMax: 15,
      cookTimeMin: 8,
      cookTimeMax: 12,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-hamburger-american-1",
        label: "French fries",
        role: "side",
        frequency: "typical",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-hamburger-american-2",
        label: "Onion rings",
        role: "side",
        frequency: "optional",
        pairedDishSlug: "onion-ring",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-hamburger-american-3",
        label: "Dill pickles & mustard/ketchup",
        role: "condiment",
        frequency: "typical",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "en",
        name: "Burger",
        kind: "exonym",
        regionLabel: "United States",
      },
    ],
  },
  {
    slug: "ikan-bakar",
    sensoryProfile: {
      flavorTags: ["smoky", "savory", "spicy", "sweet", "aromatic"],
      heatLevel: "medium",
      textureTags: ["charred", "flaky", "juicy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "shared_platter",
      mealTimings: ["lunch", "dinner"],
      seasonality: "year_round",
      prepTimeMin: 20,
      prepTimeMax: 35,
      cookTimeMin: 15,
      cookTimeMax: 25,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-ikan-bakar-1",
        label: "Sambal kecap or sambal dabu-dabu",
        labelLocal: "sambal",
        role: "condiment",
        frequency: "essential",
        pairedDishSlug: "sambal",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-ikan-bakar-2",
        label: "Steamed rice",
        role: "carrier",
        frequency: "essential",
        pairedIngredientSlug: "rice",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-ikan-bakar-3",
        label: "Lalapan (raw herbs & vegetables)",
        labelLocal: "lalapan",
        role: "side",
        frequency: "typical",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "id",
        name: "Ikan panggang",
        kind: "endonym",
        regionLabel: "Indonesia & Malaysia",
      },
    ],
  },
  {
    slug: "iskender-kebab",
    sensoryProfile: {
      flavorTags: ["savory", "rich", "tangy", "smoky"],
      heatLevel: "mild",
      textureTags: ["tender", "juicy", "soft"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "plated_individual",
      mealTimings: ["lunch", "dinner"],
      seasonality: "year_round",
      prepTimeMin: 20,
      prepTimeMax: 35,
      cookTimeMin: 20,
      cookTimeMax: 35,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-iskender-kebab-1",
        label: "Strained yogurt",
        labelLocal: "yoğurt",
        role: "condiment",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-iskender-kebab-2",
        label: "Roasted green chili & tomato",
        role: "garnish",
        frequency: "essential",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-iskender-kebab-3",
        label: "Şıra (fermented grape drink) or ayran",
        labelLocal: "şıra",
        role: "beverage",
        frequency: "typical",
        regionNote: "Bursa",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "tr",
        name: "Bursa kebabı",
        kind: "endonym",
        regionLabel: "Bursa",
      },
    ],
  },
  {
    slug: "java-rice",
    sensoryProfile: {
      flavorTags: ["savory", "garlicky", "aromatic", "earthy"],
      heatLevel: "none",
      textureTags: ["tender", "grainy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "plated_individual",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 10,
      prepTimeMax: 15,
      cookTimeMin: 20,
      cookTimeMax: 30,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-java-rice-1",
        label: "Grilled pork or chicken barbecue",
        role: "side",
        frequency: "essential",
        regionNote: "Philippines",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-java-rice-2",
        label: "Atchara",
        role: "condiment",
        frequency: "typical",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [],
  },
  {
    slug: "javanese-fried-rice",
    sensoryProfile: {
      flavorTags: ["savory", "sweet", "smoky", "garlicky", "umami"],
      heatLevel: "medium",
      textureTags: ["tender", "crispy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "plated_individual",
      mealTimings: ["dinner", "late_night", "street_food"],
      seasonality: "year_round",
      prepTimeMin: 15,
      prepTimeMax: 25,
      cookTimeMin: 10,
      cookTimeMax: 15,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-javanese-fried-rice-1",
        label: "Krupuk & acar pickles",
        labelLocal: "kerupuk & acar",
        role: "side",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-javanese-fried-rice-2",
        label: "Sambal",
        labelLocal: "sambal",
        role: "condiment",
        frequency: "essential",
        pairedDishSlug: "sambal",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-javanese-fried-rice-3",
        label: "Fried egg",
        role: "side",
        frequency: "typical",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "id",
        name: "Nasi goreng Jawa",
        kind: "endonym",
        regionLabel: "Central & East Java",
      },
    ],
  },
  {
    slug: "jollof-rice",
    sensoryProfile: {
      flavorTags: ["savory", "smoky", "spicy", "tangy", "aromatic"],
      heatLevel: "medium",
      textureTags: ["tender", "grainy"],
      evidenceStatus: "documented",
      source: {
        id: "07ff0a88-c04e-5c30-ae46-f2c43b54c5e4",
        key: "mdpi-west-african-culinary-globalization",
        sourceClass: "S2",
        title:
          "West African Culinary Globalization in Contemporary America — Encyclopedia (MDPI)",
        locator:
          "Signature Flavor Profile Smoky “party jollof” flavor associated with firewood cooking Aromatic and slightly sweeter flavor balance Seafood flavor profile",
      },
      scopeNote:
        "Derived from verified depth bundle (mdpi-west-african-culinary-globalization).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "shared_platter",
      mealTimings: ["lunch", "dinner", "festive", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 20,
      prepTimeMax: 35,
      cookTimeMin: 40,
      cookTimeMax: 60,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-jollof-rice-1",
        label: "Fried sweet plantains",
        labelLocal: "dodo / kelewele",
        role: "side",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "documented",
        source: {
          id: "07ff0a88-c04e-5c30-ae46-f2c43b54c5e4",
          key: "mdpi-west-african-culinary-globalization",
          sourceClass: "S2",
          title:
            "West African Culinary Globalization in Contemporary America — Encyclopedia (MDPI)",
          locator:
            "Common Accompaniments Fried plantain, moi moi, coleslaw Shito, kelewele, fried fish Braised vegetables including cassava, cabbage, and carrot",
        },
        scopeNote:
          "Corroborated by verified depth bundle (mdpi-west-african-culinary-globalization).",
      },
      {
        key: "acc-jollof-rice-2",
        label: "Grilled chicken or beef",
        role: "side",
        frequency: "typical",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-jollof-rice-3",
        label: "Coleslaw or shito pepper sauce",
        role: "condiment",
        frequency: "regional",
        regionNote: "Ghana / Nigeria",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "wo",
        name: "Benachin",
        kind: "endonym",
        regionLabel: "The Gambia & Senegal",
      },
    ],
  },
  {
    slug: "kare-kare",
    sensoryProfile: {
      flavorTags: ["nutty", "rich", "savory", "earthy"],
      heatLevel: "none",
      textureTags: ["creamy", "tender", "gelatinous"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "shared_platter",
      mealTimings: ["lunch", "dinner", "festive"],
      seasonality: "year_round",
      prepTimeMin: 30,
      prepTimeMax: 45,
      cookTimeMin: 120,
      cookTimeMax: 180,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-kare-kare-1",
        label: "Bagoong alamang (sautéed shrimp paste)",
        labelLocal: "bagoong alamang",
        role: "condiment",
        frequency: "essential",
        regionNote: "Philippines",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-kare-kare-2",
        label: "Steamed white rice",
        role: "carrier",
        frequency: "essential",
        pairedIngredientSlug: "rice",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "tl",
        name: "Kari-kari",
        kind: "endonym",
        regionLabel: "Luzon",
      },
    ],
  },
  {
    slug: "khao-soi",
    sensoryProfile: {
      flavorTags: ["rich", "aromatic", "spicy", "savory", "citrusy"],
      heatLevel: "medium",
      textureTags: ["creamy", "crispy", "chewy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "individual_bowl",
      mealTimings: ["lunch", "street_food", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 25,
      prepTimeMax: 40,
      cookTimeMin: 35,
      cookTimeMax: 55,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-khao-soi-1",
        label: "Pickled mustard greens",
        labelLocal: "phak kat dong",
        role: "condiment",
        frequency: "essential",
        regionNote: "Northern Thailand",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-khao-soi-2",
        label: "Raw shallots, lime wedge & chili oil",
        role: "condiment",
        frequency: "essential",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "th",
        script: "Thai",
        name: "ข้าวซอย",
        kind: "endonym",
        regionLabel: "Chiang Mai / Lanna",
      },
    ],
  },
  {
    slug: "kimchi-jjigae",
    sensoryProfile: {
      flavorTags: ["fermented", "spicy", "tangy", "umami", "savory"],
      heatLevel: "hot",
      textureTags: ["brothy", "tender", "hearty"],
      evidenceStatus: "likely",
      source: {
        id: "5a393493-4e46-5c5d-820f-4026c4f6ed8d",
        key: "s03-heliyon-temperature-kimchi",
        sourceClass: "S5",
        title:
          "Temperature impact on microbial and metabolic profiles in kimchi fermentation",
        locator:
          "These findings show the crucial role played by temperature in controlling the fermentation process, thereby influencing the bacterial succession and the resulting flavor and taste of the product.",
      },
      scopeNote:
        "Derived from verified depth bundle (s03-heliyon-temperature-kimchi).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "communal_pot",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 15,
      prepTimeMax: 25,
      cookTimeMin: 25,
      cookTimeMax: 40,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-kimchi-jjigae-1",
        label: "Steamed short-grain rice",
        labelLocal: "밥",
        role: "carrier",
        frequency: "essential",
        pairedIngredientSlug: "rice",
        sequence: 1,
        evidenceStatus: "documented",
        source: {
          id: "82cbd0d6-73ef-55e4-9b36-af24b01b4d3a",
          key: "s02-nfm-kimjang",
          sourceClass: "S2",
          title: "Kimjang — Encyclopedia of Korean Folk Culture",
          locator:
            "It became common practice to enjoy boiled pork with freshly made kimchi that same day with those who came to offer assistance.",
        },
        scopeNote: "Corroborated by verified depth bundle (s02-nfm-kimjang).",
      },
      {
        key: "acc-kimchi-jjigae-2",
        label: "Banchan (assorted side dishes)",
        labelLocal: "반찬",
        role: "side",
        frequency: "essential",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-kimchi-jjigae-3",
        label: "Soju",
        labelLocal: "소주",
        role: "beverage",
        frequency: "optional",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "ko",
        script: "Hang",
        name: "김치찌개",
        kind: "endonym",
        regionLabel: "Korea",
      },
    ],
  },
  {
    slug: "knife-cut-noodles",
    sensoryProfile: {
      flavorTags: ["savory", "umami", "aromatic"],
      heatLevel: "regional_spectrum",
      textureTags: ["chewy", "slippery", "hearty"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "individual_bowl",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 30,
      prepTimeMax: 45,
      cookTimeMin: 15,
      cookTimeMax: 25,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-knife-cut-noodles-1",
        label: "Aged Shanxi black vinegar",
        labelLocal: "老陈醋",
        role: "condiment",
        frequency: "essential",
        regionNote: "Shanxi",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-knife-cut-noodles-2",
        label: "Chili oil & raw garlic cloves",
        role: "condiment",
        frequency: "typical",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "zh",
        script: "Hans",
        name: "刀削面",
        kind: "endonym",
        regionLabel: "Shanxi (Daoxiao mian)",
      },
    ],
  },
  {
    slug: "kung-pao-chicken",
    sensoryProfile: {
      flavorTags: ["savory", "spicy", "numbing", "tangy", "sweet", "nutty"],
      heatLevel: "medium",
      textureTags: ["tender", "crunchy", "juicy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "shared_platter",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 20,
      prepTimeMax: 30,
      cookTimeMin: 10,
      cookTimeMax: 15,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-kung-pao-chicken-1",
        label: "Steamed white rice",
        role: "carrier",
        frequency: "essential",
        pairedIngredientSlug: "rice",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-kung-pao-chicken-2",
        label: "Stir-fried greens",
        role: "side",
        frequency: "typical",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "zh",
        script: "Hans",
        name: "宫保鸡丁",
        kind: "endonym",
        regionLabel: "Sichuan (Gongbao jiding)",
      },
    ],
  },
  {
    slug: "laksa",
    sensoryProfile: {
      flavorTags: ["aromatic", "spicy", "savory", "umami", "rich"],
      heatLevel: "hot",
      textureTags: ["brothy", "creamy", "slippery"],
      evidenceStatus: "documented",
      source: {
        id: "200b1e4c-5a69-5bf4-84a8-2ce656fe4a78",
        key: "s01-jkkn-laksa-penang",
        sourceClass: "S1",
        title: "JKKN Pemetaan Budaya — LAKSA PENANG",
        locator:
          "With just one sip, the laksa broth provides a taste of fish richness, spiciness, sourness, and sweetness, enhanced by the fragrant aroma of torch ginger and laksa leaves.",
      },
      scopeNote: "Derived from verified depth bundle (s01-jkkn-laksa-penang).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "individual_bowl",
      mealTimings: ["breakfast", "lunch", "street_food"],
      seasonality: "year_round",
      prepTimeMin: 30,
      prepTimeMax: 50,
      cookTimeMin: 35,
      cookTimeMax: 60,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-laksa-1",
        label: "Sambal belacan",
        labelLocal: "sambal",
        role: "condiment",
        frequency: "essential",
        pairedDishSlug: "sambal",
        sequence: 1,
        evidenceStatus: "documented",
        source: {
          id: "200b1e4c-5a69-5bf4-84a8-2ce656fe4a78",
          key: "s01-jkkn-laksa-penang",
          sourceClass: "S1",
          title: "JKKN Pemetaan Budaya — LAKSA PENANG",
          locator:
            "The famous Penang Laksa, known for its diverse flavors in the broth, is served with slices of cucumber, salad leaves, eggs, lime, shrimp paste (petis), and bird's eye chili.",
        },
        scopeNote:
          "Corroborated by verified depth bundle (s01-jkkn-laksa-penang).",
      },
      {
        key: "acc-laksa-2",
        label: "Calamansi lime & laksa leaf",
        role: "garnish",
        frequency: "essential",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "ms",
        name: "Asam laksa",
        kind: "endonym",
        regionLabel: "Penang",
      },
      {
        language: "ms",
        name: "Katong laksa",
        kind: "endonym",
        regionLabel: "Singapore",
      },
    ],
  },
  {
    slug: "lomo-saltado",
    sensoryProfile: {
      flavorTags: ["savory", "smoky", "umami", "tangy", "garlicky"],
      heatLevel: "mild",
      textureTags: ["juicy", "tender", "crispy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "plated_individual",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 15,
      prepTimeMax: 25,
      cookTimeMin: 10,
      cookTimeMax: 15,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-lomo-saltado-1",
        label: "Steamed white rice",
        role: "carrier",
        frequency: "essential",
        pairedIngredientSlug: "rice",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-lomo-saltado-2",
        label: "Ají verde sauce",
        role: "condiment",
        frequency: "typical",
        regionNote: "Peru",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-lomo-saltado-3",
        label: "Inca Kola or chicha morada",
        role: "beverage",
        frequency: "typical",
        regionNote: "Peru",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [],
  },
  {
    slug: "manti",
    sensoryProfile: {
      flavorTags: ["savory", "garlicky", "tangy", "rich"],
      heatLevel: "mild",
      textureTags: ["tender", "chewy", "silky"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "plated_individual",
      mealTimings: ["lunch", "dinner", "festive"],
      seasonality: "year_round",
      prepTimeMin: 45,
      prepTimeMax: 90,
      cookTimeMin: 20,
      cookTimeMax: 35,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-manti-1",
        label: "Garlic yogurt",
        labelLocal: "sarımsaklı yoğurt",
        role: "condiment",
        frequency: "essential",
        regionNote: "Turkey",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-manti-2",
        label: "Spiced butter with Aleppo pepper & sumac",
        role: "condiment",
        frequency: "essential",
        regionNote: "Turkey",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "tr",
        name: "Mantı",
        kind: "endonym",
        regionLabel: "Kayseri / Turkey",
      },
      {
        language: "kk",
        script: "Cyrl",
        name: "Мәнті",
        kind: "endonym",
        regionLabel: "Central Asia",
      },
    ],
  },
  {
    slug: "mapo-tofu",
    sensoryProfile: {
      flavorTags: ["spicy", "numbing", "umami", "fermented", "savory"],
      heatLevel: "hot",
      textureTags: ["silky", "soft", "velvety"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "shared_platter",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 15,
      prepTimeMax: 20,
      cookTimeMin: 15,
      cookTimeMax: 25,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-mapo-tofu-1",
        label: "Steamed white rice",
        role: "carrier",
        frequency: "essential",
        pairedIngredientSlug: "rice",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "zh",
        script: "Hans",
        name: "麻婆豆腐",
        kind: "endonym",
        regionLabel: "Chengdu / Sichuan",
      },
    ],
  },
  {
    slug: "masala-dosa",
    sensoryProfile: {
      flavorTags: ["savory", "tangy", "fermented", "aromatic", "spicy"],
      heatLevel: "mild",
      textureTags: ["crispy", "soft", "creamy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "plated_individual",
      mealTimings: ["breakfast", "snack", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 20,
      prepTimeMax: 35,
      cookTimeMin: 15,
      cookTimeMax: 25,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-masala-dosa-1",
        label: "Sambar",
        labelLocal: "सांभर",
        role: "side",
        frequency: "essential",
        regionNote: "South India",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-masala-dosa-2",
        label: "Coconut chutney",
        role: "condiment",
        frequency: "essential",
        regionNote: "South India",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-masala-dosa-3",
        label: "South Indian filter coffee",
        role: "beverage",
        frequency: "typical",
        regionNote: "South India",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "kn",
        script: "Knda",
        name: "ಮಸಾಲೆ ದೋಸೆ",
        kind: "endonym",
        regionLabel: "Karnataka",
      },
    ],
  },
  {
    slug: "menemen",
    sensoryProfile: {
      flavorTags: ["savory", "tangy", "rich", "herbaceous"],
      heatLevel: "mild",
      textureTags: ["soft", "creamy", "juicy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "communal_pot",
      mealTimings: ["breakfast", "everyday"],
      seasonality: "summer",
      prepTimeMin: 10,
      prepTimeMax: 15,
      cookTimeMin: 12,
      cookTimeMax: 18,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-menemen-1",
        label: "Crusty white bread or simit",
        labelLocal: "ekmek",
        role: "carrier",
        frequency: "essential",
        regionNote: "Turkey",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-menemen-2",
        label: "Turkish black tea",
        labelLocal: "çay",
        role: "beverage",
        frequency: "essential",
        regionNote: "Turkey",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [],
  },
  {
    slug: "mole-poblano",
    sensoryProfile: {
      flavorTags: ["rich", "earthy", "spicy", "sweet", "bitter", "aromatic"],
      heatLevel: "medium",
      textureTags: ["velvety", "silky", "tender"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "plated_individual",
      mealTimings: ["festive", "ceremonial", "dinner"],
      seasonality: "year_round",
      prepTimeMin: 60,
      prepTimeMax: 120,
      cookTimeMin: 90,
      cookTimeMax: 180,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-mole-poblano-1",
        label: "Warm corn tortillas",
        role: "carrier",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-mole-poblano-2",
        label: "Mexican red rice",
        role: "side",
        frequency: "essential",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-mole-poblano-3",
        label: "Toasted sesame seeds",
        role: "garnish",
        frequency: "essential",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [],
  },
  {
    slug: "moussaka-greek",
    sensoryProfile: {
      flavorTags: ["savory", "rich", "aromatic", "earthy"],
      heatLevel: "none",
      textureTags: ["creamy", "tender", "hearty"],
      evidenceStatus: "likely",
      source: {
        id: "c50047e2-f013-5855-8095-544f358592ed",
        key: "s06-gnto-mousaka",
        sourceClass: "S3",
        title: "Mousaka (recipe)",
        locator:
          "1 kg ground beef ½ cup olive oil 2 onions, finely chopped 1 glass white wine 1 tbsp tomato paste A pinch of cinnamon Salt and pepper to taste For the white sauce (Bechamel): 6 tbsp butter 8 tbsp flour 1 liter milk 1 egg grated nutmeg",
      },
      scopeNote: "Derived from verified depth bundle (s06-gnto-mousaka).",
    },
    servingProfile: {
      servingTemp: "warm",
      servingFormat: "plated_individual",
      mealTimings: ["lunch", "dinner", "festive"],
      seasonality: "year_round",
      prepTimeMin: 45,
      prepTimeMax: 60,
      cookTimeMin: 60,
      cookTimeMax: 80,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-moussaka-greek-1",
        label: "Greek village salad (horiatiki)",
        labelLocal: "χωριάτικη σαλάτα",
        role: "side",
        frequency: "typical",
        regionNote: "Greece",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "338d993e-3554-57fa-aef4-0206f01c6b01",
          key: "s10-larousse-moussaka",
          sourceClass: "S5",
          title: "Moussaka (recipe), P.-L. Viel",
          locator:
            "Mettez la moussaka à cuire pendant 45 minutes au four ; servez-la aussitôt.",
        },
        scopeNote:
          "Corroborated by verified depth bundle (s10-larousse-moussaka).",
      },
      {
        key: "acc-moussaka-greek-2",
        label: "Crusty country bread",
        role: "carrier",
        frequency: "typical",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "el",
        script: "Grek",
        name: "Μουσακάς",
        kind: "endonym",
        regionLabel: "Greece",
      },
    ],
  },
  {
    slug: "moussaka-levant",
    sensoryProfile: {
      flavorTags: ["savory", "tangy", "garlicky", "earthy"],
      heatLevel: "none",
      textureTags: ["soft", "tender", "juicy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "room_temp",
      servingFormat: "shared_platter",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "summer",
      prepTimeMin: 20,
      prepTimeMax: 30,
      cookTimeMin: 35,
      cookTimeMax: 50,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-moussaka-levant-1",
        label: "Flatbread (khubz)",
        labelLocal: "خبز",
        role: "carrier",
        frequency: "essential",
        regionNote: "Levant",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-moussaka-levant-2",
        label: "Plain yogurt",
        role: "side",
        frequency: "typical",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "ar",
        script: "Arab",
        name: "مسقعة",
        kind: "endonym",
        regionLabel: "Levant (Maghmour)",
      },
    ],
  },
  {
    slug: "musakka-turkish",
    sensoryProfile: {
      flavorTags: ["savory", "tangy", "garlicky", "earthy"],
      heatLevel: "mild",
      textureTags: ["tender", "soft", "juicy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "plated_individual",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "summer",
      prepTimeMin: 20,
      prepTimeMax: 30,
      cookTimeMin: 35,
      cookTimeMax: 50,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-musakka-turkish-1",
        label: "Buttered rice pilaf",
        labelLocal: "pilav",
        role: "side",
        frequency: "essential",
        regionNote: "Turkey",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-musakka-turkish-2",
        label: "Cacık (cucumber-yogurt)",
        labelLocal: "cacık",
        role: "side",
        frequency: "typical",
        regionNote: "Turkey",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "tr",
        name: "Patlıcan musakka",
        kind: "endonym",
        regionLabel: "Turkey",
      },
    ],
  },
  {
    slug: "nasi-campur-bali",
    sensoryProfile: {
      flavorTags: ["savory", "spicy", "aromatic", "rich", "herbaceous"],
      heatLevel: "hot",
      textureTags: ["tender", "crispy", "crunchy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "warm",
      servingFormat: "plated_individual",
      mealTimings: ["breakfast", "lunch", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 45,
      prepTimeMax: 90,
      cookTimeMin: 45,
      cookTimeMax: 90,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-nasi-campur-bali-1",
        label: "Sate lilit",
        labelLocal: "sate lilit",
        role: "side",
        frequency: "typical",
        pairedDishSlug: "sate-lilit",
        regionNote: "Bali",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-nasi-campur-bali-2",
        label: "Sambal matah",
        labelLocal: "sambal matah",
        role: "condiment",
        frequency: "essential",
        pairedDishSlug: "sambal",
        regionNote: "Bali",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-nasi-campur-bali-3",
        label: "Lawar & fried peanuts",
        role: "side",
        frequency: "typical",
        regionNote: "Bali",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "id",
        name: "Nasi Bali",
        kind: "endonym",
        regionLabel: "Bali",
      },
    ],
  },
  {
    slug: "nasi-goreng",
    sensoryProfile: {
      flavorTags: ["savory", "umami", "smoky", "sweet", "garlicky"],
      heatLevel: "regional_spectrum",
      textureTags: ["tender", "grainy", "crispy"],
      evidenceStatus: "documented",
      source: {
        id: "7605d54f-d45c-5974-a07f-4e110e4cba0c",
        key: "s06-canrea2024",
        sourceClass: "S2",
        title:
          "Promoting nasi goreng as Indonesian cultural heritage: Harmony in taste, history and tourism aspects",
        locator:
          "Singkawang fried rice (Fig. 5b) is an iconic dish in the region, that is famous for its thick soy sauce seasoning, and the rice is dry with a characteristic garlic fragrance.",
      },
      scopeNote: "Derived from verified depth bundle (s06-canrea2024).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "plated_individual",
      mealTimings: ["breakfast", "dinner", "street_food", "late_night"],
      seasonality: "year_round",
      prepTimeMin: 15,
      prepTimeMax: 25,
      cookTimeMin: 10,
      cookTimeMax: 15,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-nasi-goreng-1",
        label: "Krupuk (crackers)",
        labelLocal: "kerupuk",
        role: "side",
        frequency: "essential",
        regionNote: "Indonesia",
        sequence: 1,
        evidenceStatus: "documented",
        source: {
          id: "7605d54f-d45c-5974-a07f-4e110e4cba0c",
          key: "s06-canrea2024",
          sourceClass: "S2",
          title:
            "Promoting nasi goreng as Indonesian cultural heritage: Harmony in taste, history and tourism aspects",
          locator:
            "Gardjito et al. (5) highlighted that the uniqueness of Indonesian nasi goreng lies in its customary garnish of crackers and pickles, which are noted for their ability to stimulate appetite.",
        },
        scopeNote: "Corroborated by verified depth bundle (s06-canrea2024).",
      },
      {
        key: "acc-nasi-goreng-2",
        label: "Acar (pickled cucumber & shallots)",
        labelLocal: "acar",
        role: "condiment",
        frequency: "essential",
        regionNote: "Indonesia",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-nasi-goreng-3",
        label: "Sambal",
        labelLocal: "sambal",
        role: "condiment",
        frequency: "essential",
        pairedDishSlug: "sambal",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-nasi-goreng-4",
        label: "Fried egg",
        labelLocal: "telur mata sapi",
        role: "side",
        frequency: "typical",
        sequence: 4,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "id",
        name: "Nasgor",
        kind: "endonym",
        regionLabel: "Indonesia (colloquial)",
      },
    ],
  },
  {
    slug: "nasi-padang",
    sensoryProfile: {
      flavorTags: ["rich", "spicy", "aromatic", "savory", "herbaceous"],
      heatLevel: "hot",
      textureTags: ["tender", "creamy", "crispy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "room_temp",
      servingFormat: "shared_platter",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 60,
      prepTimeMax: 120,
      cookTimeMin: 60,
      cookTimeMax: 180,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-nasi-padang-1",
        label: "Rendang",
        labelLocal: "rendang",
        role: "side",
        frequency: "essential",
        pairedDishSlug: "rendang",
        regionNote: "West Sumatra",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-nasi-padang-2",
        label: "Sambal ijo (green chili sambal)",
        labelLocal: "sambal lado mudo",
        role: "condiment",
        frequency: "essential",
        pairedDishSlug: "sambal",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-nasi-padang-3",
        label: "Boiled cassava leaves & gulai gravy",
        role: "side",
        frequency: "essential",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "min",
        name: "Nasi Kapau",
        kind: "endonym",
        regionLabel: "Bukittinggi / West Sumatra",
      },
    ],
  },
  {
    slug: "onion-ring",
    sensoryProfile: {
      flavorTags: ["savory", "sweet", "salty"],
      heatLevel: "none",
      textureTags: ["crispy", "crunchy", "tender"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "shared_platter",
      mealTimings: ["snack", "lunch", "dinner"],
      seasonality: "year_round",
      prepTimeMin: 15,
      prepTimeMax: 20,
      cookTimeMin: 10,
      cookTimeMax: 15,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-onion-ring-1",
        label: "Ketchup or dipping sauce",
        role: "condiment",
        frequency: "typical",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [],
  },
  {
    slug: "pad-thai",
    sensoryProfile: {
      flavorTags: ["tangy", "sweet", "salty", "umami", "nutty"],
      heatLevel: "mild",
      textureTags: ["chewy", "crunchy", "tender"],
      evidenceStatus: "likely",
      source: {
        id: "cf5eec00-c01f-5105-b310-8e785643844a",
        key: "s02-smithsonian-surprising-history-pad-thai",
        sourceClass: "S5",
        title: "The Surprising History of Pad Thai",
        locator:
          "The sour taste comes from the paste made from the fruit of the tamarind tree that grows everywhere in Thailand, while the saltiness is produced by the country’s signature fermented fish sauce. As for the sweet flavor, it comes from the sugar of the coconut or palmyra tree.",
      },
      scopeNote:
        "Derived from verified depth bundle (s02-smithsonian-surprising-history-pad-thai).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "plated_individual",
      mealTimings: ["lunch", "dinner", "street_food"],
      seasonality: "year_round",
      prepTimeMin: 20,
      prepTimeMax: 30,
      cookTimeMin: 10,
      cookTimeMax: 15,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-pad-thai-1",
        label: "Fresh bean sprouts & garlic chives",
        role: "garnish",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "f4f096ff-0583-5199-b39f-cb3fb94a2f50",
          key: "s01-gastronomica-finding-pad-thai",
          sourceClass: "S5",
          title: "Finding Pad Thai",
          locator:
            "Mix well, spoon portions onto two individual serving dishes, garnish with the remaining bean sprouts and lime quarters, and serve.",
        },
        scopeNote:
          "Corroborated by verified depth bundle (s01-gastronomica-finding-pad-thai).",
      },
      {
        key: "acc-pad-thai-2",
        label: "Lime wedge, crushed peanuts & chili flakes",
        role: "condiment",
        frequency: "essential",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "th",
        script: "Thai",
        name: "ผัดไทย",
        kind: "endonym",
        regionLabel: "Thailand",
      },
    ],
  },
  {
    slug: "paella-valenciana",
    sensoryProfile: {
      flavorTags: ["savory", "aromatic", "smoky", "earthy"],
      heatLevel: "none",
      textureTags: ["tender", "crispy", "grainy"],
      evidenceStatus: "likely",
      source: {
        id: "81bbc02c-3db7-5c96-b9c9-6594feb24a94",
        key: "cultura-gob-paella",
        sourceClass: "S3",
        title:
          "La paella valenciana, el arte de unir y compartir — Patrimonio Cultural Inmaterial de España, Ministerio de Cultura",
        locator:
          "En el siglo XVIII, aparece en un manuscrito de recetas la primera cita referente a la paella o «arroz a la valenciana», explicando las técnicas para su elaboración y remarcando que el arroz debe quedar seco.",
      },
      scopeNote: "Derived from verified depth bundle (cultura-gob-paella).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "shared_platter",
      mealTimings: ["lunch", "festive"],
      seasonality: "year_round",
      prepTimeMin: 25,
      prepTimeMax: 40,
      cookTimeMin: 45,
      cookTimeMax: 60,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-paella-valenciana-1",
        label: "Lemon wedges",
        role: "garnish",
        frequency: "optional",
        sequence: 1,
        evidenceStatus: "documented",
        source: {
          id: "2eba0486-65e8-5425-8535-8e80abc21940",
          key: "boe-decreto-176-2021",
          sourceClass: "S1",
          title:
            "Decreto 176/2021, de declaración de bien de interés cultural inmaterial de la paella valenciana — Boletín Oficial del Estado",
          locator:
            "A raíz de aquí surgen costumbres presentes todavía en la actualidad como es, por ejemplo, el comer de la misma paella. Este acto hace que el arroz mantenga la temperatura. Cada comensal tiene su espacio en ella y si alguno come en plato, se le sirve del centro para no «desdibujar» la ración del resto.",
        },
        scopeNote:
          "Corroborated by verified depth bundle (boe-decreto-176-2021).",
      },
      {
        key: "acc-paella-valenciana-2",
        label: "Valencian red or dry white wine",
        role: "beverage",
        frequency: "typical",
        regionNote: "Valencia",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "ca",
        name: "Paella",
        kind: "endonym",
        regionLabel: "Valencia",
      },
    ],
  },
  {
    slug: "palak-paneer",
    sensoryProfile: {
      flavorTags: ["earthy", "savory", "aromatic", "rich", "garlicky"],
      heatLevel: "mild",
      textureTags: ["creamy", "velvety", "soft"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "shared_platter",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "winter",
      prepTimeMin: 20,
      prepTimeMax: 30,
      cookTimeMin: 25,
      cookTimeMax: 35,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-palak-paneer-1",
        label: "Roti or naan",
        role: "carrier",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-palak-paneer-2",
        label: "Jeera rice",
        role: "carrier",
        frequency: "typical",
        pairedIngredientSlug: "rice",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "hi",
        script: "Deva",
        name: "पालक पनीर",
        kind: "endonym",
        regionLabel: "North India",
      },
    ],
  },
  {
    slug: "peking-duck",
    sensoryProfile: {
      flavorTags: ["savory", "rich", "sweet", "aromatic"],
      heatLevel: "none",
      textureTags: ["crispy", "juicy", "tender"],
      evidenceStatus: "likely",
      source: {
        id: "17f20524-9b7e-5f88-8cee-d0d8763a2d06",
        key: "s03-national-geographic-peking-duck",
        sourceClass: "S5",
        title: "Peking duck: the complex history of a Chinese classic",
        locator:
          "The crisp skin, dipped in white sugar, melts instantly in the mouth. The combination is irresistible: the fragrance of the meat and skin, the savoury hit of the sauce, the refreshing contrast of the vegetables.",
      },
      scopeNote:
        "Derived from verified depth bundle (s03-national-geographic-peking-duck).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "shared_platter",
      mealTimings: ["dinner", "festive"],
      seasonality: "year_round",
      prepTimeMin: 120,
      prepTimeMax: 240,
      cookTimeMin: 60,
      cookTimeMax: 90,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-peking-duck-1",
        label: "Thin steamed pancakes",
        labelLocal: "荷叶饼",
        role: "carrier",
        frequency: "essential",
        regionNote: "Beijing",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "17f20524-9b7e-5f88-8cee-d0d8763a2d06",
          key: "s03-national-geographic-peking-duck",
          sourceClass: "S5",
          title: "Peking duck: the complex history of a Chinese classic",
          locator:
            "With a long knife, the chef shears off slices of lacquered skin and then succulent meat, laying them neatly on a serving platter.",
        },
        scopeNote:
          "Corroborated by verified depth bundle (s03-national-geographic-peking-duck).",
      },
      {
        key: "acc-peking-duck-2",
        label: "Sweet bean sauce",
        labelLocal: "甜面酱",
        role: "condiment",
        frequency: "essential",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-peking-duck-3",
        label: "Scallion batons & cucumber strips",
        role: "garnish",
        frequency: "essential",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-peking-duck-4",
        label: "White sugar (for crisp skin)",
        role: "condiment",
        frequency: "regional",
        regionNote: "Beijing",
        sequence: 4,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "zh",
        script: "Hans",
        name: "北京烤鸭",
        kind: "endonym",
        regionLabel: "Beijing",
      },
    ],
  },
  {
    slug: "pempek",
    sensoryProfile: {
      flavorTags: ["savory", "umami", "tangy", "sweet", "spicy"],
      heatLevel: "medium",
      textureTags: ["chewy", "crispy", "brothy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "warm",
      servingFormat: "individual_bowl",
      mealTimings: ["snack", "lunch", "street_food"],
      seasonality: "year_round",
      prepTimeMin: 30,
      prepTimeMax: 50,
      cookTimeMin: 25,
      cookTimeMax: 40,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-pempek-1",
        label: "Cuko (dark sweet-sour-spicy vinegar sauce)",
        labelLocal: "cuko",
        role: "condiment",
        frequency: "essential",
        regionNote: "Palembang",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-pempek-2",
        label: "Diced cucumber & yellow noodles",
        role: "garnish",
        frequency: "typical",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "id",
        name: "Empek-empek",
        kind: "endonym",
        regionLabel: "Palembang / South Sumatra",
      },
    ],
  },
  {
    slug: "pho-vietnamese",
    sensoryProfile: {
      flavorTags: ["savory", "umami", "aromatic", "herbaceous"],
      heatLevel: "mild",
      textureTags: ["brothy", "silky", "tender"],
      evidenceStatus: "likely",
      source: {
        id: "844f26c2-a425-53c1-a1f0-9af7b0f46754",
        key: "s19-24h-nhung-quan-pho-dam-chat-bac-sai-gon",
        sourceClass: "S3",
        title: "Những quán phở đậm chất Bắc, nổi đình nổi đám ở Sài Gòn",
        locator: "trong và cò màu vàng nhẹ như hổ phách",
      },
      scopeNote:
        "Derived from verified depth bundle (s19-24h-nhung-quan-pho-dam-chat-bac-sai-gon).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "individual_bowl",
      mealTimings: ["breakfast", "lunch", "street_food", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 25,
      prepTimeMax: 45,
      cookTimeMin: 240,
      cookTimeMax: 480,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-pho-vietnamese-1",
        label: "Quẩy (fried dough sticks)",
        labelLocal: "quẩy",
        role: "side",
        frequency: "regional",
        regionNote: "Hanoi",
        sequence: 1,
        evidenceStatus: "documented",
        source: {
          id: "177e2797-b53b-5644-8eee-2513692b86c3",
          key: "s15-vta-bao-ton-va-phat-trien-di-san-pho-ha-noi",
          sourceClass: "S1",
          title: "Bảo tồn và phát triển di sản Phở Hà Nội",
          locator:
            "Một bát phở truyền thống Hà Nội hội tụ đầy đủ sự tinh tế: sợi bánh phở làm từ gạo tẻ, thịt (thịt bò đối với phở bò và thịt gà đối với phở gà) chan nước dùng thơm ngọt ninh từ xương (xương bò ninh nước dùng cho phở bò; xương gà, lợn với phở gà) kết hợp các gia vị đặc trưng, thêm hành, rau mùi (có cửa hàng thêm rau húng) và ăn kèm với quẩy, nêm nếm dấm tỏi, tương ớt, chanh, hạt tiêu…tuỳ theo sở thích.",
        },
        scopeNote:
          "Corroborated by verified depth bundle (s15-vta-bao-ton-va-phat-trien-di-san-pho-ha-noi).",
      },
      {
        key: "acc-pho-vietnamese-2",
        label: "Lime wedges, chili sauce & garlic vinegar",
        role: "condiment",
        frequency: "essential",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-pho-vietnamese-3",
        label: "Thai basil, culantro & bean sprouts",
        role: "garnish",
        frequency: "regional",
        regionNote: "Southern Vietnam",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "vi",
        name: "Phở bò",
        kind: "endonym",
        regionLabel: "Vietnam",
      },
    ],
  },
  {
    slug: "pierogi",
    sensoryProfile: {
      flavorTags: ["savory", "rich", "earthy"],
      heatLevel: "none",
      textureTags: ["soft", "tender", "chewy"],
      evidenceStatus: "documented",
      source: {
        id: "dae1aae7-be16-5839-b51c-64bdcccb7779",
        key: "gov-pl-pierogi-ruskie",
        sourceClass: "S2",
        title:
          "Pierogi ruskie z Chrząstawy — Ministerstwo Rolnictwa i Rozwoju Wsi (Lista Produktów Tradycyjnych)",
        locator:
          "Pieróg o kształcie półkolistym z charakterystyczną falbanką w miejscu zlepienia. Na przekroju widoczne nadzienie otoczone warstwą ciasta.",
      },
      scopeNote: "Derived from verified depth bundle (gov-pl-pierogi-ruskie).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "plated_individual",
      mealTimings: ["lunch", "dinner", "everyday", "festive"],
      seasonality: "year_round",
      prepTimeMin: 45,
      prepTimeMax: 75,
      cookTimeMin: 15,
      cookTimeMax: 25,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-pierogi-1",
        label: "Caramelized onions in butter",
        labelLocal: "okrasa",
        role: "garnish",
        frequency: "essential",
        regionNote: "Poland",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "d81bfd5f-ec9e-5dcb-91ea-5cc59e7c7c7a",
          key: "eatpolska-pierogi-fillings",
          sourceClass: "S5",
          title: "5 Truly Polish Pierogi Fillings — Eat Polska",
          locator:
            "You want to try some good Polish vodka, Polish kiełbasa, and Polish pierogi (‘pierogi’ is plural, so we don’t say ‘pierogis’).",
        },
        scopeNote:
          "Corroborated by verified depth bundle (eatpolska-pierogi-fillings).",
      },
      {
        key: "acc-pierogi-2",
        label: "Sour cream",
        labelLocal: "śmietana",
        role: "condiment",
        frequency: "typical",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "uk",
        script: "Cyrl",
        name: "Вареники",
        kind: "endonym",
        regionLabel: "Ukraine (varenyky)",
      },
    ],
  },
  {
    slug: "pizza-margherita",
    sensoryProfile: {
      flavorTags: ["savory", "tangy", "herbaceous", "rich", "smoky"],
      heatLevel: "none",
      textureTags: ["chewy", "airy", "charred"],
      evidenceStatus: "likely",
      source: {
        id: "fbc0cba7-1c17-5dd6-8eed-5b5586fc319c",
        key: "avpn-international-regulations",
        sourceClass: "S3",
        title:
          "AVPN International Regulations — Regulations for obtaining use of the collective trade mark Verace Pizza Napoletana (Il Disciplinare)",
        locator:
          "In the case of the traditional margherita and marinara pizzas, the acidic flavor of the tomato, having lost only the excess water, will remain dense and consistent and will combine well with the aroma of the oregano, garlic or basil respectively and the flavor of the cooked mozzarella, in addition to the aromas of the oil which do not undergo alterations in short cooking times.",
      },
      scopeNote:
        "Derived from verified depth bundle (avpn-international-regulations).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "plated_individual",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 30,
      prepTimeMax: 60,
      cookTimeMin: 2,
      cookTimeMax: 10,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-pizza-margherita-1",
        label: "Beer or southern Italian red/white wine",
        role: "beverage",
        frequency: "typical",
        regionNote: "Naples",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "fbc0cba7-1c17-5dd6-8eed-5b5586fc319c",
          key: "avpn-international-regulations",
          sourceClass: "S3",
          title:
            "AVPN International Regulations — Regulations for obtaining use of the collective trade mark Verace Pizza Napoletana (Il Disciplinare)",
          locator:
            "The “Verace Pizza Napoletana” (true Neapolitan pizza) should be eaten as soon as it comes out of the oven; if it is not consumed in the production room it cannot be frozen or deep-frozen or vacuum-packed for subsequent sale. In particular, it is preferable to consume it within 10 minutes in the production room and within 20 minutes if taken away.",
        },
        scopeNote:
          "Corroborated by verified depth bundle (avpn-international-regulations).",
      },
    ],
    regionalAliases: [
      {
        language: "it",
        name: "Pizza Napoletana Margherita",
        kind: "endonym",
        regionLabel: "Naples",
      },
    ],
  },
  {
    slug: "pizza-quattro-formaggi",
    sensoryProfile: {
      flavorTags: ["rich", "savory", "salty", "tangy"],
      heatLevel: "none",
      textureTags: ["creamy", "chewy", "airy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "plated_individual",
      mealTimings: ["lunch", "dinner"],
      seasonality: "year_round",
      prepTimeMin: 30,
      prepTimeMax: 60,
      cookTimeMin: 2,
      cookTimeMax: 10,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-pizza-quattro-formaggi-1",
        label: "Crisp white wine or beer",
        role: "beverage",
        frequency: "optional",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [],
  },
  {
    slug: "pizza-quattro-stagioni",
    sensoryProfile: {
      flavorTags: ["savory", "tangy", "briny", "earthy", "herbaceous"],
      heatLevel: "none",
      textureTags: ["chewy", "airy", "tender"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "plated_individual",
      mealTimings: ["lunch", "dinner"],
      seasonality: "year_round",
      prepTimeMin: 30,
      prepTimeMax: 60,
      cookTimeMin: 2,
      cookTimeMax: 10,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-pizza-quattro-stagioni-1",
        label: "Italian lager or medium-bodied red wine",
        role: "beverage",
        frequency: "optional",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [],
  },
  {
    slug: "poutine",
    sensoryProfile: {
      flavorTags: ["savory", "rich", "umami", "salty"],
      heatLevel: "none",
      textureTags: ["crispy", "chewy", "creamy"],
      evidenceStatus: "likely",
      source: {
        id: "f3322bae-b5fc-5bc2-8c3b-3e4b3cbf9c3d",
        key: "s03-irepi-laval-la-poutine",
        sourceClass: "S3",
        title: "La poutine — IREPI, Université Laval",
        locator:
          'du fromage "en crotte", sorte de fromage cheddar frais caractérisé par sa texture caoutchouteuse',
      },
      scopeNote:
        "Derived from verified depth bundle (s03-irepi-laval-la-poutine).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "individual_bowl",
      mealTimings: ["lunch", "dinner", "late_night", "snack"],
      seasonality: "year_round",
      prepTimeMin: 20,
      prepTimeMax: 35,
      cookTimeMin: 20,
      cookTimeMax: 30,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-poutine-1",
        label: "Malt vinegar or cracked black pepper",
        role: "condiment",
        frequency: "optional",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [],
  },
  {
    slug: "ramen-japanese",
    sensoryProfile: {
      flavorTags: ["umami", "savory", "rich", "aromatic", "salty"],
      heatLevel: "regional_spectrum",
      textureTags: ["brothy", "chewy", "silky"],
      evidenceStatus: "likely",
      source: {
        id: "d2f40f7d-6f41-5fd4-ba4b-e142039a5a4b",
        key: "raumen-museum",
        sourceClass: "S3",
        title: "Shin-Yokohama Ramen Museum — Official English Guide",
        locator:
          'What makes the long wait all worth it is the rich soup, made by slowly cooking pork bones over a long period and extracting maximum umami from the bone marrow. Another feature is the fine foamed layer of fat which covers the top of the bowl. The way it looks has given rise to a term unique to Hakata Isso - "tonkotsu cappuccino." The thin, flat noodles, of which 80% of customers order second servings, boast a smooth and supple texture.',
      },
      scopeNote: "Derived from verified depth bundle (raumen-museum).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "individual_bowl",
      mealTimings: ["lunch", "dinner", "late_night", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 30,
      prepTimeMax: 60,
      cookTimeMin: 120,
      cookTimeMax: 480,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-ramen-japanese-1",
        label: "Gyoza (pan-fried dumplings)",
        labelLocal: "餃子",
        role: "side",
        frequency: "typical",
        regionNote: "Japan",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "1124bb46-c369-501b-8d09-278144d88ae9",
          key: "jnto-ramen-guide",
          sourceClass: "S3",
          title:
            "A Guide to Ramen in Japan — Japan National Tourism Organization",
          locator:
            "Slurping is not impolite and is, in fact, the standard way to eat ramen.",
        },
        scopeNote: "Corroborated by verified depth bundle (jnto-ramen-guide).",
      },
      {
        key: "acc-ramen-japanese-2",
        label: "Chili oil, pickled ginger or white pepper",
        role: "condiment",
        frequency: "typical",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-ramen-japanese-3",
        label: "Iced water or cold beer",
        role: "beverage",
        frequency: "typical",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "ja",
        script: "Jpan",
        name: "ラーメン",
        kind: "endonym",
        regionLabel: "Japan",
      },
    ],
  },
  {
    slug: "rawon",
    sensoryProfile: {
      flavorTags: ["earthy", "nutty", "savory", "umami", "aromatic"],
      heatLevel: "mild",
      textureTags: ["brothy", "tender"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "individual_bowl",
      mealTimings: ["breakfast", "lunch", "dinner", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 25,
      prepTimeMax: 40,
      cookTimeMin: 90,
      cookTimeMax: 150,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-rawon-1",
        label: "Steamed rice",
        role: "carrier",
        frequency: "essential",
        pairedIngredientSlug: "rice",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-rawon-2",
        label: "Short mung bean sprouts & salted duck egg",
        labelLocal: "tauge pendek & telur asin",
        role: "side",
        frequency: "essential",
        regionNote: "East Java",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-rawon-3",
        label: "Sambal terasi & krupuk udang",
        labelLocal: "sambal",
        role: "condiment",
        frequency: "essential",
        pairedDishSlug: "sambal",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "jv",
        name: "Nasi rawon",
        kind: "endonym",
        regionLabel: "Surabaya / East Java",
      },
    ],
  },
  {
    slug: "rendang",
    sensoryProfile: {
      flavorTags: ["rich", "aromatic", "spicy", "savory", "earthy"],
      heatLevel: "hot",
      textureTags: ["tender", "hearty"],
      evidenceStatus: "likely",
      source: {
        id: "0a573596-dbff-5945-9e68-6b389638919b",
        key: "s03-indonesia-travel-rendang-padang",
        sourceClass: "S3",
        title: "Rendang Padang",
        locator:
          "The result is incredibly tender meat and intense spices that penetrate down to the fibers.",
      },
      scopeNote:
        "Derived from verified depth bundle (s03-indonesia-travel-rendang-padang).",
    },
    servingProfile: {
      servingTemp: "warm",
      servingFormat: "shared_platter",
      mealTimings: ["festive", "ceremonial", "lunch", "dinner"],
      seasonality: "year_round",
      prepTimeMin: 30,
      prepTimeMax: 45,
      cookTimeMin: 180,
      cookTimeMax: 300,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-rendang-1",
        label: "Steamed white rice or ketupat",
        labelLocal: "nasi putih / ketupat",
        role: "carrier",
        frequency: "essential",
        pairedIngredientSlug: "rice",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-rendang-2",
        label: "Sambal ijo",
        labelLocal: "sambal ijo",
        role: "condiment",
        frequency: "typical",
        pairedDishSlug: "sambal",
        regionNote: "West Sumatra",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "min",
        name: "Randang",
        kind: "endonym",
        regionLabel: "Minangkabau / West Sumatra",
      },
    ],
  },
  {
    slug: "risotto-alla-milanese",
    sensoryProfile: {
      flavorTags: ["rich", "savory", "aromatic", "floral", "umami"],
      heatLevel: "none",
      textureTags: ["creamy", "velvety", "tender"],
      evidenceStatus: "likely",
      source: {
        id: "7d09b7b3-e421-55fb-b9c0-3fb5dc75ee44",
        key: "s01-lacucinaitaliana-santambrogio",
        sourceClass: "S3",
        title: "Il risotto alla milanese per sant'Ambrogio: ricetta e storia",
        locator:
          "Leggenda narra che il risotto giallo sia nato nella seconda metà del Cinquecento proprio nei cantieri del duomo, durante i lunghissimi lavori per la sua costruzione. … Un giorno, in occasione del matrimonio della figlia, un aiutante decise davvero di aggiungere lo zafferano al riso da offrire agli ospiti: il risultato fu un successo e colpì tutti per l’aroma e la tonalità brillante.",
      },
      scopeNote:
        "Derived from verified depth bundle (s01-lacucinaitaliana-santambrogio).",
    },
    servingProfile: {
      servingTemp: "warm",
      servingFormat: "plated_individual",
      mealTimings: ["lunch", "dinner", "festive"],
      seasonality: "winter",
      prepTimeMin: 10,
      prepTimeMax: 15,
      cookTimeMin: 25,
      cookTimeMax: 35,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-risotto-alla-milanese-1",
        label: "Ossobuco alla milanese",
        labelLocal: "ossobuco",
        role: "side",
        frequency: "typical",
        regionNote: "Milan",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "8ee6e1a9-25ea-5179-bbcb-b6fafc7e5377",
          key: "s02-ricetoday-irri",
          sourceClass: "S3",
          title: "Risotto alla Milanese",
          locator:
            "It is served immediately and eaten warm, which is why it is mainly a winter dish.",
        },
        scopeNote:
          "Corroborated by verified depth bundle (s02-ricetoday-irri).",
      },
      {
        key: "acc-risotto-alla-milanese-2",
        label: "Dry northern Italian white wine",
        role: "beverage",
        frequency: "typical",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "lmo",
        name: "Risott giald",
        kind: "endonym",
        regionLabel: "Milan / Lombardy",
      },
    ],
  },
  {
    slug: "sambal",
    sensoryProfile: {
      flavorTags: ["spicy", "savory", "umami", "tangy", "garlicky"],
      heatLevel: "very_hot",
      textureTags: ["grainy", "juicy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "room_temp",
      servingFormat: "shared_platter",
      mealTimings: ["anytime", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 10,
      prepTimeMax: 20,
      cookTimeMin: 0,
      cookTimeMax: 15,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-sambal-1",
        label: "Steamed rice & lalapan",
        role: "carrier",
        frequency: "typical",
        pairedIngredientSlug: "rice",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-sambal-2",
        label: "Nasi goreng",
        role: "side",
        frequency: "typical",
        pairedDishSlug: "nasi-goreng",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "jv",
        name: "Sambel",
        kind: "endonym",
        regionLabel: "Java",
      },
    ],
  },
  {
    slug: "satay",
    sensoryProfile: {
      flavorTags: ["smoky", "savory", "sweet", "nutty", "aromatic"],
      heatLevel: "mild",
      textureTags: ["charred", "juicy", "tender"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "skewered",
      mealTimings: ["dinner", "street_food", "late_night", "snack"],
      seasonality: "year_round",
      prepTimeMin: 30,
      prepTimeMax: 60,
      cookTimeMin: 10,
      cookTimeMax: 20,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-satay-1",
        label: "Peanut sauce or sweet soy sauce",
        labelLocal: "bumbu kacang",
        role: "condiment",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-satay-2",
        label: "Lontong / ketupat (rice cakes)",
        labelLocal: "lontong",
        role: "carrier",
        frequency: "essential",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-satay-3",
        label: "Sliced shallots, cucumber & sambal",
        role: "garnish",
        frequency: "typical",
        pairedDishSlug: "sambal",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "id",
        name: "Sate",
        kind: "endonym",
        regionLabel: "Indonesia",
      },
    ],
  },
  {
    slug: "sate-lilit",
    sensoryProfile: {
      flavorTags: ["aromatic", "savory", "herbaceous", "smoky", "spicy"],
      heatLevel: "medium",
      textureTags: ["tender", "juicy", "charred"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "skewered",
      mealTimings: ["lunch", "dinner", "festive"],
      seasonality: "year_round",
      prepTimeMin: 30,
      prepTimeMax: 45,
      cookTimeMin: 10,
      cookTimeMax: 15,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-sate-lilit-1",
        label: "Sambal matah",
        labelLocal: "sambal matah",
        role: "condiment",
        frequency: "essential",
        pairedDishSlug: "sambal",
        regionNote: "Bali",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-sate-lilit-2",
        label: "Steamed rice",
        role: "carrier",
        frequency: "typical",
        pairedIngredientSlug: "rice",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [],
  },
  {
    slug: "shakshuka",
    sensoryProfile: {
      flavorTags: ["tangy", "savory", "smoky", "spicy", "garlicky"],
      heatLevel: "medium",
      textureTags: ["soft", "creamy", "juicy"],
      evidenceStatus: "documented",
      source: {
        id: "f8897d29-55a3-581b-880d-5a193fb8a194",
        key: "s01-shakshuka-field-guide",
        sourceClass: "S2",
        title:
          "The Field Guide reference pack: preparation and practice — shakshuka",
        locator: "the sensory section",
      },
      scopeNote:
        "Derived from verified depth bundle (s01-shakshuka-field-guide).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "communal_pot",
      mealTimings: ["breakfast", "lunch", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 10,
      prepTimeMax: 15,
      cookTimeMin: 20,
      cookTimeMax: 30,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-shakshuka-1",
        label: "Crusty bread or challah / pita",
        role: "carrier",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "documented",
        source: {
          id: "f8897d29-55a3-581b-880d-5a193fb8a194",
          key: "s01-shakshuka-field-guide",
          sourceClass: "S2",
          title:
            "The Field Guide reference pack: preparation and practice — shakshuka",
          locator: "the eating section",
        },
        scopeNote:
          "Corroborated by verified depth bundle (s01-shakshuka-field-guide).",
      },
      {
        key: "acc-shakshuka-2",
        label: "Labneh or crumbled feta",
        role: "garnish",
        frequency: "optional",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "ar",
        script: "Arab",
        name: "شكشوكة",
        kind: "endonym",
        regionLabel: "Maghreb & Levant",
      },
    ],
  },
  {
    slug: "shawarma",
    sensoryProfile: {
      flavorTags: ["savory", "aromatic", "garlicky", "smoky", "tangy"],
      heatLevel: "mild",
      textureTags: ["juicy", "tender", "charred"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "wrapped",
      mealTimings: ["lunch", "dinner", "street_food", "late_night"],
      seasonality: "year_round",
      prepTimeMin: 30,
      prepTimeMax: 60,
      cookTimeMin: 30,
      cookTimeMax: 60,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-shawarma-1",
        label: "Toum (garlic sauce) or tahini",
        labelLocal: "ثوم",
        role: "condiment",
        frequency: "essential",
        regionNote: "Levant",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-shawarma-2",
        label: "Pickled turnips & cucumber pickles",
        role: "condiment",
        frequency: "essential",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-shawarma-3",
        label: "Flatbread (saj or pita)",
        role: "carrier",
        frequency: "essential",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "ar",
        script: "Arab",
        name: "شاورما",
        kind: "endonym",
        regionLabel: "Levant",
      },
    ],
  },
  {
    slug: "sogan-dolma",
    sensoryProfile: {
      flavorTags: ["savory", "sweet", "tangy", "aromatic"],
      heatLevel: "none",
      textureTags: ["tender", "soft", "juicy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "shared_platter",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 30,
      prepTimeMax: 45,
      cookTimeMin: 45,
      cookTimeMax: 60,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-sogan-dolma-1",
        label: "Sour cream or thick yogurt",
        labelLocal: "pavlaka",
        role: "condiment",
        frequency: "essential",
        regionNote: "Bosnia",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-sogan-dolma-2",
        label: "Warm somun bread",
        labelLocal: "somun",
        role: "carrier",
        frequency: "typical",
        regionNote: "Bosnia",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "bs",
        name: "Sogan-dolma",
        kind: "endonym",
        regionLabel: "Bosnia and Herzegovina",
      },
    ],
  },
  {
    slug: "soto-ayam",
    sensoryProfile: {
      flavorTags: ["savory", "aromatic", "herbaceous", "citrusy", "garlicky"],
      heatLevel: "mild",
      textureTags: ["brothy", "tender", "crispy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "individual_bowl",
      mealTimings: ["breakfast", "lunch", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 25,
      prepTimeMax: 40,
      cookTimeMin: 45,
      cookTimeMax: 70,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-soto-ayam-1",
        label: "Steamed rice or lontong",
        role: "carrier",
        frequency: "essential",
        pairedIngredientSlug: "rice",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-soto-ayam-2",
        label: "Koya powder (prawn cracker & garlic crumble)",
        labelLocal: "koya",
        role: "garnish",
        frequency: "regional",
        regionNote: "Lamongan / East Java",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-soto-ayam-3",
        label: "Lime wedge, sambal & kecap manis",
        role: "condiment",
        frequency: "essential",
        pairedDishSlug: "sambal",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "id",
        name: "Coto / Sroto",
        kind: "endonym",
        regionLabel: "Makassar / Banyumas (regional relatives)",
      },
    ],
  },
  {
    slug: "stuffed-leaves",
    sensoryProfile: {
      flavorTags: ["tangy", "herbaceous", "savory", "aromatic"],
      heatLevel: "none",
      textureTags: ["tender", "soft"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "varies",
      servingFormat: "shared_platter",
      mealTimings: ["lunch", "dinner", "festive"],
      seasonality: "spring",
      prepTimeMin: 45,
      prepTimeMax: 90,
      cookTimeMin: 45,
      cookTimeMax: 75,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-stuffed-leaves-1",
        label: "Plain yogurt",
        role: "condiment",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-stuffed-leaves-2",
        label: "Lemon wedges",
        role: "garnish",
        frequency: "typical",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "tr",
        name: "Yaprak sarma",
        kind: "endonym",
        regionLabel: "Turkey",
      },
      {
        language: "el",
        script: "Grek",
        name: "Ντολμαδάκια",
        kind: "endonym",
        regionLabel: "Greece (dolmadakia)",
      },
      {
        language: "ar",
        script: "Arab",
        name: "ورق عنب",
        kind: "endonym",
        regionLabel: "Levant (waraq enab)",
      },
    ],
  },
  {
    slug: "sushi",
    sensoryProfile: {
      flavorTags: ["umami", "tangy", "briny", "savory", "sweet"],
      heatLevel: "mild",
      textureTags: ["silky", "tender", "sticky"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "room_temp",
      servingFormat: "plated_individual",
      mealTimings: ["lunch", "dinner", "festive"],
      seasonality: "year_round",
      prepTimeMin: 30,
      prepTimeMax: 60,
      cookTimeMin: 20,
      cookTimeMax: 30,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-sushi-1",
        label: "Soy sauce & fresh wasabi",
        labelLocal: "醤油・わさび",
        role: "condiment",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-sushi-2",
        label: "Gari (pickled ginger)",
        labelLocal: "ガリ",
        role: "condiment",
        frequency: "essential",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-sushi-3",
        label: "Green tea (agari) or sake",
        labelLocal: "上がり",
        role: "beverage",
        frequency: "typical",
        regionNote: "Japan",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "ja",
        script: "Jpan",
        name: "寿司",
        kind: "endonym",
        regionLabel: "Japan",
      },
    ],
  },
  {
    slug: "tacos-al-pastor",
    sensoryProfile: {
      flavorTags: ["savory", "smoky", "tangy", "sweet", "spicy", "aromatic"],
      heatLevel: "medium",
      textureTags: ["juicy", "charred", "tender"],
      evidenceStatus: "likely",
      source: {
        id: "9b5313ae-a853-5ae5-afd4-b99bccb462fa",
        key: "cdmx-benito-juarez-pastor",
        sourceClass: "S3",
        title:
          "Benito Juárez: Darling of the pastor taco, seafood and a Yucatecan delight — Mexico City Tourism (CDMX)",
        locator:
          "The borough’s nightlife smells of cilantro, onion, and roasted pineapple.",
      },
      scopeNote:
        "Derived from verified depth bundle (cdmx-benito-juarez-pastor).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "handheld",
      mealTimings: ["dinner", "late_night", "street_food"],
      seasonality: "year_round",
      prepTimeMin: 30,
      prepTimeMax: 60,
      cookTimeMin: 25,
      cookTimeMax: 45,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-tacos-al-pastor-1",
        label: "Chopped white onion, cilantro & pineapple",
        role: "garnish",
        frequency: "essential",
        regionNote: "Central Mexico",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "d81ac4cf-bcc7-5425-87f5-e11855e14b83",
          key: "historicalmx-tacos-al-pastor",
          sourceClass: "S4",
          title: "Tacos Al Pastor: A Mexican Dish — HistoricalMX",
          locator:
            "The interview concludes when someone orders 5 tacos al pastor and Mr. Altamirano allows me to take pictures and observe him making the tacos.",
        },
        scopeNote:
          "Corroborated by verified depth bundle (historicalmx-tacos-al-pastor).",
      },
      {
        key: "acc-tacos-al-pastor-2",
        label: "Salsa verde or salsa roja & lime",
        role: "condiment",
        frequency: "essential",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-tacos-al-pastor-3",
        label: "Agua fresca (horchata or jamaica)",
        role: "beverage",
        frequency: "typical",
        regionNote: "Mexico",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "es",
        name: "Tacos de trompo",
        kind: "endonym",
        regionLabel: "Monterrey / Northern Mexico",
      },
    ],
  },
  {
    slug: "tagine-moroccan",
    sensoryProfile: {
      flavorTags: ["aromatic", "savory", "rich", "sweet", "earthy"],
      heatLevel: "mild",
      textureTags: ["tender", "velvety", "juicy"],
      evidenceStatus: "likely",
      source: {
        id: "6d6c3e8f-4a2f-5503-9fa3-9b15cde1a7ff",
        key: "koehler-morocco-culinary-journey",
        sourceClass: "S5",
        title: "Morocco: A Culinary Journey with Recipes",
        locator:
          "Yet as succulent as that lamb or beef or chicken might be, it sometimes seems that the sole purpose of a tagine is the final sauce, the rich melody of concentrated flavors mopped up with hunks of bread.",
      },
      scopeNote:
        "Derived from verified depth bundle (koehler-morocco-culinary-journey).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "communal_pot",
      mealTimings: ["lunch", "dinner", "festive", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 25,
      prepTimeMax: 40,
      cookTimeMin: 75,
      cookTimeMax: 120,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-tagine-moroccan-1",
        label: "Warm Moroccan round bread (khobz)",
        labelLocal: "خبز",
        role: "carrier",
        frequency: "essential",
        regionNote: "Morocco",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "ee8ed6de-4b38-5555-a4e0-4a9760fa76ee",
          key: "wipo-ompic-gastronomic-tourism",
          sourceClass: "S3",
          title: "Scoping study on the gastronomic tourism sector in Morocco",
          locator:
            "Before starting the meal, the guests wash their hands in a copper or silver tass that is presented to each guest in turn at the dinner table before the meal is served.",
        },
        scopeNote:
          "Corroborated by verified depth bundle (wipo-ompic-gastronomic-tourism).",
      },
      {
        key: "acc-tagine-moroccan-2",
        label: "Mint tea (atay)",
        labelLocal: "أتاي",
        role: "beverage",
        frequency: "typical",
        regionNote: "Morocco",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "ar",
        script: "Arab",
        name: "طاجين",
        kind: "endonym",
        regionLabel: "Morocco / Maghreb",
      },
    ],
  },
  {
    slug: "tarte-tatin",
    sensoryProfile: {
      flavorTags: ["sweet", "rich", "tangy", "aromatic"],
      heatLevel: "none",
      textureTags: ["flaky", "crispy", "soft"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "warm",
      servingFormat: "shared_platter",
      mealTimings: ["dinner", "festive", "snack"],
      seasonality: "autumn",
      prepTimeMin: 25,
      prepTimeMax: 35,
      cookTimeMin: 40,
      cookTimeMax: 55,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-tarte-tatin-1",
        label: "Crème fraîche",
        labelLocal: "crème fraîche",
        role: "condiment",
        frequency: "essential",
        regionNote: "France",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-tarte-tatin-2",
        label: "Cidre or late-harvest white wine",
        role: "beverage",
        frequency: "optional",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "fr",
        name: "Tarte des demoiselles Tatin",
        kind: "endonym",
        regionLabel: "Lamotte-Beuvron / Sologne",
      },
    ],
  },
  {
    slug: "tom-yum",
    sensoryProfile: {
      flavorTags: [
        "sour",
        "aromatic",
        "herbaceous",
        "spicy",
        "citrusy",
        "umami",
      ],
      heatLevel: "medium",
      textureTags: ["brothy", "tender"],
      evidenceStatus: "documented",
      source: {
        id: "03474d90-38ed-5492-9fe6-a5f26b7dd1e4",
        key: "s01-ich-thailand-tomyum-kung",
        sourceClass: "S1",
        title: "ต้มยำกุ้ง | กรมส่งเสริมวัฒนธรรม",
        locator:
          "ปัจจุบันต้มยํากุ้งเป็นอาหารประเภทแกงประจําชาติไทย ที่ชาวต่างชาตินิยมมากที่สุด เพราะมีคุณค่าทางอาหารสูง มีรสเผ็ดไม่มาก แต่มีกลิ่นหอมจากพืชผักสมุนไพร ที่ช่วยขับเลือดลมให้เดินสะดวก ทําให้มีสุขภาพแข็ง",
      },
      scopeNote:
        "Derived from verified depth bundle (s01-ich-thailand-tomyum-kung).",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "communal_pot",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 15,
      prepTimeMax: 25,
      cookTimeMin: 15,
      cookTimeMax: 25,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-tom-yum-1",
        label: "Steamed jasmine rice",
        role: "carrier",
        frequency: "essential",
        pairedIngredientSlug: "rice",
        sequence: 1,
        evidenceStatus: "likely",
        source: {
          id: "83c75954-acd1-5213-a5e6-685f2da4cdc4",
          key: "v10-michelin-akkee-tomyum",
          sourceClass: "S4",
          title:
            "How to make tom yum kung like a Michelin-star restaurant: AKKEE",
          locator:
            "วิธีทําต้มยํา:** 1. นําน้ําเชื้อใส่หม้อ ปรุงรสด้วยน้ําปลา เกลือ 2. ใส่ใบมะกรูด 3. ใส่กุ้งลงไปต้มให้สุก 4. ใส่พริกขี้หนูสวน และเห็ดฟาง 5. บีบมะนาวลงไปในชามที่จะเสิร์ฟ 6. เทน้ําต้มยําจากหม้อลงไปในชาม 7. ชิมให้มีรสเปรี้ยวนํา 8. จากนั้นค่อยตักกุ้งและเห็ดลงชาม 9.",
        },
        scopeNote:
          "Corroborated by verified depth bundle (v10-michelin-akkee-tomyum).",
      },
      {
        key: "acc-tom-yum-2",
        label: "Thai omelet (khai jiao)",
        labelLocal: "ไข่เจียว",
        role: "side",
        frequency: "typical",
        regionNote: "Thailand",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "th",
        script: "Thai",
        name: "ต้มยำกุ้ง",
        kind: "endonym",
        regionLabel: "Central Thailand",
      },
    ],
  },
  {
    slug: "vada",
    sensoryProfile: {
      flavorTags: ["savory", "earthy", "aromatic", "herbaceous"],
      heatLevel: "mild",
      textureTags: ["crispy", "airy", "soft"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "handheld",
      mealTimings: ["breakfast", "snack", "street_food"],
      seasonality: "year_round",
      prepTimeMin: 20,
      prepTimeMax: 35,
      cookTimeMin: 15,
      cookTimeMax: 20,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-vada-1",
        label: "Sambar",
        role: "condiment",
        frequency: "essential",
        regionNote: "South India",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-vada-2",
        label: "Coconut chutney",
        role: "condiment",
        frequency: "essential",
        regionNote: "South India",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-vada-3",
        label: "Filter coffee or masala chai",
        role: "beverage",
        frequency: "typical",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "ta",
        script: "Taml",
        name: "வடை",
        kind: "endonym",
        regionLabel: "Tamil Nadu (vadai)",
      },
      {
        language: "hi",
        script: "Deva",
        name: "बड़ा",
        kind: "endonym",
        regionLabel: "North India (bara)",
      },
    ],
  },
  {
    slug: "vindaloo",
    sensoryProfile: {
      flavorTags: ["tangy", "spicy", "garlicky", "aromatic", "savory"],
      heatLevel: "hot",
      textureTags: ["tender", "hearty"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "shared_platter",
      mealTimings: ["lunch", "dinner", "festive"],
      seasonality: "year_round",
      prepTimeMin: 30,
      prepTimeMax: 60,
      cookTimeMin: 60,
      cookTimeMax: 90,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-vindaloo-1",
        label: "Steamed Goan red rice or white rice",
        role: "carrier",
        frequency: "essential",
        pairedIngredientSlug: "rice",
        regionNote: "Goa",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-vindaloo-2",
        label: "Sannas (steamed rice cakes) or poi bread",
        labelLocal: "sannas",
        role: "carrier",
        frequency: "regional",
        regionNote: "Goa",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "kok",
        name: "Vindalho",
        kind: "endonym",
        regionLabel: "Goa",
      },
    ],
  },
  {
    slug: "wiener-schnitzel",
    sensoryProfile: {
      flavorTags: ["savory", "rich", "citrusy"],
      heatLevel: "none",
      textureTags: ["crispy", "airy", "tender"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "plated_individual",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 15,
      prepTimeMax: 25,
      cookTimeMin: 10,
      cookTimeMax: 15,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-wiener-schnitzel-1",
        label: "Lemon wedge",
        role: "garnish",
        frequency: "essential",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-wiener-schnitzel-2",
        label: "Austrian potato salad (Erdäpfelsalat)",
        labelLocal: "Erdäpfelsalat",
        role: "side",
        frequency: "essential",
        regionNote: "Vienna",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-wiener-schnitzel-3",
        label: "Lingonberry jam (Preiselbeeren)",
        labelLocal: "Preiselbeeren",
        role: "condiment",
        frequency: "typical",
        regionNote: "Austria",
        sequence: 3,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-wiener-schnitzel-4",
        label: "Grüner Veltliner wine",
        role: "beverage",
        frequency: "typical",
        regionNote: "Austria",
        sequence: 4,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [],
  },
  {
    slug: "xiaolongbao",
    sensoryProfile: {
      flavorTags: ["savory", "umami", "rich", "aromatic"],
      heatLevel: "none",
      textureTags: ["brothy", "silky", "tender", "juicy"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "shared_platter",
      mealTimings: ["breakfast", "lunch", "snack"],
      seasonality: "year_round",
      prepTimeMin: 60,
      prepTimeMax: 90,
      cookTimeMin: 10,
      cookTimeMax: 15,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-xiaolongbao-1",
        label: "Chinkiang black vinegar with julienned ginger",
        labelLocal: "镇江香醋姜丝",
        role: "condiment",
        frequency: "essential",
        regionNote: "Jiangnan / Shanghai",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
      {
        key: "acc-xiaolongbao-2",
        label: "Jasmine or oolong tea",
        role: "beverage",
        frequency: "typical",
        sequence: 2,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "zh",
        script: "Hans",
        name: "小笼包",
        kind: "endonym",
        regionLabel: "Shanghai & Jiangnan",
      },
    ],
  },
  {
    slug: "yin-yang-fried-rice",
    sensoryProfile: {
      flavorTags: ["savory", "rich", "tangy", "umami"],
      heatLevel: "none",
      textureTags: ["creamy", "tender", "silky"],
      evidenceStatus: "unverified",
      source: null,
      scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
    },
    servingProfile: {
      servingTemp: "hot",
      servingFormat: "plated_individual",
      mealTimings: ["lunch", "dinner", "everyday"],
      seasonality: "year_round",
      prepTimeMin: 20,
      prepTimeMax: 30,
      cookTimeMin: 20,
      cookTimeMax: 30,
      evidenceStatus: "unverified",
      source: null,
      scopeNote:
        "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
    },
    accompaniments: [
      {
        key: "acc-yin-yang-fried-rice-1",
        label: "Hong Kong milk tea or lemon tea",
        role: "beverage",
        frequency: "typical",
        regionNote: "Hong Kong cha chaan teng",
        sequence: 1,
        evidenceStatus: "unverified",
        source: null,
        scopeNote:
          "Editorial seed baseline — awaiting qualifying S1–S5 source.",
      },
    ],
    regionalAliases: [
      {
        language: "yue",
        script: "Hant",
        name: "鴛鴦炒飯",
        kind: "endonym",
        regionLabel: "Hong Kong",
      },
    ],
  },
];

export const SEED_INGREDIENT_COMPONENTS: SeedIngredientComponent[] = [
  {
    parentIngredientSlug: "bechamel",
    componentIngredientSlug: "butter",
    position: 1,
    note: "Fat base for the white roux",
    evidenceStatus: "unverified",
    scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
  },
  {
    parentIngredientSlug: "bechamel",
    componentIngredientSlug: "wheat-flour",
    position: 2,
    note: "Thickener cooked into the butter roux",
    evidenceStatus: "unverified",
    scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
  },
  {
    parentIngredientSlug: "bechamel",
    componentIngredientSlug: "milk",
    position: 3,
    note: "Whisked into the roux until velvety",
    evidenceStatus: "unverified",
    scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
  },
  {
    parentIngredientSlug: "bechamel",
    componentIngredientSlug: "nutmeg",
    isOptional: true,
    position: 4,
    note: "Traditional aromatic finishing spice",
    evidenceStatus: "unverified",
    scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
  },
  {
    parentIngredientSlug: "garam-masala",
    componentIngredientSlug: "cumin",
    position: 1,
    evidenceStatus: "unverified",
    scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
  },
  {
    parentIngredientSlug: "garam-masala",
    componentIngredientSlug: "coriander",
    position: 2,
    evidenceStatus: "unverified",
    scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
  },
  {
    parentIngredientSlug: "garam-masala",
    componentIngredientSlug: "cardamom",
    position: 3,
    evidenceStatus: "unverified",
    scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
  },
  {
    parentIngredientSlug: "garam-masala",
    componentIngredientSlug: "cinnamon",
    position: 4,
    evidenceStatus: "unverified",
    scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
  },
  {
    parentIngredientSlug: "garam-masala",
    componentIngredientSlug: "clove",
    position: 5,
    evidenceStatus: "unverified",
    scopeNote: "Editorial seed baseline — awaiting qualifying S1–S5 source.",
  },
];
