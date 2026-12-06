/**
 * Stage 3 — Authenticated A2UI Contributor Copilot Panel for `/dishes/new`.
 *
 * Mounted inside `NewDishForm` ONLY after Better-auth verifies a signed-in user.
 * Calls same-origin `POST /api/a2ui/draft-assist` (`credentials: "include"`),
 * renders the A2UI draft-review cards styled with Gustale's editorial design
 * tokens (`a2ui-draft.css`), and lets the contributor apply proposed fields
 * directly into `NewDishForm` for human review before `POST /api/dishes`.
 */

import { useState } from "react";
import { EvidenceLabel } from "../EvidenceLabel";

export interface DraftGeoCandidate {
  id: string;
  name: string;
  isoCode: string | null;
  entityType: string;
  lat: number;
  lng: number;
}

export interface DraftDuplicateCandidate {
  slug: string;
  name: string;
  shortDescription: string | null;
  exactSlugMatch: boolean;
}

export interface DraftClaimCheck {
  id: string;
  statement: string;
  evidence: "unverified";
  hasUrlHint: boolean;
  guidance: string;
}

export interface DraftProposedFields {
  canonicalName: string;
  slug: string;
  shortDescription: string;
  longDescription: string;
  origin: {
    lat: number;
    lng: number;
    placeName: string;
    isoCode: string | null;
  } | null;
  originDateEarliest: number | null;
  originDateLatest: number | null;
}

interface DraftAssistResponse {
  dataModel: {
    proposed: DraftProposedFields;
    slugAvailable: boolean;
    duplicates: DraftDuplicateCandidate[];
    geoCandidates: DraftGeoCandidate[];
    detectedUrls: string[];
    claims: DraftClaimCheck[];
    readinessWarnings: string[];
  };
}

export interface DraftCopilotPanelProps {
  currentDishName: string;
  onApplyDraft: (fields: DraftProposedFields) => void;
  onApplyGeo: (geo: DraftGeoCandidate) => void;
}

