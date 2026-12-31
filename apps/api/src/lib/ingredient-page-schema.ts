/**
 * THE RESEARCHED PAGE OF AN INGREDIENT.
 *
 * `ingredientPageSchema` is the contract of `ingredient_pages.content`
 * (migration 0085). The importer refuses a document that does not match,
 * and so does the API: a page that breaks the contract is not shown.
 *
 * THE JOURNEY
 * -----------
 * Every step says what its source says, and no more:
 *
 *   home      where the ingredient comes from; two proposed homes are two
 *             points of one step
 *   carried   a source says it was brought from one place to another, so
 *             the step has at least one road
 *   recorded  it was there, and no source says how it came: no road
 *
 * A step is never taken from a dish that uses the ingredient.
 */

import { z } from "zod";

const text = (max: number) => z.string().trim().min(1).max(max);
const lngLat = z.tuple([
  z.number().min(-180).max(180),
  z.number().min(-58).max(80),
]);

const stepSchema = z
  .object({
    kind: z.enum(["home", "carried", "recorded"]),
    /** As exact as the source, never more exact: "Before 1300", "1565". */
    date: text(60),
    place: text(60),
    text: text(320),
    certainty: z.enum(["documented", "likely", "disputed"]),
    /** Index into `sources`. */
    source: z.number().int().min(0),
    /** Where the numbered mark stands. */
    points: z
      .array(z.object({ at: lngLat, label: text(40).optional() }).strict())
      .min(1)
      .max(3),
    /** Countries to shade, when the source names a whole country. */
    countries: z
      .array(z.string().regex(/^[A-Z]{2}$/))
      .max(8)
      .default([]),
    /** The ways a source names, in order, each from one place to the next. */
    roads: z
      .array(z.object({ from: lngLat, to: lngLat }).strict())
      .max(5)
      .default([]),
  })
  .strict()
  .refine((step) => (step.kind === "carried") === step.roads.length > 0, {
    message: "a carried step has a road, and no other step has one",
    path: ["roads"],
  });

const named = z.object({ name: text(80), text: text(240) }).strict();

export const ingredientPageSchema = z
  .object({
    short: text(200),
    about: z.array(text(700)).min(1).max(5),
    names: z
      .array(
        z
          .object({
            name: text(60),
            lang: z.string().regex(/^[a-z]{2,3}$/),
            language: text(40),
          })
          .strict(),
      )
      .max(30),
    forms: z.array(named).max(6),
    kitchens: z.array(named).max(6),
    notTheSameAs: z.array(named).max(3),
    safety: text(500).nullable(),
    journey: z
      .object({
        lede: text(200),
        /** What no source says yet, in Sabi's words. No facts. */
        gap: text(200).nullable(),
        steps: z.array(stepSchema).min(1).max(7),
      })
      .strict(),
    sources: z
      .array(
        z
          .object({ title: text(300), url: z.url({ protocol: /^https?$/ }) })
          .strict(),
      )
      .min(1)
      .max(60),
  })
  .strict()
  .superRefine((page, ctx) => {
    page.journey.steps.forEach((step, i) => {
      if (step.source >= page.sources.length) {
        ctx.addIssue({
          code: "custom",
          message: `source ${step.source} does not exist`,
          path: ["journey", "steps", i, "source"],
        });
      }
    });
  });

export type IngredientPage = z.infer<typeof ingredientPageSchema>;
