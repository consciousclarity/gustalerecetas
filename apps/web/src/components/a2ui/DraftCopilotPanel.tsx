/**
 * Stage 3 — Authenticated A2UI Contributor Copilot Panel for `/dishes/new`.
 *
 * Mounted inside `NewDishForm` ONLY after Better-auth verifies a signed-in user.
 * Calls same-origin `POST /api/a2ui/draft-assist` (`credentials: "include"`),
 * renders the returned A2UI component tree strictly through
 * `GUSTALE_DRAFT_A2UI_REGISTRY`, and lets the contributor apply proposed fields
 * directly into `NewDishForm` for human review before `POST /api/dishes`.
 */

import { useCallback, useMemo, useState } from "react";
import type { A2UIComponentNode } from "../../lib/a2ui/protocol";
import {
  type DraftA2UIActionCall,
  GUSTALE_DRAFT_A2UI_REGISTRY,
} from "./draft-registry";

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
  surface: {
    surfaceId: string;
    catalogId: string;
    protocolVersion: string;
    locale: string;
    plannerMode?: "deterministic" | "llm";
  };
  dataModel: Record<string, unknown>;
  rootId: string;
  components: A2UIComponentNode[];
}

export interface DraftCopilotPanelProps {
  currentDishName: string;
  locale?: string;
  onApplyDraft: (fields: DraftProposedFields) => void;
  onApplyGeo: (geo: DraftGeoCandidate) => void;
}

function resolveClientLocale(explicit?: string): string {
  if (explicit?.trim()) return explicit.trim();
  if (typeof document !== "undefined" && document.documentElement.lang) {
    return document.documentElement.lang.slice(0, 10);
  }
  return "en";
}

export function DraftCopilotPanel({
  currentDishName,
  locale,
  onApplyDraft,
  onApplyGeo,
}: DraftCopilotPanelProps) {
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dataModel, setDataModel] = useState<Record<string, unknown>>({});
  const [rootId, setRootId] = useState<string | null>(null);
  const [components, setComponents] = useState<A2UIComponentNode[]>([]);
  const [plannerMode, setPlannerMode] = useState<
    "deterministic" | "llm" | null
  >(null);
  const [appliedNotice, setAppliedNotice] = useState<string | null>(null);

  const nodesById = useMemo(
    () => new Map(components.map((c) => [c.id, c])),
    [components],
  );

  const handleAction = useCallback(
    (action: DraftA2UIActionCall) => {
      const payload = action.payload ?? {};
      if (action.name === "apply_draft_fields" && payload.proposed) {
        onApplyDraft(payload.proposed as DraftProposedFields);
        setAppliedNotice(
          "Applied proposed fields to the form below—review before creating draft.",
        );
        return;
      }
      if (action.name === "apply_geo_candidate" && payload.geo) {
        const geo = payload.geo as DraftGeoCandidate;
        onApplyGeo(geo);
        setAppliedNotice(`Set origin coordinates to ${geo.name}.`);
        return;
      }
      if (
        action.name === "open_dish_page" &&
        typeof payload.slug === "string"
      ) {
        window.open(
          `/dishes/${encodeURIComponent(payload.slug)}`,
          "_blank",
          "noopener,noreferrer",
        );
      }
    },
    [onApplyDraft, onApplyGeo],
  );

  const renderNode = useCallback(
    (id: string): React.ReactNode => {
      const renderTree = (nodeId: string): React.ReactNode => {
        const node = nodesById.get(nodeId);
        if (!node) return null;
        const renderer = GUSTALE_DRAFT_A2UI_REGISTRY[node.type];
        if (!renderer) return null;
        return renderer(node.props, {
          dataModel,
          nodesById,
          onAction: handleAction,
          renderNode: renderTree,
        });
      };
      return renderTree(id);
    },
    [dataModel, handleAction, nodesById],
  );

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
          locale: resolveClientLocale(locale),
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
      setDataModel(payload.dataModel);
      setRootId(payload.rootId);
      setComponents(payload.components);
      setPlannerMode(payload.surface?.plannerMode ?? "deterministic");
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
      <p className="a2ui-draft__eyebrow">
        A2UI Contributor Copilot
        {plannerMode && (
          <span>
            {" · "}
            {plannerMode === "llm" ? "AI-assisted draft" : "Grounded draft"}
          </span>
        )}
      </p>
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

      {rootId && renderNode(rootId)}
    </section>
  );
}
