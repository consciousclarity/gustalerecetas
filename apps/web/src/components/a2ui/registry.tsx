/**
 * Strict Gustale A2UI v1.0 component registry.
 *
 * Maps the 12 approved catalog types from `catalog.v1.json` onto native
 * Gustale React components. Unknown types return `null` (fail closed, no
 * arbitrary HTML/script rendering). Reuses Gustale's canonical
 * `<EvidenceLabel>` so badge colors, text, and WCAG 1.4.1 dot shapes never
 * drift from the rest of the site.
 */

import type { ReactNode } from "react";
import {
  type A2UIActionCall,
  type A2UICitation,
  type A2UIComponentNode,
  type A2UIDishSummary,
  type A2UIIngredientMatrix,
  type A2UIJourneyBeatItem,
  type A2UIJourneyMovementItem,
  type A2UIPairVerdict,
  type A2UIRelationEdge,
  type A2UIViewportModel,
  resolvePointer,
  type VerdictKind,
} from "../../lib/a2ui/protocol";
import { EvidenceLabel } from "../EvidenceLabel";
import { AtlasMapCard } from "./AtlasMapCard";

export interface A2UIRenderContext {
  dataModel: Record<string, unknown>;
  nodesById: Map<string, A2UIComponentNode>;
  onAction: (action: A2UIActionCall) => void;
  renderNode: (id: string) => ReactNode;
}

const VERDICT_LABELS: Record<VerdictKind, string> = {
  documented_lineage: "Documented lineage",
  parallel: "Parallel / cousin tradition",
  shared_concept: "Shared concept, no descent claimed",
  family_only: "Form classification only",
  unconnected: "Unconnected in the atlas",
};

function readString(model: Record<string, unknown>, value: unknown): string {
  const resolved = resolvePointer(model, value);
  return typeof resolved === "string" ? resolved : "";
}

export const GUSTALE_A2UI_REGISTRY: Record<
  string,
  (props: Record<string, unknown>, ctx: A2UIRenderContext) => ReactNode
