// Reproducible recipe specification extracted from `recipes.recipe_layout`.
//
// Reads language-neutral culinary parameters (total time including rests,
// tested yield pieces/weight, vessel geometry & material, and per-step
// target/internal temperatures and physical-state endpoints) without
// failing when `recipe_layout` is NULL or partial.

export interface RecipeEquipmentSpec {
  key: string;
  /** The reader's name for it, from `labels.en`. The key is internal. */
  label: string | null;
  size: string | null;
  material: string | null;
  shape: string | null;
}

export interface RecipeStepSpec {
  key: string;
  timeMin: number | null;
  timeMax: number | null;
  targetTempC: number | null;
  internalTempC: number | null;
  physicalEndpoint: string | null;
}

export interface RecipeReproducibleSpec {
  totalMinutes: number | null;
  yieldPieces: number | null;
  piecesApprox: boolean;
  yieldWeightG: number | null;
  equipment: RecipeEquipmentSpec[];
  stepSpecs: RecipeStepSpec[];
}

function asPositiveNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : null;
}

function asFiniteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asNonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}

export function readReproducibleSpec(
  recipeLayout: unknown,
): RecipeReproducibleSpec {
  const empty: RecipeReproducibleSpec = {
    totalMinutes: null,
    yieldPieces: null,
    piecesApprox: false,
    yieldWeightG: null,
    equipment: [],
    stepSpecs: [],
  };

  if (!recipeLayout || typeof recipeLayout !== "object") {
    return empty;
  }

  const layout = recipeLayout as Record<string, unknown>;
  const totalMinutes = asPositiveNumber(layout.total_min);
  const yieldPieces = asPositiveNumber(layout.yield_pieces);
  const piecesApprox = layout.pieces_approx === true;
  const yieldWeightG = asPositiveNumber(layout.yield_weight_g);

  const equipmentLabels = asObject(
    asObject(asObject(layout.labels).en).equipment,
  );
  const equipment: RecipeEquipmentSpec[] = [];
  if (Array.isArray(layout.equipment)) {
    for (const item of layout.equipment) {
      if (!item || typeof item !== "object") continue;
      const e = item as Record<string, unknown>;
      const key = asNonEmptyString(e.key);
      if (!key) continue;
      equipment.push({
        key,
        label: asNonEmptyString(equipmentLabels[key]),
        size: asNonEmptyString(e.size),
        material: asNonEmptyString(e.material),
        shape: asNonEmptyString(e.shape),
      });
    }
  }

  const stepSpecs: RecipeStepSpec[] = [];
  if (Array.isArray(layout.steps)) {
    for (const item of layout.steps) {
      if (!item || typeof item !== "object") continue;
      const s = item as Record<string, unknown>;
      const key = asNonEmptyString(s.key);
      if (!key) continue;
      const timeMin = asFiniteNumber(s.time_min);
      const timeMax = asFiniteNumber(s.time_max);
      const targetTempC = asFiniteNumber(s.target_temp_c);
      const internalTempC = asFiniteNumber(s.internal_temp_c);
      const physicalEndpoint = asNonEmptyString(s.physical_endpoint);
      if (
        timeMin === null &&
        timeMax === null &&
        targetTempC === null &&
        internalTempC === null &&
        physicalEndpoint === null
      ) {
        continue;
      }
      stepSpecs.push({
        key,
        timeMin,
        timeMax,
        targetTempC,
        internalTempC,
        physicalEndpoint,
      });
    }
  }

  return {
    totalMinutes,
    yieldPieces,
    piecesApprox,
    yieldWeightG,
    equipment,
    stepSpecs,
  };
}
