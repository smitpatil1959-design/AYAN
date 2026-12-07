import type { StationQuery } from "./stations";
/** Preserve user text; the place service resolves geographic city searches. */
export function stationSearchText(value: string) {
  return value.trim();
}

/** No city-specific coordinate presets. */
export function stationSearchScope(query: StationQuery): StationQuery {
  return { ...query, q: stationSearchText(query.q) };
}
