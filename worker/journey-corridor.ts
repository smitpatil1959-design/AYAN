import { geographicKm } from "../shared/saferoute";
import type { RoadEdge } from "../shared/saferoute";
import { routeCorridor } from "../shared/route-corridor";
import type { Station } from "../shared/stations";
import type { Coverage } from "./station-coverage";

export const MAX_JOURNEY_SITES = 10;
/** Geographic shortlist only. Driving distances still require provider roads. */
export async function loadJourneyCorridor(
  roads: RoadEdge[],
  refresh: (point: {
    lat: number;
    lon: number;
  }) => Promise<Coverage | undefined>,
  scan: (point: { lat: number; lon: number }) => Promise<Station[]>,
  signal: AbortSignal,
) {
  const scopes = roads.map((road) => routeCorridor({ legs: [road] }));
  const points = new Map<string, { lat: number; lon: number }>();
  // Build the whole alternative pool before budgeting; never truncate both roads' far ends.
  for (let i = 0; i < 12; i++)
    for (const scope of scopes) {
      const p = scope.samples[i];
      if (p) points.set(`${p.lat.toFixed(2)},${p.lon.toFixed(2)}`, p);
    }
  let limited = scopes.some((s) => s.coverage_sample_limited);
  const warnings = new Set<string>();
  const candidates = [...points.values()];
  const areas: { lat: number; lon: number }[] = [];
  while (candidates.length && areas.length < 12) {
    let best = 0,
      distance = -1;
    for (let i = 0; i < candidates.length; i++) {
      const nearest = areas.length
        ? Math.min(
            ...areas.map((p) =>
              geographicKm(
                { label: "Source area", ...p },
                { label: "Source area", ...candidates[i] },
              ),
            ),
          )
        : 0;
      if (nearest > distance) {
        distance = nearest;
        best = i;
      }
    }
    areas.push(candidates.splice(best, 1)[0]);
  }
  if (candidates.length) limited = true;
  if (!areas.length) {
    limited = true;
    warnings.add(
      "Automatic charging-source coverage is currently limited to India.",
    );
  }
  for (let i = 0; i < areas.length; i += 2) {
    signal.throwIfAborted();
    const results = await Promise.allSettled(
      areas.slice(i, i + 2).map(refresh),
    );
    for (const result of results) {
      if (
        result.status === "rejected" ||
        !result.value ||
        ["unavailable", "updating"].includes(result.value.state)
      ) {
        limited = true;
        warnings.add(
          "Some route charging-source areas could not refresh. Stored locations were retained; coverage may be incomplete.",
        );
      } else if (result.value.limited) limited = true;
    }
  }
  const byId = new Map<string, Station>();
  // Read AFTER hydration: newly imported sites participate in this calculation.
  for (let i = 0; i < areas.length; i += 3) {
    signal.throwIfAborted();
    const pages = await Promise.all(areas.slice(i, i + 3).map(scan));
    for (const page of pages) {
      if (page.length >= 100) limited = true;
      for (const site of page) byId.set(site.id, site);
    }
  }
  signal.throwIfAborted();
  const ranked = new Map<
    string,
    { station: Station; near: number; progress: number }
  >();
  const sites = [...byId.values()];
  for (const scope of scopes)
    for (const hit of scope.filter(sites)) {
      const previous = ranked.get(hit.id);
      if (!previous || hit.corridor_distance_km < previous.near)
        ranked.set(hit.id, {
          station: byId.get(hit.id)!,
          near: hit.corridor_distance_km,
          progress: hit.progress,
        });
    }
  if (scopes.reduce((n, s) => n + s.samples.length, 0) > areas.length)
    limited = true;
  return {
    stations: [...ranked.values()],
    limited,
    warnings: [...warnings],
    areas: areas.length,
  };
}

export function selectJourneySites<
  T extends { progress: number; near: number; station: { id: string } },
>(eligible: T[]) {
  const picked: T[] = [];
  for (let bin = 0; bin < MAX_JOURNEY_SITES; bin++) {
    const candidate = eligible
      .filter(
        (s) =>
          Math.min(
            MAX_JOURNEY_SITES - 1,
            Math.floor(s.progress * MAX_JOURNEY_SITES),
          ) === bin,
      )
      .sort(
        (a, b) => a.near - b.near || a.station.id.localeCompare(b.station.id),
      )[0];
    if (candidate) picked.push(candidate);
  }
  for (const site of [...eligible].sort(
    (a, b) => a.near - b.near || a.station.id.localeCompare(b.station.id),
  ))
    if (picked.length < MAX_JOURNEY_SITES && !picked.includes(site))
      picked.push(site);
  return picked.sort(
    (a, b) =>
      a.progress - b.progress || a.station.id.localeCompare(b.station.id),
  );
}

/** Small graphs retain directed options; larger graphs have forward/skip-one roads. */
export function journeyRoadPairs(siteCount: number) {
  if (
    !Number.isInteger(siteCount) ||
    siteCount < 0 ||
    siteCount > MAX_JOURNEY_SITES
  )
    throw new Error("Invalid candidate budget");
  const dest = siteCount + 1,
    pairs: { from: number; to: number }[] = [];
  for (let from = 0; from < dest; from++)
    for (let to = 1; to <= dest; to++)
      if (
        from !== to &&
        !(from === 0 && to === dest) &&
        (siteCount <= 4 || (to > from && to <= from + 2))
      )
        pairs.push({ from, to });
  return pairs;
}
