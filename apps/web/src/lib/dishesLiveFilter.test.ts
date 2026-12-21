import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import {
  applyLiveFilter,
  type DishesLiveFilterData,
  type DishesLiveState,
  haystack,
} from "./dishesLiveFilter.ts";

const BASE_STATE: DishesLiveState = {
  q: "",
  family: "",
  course: "",
  place: "",
  flavor: "",
  heat: "",
  temp: "",
  timing: "",
  sort: "name_asc",
};

const FIXTURE_DISHES: DishesLiveFilterData["dishes"] = [
  {
    slug: "laksa",
    canonicalName: "Laksa",
    shortDescription:
      "Spiced coconut noodle soup from maritime Southeast Asia.",
    familySlug: "noodle-soup",
    familyName: "Noodle soup",
    courseSlug: "soup",
    courseName: "Soup",
    originName: "Singapore",
    names: ["Laksa", "叻沙"],
    flavorTags: ["spicy", "creamy", "aromatic", "umami"],
    heatLevel: "hot",
    servingTemp: "hot",
    mealTimings: ["breakfast", "lunch", "street_food"],
  },
  {
    slug: "gazpacho",
    canonicalName: "Gazpacho",
    shortDescription: "Chilled Andalusian raw tomato and bread soup.",
    familySlug: "cold-soup",
    familyName: "Cold soup",
    courseSlug: "starter",
    courseName: "Starter",
    originName: "Spain",
    names: ["Gazpacho", "Andalusia"],
    flavorTags: ["sour", "herbaceous", "savory"],
    heatLevel: "none",
    servingTemp: "cold",
    mealTimings: ["lunch", "summer"],
  },
  {
    slug: "chongqing-hot-pot",
    canonicalName: "Chongqing Hot Pot",
    shortDescription: "Numbing and fiery Sichuanese tallow cauldron.",
    familySlug: "hot-pot",
    familyName: "Hot pot",
    courseSlug: "main",
    courseName: "Main",
    originName: "China",
    names: ["重庆火锅", "Chóngqìng huǒguō"],
    flavorTags: ["spicy", "numbing", "umami", "rich"],
    heatLevel: "very_hot",
    servingTemp: "hot",
    mealTimings: ["dinner", "late_night"],
  },
];

describe("DishesLiveFilter — Dish Data Spectrum discovery", () => {
  it("matches dishes by courseSlug", () => {
    const res = applyLiveFilter(FIXTURE_DISHES, {
      ...BASE_STATE,
      course: "soup",
    });
    assert.deepEqual(
      res.map((d) => d.slug),
      ["laksa"],
    );
  });

  it("matches dishes by flavor tag", () => {
    const res = applyLiveFilter(FIXTURE_DISHES, {
      ...BASE_STATE,
      flavor: "umami",
    });
    assert.deepEqual(
      res.map((d) => d.slug),
      ["laksa", "chongqing-hot-pot"],
    );
  });

  it("matches dishes by heat level", () => {
    const res = applyLiveFilter(FIXTURE_DISHES, {
      ...BASE_STATE,
      heat: "none",
    });
    assert.deepEqual(
      res.map((d) => d.slug),
      ["gazpacho"],
    );
  });

  it("matches dishes by serving temperature", () => {
    const res = applyLiveFilter(FIXTURE_DISHES, {
      ...BASE_STATE,
      temp: "cold",
    });
    assert.deepEqual(
      res.map((d) => d.slug),
      ["gazpacho"],
    );
  });

  it("matches dishes by meal timing / occasion", () => {
    const res = applyLiveFilter(FIXTURE_DISHES, {
      ...BASE_STATE,
      timing: "late_night",
    });
    assert.deepEqual(
      res.map((d) => d.slug),
      ["chongqing-hot-pot"],
    );
  });

  it("intersects multiple spectrum and taxonomy filters together", () => {
    const res = applyLiveFilter(FIXTURE_DISHES, {
      ...BASE_STATE,
      flavor: "spicy",
      temp: "hot",
      timing: "street_food",
    });
    assert.deepEqual(
      res.map((d) => d.slug),
      ["laksa"],
    );
  });

  it("includes flavor tags and course names in the free-text haystack", () => {
    assert.ok(haystack(FIXTURE_DISHES[2]!).includes("numbing"));
    assert.ok(haystack(FIXTURE_DISHES[1]!).includes("starter"));
    const res = applyLiveFilter(FIXTURE_DISHES, {
      ...BASE_STATE,
      q: "numbing",
    });
    assert.deepEqual(
      res.map((d) => d.slug),
      ["chongqing-hot-pot"],
    );
  });
});
