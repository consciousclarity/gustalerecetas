/**
 * The page file of an ingredient: `content/ingredients/<slug>.yaml`.
 *
 * Antigravity researches an ingredient in the private repository. A second
 * reader (Claude) turns that into this file: shorter, in Gustale's words,
 * with every place of the journey on the map. `compilePage` makes the
 * document the site shows, and `compareWithResearch` holds the page to what
 * the research found: it may say less, never more.
 */

import { z } from "zod";
import {
  type IngredientPage,
  ingredientPageSchema,
} from "../src/lib/ingredient-page-schema.js";

const place = z
  .object({
    at: z.tuple([z.number(), z.number()]),
    /** Set for a whole country: the map shades it. */
    iso: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .optional(),
  })
  .strict();
export const placesSchema = z.record(z.string(), place);
export type Places = z.infer<typeof placesSchema>;

type Ring = [number, number][];
export interface CountryShape {
  properties: { iso: string; name: string };
  geometry:
    | { type: "Polygon"; coordinates: Ring[] }
    | { type: "MultiPolygon"; coordinates: Ring[][] };
}

/** Every country of the map is a place: the middle of its largest part. */
export function countryPlaces(shapes: CountryShape[]): Places {
  return Object.fromEntries(
    shapes.map(({ properties, geometry }) => {
      const rings =
        geometry.type === "Polygon"
          ? geometry.coordinates.slice(0, 1)
          : geometry.coordinates.flatMap((part) => part.slice(0, 1));
      const middles = rings.map((ring) => {
        let [area, x, y] = [0, 0, 0];
        ring.forEach(([x1, y1], i) => {
          const [x2, y2] = ring[(i + 1) % ring.length] as [number, number];
          const cross = x1 * y2 - x2 * y1;
          area += cross / 2;
          x += ((x1 + x2) * cross) / 6;
          y += ((y1 + y2) * cross) / 6;
        });
        return { size: Math.abs(area), x: x / area, y: y / area };
      });
      const { x, y } = middles.reduce((a, b) => (b.size > a.size ? b : a));
      const round = (n: number) => Math.round(n * 10) / 10;
      return [
        properties.name,
        {
          at: [round(x), round(y)] as [number, number],
          iso: properties.iso,
        },
      ];
    }),
  );
}

const pair = z.object({ name: z.string(), text: z.string() }).strict();

export const pageFileSchema = z
  .object({
    slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    name: z.string().min(1),
    category: z.string().min(1),
    scientificName: z.string().nullable(),
    /** The day of the second reading. Without it the page cannot go live. */
    checkedOn: z.iso.date().nullable(),
    short: z.string(),
    about: z.array(z.string()),
    names: z.array(z.object({ name: z.string(), lang: z.string() }).strict()),
    forms: z.array(pair),
    kitchens: z.array(pair),
    notTheSameAs: z.array(pair),
    safety: z.string().nullable(),
    journey: z
      .object({
        lede: z.string(),
        gap: z.string().nullable(),
        steps: z.array(
          z
            .object({
              /** Which step of the research this is, counted from 1. */
              research: z.number().int().min(1),
              kind: z.enum(["home", "carried", "recorded"]),
              date: z.string(),
              place: z.string(),
              text: z.string(),
              certainty: z.enum(["documented", "likely", "disputed"]),
              source: z.string(),
              /** Names from places.yaml. `label` where the map needs one. */
              points: z.array(
                z.union([
                  z.string(),
                  z.object({ place: z.string(), label: z.string() }).strict(),
                ]),
              ),
              roads: z.array(z.tuple([z.string(), z.string()])).default([]),
              /** More countries to shade than the points themselves. */
              shade: z.array(z.string()).default([]),
            })
            .strict(),
        ),
      })
      .strict(),
    sources: z.array(
      z
        .object({ key: z.string(), title: z.string(), url: z.string() })
        .strict(),
    ),
  })
  .strict();
export type PageFile = z.infer<typeof pageFileSchema>;

