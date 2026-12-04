/**
 * "FIND THE DISH. START A CONVERSATION."
 *
 * WHAT THIS IS
 * ------------
 * The block that takes a reader from "I now know what this dish is" to
 * "I know where to eat it and what to say when I get there".
 *
 * It is deliberately SEPARATE from two things that look like it:
 *
 *   - the **historical journey maps**, which show where the dish came
 *     FROM, and
 *   - the **verified venues**, which are places the site's own sources
 *     record.
 *
 * This block is none of those. It is a **search box**: it sends the
 * reader to a map search for the dish near a city they name. It makes
 * no claim about any restaurant. It never invents one.
 *
 * WHY THE SEPARATION MATTERS
 * ---------------------------
 * A reader who finds "Le Grand Bar des Goudes" in the venues list has
 * been given a place the site's sources vouch for. A reader who types
 * "Marseille" here and gets a map full of pins has been given a SEARCH.
 * If the two looked the same, the reader would read the pins as
 * evidence, and they are not. So this block says, in words, what it is
 * about to do, and it says it BEFORE the reader commits.
 *
 * WHAT IT DOES, IN ORDER
 * ----------------------
 *   1. the reader types a city or a neighbourhood;
 *   2. the reader picks which name to search for — the dish's own
 *      name, a documented alias, or a variant — and each option keeps
 *      its native script and its accents;
 *   3. the block states, in plain words, exactly what it will search
 *      for and where it will send the reader;
 *   4. the reader opens the search.
 *
 * THE LOCATION RULE
 * -----------------
 * The reader's location is **never required**. The city field always
 * works, by hand, and it is the only input the block needs. A
 * geolocation prompt would be a permission request for a convenience,
 * and it would fail — silently, on a desktop, or with a denial — and the
 * block must still work. So there is no geolocation request at all.
 * This is not a degraded path; it is the only path.
 *
 * THE URL
 * -------
 * The destination is Google Maps' search:
 *
 *     https://www.google.com/maps/search/?api=1&query=<name>+<city>
 *
 * built with `URLSearchParams`, so a name with an ampersand, a quote, a
 * non-Latin script or a combining accent is encoded correctly rather
 * than concatenated by hand. A hand-built query string is where
 * "Café & Crème" turns into two parameters and a broken search.
 *
 * THE NEW TAB PROBLEM
 * -------------------
 * `window.open` can be blocked. When it is, the block does NOT fail
 * silently: it falls back to a visible link the reader can follow, and
 * it says that the link is there because the pop-up was blocked.
 *
 * THE COPYABLE NAME
 * -----------------
 * The reader is going to ask for this dish by name, in a language the
 * waiter may not read. So the block offers the native name, in its own
 * script, on the clipboard.
 *
 * THE TABLE QUESTIONS
 * -------------------
 * "Start a conversation" gives the reader one or two questions that
 * only make sense for THIS dish — the questions a diner who wants to
 * eat the real thing should ask. They cannot be invented: an
 * invented question is a claim about the dish's preparation that
 * nobody checked. So the questions are **authored per dish** and
 * carried in the depth record; the block renders what it is given and
 * renders nothing at all when there are none.
 *
 * WHAT IS NOT HERE
 * ----------------
 * No coordinates. No restaurant names. No opening hours. Nothing about
 * any specific establishment. This block knows one dish and one city.
 */

import { useCallback, useMemo, useRef, useState } from "react";
import { buildMapsSearchUrl } from "../lib/fieldGuide";

export interface DishFindItNameOption {
  /** The id of the option — stable, used as the select's value. */
  id: string;
  /** The name as it is written, in its own script, with its accents. */
  label: string;
  /**
   * What this name IS — "the dish's own name", "also called", or
   * "a variant". The reader needs to know which they are picking, so
   * the option carries its kind.
   */
  kind: "primary" | "alias" | "variant";
  /** The dish's own name in its own script, for the copy control. */
  native?: string | null;
}

export interface DishFindItProps {
  /** The dish's name, as the page knows it. */
  dishName: string;
  /**
   * The names the reader may search for: the dish's own name, its
   * documented aliases, and its variants.
   */
  names: DishFindItNameOption[];
  /**
   * The questions to ask at the table. Authored per dish; empty when
   * the dish has none yet, and then the block renders no question
   * block at all.
   */
  tableQuestions?: string[];
  /** The dish's canonical URL, for the Share control. */
  shareUrl?: string;
}

