import { db } from "@gustale/db";
import { sql } from "drizzle-orm";
import { depthEvidenceLabel } from "./depth-tier.js";

export interface DivergenceCapabilities {
  hasDishDivergenceColumns: boolean;
  hasSlugRedirectsTable: boolean;
  hasPracticeDivergenceAxes: boolean;
  hasNameRelationMeta: boolean;
}

let cachedCaps: DivergenceCapabilities | null = null;

export function resetDivergenceCapabilitiesCache(): void {
  cachedCaps = null;
}

export async function probeDivergenceCapabilities(): Promise<DivergenceCapabilities> {
  if (cachedCaps) return cachedCaps;

  const [colRows, tblRows] = await Promise.all([
    db.execute(sql`
      SELECT table_name, column_name
        FROM information_schema.columns
       WHERE table_schema = 'public'
         AND (
           (table_name = 'dishes' AND column_name = 'divergence_tier')
           OR (table_name = 'dish_practice_notes' AND column_name = 'divergence_axes')
           OR (table_name = 'dish_name_relations' AND column_name = 'shared_label')
         )
    `),
    db.execute(sql`
      SELECT table_name
        FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_name = 'dish_slug_redirects'
    `),
  ]);

  const cols = new Set(
    (
      colRows as unknown as Array<{ table_name: string; column_name: string }>
    ).map((r) => `${r.table_name}.${r.column_name}`),
  );
  const tbls = new Set(
    (tblRows as unknown as Array<{ table_name: string }>).map(
      (r) => r.table_name,
    ),
  );

  cachedCaps = {
    hasDishDivergenceColumns: cols.has("dishes.divergence_tier"),
    hasSlugRedirectsTable: tbls.has("dish_slug_redirects"),
    hasPracticeDivergenceAxes: cols.has("dish_practice_notes.divergence_axes"),
    hasNameRelationMeta: cols.has("dish_name_relations.shared_label"),
  };
  return cachedCaps;
}

export interface SlugRedirectMatch {
  fromSlug: string;
  toSlug: string;
  httpStatus: 301 | 308;
  reason: string;
}

export async function resolveDishSlugRedirect(
  slug: string,
  caps?: DivergenceCapabilities,
): Promise<SlugRedirectMatch | null> {
  const c = caps ?? (await probeDivergenceCapabilities());
  if (!c.hasSlugRedirectsTable) return null;

  const rows = (await db.execute(sql`
    SELECT r.from_slug, r.to_slug, r.http_status, r.reason
      FROM public.dish_slug_redirects r
      JOIN public.dishes target ON target.slug = r.to_slug AND target.status = 'published'
     WHERE r.from_slug = ${slug}
     LIMIT 1
  `)) as unknown as Array<{
    from_slug: string;
    to_slug: string;
    http_status: number;
    reason: string;
  }>;

  const hit = rows[0];
  if (!hit) return null;
  return {
    fromSlug: hit.from_slug,
    toSlug: hit.to_slug,
    httpStatus: hit.http_status === 308 ? 308 : 301,
    reason: hit.reason,
  };
}

export async function listDishSlugRedirects(
  caps?: DivergenceCapabilities,
): Promise<SlugRedirectMatch[]> {
  const c = caps ?? (await probeDivergenceCapabilities());
  if (!c.hasSlugRedirectsTable) return [];

  const rows = (await db.execute(sql`
    SELECT from_slug, to_slug, http_status, reason
      FROM public.dish_slug_redirects
     ORDER BY from_slug ASC
  `)) as unknown as Array<{
    from_slug: string;
    to_slug: string;
    http_status: number;
    reason: string;
  }>;

  return rows.map((r) => ({
    fromSlug: r.from_slug,
    toSlug: r.to_slug,
    httpStatus: r.http_status === 308 ? 308 : 301,
    reason: r.reason,
  }));
}