/** The parts of a research file that this needs. */
export interface Research {
  slug: string;
  name: string;
  category: string;
  scientific_name?: { name?: string | null } | null;
  short: string;
  about: string;
  forms?: { name: string; text: string }[] | null;
  in_the_kitchen?: { place: string; text: string }[] | null;
  not_the_same_as?: { name: string; why: string }[] | null;
  names?: { name: string; lang: string; script?: string }[] | null;
  safety?: string | { text?: string } | null;
  journey?:
    | {
        kind: "home" | "carried" | "recorded";
        date: string | number;
        place: string;
        from?: string | null;
        via?: string[] | null;
        text: string;
        certainty: "documented" | "likely" | "disputed";
        source: string;
        quote?: string | null;
      }[]
    | null;
  journey_gap?: string | null;
  sources: { key: string; title: string; url: string }[];
}

export const TODO = "TODO";
const languages = new Intl.DisplayNames(["en"], { type: "language" });
/** Not written in Latin letters: a Latin form is a transcription, no name. */
const OWN_SCRIPT = /^(ar|bn|el|fa|he|hi|ja|ka|km|ko|my|ru|ta|th|uk|ur|zh)$/;
const RANK = { disputed: 0, likely: 1, documented: 2 } as const;

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** A first version of the page. What a person must decide says TODO. */
export function draftPage(research: Research, places: Places): PageFile {
  const known = (name: string) => (places[name] ? name : `${TODO} ${name}`);
  const safety =
    typeof research.safety === "string"
      ? research.safety
      : (research.safety?.text ?? null);
  return {
    slug: research.slug,
    name: research.name,
    category: research.category,
    scientificName: research.scientific_name?.name ?? null,
    checkedOn: null,
    short: oneLine(research.short),
    about: research.about.split(/\n\s*\n|\n/).flatMap((paragraph) => {
      const text = oneLine(paragraph);
      return text ? [text] : [];
    }),
    names: (research.names ?? [])
      .filter((n) => !(n.script === "Latn" && OWN_SCRIPT.test(n.lang)))
      .map(({ name, lang }) => ({ name, lang })),
    forms: (research.forms ?? []).slice(0, 6).map(({ name, text }) => ({
      name,
      text: oneLine(text),
    })),
    kitchens: (research.in_the_kitchen ?? []).slice(0, 6).map((k) => ({
      name: k.place,
      text: oneLine(k.text),
    })),
    notTheSameAs: (research.not_the_same_as ?? []).slice(0, 3).map((o) => ({
      name: o.name,
      text: oneLine(o.why),
    })),
    safety: safety ? oneLine(safety) : null,
    journey: {
      lede: TODO,
      gap: research.journey_gap ? `${TODO} ${research.journey_gap}` : null,
      steps: (research.journey ?? []).slice(0, 7).map((step, i) => {
        const stops = [step.from, ...(step.via ?? []), step.place]
          .filter((name): name is string => Boolean(name))
          .map(known);
        return {
          research: i + 1,
          kind: step.kind,
          date: String(step.date),
          place: step.place,
          text: oneLine(step.text),
          certainty: step.certainty,
          source: step.source,
          points: [known(step.place)],
          roads:
            step.kind === "carried"
              ? stops
                  .slice(1)
                  .map((to, n): [string, string] => [stops[n] as string, to])
              : [],
          shade: [],
        };
      }),
    },
    sources: research.sources.map(({ key, title, url }) => ({
      key,
      title,
      url,
    })),
  };
}

