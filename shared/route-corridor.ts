import type { RoadEdge } from "./saferoute";
import type { Bounds, StationPin } from "./stations";
import { geographicKm } from "./saferoute";

const CELL = 0.25,
  EARTH = 6371,
  RAD = Math.PI / 180;
const wrap = (lon: number) => ((lon + 540) % 360) - 180;
const valid = ([lon, lat]: number[]) =>
  Number.isFinite(lon) &&
  Number.isFinite(lat) &&
  Math.abs(lon) <= 180 &&
  Math.abs(lat) <= 85;
const gridKey = (x: number, y: number) => `${((x % 1440) + 1440) % 1440}:${y}`;
const cellOf = (lon: number, lat: number) => [
  Math.floor((wrap(lon) + 180) / CELL),
  Math.floor(lat / CELL),
];
export type RouteCharger = StationPin & {
  corridor_distance_km: number;
  progress: number;
};

/** Geographic shortlist only: never road detour, driving access or battery reachability. */
export function routeCorridor(
  plan: { legs: Pick<RoadEdge, "coordinates">[] } | null,
  radiusKm = 20,
) {
  const radius = Math.max(1, Math.min(50, radiusKm));
  const segments: {
    a: [number, number];
    b: [number, number];
    before: number;
    length: number;
  }[] = [];
  const cells = new Map<string, number[]>();
  let total = 0,
    west = 180,
    east = -180,
    south = 85,
    north = -85;
  for (const leg of plan?.legs ?? []) {
    const line = leg.coordinates;
    if (line.length < 2 || !line.every(valid)) continue;
    for (const [lon, lat] of line) {
      west = Math.min(west, lon);
      east = Math.max(east, lon);
      south = Math.min(south, lat);
      north = Math.max(north, lat);
    }
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1],
        b = line[i],
        length = geographicKm(
          { label: "", lon: a[0], lat: a[1] },
          { label: "", lon: b[0], lat: b[1] },
        );
      const index = segments.length;
      segments.push({ a, b, before: total, length });
      total += length;
      const dx = wrap(b[0] - a[0]),
        dy = b[1] - a[1];
      const steps = Math.max(
        1,
        Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / CELL),
      );
      const touched = new Set<string>();
      for (let j = 0; j <= steps; j++) {
        const [x, y] = cellOf(a[0] + (dx * j) / steps, a[1] + (dy * j) / steps);
        touched.add(gridKey(x, y));
      }
      for (const key of touched) {
        const bucket = cells.get(key) ?? [];
        bucket.push(index);
        cells.set(key, bucket);
      }
    }
  }
  let bounds: Bounds | null = null;
  if (segments.length) {
    const latPad = radius / 110.6,
      lonPad =
        latPad /
        Math.max(
          0.08,
          Math.cos(Math.max(Math.abs(south), Math.abs(north)) * RAD),
        );
    bounds =
      east - west > 180
        ? {
            west: -180,
            east: 180,
            south: Math.max(-85, south - latPad),
            north: Math.min(85, north + latPad),
          }
        : {
            west: Math.max(-180, west - lonPad),
            east: Math.min(180, east + lonPad),
            south: Math.max(-85, south - latPad),
            north: Math.min(85, north + latPad),
          };
    if (bounds.north <= bounds.south)
      bounds.north = Math.min(85, bounds.south + 0.001);
  }
  // Refresh bounded source areas along the real road line, independently of energy planning.
  const samples: { lat: number; lon: number }[] = [];
  const count =
    total > 0 ? Math.min(12, Math.max(1, Math.ceil(total / 80))) : 0;
  for (let i = 0; i < count; i++) {
    const at = (total * (i + 0.5)) / count;
    const segment =
      segments.find((s) => s.before + s.length >= at) ?? segments.at(-1)!;
    const t = segment.length
      ? Math.min(1, Math.max(0, (at - segment.before) / segment.length))
      : 0;
    const point = {
      lon: Number(
        wrap(segment.a[0] + wrap(segment.b[0] - segment.a[0]) * t).toFixed(6),
      ),
      lat: Number(
        (segment.a[1] + (segment.b[1] - segment.a[1]) * t).toFixed(6),
      ),
    };
    if (
      point.lat >= 6 &&
      point.lat <= 38 &&
      point.lon >= 68 &&
      point.lon <= 98 &&
      !samples.some(
        (p) =>
          p.lat.toFixed(2) === point.lat.toFixed(2) &&
          p.lon.toFixed(2) === point.lon.toFixed(2),
      )
    )
      samples.push(point);
  }
  return {
    bounds,
    geographic_length_km: total,
    coverage_sample_limited: total > 12 * 80,
    samples,
    radius_km: radius,
    key: JSON.stringify(samples),
    filter(pins: StationPin[]): RouteCharger[] {
      if (!segments.length) return [];
      const matches: RouteCharger[] = [];
      for (const pin of new Map(pins.map((p) => [p.id, p])).values()) {
        if (!valid([pin.longitude, pin.latitude])) continue;
        const [x, y] = cellOf(pin.longitude, pin.latitude),
          cos = Math.max(0.08, Math.cos(pin.latitude * RAD));
        const latCells = Math.ceil(radius / 110.6 / CELL) + 1,
          lonCells = Math.ceil(radius / 110.6 / cos / CELL) + 1;
        const candidates = new Set<number>();
        for (let dx = -lonCells; dx <= lonCells; dx++)
          for (let dy = -latCells; dy <= latCells; dy++)
            for (const index of cells.get(gridKey(x + dx, y + dy)) ?? [])
              candidates.add(index);
        let best = Infinity,
          progress = 0;
        for (const index of candidates) {
          const s = segments[index];
          const ax = wrap(s.a[0] - pin.longitude) * RAD * EARTH * cos,
            ay = (s.a[1] - pin.latitude) * RAD * EARTH;
          const vx = wrap(s.b[0] - s.a[0]) * RAD * EARTH * cos,
            vy = (s.b[1] - s.a[1]) * RAD * EARTH;
          const t = Math.min(
            1,
            Math.max(0, -(ax * vx + ay * vy) / (vx * vx + vy * vy || 1)),
          );
          const distance = Math.hypot(ax + vx * t, ay + vy * t);
          if (distance < best) {
            best = distance;
            progress = total ? (s.before + s.length * t) / total : 0;
          }
        }
        if (best <= radius)
          matches.push({
            ...pin,
            corridor_distance_km: Math.round(best * 100) / 100,
            progress,
          });
      }
      return matches.sort(
        (a, b) => a.progress - b.progress || a.id.localeCompare(b.id),
      );
    },
  };
}
