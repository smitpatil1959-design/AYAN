import { test } from "node:test";
import assert from "node:assert/strict";
import {
  tripMapData,
  tripMapPadding,
  validMapPoint,
} from "../src/features/saferoute/tripMapData";
import { tripInput, tripResult } from "./fixtures/saferoute";

test("Trip basemap shows selected endpoints without inventing a connecting road", () => {
  const data = tripMapData(null, null, tripInput.start, tripInput.destination);
  assert.equal(data.roads.features.length, 0);
  assert.deepEqual(
    data.markers.map((m) => m.label),
    ["A", "B"],
  );
  assert.equal(data.positions.length, 2);
  assert.ok(data.markers.every((m) => m.detail.includes("not yet calculated")));
});
test("Unselected or invalid places never become map markers", () => {
  const data = tripMapData(
    null,
    null,
    { label: "Typed city", lat: NaN, lon: NaN },
    { label: "Invalid", lat: 900, lon: 73 },
  );
  assert.equal(data.markers.length, 0);
  assert.equal(data.positions.length, 0);
  assert.equal(
    validMapPoint({ label: "Invalid longitude", lat: 22, lon: Infinity }),
    false,
  );
});
test("Trip map preserves provider road coordinates and only energy-feasible conditional backups", () => {
  const result = tripResult(),
    route = result.routes[0];
  const data = tripMapData(
    result,
    route,
    tripInput.start,
    tripInput.destination,
  );
  assert.deepEqual(
    data.roads.features.map((f) => f.geometry.coordinates),
    route.legs.map((l) => l.coordinates),
  );
  assert.equal(
    data.markers.filter((m) => m.kind === "charging").length,
    route.stops.length,
  );
  const none = tripMapData(
    result,
    {
      ...route,
      backups: route.backups.map((b) => ({ ...b, energy_feasible: false })),
    },
    tripInput.start,
    tripInput.destination,
  );
  assert.equal(none.markers.filter((m) => m.kind === "backup").length, 0);
  assert.ok(
    data.markers
      .filter((m) => m.kind !== "endpoint")
      .every((m) => m.detail.includes("unconfirmed")),
  );
});
test("Stale-route removal clears all road geometry while retaining draft places", () => {
  const result = tripResult();
  const initial = tripMapData(
    result,
    result.routes[0],
    tripInput.start,
    tripInput.destination,
  );
  const stale = tripMapData(null, null, tripInput.start, tripInput.destination);
  assert.ok(initial.roads.features.length > 0);
  assert.equal(stale.roads.features.length, 0);
  assert.ok(stale.markers.every((m) => m.kind === "endpoint"));
});
test("Malformed geometry is omitted as a whole leg rather than joined with substitute coordinates", () => {
  const result = tripResult(),
    plan = result.routes[0];
  const invalid = {
    ...plan,
    legs: [
      {
        ...plan.legs[0],
        coordinates: [
          [73, 22],
          [NaN, 22],
          [74, 22],
        ] as [number, number][],
      },
    ],
  };
  const data = tripMapData(
    result,
    invalid,
    tripInput.start,
    tripInput.destination,
  );
  assert.equal(data.roads.features.length, 0);
  assert.equal(data.omittedLegs, 1);
});
test("Camera padding leaves usable map space across desktop, phone and landscape viewports", () => {
  for (const [width, height] of [
    [1440, 800],
    [901, 320],
    [768, 900],
    [320, 600],
    [844, 238],
  ]) {
    const p = tripMapPadding(width, height);
    assert.ok(p.left + p.right < width);
    assert.ok(p.top + p.bottom < height);
  }
});

test("Results camera fits inside its actual map column without reserving space for a floating form", () => {
  for (const [width, height] of [
    [1200, 650],
    [634, 500],
    [375, 400],
    [320, 180],
  ]) {
    const padding = tripMapPadding(width, height, "results");
    assert.ok(padding.left + padding.right < width * 0.5);
    assert.ok(padding.top + padding.bottom < height * 0.5);
  }
});