/** Everything that is wrong with a page file, or the finished document. */
export function compilePage(
  file: PageFile,
  places: Places,
): { page: IngredientPage; problems: [] } | { page: null; problems: string[] } {
  const problems: string[] = [];
  if (JSON.stringify(file).includes(TODO)) problems.push("a TODO is left");
  const at = (name: string) => {
    const found = places[name];
    if (!found) problems.push(`places.yaml does not know "${name}"`);
    return found?.at ?? ([0, 0] as [number, number]);
  };
  const keys = file.sources.map((s) => s.key);
  const raw = {
    short: file.short,
    about: file.about,
    names: file.names.map((n) => ({
      ...n,
      language: languages.of(n.lang) ?? n.lang,
    })),
    forms: file.forms,
    kitchens: file.kitchens,
    notTheSameAs: file.notTheSameAs,
    safety: file.safety,
    journey: {
      lede: file.journey.lede,
      gap: file.journey.gap,
      steps: file.journey.steps.map((step, i) => {
        const source = keys.indexOf(step.source);
        if (source < 0)
          problems.push(`step ${i + 1}: no source ${step.source}`);
        const points = step.points.map((p) =>
          typeof p === "string" ? { place: p, label: undefined } : p,
        );
        const shaded = points.flatMap((p) => places[p.place]?.iso ?? []);
        return {
          kind: step.kind,
          date: step.date,
          place: step.place,
          text: step.text,
          certainty: step.certainty,
          source: Math.max(source, 0),
          points: points.map((p) => ({
            at: at(p.place),
            ...(p.label ? { label: p.label } : {}),
          })),
          countries: [...new Set([...shaded, ...step.shade])],
          roads: step.roads.map(([from, to]) => ({
            from: at(from),
            to: at(to),
          })),
        };
      }),
    },
    sources: file.sources.map(({ title, url }) => ({ title, url })),
  };
  const parsed = ingredientPageSchema.safeParse(raw);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      problems.push(`${issue.path.join(".")}: ${issue.message}`);
    }
  }
  return parsed.success && problems.length === 0
    ? { page: parsed.data, problems: [] }
    : { page: null, problems };
}

/** Words that name a direction or a kind of place, but no place. */
const VAGUE =
  /^(north|south|east|west|central|upper|lower|mainland|mountains|coast|region|ancient|great|with|from|the|and)(ern)?$/;

/** Whether one of the texts names this place, "Iran" also in "Iranian". */
function isNamed(place: string, texts: (string | null | undefined)[]) {
  const all = texts.join(" ").toLowerCase();
  const words = (place.toLowerCase().match(/\p{L}{3,}/gu) ?? []).filter(
    (word) => !VAGUE.test(word),
  );
  return words.some((word) => all.includes(word));
}

/** The page may leave out and shorten. It may not add or be more certain. */
export function compareWithResearch(
  file: PageFile,
  research: Research,
): string[] {
  const problems: string[] = [];
  if (file.slug !== research.slug) problems.push("another ingredient");
  const urls = new Map(research.sources.map((s) => [s.key, s.url]));
  for (const s of file.sources) {
    if (urls.get(s.key) !== s.url) {
      problems.push(`source ${s.key} is not in the research with this address`);
    }
  }
  const names = new Set(
    (research.names ?? []).map((n) => `${n.lang} ${n.name}`),
  );
  for (const n of file.names) {
    if (!names.has(`${n.lang} ${n.name}`)) {
      problems.push(`the name ${n.name} (${n.lang}) is not in the research`);
    }
  }
  const scientific = research.scientific_name?.name ?? null;
  if (file.scientificName && file.scientificName !== scientific) {
    problems.push(`the scientific name in the research is ${scientific}`);
  }
  file.journey.steps.forEach((step, i) => {
    const found = research.journey?.[step.research - 1];
    const where = `step ${i + 1}`;
    if (!found) {
      problems.push(`${where}: the research has no step ${step.research}`);
      return;
    }
    if (step.source !== found.source) {
      problems.push(`${where}: the research names the source ${found.source}`);
    }
    if (step.kind !== found.kind && step.kind !== "recorded") {
      problems.push(`${where}: the research calls it ${found.kind}`);
    }
    for (const [from, to] of step.roads) {
      const stops = found.via ?? [];
      if (!isNamed(from, [found.from, ...stops, found.quote])) {
        problems.push(`${where}: the research does not say it left ${from}`);
      }
      if (!isNamed(to, [found.place, ...stops, found.text])) {
        problems.push(`${where}: the research does not say it came to ${to}`);
      }
    }
    if (RANK[step.certainty] > RANK[found.certainty]) {
      problems.push(`${where}: the research says only ${found.certainty}`);
    }
  });
  return problems;
}
