import { z } from "zod";
import {
  dishDivergenceTier,
  dishEntityRole,
  dishModelingPattern,
} from "../schema/dishes.js";

export const dishDivergenceTierSchema = z
  .number()
  .int()
  .refine((v): v is (typeof dishDivergenceTier)[number] =>
    (dishDivergenceTier as readonly number[]).includes(v),
  );

export const dishEntityRoleSchema = z.enum(dishEntityRole);
export const dishModelingPatternSchema = z.enum(dishModelingPattern);

export const divergenceAxesSchema = z
  .object({
    geographic_granularity: z.string().min(1).max(80).optional(),
    cooking_method: z.string().min(1).max(240).optional(),
    structure_assembly: z.string().min(1).max(240).optional(),
    base_thickener: z.string().min(1).max(240).optional(),
    fat_sweetener_acid: z.string().min(1).max(240).optional(),
    protein_grain_nut: z.string().min(1).max(240).optional(),
    orthographic_variants: z.array(z.string().min(1).max(120)).optional(),
  })
  .strict();

export type DivergenceAxes = z.infer<typeof divergenceAxesSchema>;

export const dishSlugRedirectSchema = z
  .object({
    fromSlug: z.string().regex(/^[a-z0-9-]+$/),
    toSlug: z.string().regex(/^[a-z0-9-]+$/),
    httpStatus: z.union([z.literal(301), z.literal(308)]).default(301),
    reason: z.string().min(1).max(300),
  })
  .refine((d) => d.fromSlug !== d.toSlug, {
    message: "fromSlug and toSlug must differ",
  });

export type DishSlugRedirectInput = z.infer<typeof dishSlugRedirectSchema>;