> = {
  Stack: (props, ctx) => {
    const dir =
      props.direction === "horizontal" ? "a2ui-stack--row" : "a2ui-stack--col";
    const gap = `a2ui-gap--${String(props.gap ?? "md")}`;
    const children = Array.isArray(props.children) ? props.children : [];
    return (
      <div className={`a2ui-stack ${dir} ${gap}`}>
        {children.map((childId) => (
          <div key={String(childId)} className="a2ui-stack__item">
            {ctx.renderNode(String(childId))}
          </div>
        ))}
      </div>
    );
  },

  Grid: (props, ctx) => {
    const columns =
      props.columns === 4
        ? "a2ui-grid--4"
        : props.columns === 3
          ? "a2ui-grid--3"
          : "a2ui-grid--2";
    const children = Array.isArray(props.children) ? props.children : [];
    return (
      <div className={`a2ui-grid ${columns}`}>
        {children.map((childId) => (
          <div key={String(childId)} className="a2ui-grid__cell">
            {ctx.renderNode(String(childId))}
          </div>
        ))}
      </div>
    );
  },

  SectionHeader: (props, ctx) => {
    const eyebrow = readString(ctx.dataModel, props.eyebrow);
    const title = readString(ctx.dataModel, props.title);
    const subtitle = readString(ctx.dataModel, props.subtitle);
    const actions = Array.isArray(props.actions)
      ? (props.actions as Array<{
          label: string;
          active?: boolean;
          onClick: A2UIActionCall;
        }>)
      : [];

    return (
      <header className="a2ui-section-header">
        {eyebrow && <p className="a2ui-eyebrow">{eyebrow}</p>}
        <h2 className="a2ui-section-header__title">{title}</h2>
        {subtitle && <p className="a2ui-section-header__sub">{subtitle}</p>}
        {actions.length > 0 && (
          <div className="a2ui-chip-row">
            {actions.map((act) => (
              <button
                key={act.label}
                type="button"
                className={`a2ui-chip${act.active ? " a2ui-chip--active" : ""}`}
                aria-pressed={
                  typeof act.active === "boolean" ? act.active : undefined
                }
                onClick={() => ctx.onAction(act.onClick)}
              >
                {act.label}
              </button>
            ))}
          </div>
        )}
      </header>
    );
  },

  DishCard: (props, ctx) => {
    const dish = resolvePointer(ctx.dataModel, props.dishRef) as
      | A2UIDishSummary
      | undefined;
    if (!dish) return null;

    const showNative =
      props.showNativeName !== false && Boolean(dish.nativeName);
    const onOpen = props.onOpen as A2UIActionCall | undefined;
    const onRemove = props.onRemove as A2UIActionCall | undefined;

    return (
      <article className="a2ui-card a2ui-dish-card">
        {dish.cover && (
          <div className="a2ui-dish-card__media">
            <img
              src={dish.cover.url}
              alt={dish.cover.altText ?? dish.name}
              loading="lazy"
            />
          </div>
        )}
        <div className="a2ui-dish-card__body">
          <div className="a2ui-dish-card__meta">
            <span>{dish.family ?? "Dish"}</span>
            {dish.depthAvailable ? (
              <span className="a2ui-tag a2ui-tag--depth">Deep record</span>
            ) : (
              <span className="a2ui-tag">Baseline entry</span>
            )}
          </div>

          <h3 className="a2ui-dish-card__name">
            <a href={`/dishes/${encodeURIComponent(dish.slug)}`}>{dish.name}</a>
          </h3>

          {showNative && (
            <p className="a2ui-dish-card__native">{dish.nativeName}</p>
          )}

          {dish.shortDescription && (
            <p className="a2ui-dish-card__desc">{dish.shortDescription}</p>
          )}

          {dish.places.length > 0 && (
            <p className="a2ui-dish-card__places">
              {dish.places
                .slice(0, 3)
                .map((p) => p.name)
                .join(" · ")}
            </p>
          )}

          <div className="a2ui-dish-card__actions">
            {onOpen && (
              <button
                type="button"
                className="a2ui-link-btn"
                onClick={() => ctx.onAction(onOpen)}
              >
                Open dish page →
              </button>
            )}
            {onRemove && (
              <button
                type="button"
                className="a2ui-ghost-btn"
                onClick={() => ctx.onAction(onRemove)}
              >
                Remove
              </button>
            )}
          </div>
        </div>
      </article>
    );
  },

  EvidenceBadge: (props, ctx) => {
    const tier = resolvePointer(ctx.dataModel, props.tierRef);
    if (typeof tier !== "string") return null;
    return (
      <EvidenceLabel
        resolvedTier={tier}
        subject={
          // An agent payload written before the rename may still say
          // "thread"; the reader-facing word is "route" (2026-12-24).
          props.subject === "thread"
            ? "route"
            : (props.subject as
                | "claim"
                | "association"
                | "route"
                | "beat"
                | undefined)
        }
        withMeaning={Boolean(props.withMeaning)}
      />
    );
  },

  LineageVerdictBanner: (props, ctx) => {
    const verdict = resolvePointer(ctx.dataModel, props.verdictRef) as
      | { overallKind: VerdictKind; headline: string; pairs: A2UIPairVerdict[] }
      | undefined;
    if (!verdict) return null;

    return (
      <section
        className={`a2ui-card a2ui-verdict a2ui-verdict--${verdict.overallKind}`}
        aria-label="Relationship verdict"
      >
        <p className="a2ui-eyebrow">
          RELATIONSHIP VERDICT · {VERDICT_LABELS[verdict.overallKind]}
        </p>
        <h3 className="a2ui-verdict__headline">{verdict.headline}</h3>

        {verdict.pairs.length > 0 && (
          <ul className="a2ui-verdict__pairs">
            {verdict.pairs.map((pair) => (
              <li key={pair.pairKey} className="a2ui-verdict__pair">
                <div className="a2ui-verdict__pair-head">
                  <strong>
                    {pair.dishAName} × {pair.dishBName}
                  </strong>
                  <span className="a2ui-tag">{VERDICT_LABELS[pair.kind]}</span>
                </div>
                <p className="a2ui-verdict__pair-summary">{pair.summary}</p>

                {props.showExplanations !== false &&
                  pair.sharedLineages.length > 0 && (
                    <div className="a2ui-lineage-list">
                      {pair.sharedLineages.map((lin) => (
                        <div
                          key={`${pair.pairKey}:${lin.lineageSlug}`}
                          className="a2ui-lineage-item"
                        >
                          <p className="a2ui-lineage-item__title">
                            Shared concept:{" "}
                            <a
                              href={`/routes/${encodeURIComponent(lin.lineageSlug)}`}
                            >
                              {lin.lineageName}
                            </a>
                          </p>
                          <div className="a2ui-lineage-sides">
                            <div className="a2ui-lineage-side">
                              <span className="a2ui-lineage-side__head">
                                <strong>{lin.dishAName}</strong> (
                                {lin.roleA ?? "member"})
                                {lin.evidenceA && (
                                  <EvidenceLabel
                                    resolvedTier={lin.evidenceA}
                                    subject="claim"
                                  />
                                )}
                              </span>
                              {lin.explanationA && <p>{lin.explanationA}</p>}
                            </div>
                            <div className="a2ui-lineage-side">
                              <span className="a2ui-lineage-side__head">
                                <strong>{lin.dishBName}</strong> (
                                {lin.roleB ?? "member"})
                                {lin.evidenceB && (
                                  <EvidenceLabel
                                    resolvedTier={lin.evidenceB}
                                    subject="claim"
                                  />
                                )}
                              </span>
                              {lin.explanationB && <p>{lin.explanationB}</p>}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  },

  ConnectionStrip: (props, ctx) => {
    const edges = resolvePointer(ctx.dataModel, props.edgesRef) as
      | A2UIRelationEdge[]
      | undefined;
    if (!edges || edges.length === 0) return null;

    return (
      <section className="a2ui-card" aria-label="Recorded dish connections">
        <p className="a2ui-eyebrow">RECORDED CONNECTIONS</p>
        <ul className="a2ui-edge-list">
          {edges.map((edge) => (
            <li key={edge.id} className="a2ui-edge-item">
              <div className="a2ui-edge-item__line">
                <a href={`/dishes/${encodeURIComponent(edge.fromSlug)}`}>
                  {edge.fromName}
                </a>
                <span className="a2ui-edge-item__arrow" aria-hidden="true">
                  {edge.isSymmetric ? "↔" : "→"}
                </span>
                <a href={`/dishes/${encodeURIComponent(edge.toSlug)}`}>
                  {edge.toName}
                </a>
                <span className="a2ui-tag">
                  {edge.relationName ?? edge.relationType}
                </span>
                {edge.classification && (
                  <span className="a2ui-tag">Classification only</span>
                )}
              </div>
              {edge.reason && (
                <p className="a2ui-edge-item__reason">{edge.reason}</p>
              )}
            </li>
          ))}
        </ul>
      </section>
    );
  },

  AtlasMapSync: (props, ctx) => {
    const viewport = resolvePointer(ctx.dataModel, props.viewportRef) as
      | A2UIViewportModel
      | undefined;
    if (!viewport) return null;

    const isGlobeSync = props.mode === "sync_atlas_globe";

    return (
      <section
        className="a2ui-card"
        aria-label="Geographic coordinates summary"
      >
        <p className="a2ui-eyebrow">GEOGRAPHIC FOOTPRINT</p>
        {isGlobeSync ? (
          <>
            {viewport.pins.length > 0 ? (
              <ul className="a2ui-pin-list">
                {viewport.pins.map((pin) => (
                  <li key={pin.dishSlug} className="a2ui-pin-item">
                    <div>
                      <strong>
                        <a href={`/dishes/${encodeURIComponent(pin.dishSlug)}`}>
                          {pin.dishName}
                        </a>
                      </strong>
                      <span className="a2ui-pin-item__place">
                        {" "}
                        — {pin.placeLabel}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="a2ui-link-btn"
                      onClick={() =>
                        ctx.onAction({
                          name: "focus_map_place",
                          payload: {
                            dishSlug: pin.dishSlug,
                            placeLabel: pin.placeLabel,
                            lat: pin.lat,
                            lng: pin.lng,
                          },
                        })
                      }
                    >
                      Focus on map
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="a2ui-muted">
                None of the selected dishes carry published coordinates yet.
              </p>
            )}
            {viewport.unmappedDishes.length > 0 && (
              <p className="a2ui-muted a2ui-pin-unmapped">
                Not yet pinned on the map:{" "}
                {viewport.unmappedDishes.map((d) => d.name).join(", ")}.
              </p>
            )}
          </>
        ) : (
          <AtlasMapCard viewport={viewport} />
        )}
      </section>
    );
  },

  IngredientDiffMatrix: (props, ctx) => {
    const matrix = resolvePointer(ctx.dataModel, props.matrixRef) as
      | A2UIIngredientMatrix
      | undefined;
    if (!matrix) return null;

    const renderGroup = (
      heading: string,
      rows: A2UIIngredientMatrix["ingredients"],
      linkPrefix: string | null,
    ) => {
      if (rows.length === 0) return null;
      const shared = rows.filter((r) => r.sharedCount > 1);
      const unique = rows.filter((r) => r.sharedCount === 1);

      return (
        <div className="a2ui-matrix-group">
          <h3 className="a2ui-matrix-group__title">{heading}</h3>
          {shared.length > 0 && (
            <div className="a2ui-matrix-bucket">
              <p className="a2ui-matrix-bucket__label">Shared across dishes</p>
              <div className="a2ui-pill-wrap">
                {shared.map((row) => (
                  <span
                    key={row.id}
                    className={`a2ui-pill${row.sharedByAll ? " a2ui-pill--all" : ""}`}
                  >
                    {linkPrefix ? (
                      <a href={`${linkPrefix}/${encodeURIComponent(row.slug)}`}>
                        {row.name}
                      </a>
                    ) : (
                      row.name
                    )}
                    <span className="a2ui-pill__count">
                      {row.sharedCount}/{matrix.dishSlugs.length}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {unique.length > 0 && (
            <div className="a2ui-matrix-bucket">
              <p className="a2ui-matrix-bucket__label">Dish-specific</p>
              <div className="a2ui-pill-wrap">
                {unique.map((row) => {
                  const ownerSlug = row.dishSlugs[0] ?? "";
                  const ownerName = matrix.dishNames[ownerSlug] ?? ownerSlug;
                  return (
                    <span key={row.id} className="a2ui-pill">
                      {linkPrefix ? (
                        <a
                          href={`${linkPrefix}/${encodeURIComponent(row.slug)}`}
                        >
                          {row.name}
                        </a>
                      ) : (
                        row.name
                      )}
                      <span className="a2ui-pill__owner">{ownerName}</span>
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      );
    };

    return (
      <section
        className="a2ui-card"
        aria-label="Ingredient and category overlap"
      >
        <p className="a2ui-eyebrow">INGREDIENTS & MIGRATORY CATEGORIES</p>
        {renderGroup("Ingredients", matrix.ingredients, "/ingredients")}
        {renderGroup("Ingredient categories", matrix.categories, null)}
      </section>
    );
  },

  JourneyBeatStrip: (props, ctx) => {
    const beats = resolvePointer(ctx.dataModel, props.beatsRef) as
      | A2UIJourneyBeatItem[]
      | undefined;
    const movements = resolvePointer(ctx.dataModel, props.movementsRef) as
      | A2UIJourneyMovementItem[]
      | undefined;
    if (!beats || beats.length === 0) return null;

    return (
      <section className="a2ui-card" aria-label="Dated historical chapters">
        <p className="a2ui-eyebrow">CHRONOLOGICAL JOURNEY CHAPTERS</p>
        <ol className="a2ui-timeline">
          {beats.map((beat) => (
            <li key={beat.id} className="a2ui-timeline__item">
              <div className="a2ui-timeline__head">
                <span className="a2ui-timeline__date">
                  {beat.dateLabel ?? "Undated"}
                </span>
                <strong className="a2ui-timeline__dish">{beat.dishName}</strong>
                <span className="a2ui-timeline__place">{beat.placeName}</span>
                {beat.evidence && (
                  <EvidenceLabel resolvedTier={beat.evidence} subject="beat" />
                )}
              </div>
              <p className="a2ui-timeline__text">{beat.title ?? beat.label}</p>
            </li>
          ))}
        </ol>

        {movements && movements.length > 0 && (
          <div className="a2ui-movements">
            <p className="a2ui-matrix-bucket__label">Evidenced movements</p>
            <ul className="a2ui-edge-list">
              {movements.map((m) => (
                <li key={m.id} className="a2ui-edge-item">
                  <strong>{m.dishName}:</strong> {m.label}{" "}
                  {m.evidence && (
                    <EvidenceLabel resolvedTier={m.evidence} subject="claim" />
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    );
  },

  SynthesisNote: (props) => {
    const body = typeof props.body === "string" ? props.body : "";
    const mode =
      props.mode === "ai_synthesis" ? "ai_synthesis" : "deterministic";
    const cited = Array.isArray(props.citedSourceIds)
      ? props.citedSourceIds
      : [];
    const gaps = Array.isArray(props.gapsNoted)
      ? (props.gapsNoted as string[])
      : [];

    return (
      <aside className="a2ui-synthesis" aria-label="Atlas exploration summary">
        <p className="a2ui-eyebrow">
          {mode === "ai_synthesis"
            ? "ATLAS AI SYNTHESIS"
            : "ATLAS GRAPH SUMMARY"}{" "}
          · {cited.length} CITED SOURCE{cited.length === 1 ? "" : "S"}
        </p>
        <p className="a2ui-synthesis__body">{body}</p>
        {gaps.length > 0 && (
          <ul className="a2ui-synthesis__gaps">
            {gaps.map((gap) => (
              <li key={gap}>{gap}</li>
            ))}
          </ul>
        )}
      </aside>
    );
  },

  SourceList: (props, ctx) => {
    const sources = resolvePointer(ctx.dataModel, props.sourcesRef) as
      | A2UICitation[]
      | undefined;
    if (!sources || sources.length === 0) return null;

    const heading =
      typeof props.heading === "string" ? props.heading : "Exploration sources";
    const defaultOpen = props.collapsedByDefault === false;

    return (
      <section className="a2ui-card" aria-label={heading}>
        <details open={defaultOpen}>
          <summary className="a2ui-sources__summary">
            {heading} ({sources.length})
          </summary>
          <ol className="a2ui-sources__list">
            {sources.map((src) => (
              <li key={src.id} className="a2ui-sources__item">
                <EvidenceLabel resolvedTier={src.evidence} subject="claim" />{" "}
                {src.url ? (
                  <a href={src.url} target="_blank" rel="noopener noreferrer">
                    {src.title ?? src.url}
                  </a>
                ) : (
                  <span>{src.title ?? "Untitled source"}</span>
                )}
                {src.publisher && (
                  <span className="a2ui-muted"> — {src.publisher}</span>
                )}
                {src.year && <span className="a2ui-muted"> ({src.year})</span>}
              </li>
            ))}
          </ol>
        </details>
      </section>
    );
  },
};
