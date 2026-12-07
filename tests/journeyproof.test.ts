import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildProof,
  isProofStale,
  generateProof,
  shareProof,
} from "../shared/journeyproof";
import { tripResult, tripInput } from "./fixtures/saferoute";
import { costStation, costVehicle } from "./fixtures/truecost";
import { wired } from "./fixtures/ev";

const evidence = () =>
  new Map([1, 2].map((i) => [costStation(i).id, costStation(i)]));
test("JourneyProof combines battery, compatible equipment, sourced decimal costs, backups and explicit uncertainty", () => {
  const result = tripResult(),
    proof = buildProof(result, "time", evidence(), costVehicle.paths, "suv");
  assert.equal(proof.version, "journeyproof-1");
  assert.equal(proof.status, "NEEDS_VERIFICATION");
  assert.equal(proof.vehicle.id, costVehicle.id);
  assert.equal(proof.battery.current_pct, tripInput.current_pct);
  assert.equal(proof.route.distance_m, result.routes[0].distance_m);
  assert.equal(proof.stops[0].compatibility.status, "COMPATIBLE");
  assert.equal(
    proof.stops[0].cost?.total,
    result.routes[0].stops[0].cost?.total,
  );
  assert.equal(
    proof.backups[0].energy_feasible,
    result.routes[0].backups[0].energy_feasible,
  );
  assert.equal(proof.total_journey_cost, null);
  assert.ok(proof.warnings.some((w) => w.includes("future arrival time")));
});
test("JourneyProof never turns missing station evidence, unknown availability or missing prices into a ready claim", () => {
  const result = tripResult();
  result.routes[0].stops[0].cost = null;
  result.routes[0].charging_cost_complete = false;
  const proof = buildProof(result, "time", new Map(), [], "scooter");
  assert.equal(proof.status, "NEEDS_VERIFICATION");
  assert.equal(proof.stops[0].availability, "UNKNOWN");
  assert.equal(proof.stops[0].compatibility.status, "INSUFFICIENT_INFORMATION");
  assert.equal(proof.stops[0].payment_methods, null);
  assert.ok(proof.warnings.some((w) => w.includes("not zero")));
  assert.equal(proof.charging_cost_complete, false);
});
test("JourneyProof flags newly incompatible equipment and retains the warning instead of recommending it", () => {
  const stations = evidence();
  stations.get(costStation(1).id)!.connectors[0].capability = wired({
    interface_id: "type1",
  });
  const proof = buildProof(
    tripResult(),
    "time",
    stations,
    costVehicle.paths,
    "suv",
  );
  assert.equal(proof.stops[0].compatibility.status, "INCOMPATIBLE");
  assert.equal(proof.status, "NEEDS_VERIFICATION");
  assert.ok(proof.stops[0].warnings.some((w) => w.includes("unsuitable")));
});
test("JourneyProof preserves explicit infeasibility, null predictions, mixed currencies and absent backup risk", () => {
  const result = tripResult();
  result.routes[0].battery_feasible = false;
  result.routes[0].status = "NOT_FEASIBLE";
  result.routes[0].arrival_pct = null;
  result.routes[0].charging_costs = [
    { currency: "INR", amount: "123.45" },
    { currency: "USD", amount: "2.00" },
  ];
  result.routes[0].backups[0].energy_feasible = false;
  const proof = buildProof(
    result,
    "time",
    evidence(),
    costVehicle.paths,
    "suv",
  );
  assert.equal(proof.status, "NOT_FEASIBLE");
  assert.equal(proof.battery.arrival_pct, null);
  assert.equal(proof.charging_costs.length, 2);
  assert.ok(
    proof.warnings.some((w) => w.includes("no battery-feasible backup")),
  );
});
test("JourneyProof freshness rejects undated, future and over-15-minute snapshots", () => {
  const now = Date.now();
  assert.equal(isProofStale(new Date(now).toISOString(), now), false);
  assert.equal(isProofStale("invalid", now), true);
  assert.equal(isProofStale(new Date(now + 1).toISOString(), now), true);
  assert.equal(isProofStale(new Date(now - 900001).toISOString(), now), true);
  const result = tripResult();
  result.calculated_at = new Date(now - 3600000).toISOString();
  assert.ok(
    buildProof(
      result,
      "time",
      evidence(),
      costVehicle.paths,
      "suv",
      now,
    ).warnings.some((w) => w.includes("stale")),
  );
});
test("JourneyProof validation excludes submitted snapshots, invalid recipients and unbounded expiry", () => {
  assert.equal(
    generateProof.safeParse({
      journey_id: crypto.randomUUID(),
      route: "time",
      name: "Trip",
      summary: {},
    }).success,
    false,
  );
  for (const days of [0, 2, 8, 100])
    assert.equal(
      shareProof.safeParse({ recipient_id: crypto.randomUUID(), days }).success,
      false,
    );
  assert.equal(
    shareProof.safeParse({ recipient_id: "bad", days: 1 }).success,
    false,
  );
  assert.throws(() =>
    buildProof(
      { ...tripResult(), routes: [] },
      "time",
      evidence(),
      costVehicle.paths,
      "suv",
    ),
  );
});
