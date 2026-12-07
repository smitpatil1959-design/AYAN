import { geographicKm } from "../../../shared/saferoute";
import type { RoutePlan } from "../../../shared/saferoute";

export type JourneyFix = {
  lat: number;
  lon: number;
  accuracy: number;
  timestamp: number;
  heading: number | null;
};
export function usableFix(fix: JourneyFix, now = Date.now()) {
  return (
    [fix.lat, fix.lon, fix.accuracy, fix.timestamp].every(Number.isFinite) &&
    Math.abs(fix.lat) <= 85 &&
    Math.abs(fix.lon) <= 180 &&
    fix.accuracy >= 0 &&
    fix.accuracy <= 100 &&
    now - fix.timestamp >= -5000 &&
    now - fix.timestamp <= 15000
  );
}
/** Project GPS onto supplied road geometry; never invent routing or turn instructions. */
export function journeyProgress(plan: RoutePlan, fix: JourneyFix) {
  let total = 0,
    nearest = Infinity,
    along = 0;
  const p = { ...fix, label: "GPS" };
  for (const leg of plan.legs)
    for (let i = 1; i < leg.coordinates.length; i++) {
      const a = leg.coordinates[i - 1],
        b = leg.coordinates[i];
      const start = { lon: a[0], lat: a[1], label: "road" },
        end = { lon: b[0], lat: b[1], label: "road" };
      const length = geographicKm(start, end);
      const cos = Math.max(0.05, Math.cos((fix.lat * Math.PI) / 180));
      const ax = (a[0] - fix.lon) * cos,
        ay = a[1] - fix.lat;
      const dx = (b[0] - a[0]) * cos,
        dy = b[1] - a[1];
      const t = Math.max(
        0,
        Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)),
      );
      const distance = geographicKm(p, {
        lon: a[0] + (b[0] - a[0]) * t,
        lat: a[1] + (b[1] - a[1]) * t,
        label: "road",
      });
      if (distance < nearest) {
        nearest = distance;
        along = total + length * t;
      }
      total += length;
    }
  const fraction = total > 0 ? Math.max(0, Math.min(1, along / total)) : 0;
  return {
    fraction,
    distanceFromRoadKm: nearest,
    remainingM: plan.distance_m * (1 - fraction),
    remainingDrivingS: plan.driving_s * (1 - fraction),
  };
}
export function nearbyAlert(
  fix: JourneyFix,
  point: { lat: number; lon: number },
  radiusM: number,
  now = Date.now(),
) {
  if (!usableFix(fix, now)) return false;
  // Require the accuracy circle to be within the threshold, avoiding noisy edge alerts.
  return (
    geographicKm({ ...fix, label: "GPS" }, { ...point, label: "stop" }) * 1000 +
      fix.accuracy <=
    radiusM
  );
}

export function claimStopAlert(
  seen: Set<string>,
  id: string,
  fix: JourneyFix,
  point: { lat: number; lon: number },
  radiusM: number,
  now = Date.now(),
) {
  if (seen.has(id) || !nearbyAlert(fix, point, radiusM, now)) return false;
  seen.add(id);
  return true;
}