export interface DishDivergenceAxes {
  geographic_granularity?: string;
  cooking_method?: string;
  structure_assembly?: string;
  base_thickener?: string;
  fat_sweetener_acid?: string;
  protein_grain_nut?: string;
  orthographic_variants?: string[];
}

export interface DishDivergenceVariant {
  id: string;
  label: string;
  labelLocal: string | null;
  country: string | null;
  region: string | null;
  whatChanges: string | null;
  howAchieved: string | null;
  whatIsPerceived: string | null;
  targetDishSlug: string | null;
  targetDishName: string | null;
  axes: DishDivergenceAxes;
  /** The document THIS form rests on. Never another form's. */
  citation: {
    label: string;
    href: string | null;
    title: string;
    publisher: string | null;
    year: number | null;
  } | null;
  evidence: "documented" | "likely" | "disputed" | "unverified";
}

export interface DishDivergenceHomonym {
  slug: string;
  name: string;
  shortDescription: string | null;
  sharedLabel: string | null;
  explanation: string | null;
  evidence: "documented" | "likely" | "disputed" | "unverified";
}

export interface DishVariationPin {
  id: string;
  label: string;
  countryCode: string | null;
  adminRegion: string | null;
  lat: number;
  lng: number;
  notes: string | null;
}

export interface DishDivergencePayload {
  tier: 1 | 2 | 3 | 4 | null;
  entityRole: "CANONICAL" | "HUB" | "VARIANT" | "HOMONYM_HUB";
  modelingPattern:
    | "SINGLE_ENTITY_WITH_VARIANTS"
    | "UMBRELLA_PARENT_WITH_CHILD_ENTITIES"
    | "DISAMBIGUATION_HUB"
    | null;
  disambiguationSummary: string | null;
  evidence: "documented" | "likely" | "disputed" | "unverified";
  parentHub: { slug: string; name: string } | null;
  variants: DishDivergenceVariant[];
  homonyms: DishDivergenceHomonym[];
  variationPins: DishVariationPin[];
}

export interface DishDivergenceRowMeta {
  divergenceTier?: number | null;
  entityRole?: string | null;
  modelingPattern?: string | null;
  disambiguationSummary?: string | null;
  divergenceEvidenceStatus?: string | null;
}

