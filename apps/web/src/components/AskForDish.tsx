/**
 * "ASK FOR THIS DISH" — shown when nothing in the atlas fits a search.
 *
 * A search says that somebody looked. A press on this button says that
 * somebody wants it, so it weighs more when the next dish is chosen.
 *
 * It says "saved" only when the server saved it.
 */

import { useEffect, useState } from "react";
import {
  ASK_BUTTON,
  ASK_FAILED,
  ASK_NOT_A_DISH,
  ASK_PRIVACY,
  ASK_SAVED,
  ASK_SENDING,
  askMissing,
} from "../lib/entityStrings";
import { type RequestResult, requestDish } from "../lib/searchDemand";

const RESULT_LINE: Record<RequestResult, string> = {
  saved: ASK_SAVED,
  "not-a-dish": ASK_NOT_A_DISH,
  failed: ASK_FAILED,
};

export function AskForDish({ query }: { query: string }) {
  const [state, setState] = useState<"idle" | "sending" | RequestResult>(
    "idle",
  );

  // Another word is another question.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the query is the trigger
  useEffect(() => setState("idle"), [query]);

  const done = state === "saved" || state === "not-a-dish";

  return (
    <div className="ask-dish">
      <p className="ask-dish__line">{askMissing(query)}</p>
      {!done && (
        <button
          type="button"
          className="ask-dish__button"
          disabled={state === "sending"}
          onClick={() => {
            setState("sending");
            void requestDish(query).then(setState);
          }}
        >
          {state === "sending" ? ASK_SENDING : ASK_BUTTON}
        </button>
      )}
      <p className="ask-dish__note" role="status">
        {state === "idle" || state === "sending"
          ? ASK_PRIVACY
          : RESULT_LINE[state]}
      </p>
    </div>
  );
}

export default AskForDish;
