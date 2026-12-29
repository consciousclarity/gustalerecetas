/**
 * COUNTING WHAT READERS LOOK FOR — the browser's half.
 *
 * The site searches while you type, so "lasagna" arrives as "las",
 * "lasag" and "lasagna". Only the finished word says anything. The
 * `SearchReporter` below waits until the reader stops, and sends that
 * one word. What is stored, and what never is, is decided on the
 * server: see apps/api/src/lib/search-demand.ts.
 */

/** How long a query must stand still before it counts as finished. */
export const SETTLE_MS = 4000;

export type SearchOutcome = "good" | "weak" | "none";

/**
 * Is the second a change to the first ("lasg", "lasag"), and not another
 * word? The first letter decides: it is a rough rule, and when it is
 * wrong a search is missed, never invented.
 */
function sameTyping(a: string, b: string): boolean {
  return a !== "" && a[0] === b[0];
}

export class SearchReporter {
  private pending = "";
  private lastSent = "";
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly sent = new Set<string>();
  private readonly send: (query: string) => void;
  private readonly waitMs: number;

  constructor(send: (query: string) => void, waitMs: number = SETTLE_MS) {
    this.send = send;
    this.waitMs = waitMs;
  }

  /** The field changed. Same word: still typing. Another: finished. */
  typed(raw: string): void {
    const query = raw.trim().toLowerCase();
    if (!this.pending || query === this.pending) return;
    if (sameTyping(this.pending, query)) this.drop();
    else this.flush();
  }

  /** The results for this query are on the page. */
  settled(raw: string): void {
    const query = raw.trim().toLowerCase();
    if (!query || this.sent.has(query)) return;
    // The reader is deleting a word we already counted.
    if (this.lastSent.startsWith(query)) return;
    if (this.pending && !sameTyping(this.pending, query)) this.flush();
    this.drop();
    this.pending = query;
    this.timer = setTimeout(() => this.flush(), this.waitMs);
  }

  /** The reader opened a result, closed the search or left the page. */
  flush(): void {
    const query = this.pending;
    this.drop();
    if (!query || this.sent.has(query)) return;
    this.sent.add(query);
    this.lastSent = query;
    this.send(query);
  }

  private drop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.pending = "";
  }
}

/** A reader whose browser says "do not track me" is not counted. */
export function mayCount(
  nav: { globalPrivacyControl?: boolean; doNotTrack?: string | null } | null,
): boolean {
  return (
    nav !== null && nav.globalPrivacyControl !== true && nav.doNotTrack !== "1"
  );
}

async function post(kind: "search" | "request", q: string): Promise<Response> {
  return fetch("/api/search/demand", {
    method: "POST",
    headers: { "content-type": "application/json" },
    // No cookies: the server must not be able to tell who asked.
    credentials: "omit",
    // On /search the address of the page contains the word. Without this
    // line the browser would send it along, and the server's access log
    // would keep it next to the reader's address.
    referrerPolicy: "strict-origin",
    keepalive: true,
    body: JSON.stringify({ q, kind, locale: document.documentElement.lang }),
  });
}

/** Count a finished search. It never disturbs the reader. */
export function reportSearch(query: string): void {
  if (typeof window === "undefined") return;
  if (!mayCount(navigator as Parameters<typeof mayCount>[0])) return;
  // The answer is read although nobody needs it: a fetch whose body is
  // never read stays open in Chrome, and the page never becomes idle.
  void post("search", query)
    .then((res) => res.text())
    .catch(() => undefined);
}

export type RequestResult = "saved" | "not-a-dish" | "failed";

/** The reader pressed "Ask for this dish". */
export async function requestDish(query: string): Promise<RequestResult> {
  try {
    const res = await post("request", query);
    if (!res.ok) return "failed";
    const body = (await res.json()) as { counted?: boolean };
    return body.counted === true ? "saved" : "not-a-dish";
  } catch {
    return "failed";
  }
}

/**
 * Show the "Ask for this dish" line?
 *
 * Only when the server SAID that nothing fits. An older API, or a group
 * that timed out, sends no outcome, and then the page does not claim
 * that a dish is missing.
 */
export function offersRequest(outcome: SearchOutcome | undefined): boolean {
  return outcome === "weak" || outcome === "none";
}
