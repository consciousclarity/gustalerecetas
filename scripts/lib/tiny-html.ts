/**
 * A small HTML reader for our own rendered pages.
 *
 * React and Astro always close their tags, so this needs no error recovery.
 * It is not a general HTML parser; do not point it at other sites.
 */
export interface El {
  tag: string;
  attrs: Record<string, string>;
  children: (El | string)[];
}

const VOID = new Set(
  "area base br col embed hr img input link meta source track wbr".split(" "),
);
const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

const decode = (s: string) =>
  s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (whole, code: string) => {
    if (code[0] !== "#") return ENTITIES[code] ?? whole;
    const hex = code[1]?.toLowerCase() === "x";
    return String.fromCodePoint(
      Number.parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10),
    );
  });

export function parseHtml(html: string): El {
  const root: El = { tag: "#root", attrs: {}, children: [] };
  const stack: El[] = [root];
  const token =
    /<!--[\s\S]*?-->|<!doctype[^>]*>|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>|<\/([a-z][\w-]*)\s*>|<([a-z][\w-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/gi;
  let at = 0;
  const text = (to: number) => {
    if (to > at) stack.at(-1)?.children.push(decode(html.slice(at, to)));
  };
  for (const m of html.matchAll(token)) {
    text(m.index);
    at = m.index + m[0].length;
    if (m[2]) {
      const i = stack.findLastIndex((el) => el.tag === m[2]?.toLowerCase());
      if (i > 0) stack.length = i;
    } else if (m[3]) {
      const attrs: Record<string, string> = {};
      for (const a of (m[4] ?? "").matchAll(
        /([^\s=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+)))?/g,
      )) {
        attrs[(a[1] as string).toLowerCase()] = decode(
          a[2] ?? a[3] ?? a[4] ?? "",
        );
      }
      const el: El = { tag: m[3].toLowerCase(), attrs, children: [] };
      stack.at(-1)?.children.push(el);
      if (!VOID.has(el.tag) && !m[5]) stack.push(el);
    }
  }
  text(html.length);
  return root;
}

/** Every element that matches, in document order, not entering `skip`. */
export function all(
  el: El,
  match: (el: El) => boolean,
  skip: (el: El) => boolean = () => false,
): El[] {
  const out: El[] = [];
  for (const child of el.children) {
    if (typeof child === "string" || skip(child)) continue;
    if (match(child)) out.push(child);
    out.push(...all(child, match, skip));
  }
  return out;
}

export function textOf(
  el: El,
  skip: (el: El) => boolean = () => false,
): string {
  const read = (e: El): string =>
    e.children
      .map((c) => (typeof c === "string" ? c : skip(c) ? "" : read(c)))
      .join(" ");
  return read(el).replace(/\s+/g, " ").trim();
}

export interface Section {
  /** The H2 this text is under. */
  chapter: string;
  /** The nearest H2 or H3: one block of the page. */
  block: string;
  heading: string;
  /** 2 for an H2, 3 for an H3. */
  level: number;
  /** The heading's anchor. A part of the page has one; a list row does not. */
  id: string | null;
  text: string;
  /** A picture, a map or a form stands under the heading. */
  hasMedia: boolean;
}

/** The text under each heading, from the first H2 on. */
export function sectionsOf(main: El, skip: (el: El) => boolean): Section[] {
  const out: Section[] = [];
  let chapter = "";
  let block = "";
  const walk = (el: El) => {
    for (const child of el.children) {
      if (typeof child === "string") {
        const last = out.at(-1);
        if (last) last.text += ` ${child}`;
      } else if (skip(child)) {
      } else if (/^h[2-6]$/.test(child.tag)) {
        const heading = textOf(child, skip);
        if (child.tag === "h2") chapter = heading;
        if (child.tag === "h2" || child.tag === "h3")
          block = `${chapter} / ${heading}`;
        if (chapter) {
          const level = Number(child.tag[1]);
          out.push({
            chapter,
            block,
            heading,
            level,
            id: child.attrs.id ?? null,
            text: "",
            hasMedia: false,
          });
        }
      } else {
        const last = out.at(-1);
        if (last && /^(img|canvas|svg|input|iframe)$/.test(child.tag)) {
          last.hasMedia = true;
        }
        walk(child);
      }
    }
  };
  walk(main);
  for (const s of out) s.text = s.text.replace(/\s+/g, " ").trim();
  return out;
}
