import type { StyleSpecification } from "maplibre-gl";

export const DEFAULT_MAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";
export const MAP_LABEL_FONT = ["Noto Sans Regular"];
const shieldLayers = new Set([
  "highway-shield-non-us",
  "highway-shield-us-interstate",
  "road_shield_us",
]);

function guardReferenceLength(expression: unknown): unknown {
  if (!Array.isArray(expression)) return expression;
  // Missing/invalid ref_length excludes the shield, as the provider intended,
  // without a number assertion warning for every tile/worker evaluation.
  if (expression[0] === "get" && expression[1] === "ref_length")
    return ["number", expression, 7];
  return expression.map(guardReferenceLength);
}

/** Repair known upstream style assumptions before MapLibre loads any layers. */
export function prepareMapStyle(
  _previous: StyleSpecification | undefined,
  next: StyleSpecification,
): StyleSpecification {
  return {
    ...next,
    layers: next.layers.map((layer) => {
      const copy = { ...layer };
      if (shieldLayers.has(copy.id) && "filter" in copy && copy.filter)
        copy.filter = guardReferenceLength(copy.filter) as typeof copy.filter;
      if (
        copy.type === "symbol" &&
        next.glyphs?.startsWith("https://tiles.openfreemap.org/") &&
        !copy.layout?.["text-font"]
      )
        copy.layout = { ...copy.layout, "text-font": [...MAP_LABEL_FONT] };
      return copy;
    }),
  };
}
