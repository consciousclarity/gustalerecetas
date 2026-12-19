/**
 * Strict Gustale Stage 3 Draft Copilot A2UI v1.0 component registry.
 *
 * Maps the 5 approved component types from `GET /api/a2ui/draft-catalog`
 * (`Stack`, `DuplicateCheckCard`, `DraftFieldCard`, `GeoCandidateCard`,
 * `ClaimChecklistCard`) onto native React components styled with
 * `a2ui-draft.css`. Unknown component types fail closed (return `null`).
 */

import type { ReactNode } from "react";
import {
  type A2UIComponentNode,
  resolvePointer,
} from "../../lib/a2ui/protocol";
import { EvidenceLabel } from "../EvidenceLabel";
import type {
  DraftClaimCheck,
  DraftDuplicateCandidate,
  DraftGeoCandidate,
  DraftProposedFields,
} from "./DraftCopilotPanel";

export type DraftA2UIActionName =
  | "apply_draft_fields"
  | "apply_geo_candidate"
  | "open_dish_page";

export interface DraftA2UIActionCall {
  name: DraftA2UIActionName;
  payload?: Record<string, unknown>;
}

export interface DraftA2UIRenderContext {
  dataModel: Record<string, unknown>;
  nodesById: Map<string, A2UIComponentNode>;
  onAction: (action: DraftA2UIActionCall) => void;
  renderNode: (id: string) => ReactNode;
}

export const GUSTALE_DRAFT_A2UI_REGISTRY: Record<
  string,
  (props: Record<string, unknown>, ctx: DraftA2UIRenderContext) => ReactNode
> = {
  Stack: (props, ctx) => {
    const children = Array.isArray(props.children) ? props.children : [];
    return (
      <div className="a2ui-draft__results">
        {children.map((childId) => (
          <div key={String(childId)}>{ctx.renderNode(String(childId))}</div>
        ))}
      </div>
    );
  },

  DuplicateCheckCard: (props, ctx) => {
    const duplicates = resolvePointer(ctx.dataModel, props.duplicatesRef) as
      | DraftDuplicateCandidate[]
      | undefined;
    if (!Array.isArray(duplicates) || duplicates.length === 0) return null;

    return (
      <div className="a2ui-draft__card a2ui-draft__card--warn">
        <p className="a2ui-draft__eyebrow">Existing Atlas Check</p>
        <ul className="a2ui-draft__list">
          {duplicates.map((dup) => (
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
    );
  },

  DraftFieldCard: (props, ctx) => {
    const proposed = resolvePointer(ctx.dataModel, props.proposedRef) as
      | DraftProposedFields
      | undefined;
    if (!proposed) return null;

    return (
      <div className="a2ui-draft__card">
        <div className="a2ui-draft__card-head">
          <p className="a2ui-draft__eyebrow">Proposed Draft Fields</p>
          <button
            type="button"
            onClick={() =>
              ctx.onAction({
                name: "apply_draft_fields",
                payload: { proposed },
              })
            }
            className="a2ui-draft__btn a2ui-draft__btn--apply"
          >
            Apply to form below
          </button>
        </div>
        <dl className="a2ui-draft__dl">
          <div>
            <dt>Name</dt>
            <dd>{proposed.canonicalName}</dd>
          </div>
          <div>
            <dt>Slug</dt>
            <dd>
              <code>{proposed.slug}</code>
            </dd>
          </div>
          {proposed.origin && (
            <div>
              <dt>Matched Place (PostGIS)</dt>
              <dd>
                {proposed.origin.placeName} ({proposed.origin.lat.toFixed(2)}°,{" "}
                {proposed.origin.lng.toFixed(2)}°)
              </dd>
            </div>
          )}
          {(proposed.originDateEarliest !== null ||
            proposed.originDateLatest !== null) && (
            <div>
              <dt>Extracted Date Range</dt>
              <dd>
                {proposed.originDateEarliest ?? "?"} –{" "}
                {proposed.originDateLatest ?? "present"}
              </dd>
            </div>
          )}
        </dl>
      </div>
    );
  },

  GeoCandidateCard: (props, ctx) => {
    const candidates = resolvePointer(ctx.dataModel, props.candidatesRef) as
      | DraftGeoCandidate[]
      | undefined;
    if (!Array.isArray(candidates) || candidates.length <= 1) return null;

    return (
      <div className="a2ui-draft__card">
        <p className="a2ui-draft__eyebrow">Geo Catalogue Matches</p>
        <div className="a2ui-draft__chips">
          {candidates.map((geo) => (
            <button
              key={geo.id}
              type="button"
              onClick={() =>
                ctx.onAction({
                  name: "apply_geo_candidate",
                  payload: { geo },
                })
              }
              className="a2ui-draft__chip"
            >
              Use {geo.name} ({geo.lat.toFixed(2)}°, {geo.lng.toFixed(2)}°)
            </button>
          ))}
        </div>
      </div>
    );
  },

  ClaimChecklistCard: (props, ctx) => {
    const claims =
      (resolvePointer(ctx.dataModel, props.claimsRef) as
        | DraftClaimCheck[]
        | undefined) ?? [];
    const warnings =
      (resolvePointer(ctx.dataModel, props.warningsRef) as
        | string[]
        | undefined) ?? [];
    const urls =
      (resolvePointer(ctx.dataModel, props.urlsRef) as string[] | undefined) ??
      [];

    return (
      <div className="a2ui-draft__card">
        <p className="a2ui-draft__eyebrow">Evidence &amp; Citation Readiness</p>
        {warnings.length > 0 && (
          <ul className="a2ui-draft__warnings">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}
        {urls.length > 0 && (
          <p className="a2ui-draft__claim-guide">
            Detected source URL{urls.length === 1 ? "" : "s"}: {urls.length}
          </p>
        )}
        {claims.length > 0 && (
          <ul className="a2ui-draft__list">
            {claims.map((claim) => (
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
    );
  },
};