export function DishFindIt({
  dishName,
  names,
  tableQuestions = [],
  shareUrl,
}: DishFindItProps) {
  const [city, setCity] = useState("");
  const [chosenId, setChosenId] = useState(names[0]?.id ?? "");
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const chosen = useMemo(
    () => names.find((n) => n.id === chosenId) ?? names[0] ?? null,
    [names, chosenId],
  );

  /**
   * The query, built with URLSearchParams.
   *
   * `URLSearchParams` encodes a space as `+` and everything else
   * correctly, so a native-script name, an ampersand, an apostrophe
   * and a combining accent all survive. The order is the name first
   * and the city second, because that is how the phrase reads in a
   * search box.
   */
  const query = useMemo(() => {
    if (!chosen) return "";
    const parts = [chosen.label];
    const trimmedCity = city.trim();
    if (trimmedCity) parts.push(trimmedCity);
    return parts.join(" ");
  }, [chosen, city]);

  const searchUrl = useMemo(() => {
    if (!query) return "";
    return buildMapsSearchUrl(chosen?.label ?? "", city);
  }, [query, chosen, city]);

  const openSearch = useCallback(() => {
    if (!searchUrl) return;
    setFallbackUrl(null);
    const opened = window.open(searchUrl, "_blank", "noopener,noreferrer");
    if (!opened) {
      // The pop-up was blocked. The reader must not be left with
      // nothing: the link is shown instead, and the reason is stated.
      setFallbackUrl(searchUrl);
    }
  }, [searchUrl]);

  const copyNative = useCallback(async () => {
    const text = chosen?.native ?? chosen?.label ?? "";
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // A clipboard that refuses is not a failure the reader should see
      // as a broken page; the name is still on screen to copy by hand.
      return;
    }
    setCopied(true);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(false), 2400);
  }, [chosen]);

  const nativeName = chosen?.native ?? chosen?.label ?? null;
  const questions = tableQuestions.filter((q) => q && q.trim().length > 0);

  return (
    <section
      className="dish-content__section depth-section field-guide-find"
      aria-labelledby="field-guide-find"
    >
      <h2 id="field-guide-find">Find the dish. Start a conversation.</h2>

      <p className="field-guide-find__lede">
        This is a search, not a list of recommendations. The Atlas records where
        a dish came from and the places its own sources name. This block takes
        you to a map search for the dish near a place you choose.
      </p>

      <form
        className="field-guide-find__form"
        onSubmit={(event) => {
          event.preventDefault();
          openSearch();
        }}
      >
        <div className="field-guide-find__field">
          <label className="field-guide-find__label" htmlFor="field-guide-city">
            Your city or neighbourhood
          </label>
          <input
            id="field-guide-city"
            className="field-guide-find__input"
            type="text"
            name="city"
            value={city}
            placeholder="Marseille, or Le Panier"
            autoComplete="address-level2"
            onChange={(event) => setCity(event.target.value)}
          />
        </div>

        <div className="field-guide-find__field">
          <label className="field-guide-find__label" htmlFor="field-guide-name">
            Which name should we search for?
          </label>
          <select
            id="field-guide-name"
            className="field-guide-find__select"
            value={chosenId}
            onChange={(event) => {
              setChosenId(event.target.value);
              setFallbackUrl(null);
            }}
          >
            {names.map((name) => (
              <option key={name.id} value={name.id}>
                {name.label} — {NAME_KIND_TEXT[name.kind]}
              </option>
            ))}
          </select>
        </div>

        {/* What will be searched, and where it will go. Stated BEFORE
            the reader commits, so nothing is a surprise. */}
        <p className="field-guide-find__statement" role="status">
          {query ? (
            <>
              This will search Google Maps for <strong>{chosen?.label}</strong>
              {city.trim() ? (
                <>
                  {" "}
                  in <strong>{city.trim()}</strong>
                </>
              ) : (
                <> — add a city to narrow it</>
              )}
              . It opens Google Maps in a new tab.
            </>
          ) : (
            <>Choose a name to search for.</>
          )}
        </p>

        <div className="field-guide-find__actions">
          <button
            type="submit"
            className="field-guide-find__submit"
            disabled={!query}
          >
            Search for it on a map
          </button>

          {nativeName ? (
            <button
              type="button"
              className="field-guide-find__copy"
              onClick={copyNative}
            >
              {copied ? "Copied" : `Copy “${nativeName}”`}
            </button>
          ) : null}
        </div>

        {/* The pop-up was blocked. The link is here, and the reason is
            stated. */}
        {fallbackUrl ? (
          <p className="field-guide-find__fallback">
            Your browser blocked the new tab.{" "}
            <a href={fallbackUrl} target="_blank" rel="noopener noreferrer">
              Open the map search yourself
            </a>
            .
          </p>
        ) : null}
      </form>

      {/* The questions. Authored per dish; nothing is invented here. */}
      {questions.length > 0 ? (
        <div className="field-guide-find__questions">
          <h3 className="field-guide-find__questions-heading">
            Start a conversation
          </h3>
          <p className="field-guide-find__questions-lede">
            These are the questions worth asking about {dishName} — the ones
            that separate the real thing from the version that shares its name.
          </p>
          <ul className="field-guide-find__question-list">
            {questions.map((question) => (
              <li key={question}>{question}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {shareUrl ? (
        <p className="field-guide-find__share">
          <a href={shareUrl}>Share this page</a>
        </p>
      ) : null}
    </section>
  );
}

const NAME_KIND_TEXT: Record<DishFindItNameOption["kind"], string> = {
  primary: "the dish's own name",
  alias: "also called",
  variant: "a variant",
};
