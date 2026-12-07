import type { StationQuery } from "./stations";

/** Country markers need no per-vehicle documents or filtered candidate scans. */
export function isCountryMap(q: StationQuery) {
  return (
    !q.q &&
    q.lat === undefined &&
    q.west === undefined &&
    !q.vehicle_id &&
    q.compatibility === "all" &&
    q.favorites !== "true" &&
    !q.mode &&
    !q.connector &&
    !q.operator &&
    !q.access &&
    !q.status &&
    !q.open_at &&
    q.min_power === undefined &&
    q.max_power === undefined &&
    !q.place_id
  );
}
