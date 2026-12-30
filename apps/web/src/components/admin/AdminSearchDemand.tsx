/** /admin/wanted — the most wanted search words, from /api/admin/search-demand. */

import { useCallback, useEffect, useState } from "react";
import { adminDishHref } from "../../lib/adminDishHref";
import {
  type DemandRow,
  demandAsText,
  outcomeText,
} from "../../lib/searchDemandList";

const PERIODS = [30, 90, 365] as const;

export function AdminSearchDemand() {
  const [days, setDays] = useState<number>(90);
  const [missingOnly, setMissingOnly] = useState(true);
  const [rows, setRows] = useState<DemandRow[]>([]);
  const [ready, setReady] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setCopied(null);
    try {
      const res = await fetch(
        `/api/admin/search-demand?days=${days}&missing=${missingOnly ? 1 : 0}`,
        { credentials: "include" },
      );
      if (res.status === 401 || res.status === 403) {
        throw new Error("Sign in with an admin account, then reload the page.");
      }
      if (!res.ok)
        throw new Error(`The list could not be loaded (${res.status}).`);
      const body = (await res.json()) as { ready: boolean; rows: DemandRow[] };
      setReady(body.ready);
      setRows(body.rows);
    } catch (err) {
      setRows([]);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [days, missingOnly]);

  useEffect(() => {
    void load();
  }, [load]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(demandAsText(rows));
      setCopied("Copied.");
    } catch {
      setCopied("Copying was not possible in this browser.");
    }
  }

  return (
    <div className="a-dishes">
      <div className="a-dishes-bar">
        <fieldset className="a-dishes-tabs" aria-label="Which words">
          {[true, false].map((only) => (
            <button
              key={String(only)}
              type="button"
              className={`a-dishes-tab${missingOnly === only ? " is-active" : ""}`}
              aria-pressed={missingOnly === only}
              onClick={() => setMissingOnly(only)}
            >
              {only ? "Not found" : "All searches"}
            </button>
          ))}
        </fieldset>
        <button
          type="button"
          className="a-btn a-btn--ghost"
          onClick={() => void copy()}
          disabled={rows.length === 0}
        >
          Copy the list
        </button>
      </div>

      <div className="a-dishes-meta">
        <p className="a-dishes-meta__count" aria-live="polite">
          {copied ??
            (loading
              ? "Loading…"
              : `${rows.length} ${rows.length === 1 ? "word" : "words"}`)}
        </p>
        <label className="a-dishes-meta__size">
          <span>Last</span>
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            aria-label="Period in days"
          >
            {PERIODS.map((p) => (
              <option key={p} value={p}>
                {p} days
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && (
        <div className="a-empty a-empty--error" role="alert">
          <h3>Could not load the list</h3>
          <p>{error}</p>
        </div>
      )}

      {!error && !loading && rows.length === 0 && (
        <div className="a-empty">
          <h3>{ready ? "No words yet" : "Not switched on yet"}</h3>
          <p>
            {ready
              ? "Nobody has searched for a missing dish in this period."
              : "The table for the search words is not in the database yet (migration 0083)."}
          </p>
        </div>
      )}

      {rows.length > 0 && (
        <div className="a-wanted">
          <table className="a-wanted__table">
            <thead>
              <tr>
                <th scope="col">Word</th>
                <th scope="col" className="a-wanted__num">
                  Asked for
                </th>
                <th scope="col" className="a-wanted__num">
                  Searched
                </th>
                <th scope="col">What the reader got</th>
                <th scope="col">Language</th>
                <th scope="col">Last time</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.term}>
                  <th scope="row">{row.term}</th>
                  <td className="a-wanted__num">{row.requests}</td>
                  <td className="a-wanted__num">{row.searches}</td>
                  <td>
                    {row.dishSlug ? (
                      <a href={adminDishHref(row.dishSlug)}>
                        {outcomeText(row)}
                      </a>
                    ) : (
                      outcomeText(row)
                    )}
                  </td>
                  <td>{row.locales.join(", ")}</td>
                  <td>{row.lastDay}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default AdminSearchDemand;
