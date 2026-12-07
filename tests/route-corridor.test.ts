import { test } from "node:test";
import assert from "node:assert/strict";
import { routeCorridor } from "../src/features/saferoute/routeCorridor";
import { tripResult } from "./fixtures/saferoute";

// Synthetic geometry and sites for engineering tests only.
const path = (...lines: [number, number][][]) => ({
  legs: lines.map((coordinates) => ({ coordinates })),
});
const pin = (id: string, longitude: number, latitude: number) => ({
  id,
  name: `TEST ONLY ${id}`,
  latitude,
  longitude,
});

test("Corridor includes locations near the middle of a long road segment", () => {
  const scope = routeCorridor(
    path([
      [73, 22],
      [78, 28],
    ]),
  );
  assert.deepEqual(
    scope.filter([pin("middle", 75.5, 25)]).map((p) => p.id),
    ["middle"],
  );
});
test("Bounding-box inclusion alone never makes a location a route charger", () => {
  const scope = routeCorridor(
    path([
      [73, 22],
      [78, 28],
    ]),
  );
  assert.deepEqual(scope.filter([pin("offroad", 73.2, 27.5)]), []);
});
test("Missing battery or connector specifications do not hide sourced locations", () => {
  const scope = routeCorridor(
    path([
      [73, 22],
      [74, 22],
    ]),
  );
  const [site] = scope.filter([pin("unknown-specs", 73.5, 22.05)]);
  assert.equal(site.id, "unknown-specs");
  assert.ok(site.corridor_distance_km > 5 && site.corridor_distance_km < 6);
  assert.equal("energy_feasible" in site, false);
  assert.equal("compatible" in site, false);
});
test("Corridor excludes distant sites and invalid coordinates", () => {
  const scope = routeCorridor(
    path([
      [73, 22],
      [74, 22],
    ]),
  );
  assert.deepEqual(
    scope.filter([
      pin("far", 73.5, 22.3),
      pin("nan", NaN, 22),
      pin("invalid", 181, 22),
    ]),
    [],
  );
});
test("Locations are deduplicated and listed in selected road order", () => {
  const scope = routeCorridor(
    path([
      [73, 22],
      [74, 22],
    ]),
  );
  const early = pin("early", 73.1, 22);
  assert.deepEqual(
    scope.filter([pin("late", 73.9, 22), early, early]).map((p) => p.id),
    ["early", "late"],
  );
});
test("Switching route alternatives recalculates the corridor", () => {
  const sites = [pin("north", 74, 23), pin("south", 74, 21)];
  assert.deepEqual(
    routeCorridor(
      path([
        [73, 22],
        [74, 23],
        [75, 22],
      ]),
    )
      .filter(sites)
      .map((p) => p.id),
    ["north"],
  );
  assert.deepEqual(
    routeCorridor(
      path([
        [73, 22],
        [74, 21],
        [75, 22],
      ]),
    )
      .filter(sites)
      .map((p) => p.id),
    ["south"],
  );
});
test("Missing route and malformed legs never create substitute corridor lines", () => {
  assert.equal(routeCorridor(null).bounds, null);
  assert.deepEqual(routeCorridor(null).filter([pin("a", 73, 22)]), []);
  const invalid = routeCorridor(
    path([
      [73, 22],
      [NaN, 22],
      [74, 22],
    ]),
  );
  assert.equal(invalid.bounds, null);
  assert.deepEqual(invalid.samples, []);
  const separated = routeCorridor(
    path(
      [
        [73, 22],
        [73.1, 22],
      ],
      [
        [75, 22],
        [75.1, 22],
      ],
    ),
  );
  assert.deepEqual(separated.filter([pin("gap", 74, 22)]), []);
});
test("Refresh areas are bounded and sampled from actual road segments", () => {
  const scope = routeCorridor(
    path([
      [73, 22],
      [77, 29],
    ]),
  );
  assert.ok(scope.samples.length > 1 && scope.samples.length <= 12);
  for (const p of scope.samples) {
    assert.ok(Math.abs((p.lon - 73) / 4 - (p.lat - 22) / 7) < 0.000001);
    assert.ok(p.lon >= 68 && p.lon <= 98 && p.lat >= 6 && p.lat <= 38);
  }
  assert.deepEqual(
    routeCorridor(
      path([
        [0, 0],
        [1, 1],
      ]),
    ).samples,
    [],
  );
});
test("Antimeridian crossing uses the short wrapped segment", () => {
  const scope = routeCorridor(
    path([
      [179.8, 10],
      [-179.8, 10],
    ]),
  );
  assert.deepEqual(
    scope
      .filter([pin("crossing", -179.9, 10), pin("opposite", 0, 10)])
      .map((p) => p.id),
    ["crossing"],
  );
});
test("Corridor works with the existing planned-route contract without changing stops", () => {
  const result = tripResult(),
    plan = result.routes[0];
  const before = JSON.stringify(plan);
  const sites = result.nodes.flatMap((n) =>
    n.station_id ? [pin(n.station_id, n.point.lon, n.point.lat)] : [],
  );
  assert.ok(routeCorridor(plan).filter(sites).length > 0);
  assert.equal(JSON.stringify(plan), before);
});
