import type { Map as MlMap } from "maplibre-gl";

/**
 * The MapLibre runtime, from a dynamic import.
 *
 * WHY THIS EXISTS
 * ---------------
 * The map components import maplibre-gl DYNAMICALLY, so the module is
 * only evaluated when the map is actually shown (a static import would
 * evaluate the WebGL helpers at module-eval time, even for a
 * `client:only` island).
 *
 * The code was:
 *
 *     const maplibregl = mod.default ?? mod;
 *
 * `mod.default` does not exist. maplibre-gl's type declarations export
 * NAMED exports and NO default:
 *
 *     "exports": { ".": { "types": "./dist/maplibre-gl.d.ts",
 *                         "import": "./dist/maplibre-gl.mjs" } }
 *
 * and the .d.ts has `export declare class Map`, `export declare const
 * config`, and no `export default`. So `mod.default` is `undefined` at
 * runtime and the `??` always falls through to `mod` -- the code works,
 * but `mod.default` is a type error ("Property 'default' does not
 * exist on type 'typeof import(...)'"), and the `??` only exists to
 * satisfy a bundler interop shape that this package does not have.
 *
 * The `mod.default ?? mod` shape is also what made the map's TYPE
 * unusable: `typeof import("maplibre-gl") | undefined` after the `??`,
 * because `mod.default` was typed as `any`/error and the union lost the
 * named exports.
 *
 * So the runtime is the module namespace, and its type is the module
 * namespace. Both are exact.
 *
 * The `??` is kept for the one case where it is real: a CommonJS
 * interop wrapper that puts everything on `.default`. The type says so
 * explicitly, and the narrowing keeps the named exports reachable.
 */
export type MaplibreRuntime = typeof import("maplibre-gl");

/**
 * Resolve the MapLibre runtime from a dynamic import.
 *
 * A CJS interop wrapper puts the real module on `.default`; an ESM
 * build (which is what maplibre-gl ships) has the exports on the
 * namespace itself. Both are handled, and the return type is the
 * namespace type either way.
 */
export function maplibreRuntime(
  mod: MaplibreRuntime | { default?: MaplibreRuntime },
): MaplibreRuntime {
  const candidate = (mod as { default?: MaplibreRuntime }).default;
  return candidate ?? (mod as MaplibreRuntime);
}

/**
 * The type of a MapLibre map instance.
 *
 * Exported so the components do not have to import the type from
 * maplibre-gl directly, which is what made the `ts(2503) "Cannot find
 * namespace 'maplibregl'"` error possible in the first place: a
 * VALUE import was being used as a NAMESPACE.
 */
export type { MlMap };
