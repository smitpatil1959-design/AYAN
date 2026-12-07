import { test } from "node:test";
import assert from "node:assert/strict";
import {
  journeyInput,
  buildPlan,
  attachBackups,
  recoverPlan,
  selectProfile,
} from "../shared/saferoute";
import {
  tripInput,
  tripModel,
  tripNodes,
  tripEdges,
} from "./fixtures/saferoute";
import { costStation } from "./fixtures/truecost";
test("SafeRoute uses road energy and preserves reserve on every leg", () => {
  const plan = buildPlan(
    tripNodes(),
    tripEdges(),
    tripModel,
    tripInput,
    "distance",
  );
  assert.equal(plan.battery_feasible, true);
  assert.equal(plan.distance_m, 200000);
  assert.equal(plan.energy_kwh, 40);
  assert.equal(plan.arrival_pct, 30);
  assert.equal(plan.stops[0].arrival_pct, 15);
  assert.equal(plan.stops[0].departure_pct, 90);
  assert.equal(plan.min_battery_pct, 15);
  assert.equal(plan.status, "UNCERTAIN");
  assert.ok(plan.legs.every((l) => l.arrival_pct! >= 10));
  assert.equal(plan.total_journey_cost, null);
});
test("SafeRoute direct route needs no invented charger or fees", () => {
  const plan = buildPlan(
    tripNodes(),
    tripEdges(),
    tripModel,
    { ...tripInput, current_pct: 100 },
    "time",
  );
  assert.equal(plan.battery_feasible, true);
  assert.equal(plan.stops.length, 0);
  assert.equal(plan.arrival_pct, 20);
  assert.equal(plan.charging_minutes, 0);
  assert.deepEqual(plan.charging_costs, []);
});
test("SafeRoute rejects insufficient starting battery and distinguishes missing model data", () => {
  const bad = buildPlan(
    tripNodes(),
    tripEdges(),
    tripModel,
    { ...tripInput, current_pct: 5 },
    "time",
  );
  assert.equal(bad.status, "NOT_FEASIBLE");
  assert.equal(bad.battery_feasible, false);
  const unknown = buildPlan(
    tripNodes(),
    tripEdges(),
    { ...tripModel, usable_kwh: null },
    tripInput,
    "time",
  );
  assert.equal(unknown.status, "UNCERTAIN");
  assert.equal(unknown.arrival_pct, null);
  assert.equal(unknown.battery_feasible, null);
});
test("SafeRoute missing prices remain unknown without removing battery feasibility", () => {
  const nodes = tripNodes();
  nodes[1].price = undefined;
  nodes[2].price = undefined;
  const plan = buildPlan(nodes, tripEdges(), tripModel, tripInput, "time");
  assert.equal(plan.battery_feasible, true);
  assert.equal(plan.charging_cost_complete, false);
  assert.equal(plan.elapsed_s, null);
  assert.deepEqual(plan.charging_costs, []);
  assert.equal(plan.status, "UNCERTAIN");
});
test("SafeRoute backup and failure simulation start at the failed charger arrival SOC", () => {
  const nodes = tripNodes(),
    edges = tripEdges(),
    plan = attachBackups(
      buildPlan(nodes, edges, tripModel, tripInput, "time"),
      nodes,
      edges,
      tripModel,
      tripInput,
      false,
    );
  assert.equal(plan.backups[0].alternative_station_id, costStation(2).id);
  assert.equal(plan.backups[0].energy_feasible, true);
  const recovery = recoverPlan(
    plan,
    costStation(1).id,
    nodes,
    edges,
    tripModel,
    tripInput,
    false,
  )!;
  assert.equal(recovery.battery_feasible, true);
  assert.equal(recovery.stops[0].station_id, costStation(2).id);
  assert.equal(recovery.stops[0].arrival_pct, 11);
  assert.equal(recovery.arrival_pct, 34);
  assert.equal(recovery.distance_m, 200000);
  assert.ok(!recovery.stops.some((s) => s.station_id === costStation(1).id));
  assert.equal(recovery.legs[0].from, 0);
});
test("SafeRoute cannot claim a backup beyond reserve or ignore a road closure", () => {
  const nodes = tripNodes(),
    edges = tripEdges().map((e) =>
      e.from === 1 && e.to === 2 ? { ...e, distance_m: 20000 } : e,
    ),
    plan = buildPlan(nodes, edges, tripModel, tripInput, "time");
  const failed = recoverPlan(
    plan,
    costStation(1).id,
    nodes,
    edges,
    tripModel,
    tripInput,
    false,
  )!;
  assert.equal(failed.battery_feasible, false);
  assert.equal(failed.arrival_pct, null);
  assert.equal(failed.status, "NOT_FEASIBLE");
  const directOnly = tripEdges().filter((e) => e.from === 0 && e.to === 3);
  assert.equal(
    buildPlan(nodes, directOnly, tripModel, tripInput, "distance")
      .battery_feasible,
    false,
  );
});
test("SafeRoute respects known opening hours at arrival and prices at predicted time", () => {
  const nodes = tripNodes();
  nodes[1].availableAt = () => false;
  nodes[2].availableAt = () => false;
  assert.equal(
    buildPlan(nodes, tripEdges(), tripModel, tripInput, "time")
      .battery_feasible,
    false,
  );
  let pricedAt = 0;
  const normal = tripNodes(),
    price = normal[1].price!;
  normal[1].price = (a, b, at) => {
    pricedAt = at;
    return price(a, b, at);
  };
  buildPlan(normal, tripEdges(), tripModel, tripInput, "time");
  assert.ok(pricedAt > Date.parse(tripInput.departure_at));
});
test("SafeRoute vehicle profile limitations and strict input validation are explicit", () => {
  for (const category of [
    "scooter",
    "motorcycle",
    "rickshaw",
    "passenger_auto",
    "cargo_three_wheeler",
  ])
    assert.equal(selectProfile(category).certain, false);
  assert.equal(selectProfile("truck").heavy, true);
  assert.equal(selectProfile("bus").profile, "driving-hgv");
  assert.equal(selectProfile("bicycle").profile, "cycling-electric");
  assert.equal(
    journeyInput.safeParse({ ...tripInput, reserve_pct: 0 }).success,
    false,
  );
  assert.equal(
    journeyInput.safeParse({ ...tripInput, start: tripInput.destination })
      .success,
    false,
  );
  assert.equal(
    journeyInput.safeParse({ ...tripInput, routes: [] }).success,
    false,
  );
  assert.equal(
    buildPlan(
      tripNodes(),
      tripEdges(),
      { ...tripModel, profile_certain: false },
      tripInput,
      "time",
    ).status,
    "UNCERTAIN",
  );
});
test("SafeRoute keeps currencies separate and does not pretend partial pricing is comparable", () => {
  const nodes = tripNodes(),
    edges = tripEdges().filter(
      (e) => !(e.from === 1 && e.to === 3) && !(e.from === 0 && e.to === 2),
    );
  edges.find((e) => e.from === 1 && e.to === 2)!.distance_m = 150000;
  edges.find((e) => e.from === 2 && e.to === 3)!.distance_m = 150000;
  const original = nodes[2].price!;
  nodes[2].price = (a, b, at) => ({ ...original(a, b, at), currency: "USD" });
  const plan = buildPlan(nodes, edges, tripModel, tripInput, "time");
  assert.equal(plan.battery_feasible, true);
  assert.equal(plan.stops.length, 2);
  assert.deepEqual(
    plan.charging_costs.map((c) => c.currency),
    ["INR", "USD"],
  );
  const limited = buildPlan(
    tripNodes(),
    tripEdges(),
    tripModel,
    { ...tripInput, current_pct: 5 },
    "time",
    true,
  );
  assert.equal(limited.status, "UNCERTAIN");
});