export function DraftCopilotPanel({
  currentDishName,
  onApplyDraft,
  onApplyGeo,
}: DraftCopilotPanelProps) {
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DraftAssistResponse["dataModel"] | null>(
    null,
  );
  const [appliedNotice, setAppliedNotice] = useState<string | null>(null);

  async function handleAnalyze(): Promise<void> {
    if (notes.trim().length < 5) {
      setError("Paste a few lines of notes or a dish description first.");
      return;
    }

    setLoading(true);
    setError(null);
    setAppliedNotice(null);

    try {
      const res = await fetch("/api/a2ui/draft-assist", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dishName: currentDishName.trim() || undefined,
          notes: notes.trim(),
          locale: "en",
        }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(
          (body as { message?: string } | null)?.message ??
            `Draft copilot returned HTTP ${res.status}.`,
        );
      }

      const payload = (await res.json()) as DraftAssistResponse;
      setResult(payload.dataModel);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to analyze draft notes right now.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="a2ui-draft" aria-label="A2UI Draft Copilot">
      <p className="a2ui-draft__eyebrow">A2UI Contributor Copilot</p>
      <h2 className="a2ui-draft__title">
        Structure rough notes into a verified draft
      </h2>
      <p className="a2ui-draft__sub">
        Paste field notes, historical dates, place names, or reference URLs.
        Gustale checks for duplicate slugs, matches real coordinates from the
        geo catalogue, and flags uncited claims before you submit.
      </p>

      <div>
        <label htmlFor="a2ui-draft-notes" className="a2ui-draft__label">
          Rough notes or source excerpt
        </label>
        <textarea
          id="a2ui-draft-notes"
          rows={4}
          maxLength={8000}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g. Rendang Minangkabau — slow-braised caramelized beef in coconut milk, lemongrass, and galangal from Padang, Indonesia, attested in 16th century Malay texts. https://example.org/source"
          className="a2ui-draft__textarea"
        />
      </div>

      <div className="a2ui-draft__actions">
        <button
          type="button"
          disabled={loading}
          onClick={() => void handleAnalyze()}
          className="a2ui-draft__btn"
        >
          {loading ? "Analyzing notes…" : "Structure draft"}
        </button>
        {appliedNotice && (
          <span className="a2ui-draft__notice">{appliedNotice}</span>
        )}
      </div>

      {error && (
        <p role="alert" className="a2ui-draft__error">
          {error}
        </p>
      )}

      {result && (
        <div className="a2ui-draft__results">
          {result.duplicates.length > 0 && (
            <div className="a2ui-draft__card a2ui-draft__card--warn">
              <p className="a2ui-draft__eyebrow">Existing Atlas Check</p>
              <ul className="a2ui-draft__list">
                {result.duplicates.map((dup) => (
                  <li key={dup.slug}>
                    <a
                      href={`/dishes/${encodeURIComponent(dup.slug)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <strong>{dup.name}</strong>
                    </a>{" "}
                    <code>/{dup.slug}</code>
                    {dup.exactSlugMatch && (
                      <span className="a2ui-draft__conflict">
                        Exact slug conflict
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="a2ui-draft__card">
            <div className="a2ui-draft__card-head">
              <p className="a2ui-draft__eyebrow">Proposed Draft Fields</p>
              <button
                type="button"
                onClick={() => {
                  onApplyDraft(result.proposed);
                  setAppliedNotice(
                    "Applied proposed fields to the form below—review before creating draft.",
                  );
                }}
                className="a2ui-draft__btn a2ui-draft__btn--apply"
              >
                Apply to form below
              </button>
            </div>
            <dl className="a2ui-draft__dl">
              <div>
                <dt>Name</dt>
                <dd>{result.proposed.canonicalName}</dd>
              </div>
              <div>
                <dt>Slug</dt>
                <dd>
                  <code>{result.proposed.slug}</code>
                </dd>
              </div>
              {result.proposed.origin && (
                <div>
                  <dt>Matched Place (PostGIS)</dt>
                  <dd>
                    {result.proposed.origin.placeName} (
                    {result.proposed.origin.lat.toFixed(2)}°,{" "}
                    {result.proposed.origin.lng.toFixed(2)}°)
                  </dd>
                </div>
              )}
              {(result.proposed.originDateEarliest !== null ||
                result.proposed.originDateLatest !== null) && (
                <div>
                  <dt>Extracted Date Range</dt>
                  <dd>
                    {result.proposed.originDateEarliest ?? "?"} –{" "}
                    {result.proposed.originDateLatest ?? "present"}
                  </dd>
                </div>
              )}
            </dl>
          </div>

          {result.geoCandidates.length > 1 && (
            <div className="a2ui-draft__card">
              <p className="a2ui-draft__eyebrow">Geo Catalogue Matches</p>
              <div className="a2ui-draft__chips">
                {result.geoCandidates.map((geo) => (
                  <button
                    key={geo.id}
                    type="button"
                    onClick={() => {
                      onApplyGeo(geo);
                      setAppliedNotice(
                        `Set origin coordinates to ${geo.name}.`,
                      );
                    }}
                    className="a2ui-draft__chip"
                  >
                    Use {geo.name} ({geo.lat.toFixed(2)}°, {geo.lng.toFixed(2)}
                    °)
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="a2ui-draft__card">
            <p className="a2ui-draft__eyebrow">Evidence & Citation Readiness</p>
            {result.readinessWarnings.length > 0 && (
              <ul className="a2ui-draft__warnings">
                {result.readinessWarnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}
            {result.claims.length > 0 && (
              <ul className="a2ui-draft__list">
                {result.claims.map((claim) => (
                  <li key={claim.id} className="a2ui-draft__claim">
                    <div className="a2ui-draft__claim-head">
                      <EvidenceLabel
                        resolvedTier={claim.evidence}
                        subject="claim"
                      />
                      <span>{claim.statement}</span>
                    </div>
                    <p className="a2ui-draft__claim-guide">{claim.guidance}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
