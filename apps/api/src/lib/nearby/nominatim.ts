/**
 * Turning a typed place ("Marseille", "Le Panier, Marseille") into a
 * point, with OpenStreetMap's Nominatim.
 *
 * Nominatim's public service allows at most one request a second, asks
 * for an identifying User-Agent, and forbids autocomplete. So this
 * module is called only when the reader SUBMITS a place, every answer
 * (including "not found") is cached by the caller, and requests from
 * this process are spaced at least {@link MIN_INTERVAL_MS} apart.
 */

import { isValidPoint, type LatLng } from "./geo.js";
import { type FetchOptions, UpstreamError } from "./overpass.js";

export const DEFAULT_NOMINATIM_URL =
  "https://nominatim.openstreetmap.org/search";

const MIN_INTERVAL_MS = 1100;

export interface GeocodeResult extends LatLng {
  /** Nominatim's display name, shortened to its first three parts. */
  label: string;
}

let queue: Promise<void> = Promise.resolve();
let lastRequestAt = 0;

/**
 * Wait for this process's turn to call Nominatim. Calls are chained, so
 * two readers who submit in the same second are served one after the
 * other rather than both at once.
 */
function takeTurn(now: () => number = Date.now): Promise<void> {
  const turn = queue.then(async () => {
    const wait = lastRequestAt + MIN_INTERVAL_MS - now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastRequestAt = now();
  });
  queue = turn.catch(() => undefined);
  return turn;
}

/**
 * FORGET THE SPACING STATE.
 *
 * It is a TEST helper, and it is deliberately SYNCHRONOUS: it clears
 * the clock so the next request starts from a clean slate.
 *
 * It does NOT drain the queue, and it does not need to. The queue
 * holds the calls that have been granted a turn but have not yet gone
 * out; discarding the chain does not stop them, and a call that was
 * already in flight fires when it fires. That is fine for the rule
 * itself -- the rule is about the SPACING, and the spacing is
 * measured by the times the requests actually went out -- and it is
 * why a test that measures the spacing must compare the request
 * TIMES in the order they were made rather than the order two
 * particular calls happened to be started in.
 */
export function resetGeocodeThrottle(): void {
  queue = Promise.resolve();
  lastRequestAt = 0;
}

export async function geocode(
  q: string,
  options: FetchOptions & { language?: string },
): Promise<GeocodeResult | null> {
  await takeTurn();
  const doFetch = options.fetchImpl ?? fetch;
  const url = new URL(options.endpoint ?? DEFAULT_NOMINATIM_URL);
  url.searchParams.set("q", q);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "1");
  url.searchParams.set("addressdetails", "0");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);
  let res: Response;
  try {
    res = await doFetch(url, {
      headers: {
        "user-agent": options.userAgent,
        accept: "application/json",
        "accept-language": options.language ?? "en",
      },
      signal: controller.signal,
    });
  } catch (err) {
    if (controller.signal.aborted) {
      throw new UpstreamError("Nominatim did not answer in time", "timeout");
    }
    throw new UpstreamError(`Nominatim unreachable: ${String(err)}`, "network");
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    throw new UpstreamError(`Nominatim answered ${res.status}`, "http");
  }

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new UpstreamError(
      "Nominatim answered with something not JSON",
      "parse",
    );
  }
  if (!Array.isArray(body) || body.length === 0) return null;
  const first = body[0] as {
    lat?: string;
    lon?: string;
    display_name?: string;
  };
  const lat = Number(first.lat);
  const lng = Number(first.lon);
  if (!isValidPoint(lat, lng)) return null;
  const label = (first.display_name ?? q)
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 3)
    .join(", ");
  return { lat, lng, label };
}
