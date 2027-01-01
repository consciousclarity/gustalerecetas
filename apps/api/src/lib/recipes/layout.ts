// Pure D4 `recipes.recipe_layout` & `difficulty` parsers (0065).
//
// Zero database imports so unit tests can exercise every edge case
// directly without a running Postgres instance or built @gustale/db.

export type RecipeDifficulty = "simple" | "moderate" | "demanding";

export interface RecipeTimelineSegment {
  key: string;
  minutes: number;
  mode: "active" | "waiting";
  label: string | null;
}

export interface RecipeLayoutStep {
  key: string;
  position: number | null;
  section: string | null;
  keyMoment: boolean;
  cueMissing: boolean;
  timeMin: number | null;
  timeMax: number | null;
  dispute: string | null;
  cue: Record<string, string | null>;
}

export interface RecipeLayoutEquipment {
  key: string;
  label: string;
  size: string | null;
}

export interface RecipeMethodDecision {
  key: string;
  topic: string;
  choice: string;
  basis: string;
  reason: string;
  alternatives: { text: string }[];
}

export interface RecipeLayoutData {
  totalMin: number | null;
  activeMin: number | null;
  yieldPieces: number | null;
  piecesApprox: boolean;
  timeline: RecipeTimelineSegment[];
  equipment: RecipeLayoutEquipment[];
  steps: RecipeLayoutStep[];
  methodDecisions: RecipeMethodDecision[];
}

export function difficultyFromInt(
  value: number | null | undefined,
): RecipeDifficulty | null {
  if (value === 1) return "simple";
  if (value === 2) return "moderate";
  if (value === 3) return "demanding";
  return null;
}

function asPositiveInt(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  return Math.round(value);
}

/**
 * Normalise the nullable D4 `recipes.recipe_layout` jsonb into a safe,
 * typed shape for the frontend. Returns null when no layout is stored.
 */
export function parseRecipeLayout(
  raw: unknown,
  locale = "en",
): RecipeLayoutData | null {
  if (!raw || typeof raw !== "object") return null;
  const doc = raw as Record<string, unknown>;

  const labelsRoot =
    doc.labels && typeof doc.labels === "object"
      ? (doc.labels as Record<string, Record<string, Record<string, string>>>)
      : {};
  const locLabels =
    labelsRoot[locale] ?? labelsRoot.en ?? Object.values(labelsRoot)[0] ?? {};
  const timelineLabels = locLabels.timeline ?? {};
  const equipmentLabels = locLabels.equipment ?? {};

  const timeline: RecipeTimelineSegment[] = Array.isArray(doc.timeline)
    ? doc.timeline
        .filter((item): item is Record<string, unknown> =>
          Boolean(item && typeof item === "object"),
        )
        .map((item) => {
          const key = typeof item.key === "string" ? item.key : "";
          const minutes = asPositiveInt(item.minutes);
          const mode: "active" | "waiting" =
            item.mode === "waiting" ? "waiting" : "active";
          return {
            key,
            minutes: minutes ?? 0,
            mode,
            label: (key && timelineLabels[key]) || null,
          };
        })
        .filter((seg) => seg.minutes > 0)
    : [];

  const equipment: RecipeLayoutEquipment[] = Array.isArray(doc.equipment)
    ? doc.equipment
        .filter((item): item is Record<string, unknown> =>
          Boolean(item && typeof item === "object"),
        )
        .map((item) => {
          const key = typeof item.key === "string" ? item.key : "";
          const label =
            (key && equipmentLabels[key]) ||
            (typeof item.label === "string" ? item.label : "");
          const size =
            typeof item.size === "string" && item.size.trim()
              ? item.size.trim()
              : null;
          return { key, label, size };
        })
        .filter((eq) => eq.label.length > 0)
    : [];

  const steps: RecipeLayoutStep[] = Array.isArray(doc.steps)
    ? doc.steps
        .filter((item): item is Record<string, unknown> =>
          Boolean(item && typeof item === "object"),
        )
        .map((item) => {
          const cueObj: Record<string, string | null> = {};
          if (item.cue && typeof item.cue === "object") {
            for (const [k, v] of Object.entries(
              item.cue as Record<string, unknown>,
            )) {
              cueObj[k] = typeof v === "string" && v.trim() ? v.trim() : null;
            }
          }
          return {
            key: typeof item.key === "string" ? item.key : "",
            position: asPositiveInt(item.position),
            section: typeof item.section === "string" ? item.section : null,
            keyMoment: item.key_moment === true,
            cueMissing: item.cue_missing === true,
            timeMin: asPositiveInt(item.time_min),
            timeMax: asPositiveInt(item.time_max),
            dispute: typeof item.dispute === "string" ? item.dispute : null,
            cue: cueObj,
          };
        })
    : [];

  const methodDecisions: RecipeMethodDecision[] = Array.isArray(
    doc.method_decisions,
  )
    ? doc.method_decisions
        .filter((item): item is Record<string, unknown> =>
          Boolean(item && typeof item === "object"),
        )
        .map((item) => ({
          key: typeof item.key === "string" ? item.key : "",
          topic: typeof item.topic === "string" ? item.topic : "",
          choice: typeof item.choice === "string" ? item.choice : "",
          basis: typeof item.basis === "string" ? item.basis : "",
          reason: typeof item.reason === "string" ? item.reason : "",
          alternatives: Array.isArray(item.alternatives)
            ? item.alternatives
                .filter((a): a is Record<string, unknown> =>
                  Boolean(a && typeof a === "object"),
                )
                .map((a) => ({
                  text: typeof a.text === "string" ? a.text : "",
                }))
                .filter((a) => a.text.length > 0)
            : [],
        }))
        .filter((d) => d.choice.length > 0 && d.reason.length > 0)
    : [];

  const totalMin = asPositiveInt(doc.total_min);
  const activeMin = asPositiveInt(doc.active_min);
  const yieldPieces = asPositiveInt(doc.yield_pieces);
  const piecesApprox = doc.pieces_approx === true;

  if (
    totalMin == null &&
    activeMin == null &&
    yieldPieces == null &&
    timeline.length === 0 &&
    equipment.length === 0 &&
    steps.length === 0 &&
    methodDecisions.length === 0
  ) {
    return null;
  }

  return {
    totalMin,
    activeMin,
    yieldPieces,
    piecesApprox,
    timeline,
    equipment,
    steps,
    methodDecisions,
  };
}