export async function readDishDivergence(
  dishId: string,
  meta: DishDivergenceRowMeta,
  caps?: DivergenceCapabilities,
): Promise<DishDivergencePayload | null> {
  const c = caps ?? (await probeDivergenceCapabilities());
  if (!c.hasDishDivergenceColumns) return null;

  const rawTier = meta.divergenceTier;
  const tier: 1 | 2 | 3 | 4 | null =
    rawTier === 1 || rawTier === 2 || rawTier === 3 || rawTier === 4
      ? rawTier
      : null;

  const entityRole: DishDivergencePayload["entityRole"] =
    meta.entityRole === "HUB" ||
    meta.entityRole === "VARIANT" ||
    meta.entityRole === "HOMONYM_HUB"
      ? meta.entityRole
      : "CANONICAL";

  const modelingPattern: DishDivergencePayload["modelingPattern"] =
    meta.modelingPattern === "SINGLE_ENTITY_WITH_VARIANTS" ||
    meta.modelingPattern === "UMBRELLA_PARENT_WITH_CHILD_ENTITIES" ||
    meta.modelingPattern === "DISAMBIGUATION_HUB"
      ? meta.modelingPattern
      : null;

  const [variantRows, homonymRows, parentRows, pinRows] = await Promise.all([
    c.hasPracticeDivergenceAxes
      ? db.execute(sql`
          SELECT
            n.id,
            n.label,
            n.label_local,
            n.country,
            n.region,
            n.what_changes,
            n.how_achieved,
            n.what_is_perceived,
            n.divergence_axes,
            s.source_class,
            s.title AS source_title,
            s.publisher AS source_publisher,
            s.year AS source_year,
            s.url AS source_url,
            td.slug AS target_dish_slug,
            td.canonical_name AS target_dish_name
          FROM public.dish_practice_notes n
          LEFT JOIN public.sources s ON s.id = n.source_id
          LEFT JOIN public.dishes td ON td.id = n.target_dish_id AND td.status = 'published'
          WHERE n.dish_id = ${dishId}
            AND n.kind = 'preparation'
            AND n.dimension = 'regional_style'
            AND n.divergence_axes <> '{}'::jsonb
          ORDER BY n.sequence ASC
        `)
      : Promise.resolve([]),
    c.hasNameRelationMeta
      ? db.execute(sql`
          SELECT
            d.slug,
            d.canonical_name AS name,
            d.short_description,
            nr.shared_label,
            nr.explanation,
            s.source_class
          FROM public.dish_name_relations nr
          JOIN public.dishes d
            ON d.id = CASE WHEN nr.from_dish_id = ${dishId} THEN nr.to_dish_id ELSE nr.from_dish_id END
           AND d.status = 'published'
          LEFT JOIN public.sources s ON s.id = nr.source_id
          WHERE (nr.from_dish_id = ${dishId} OR nr.to_dish_id = ${dishId})
            AND nr.relation_kind = 'homonym'
            AND d.entity_role <> 'HOMONYM_HUB'
          ORDER BY d.canonical_name ASC
        `)
      : Promise.resolve([]),
    c.hasNameRelationMeta
      ? db.execute(sql`
          SELECT d.slug, d.canonical_name AS name
            FROM public.dish_name_relations nr
            JOIN public.dishes d
              ON d.id = nr.from_dish_id
             AND d.status = 'published'
             AND d.entity_role IN ('HUB', 'HOMONYM_HUB')
           WHERE nr.to_dish_id = ${dishId}
             AND nr.relation_kind IN ('homonym', 'alias')
           LIMIT 1
        `)
      : Promise.resolve([]),
    db.execute(sql`
      SELECT
        id,
        label,
        country_code,
        admin_region,
        latitude::float8 AS lat,
        longitude::float8 AS lng,
        notes
      FROM public.dish_locations
      WHERE dish_id = ${dishId}
        AND location_type = 'variation_point'
      ORDER BY is_primary DESC, label ASC
    `),
  ]);

  const variants: DishDivergenceVariant[] = (
    variantRows as unknown as Array<{
      id: string;
      label: string;
      label_local: string | null;
      country: string | null;
      region: string | null;
      what_changes: string | null;
      how_achieved: string | null;
      what_is_perceived: string | null;
      divergence_axes: DishDivergenceAxes | null;
      source_class: string | null;
      source_title: string | null;
      source_publisher: string | null;
      source_year: number | null;
      source_url: string | null;
      target_dish_slug: string | null;
      target_dish_name: string | null;
    }>
  ).map((r) => ({
    id: r.id,
    label: r.label,
    labelLocal: r.label_local,
    country: r.country,
    region: r.region,
    whatChanges: r.what_changes,
    howAchieved: r.how_achieved,
    whatIsPerceived: r.what_is_perceived,
    targetDishSlug: r.target_dish_slug,
    targetDishName: r.target_dish_name,
    axes: r.divergence_axes ?? {},
    citation:
      r.source_title || r.source_url
        ? {
            label: r.source_publisher?.trim() || r.source_title || "Source",
            href: r.source_url,
            title: r.source_title ?? "",
            publisher: r.source_publisher,
            year: r.source_year,
          }
        : null,
    evidence: depthEvidenceLabel({ sourceClass: r.source_class }),
  }));

  const homonyms: DishDivergenceHomonym[] = (
    homonymRows as unknown as Array<{
      slug: string;
      name: string;
      short_description: string | null;
      shared_label: string | null;
      explanation: string | null;
      source_class: string | null;
    }>
  ).map((r) => ({
    slug: r.slug,
    name: r.name,
    shortDescription: r.short_description,
    sharedLabel: r.shared_label,
    explanation: r.explanation,
    evidence: depthEvidenceLabel({ sourceClass: r.source_class }),
  }));

  const parentRow = (
    parentRows as unknown as Array<{ slug: string; name: string }>
  )[0];

  const variationPins: DishVariationPin[] = (
    pinRows as unknown as Array<{
      id: string;
      label: string | null;
      country_code: string | null;
      admin_region: string | null;
      lat: number;
      lng: number;
      notes: string | null;
    }>
  ).map((r) => ({
    id: r.id,
    label: r.label ?? r.admin_region ?? "Regional point",
    countryCode: r.country_code,
    adminRegion: r.admin_region,
    lat: Number(r.lat),
    lng: Number(r.lng),
    notes: r.notes,
  }));

  const hasContent =
    tier !== null ||
    entityRole !== "CANONICAL" ||
    Boolean(meta.disambiguationSummary) ||
    variants.length > 0 ||
    homonyms.length > 0 ||
    variationPins.length > 0;

  if (!hasContent) return null;

  const evidence: DishDivergencePayload["evidence"] =
    meta.divergenceEvidenceStatus === "evidenced"
      ? "documented"
      : meta.divergenceEvidenceStatus === "provisional"
        ? "likely"
        : "unverified";

  return {
    tier,
    entityRole,
    modelingPattern,
    disambiguationSummary: meta.disambiguationSummary ?? null,
    evidence,
    parentHub: parentRow ?? null,
    variants,
    homonyms,
    variationPins,
  };
}

