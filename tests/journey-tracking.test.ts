import { test } from "node:test";
import assert from "node:assert/strict";
import {
  journeyProgress,
  nearbyAlert,
  usableFix,
  claimStopAlert,
} from "../src/features/saferoute/journeyTracking";
import { tripResult } from "./fixtures/saferoute";

const now = Date.now();
const fix = { lat: 22, lon: 73.3, accuracy: 10, timestamp: now, heading: null };
test("Fresh GPS within 500 m accuracy can update tracking or trigger a charger alert", () => {
  assert.equal(usableFix(fix, now), true);
  assert.equal(usableFix({ ...fix, accuracy: 500 }, now), true);
  assert.equal(
    nearbyAlert({ ...fix, accuracy: 500 }, { lat: 22, lon: 73.3 }, 1000, now),
    true,
  );
  for (const invalid of [
    { ...fix, accuracy: 501 },
    { ...fix, timestamp: now - 31000 },
    { ...fix, timestamp: now + 6000 },
    { ...fix, lat: NaN },
    { ...fix, lon: 200 },
  ]) {
    assert.equal(usableFix(invalid, now), false);
    assert.equal(
      nearbyAlert(invalid, { lat: 22, lon: 73.3 }, 1000, now),
      false,
    );
  }
});
test("Proximity alerts account for location accuracy and do not treat a distant site as reached", () => {
  assert.equal(nearbyAlert(fix, { lat: 22, lon: 73.3 }, 1000, now), true);
  assert.equal(nearbyAlert(fix, { lat: 23, lon: 74 }, 1000, now), false);
  assert.equal(
    nearbyAlert({ ...fix, accuracy: 100 }, { lat: 22, lon: 73.3 }, 50, now),
    false,
  );
});
test("Route progress uses supplied geometry and decreases the remaining driving estimate", () => {
  const plan = tripResult().routes[0];
  const first = plan.legs[0].coordinates[0],
    last = plan.legs.at(-1)!.coordinates.at(-1)!;
  const start = journeyProgress(plan, { ...fix, lon: first[0], lat: first[1] });
  const end = journeyProgress(plan, { ...fix, lon: last[0], lat: last[1] });
  assert.equal(start.fraction, 0);
  assert.equal(start.remainingM, plan.distance_m);
  assert.equal(end.fraction, 1);
  assert.equal(end.remainingM, 0);
  assert.equal(end.remainingDrivingS, 0);
  const away = journeyProgress(plan, { ...fix, lat: 26 });
  assert.ok(away.distanceFromRoadKm > 100);
});
test("Absent road geometry cannot generate an on-route location", () => {
  const plan = { ...tripResult().routes[0], legs: [] };
  const value = journeyProgress(plan, fix);
  assert.equal(value.distanceFromRoadKm, Infinity);
  assert.equal(value.fraction, 0);
});

test("Each selected stop alerts once; imprecise fixes do not consume its alert", () => {
  const seen = new Set<string>(),
    point = { lat: 22, lon: 73.3 };
  assert.equal(
    claimStopAlert(seen, "stop", { ...fix, accuracy: 501 }, point, 1000, now),
    false,
  );
  assert.equal(seen.has("stop"), false);
  assert.equal(claimStopAlert(seen, "stop", fix, point, 1000, now), true);
  assert.equal(claimStopAlert(seen, "stop", fix, point, 1000, now), false);
  assert.equal(
    claimStopAlert(seen, "another-stop", fix, point, 1000, now),
    true,
  );
});