export interface CompareDivergenceSide {
  tier: 1 | 2 | 3 | 4 | null;
  entityRole: "CANONICAL" | "HUB" | "VARIANT" | "HOMONYM_HUB";
  disambiguationSummary: string | null;
  evidence: "documented" | "likely" | "disputed" | "unverified";
}

export interface CompareDivergence {
  relationship: "lexical_homonym" | "divergent_relatives" | "independent_tiers";
  note: string | null;
  evidence: "documented" | "likely" | "disputed" | "unverified";
  a: CompareDivergenceSide;
  b: CompareDivergenceSide;
}

function mapDivergenceEvidence(
  raw: string | null | undefined,
): "documented" | "likely" | "disputed" | "unverified" {
  if (raw === "evidenced") return "documented";
  if (raw === "provisional") return "likely";
  return "unverified";
}

function normalizeTier(raw: number | null | undefined): 1 | 2 | 3 | 4 | null {
  if (raw === 1 || raw === 2 || raw === 3 || raw === 4) return raw;
  return null;
}

function normalizeRole(
  raw: string | null | undefined,
): "CANONICAL" | "HUB" | "VARIANT" | "HOMONYM_HUB" {
  if (raw === "HUB" || raw === "VARIANT" || raw === "HOMONYM_HUB") return raw;
  return "CANONICAL";
}

/**
 * Read pairwise culinary divergence & polysemy context for GET /api/compare.
 *
 * Capability-checked so a database before migration 0077 degrades cleanly to null.
 */
export async function readCompareDivergence(
  dishAId: string,
  dishBId: string,
  caps?: DivergenceCapabilities,
): Promise<CompareDivergence | null> {
  const c = caps ?? (await probeDivergenceCapabilities());
  if (!c.hasDishDivergenceColumns) return null;

  const [dishRows, edgeRows, relRows, siblingHubRows] = await Promise.all([
    db.execute(sql`
      SELECT
        id,
        divergence_tier,
        entity_role,
        disambiguation_summary,
        divergence_evidence_status
      FROM public.dishes
      WHERE id IN (${dishAId}, ${dishBId})
    `),
    db.execute(sql`
      SELECT identity_kind, explanation, evidence_status
      FROM public.dish_identities
      WHERE (from_dish_id = ${dishAId} AND to_dish_id = ${dishBId})
         OR (from_dish_id = ${dishBId} AND to_dish_id = ${dishAId})
      ORDER BY
        CASE identity_kind
          WHEN 'lexical_homonym' THEN 1
          WHEN 'historically_related' THEN 2
          WHEN 'regional_variant' THEN 3
          WHEN 'framework_child' THEN 4
          ELSE 5
        END
      LIMIT 1
    `),
    db.execute(sql`
      SELECT r.reason
      FROM public.dish_relations r
      JOIN public.relation_types rt ON rt.id = r.relation_type_id
      WHERE rt.slug = 'lexical_homonym'
        AND (
          (r.from_dish_id = ${dishAId} AND r.to_dish_id = ${dishBId})
          OR (r.from_dish_id = ${dishBId} AND r.to_dish_id = ${dishAId})
        )
      LIMIT 1
    `),
    db.execute(sql`
      SELECT hub.canonical_name AS hub_name, hub.disambiguation_summary AS hub_summary
      FROM public.dish_identities a_edge
      JOIN public.dish_identities b_edge
        ON a_edge.from_dish_id = b_edge.from_dish_id
      JOIN public.dishes hub
        ON hub.id = a_edge.from_dish_id AND hub.entity_role = 'HOMONYM_HUB'
      WHERE a_edge.identity_kind = 'lexical_homonym'
        AND b_edge.identity_kind = 'lexical_homonym'
        AND a_edge.to_dish_id = ${dishAId}
        AND b_edge.to_dish_id = ${dishBId}
      LIMIT 1
    `),
  ]);

  const byId = new Map(
    (
      dishRows as unknown as Array<{
        id: string;
        divergence_tier: number | null;
        entity_role: string | null;
        disambiguation_summary: string | null;
        divergence_evidence_status: string | null;
      }>
    ).map((r) => [r.id, r]),
  );

  const rowA = byId.get(dishAId);
  const rowB = byId.get(dishBId);
  const sideA: CompareDivergenceSide = {
    tier: normalizeTier(rowA?.divergence_tier),
    entityRole: normalizeRole(rowA?.entity_role),
    disambiguationSummary: rowA?.disambiguation_summary ?? null,
    evidence: mapDivergenceEvidence(rowA?.divergence_evidence_status),
  };
  const sideB: CompareDivergenceSide = {
    tier: normalizeTier(rowB?.divergence_tier),
    entityRole: normalizeRole(rowB?.entity_role),
    disambiguationSummary: rowB?.disambiguation_summary ?? null,
    evidence: mapDivergenceEvidence(rowB?.divergence_evidence_status),
  };

  const edge = (
    edgeRows as unknown as Array<{
      identity_kind: string;
      explanation: string | null;
      evidence_status: string | null;
    }>
  )[0];
  const homonymRel = (
    relRows as unknown as Array<{ reason: string | null }>
  )[0];
  const siblingHub = (
    siblingHubRows as unknown as Array<{
      hub_name: string;
      hub_summary: string | null;
    }>
  )[0];

  const isHomonym =
    edge?.identity_kind === "lexical_homonym" ||
    Boolean(homonymRel) ||
    Boolean(siblingHub);
  const isDivergentRelative =
    !isHomonym &&
    Boolean(edge) &&
    (edge?.identity_kind === "historically_related" ||
      edge?.identity_kind === "regional_variant" ||
      edge?.identity_kind === "framework_child" ||
      edge?.identity_kind === "shared_dish");

  const hasAnySignal =
    isHomonym ||
    isDivergentRelative ||
    sideA.tier !== null ||
    sideB.tier !== null;
  if (!hasAnySignal) return null;

  return {
    relationship: isHomonym
      ? "lexical_homonym"
      : isDivergentRelative
        ? "divergent_relatives"
        : "independent_tiers",
    note:
      edge?.explanation ??
      homonymRel?.reason ??
      siblingHub?.hub_summary ??
      null,
    evidence: edge
      ? mapDivergenceEvidence(edge.evidence_status)
      : sideA.evidence === "documented" && sideB.evidence === "documented"
        ? "documented"
        : "unverified",
    a: sideA,
    b: sideB,
  };
}
