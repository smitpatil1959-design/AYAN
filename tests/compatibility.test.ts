import { test } from "node:test";
import assert from "node:assert/strict";
import {
  evaluatePair,
  evaluateCompatibility,
} from "../shared/ev/compatibility";
import {
  vehicleCreate,
  capabilitySchema,
  untrustedCapability,
} from "../shared/ev/contracts";
import { wired, swap } from "./fixtures/ev";
test("documented AC match returns structured explainable compatibility", () => {
  const r = evaluatePair(wired(), wired());
  assert.equal(r.status, "COMPATIBLE");
  assert.ok(r.reason_codes.includes("INTERFACE_MATCH"));
  assert.equal(r.effective_power_constraints.max_kw, 7.2);
  assert.ok(r.cautions.length);
  assert.ok(r.source_references.length);
});
test("confirmed interface mismatch dominates missing electrical information", () => {
  const r = evaluatePair(
    wired(),
    wired({ interface_id: "type1", voltage_min: null }),
  );
  assert.equal(r.status, "INCOMPATIBLE");
  assert.ok(r.reason_codes.includes("INTERFACE_MISMATCH"));
  assert.equal(r.effective_power_constraints.max_kw, null);
});
test("AC and DC are distinct charging paths", () =>
  assert.equal(
    evaluatePair(wired(), wired({ mode: "DC" })).status,
    "INCOMPATIBLE",
  ));
test("missing connector information is never compatible", () =>
  assert.equal(
    evaluatePair(wired({ interface_id: null }), wired()).status,
    "INSUFFICIENT_INFORMATION",
  ));
for (const field of [
  "voltage_min",
  "voltage_max",
  "current_max",
  "power_max_kw",
  "protocols",
  "power_negotiation",
  "required_equipment",
  "restrictions_confirmed",
] as const)
  test(`missing safety data ${field} fails safely`, () =>
    assert.equal(
      evaluatePair(wired({ [field]: null }), wired()).status,
      "INSUFFICIENT_INFORMATION",
    ));
test("higher-power equipment is limited by vehicle capability, not rejected", () => {
  const r = evaluatePair(
    wired(),
    wired({ power_max_kw: 150, current_max: 500 }),
  );
  assert.equal(r.status, "COMPATIBLE");
  assert.equal(r.effective_power_constraints.max_kw, 7.2);
  assert.equal(r.effective_power_constraints.max_current_a, 32);
});
test("undocumented power regulation does not establish compatibility", () =>
  assert.equal(
    evaluatePair(
      wired(),
      wired({ power_negotiation: false, power_max_kw: 150 }),
    ).status,
    "INSUFFICIENT_INFORMATION",
  ));
test("protocol mismatch is a confirmed conflict", () =>
  assert.equal(
    evaluatePair(wired(), wired({ protocols: ["different_fixture_protocol"] }))
      .status,
    "INCOMPATIBLE",
  ));
test("voltage, phase and frequency mismatches are independent conflicts", () => {
  for (const patch of [
    { voltage_min: 400, voltage_max: 800 },
    { phases: [3] as (1 | 3)[] },
    { frequency_hz: 60 },
  ])
    assert.equal(evaluatePair(wired(), wired(patch)).status, "INCOMPATIBLE");
});
test("partial non-DC voltage overlap is not sufficient", () =>
  assert.equal(
    evaluatePair(wired(), wired({ voltage_min: 230, voltage_max: 260 })).status,
    "INSUFFICIENT_INFORMATION",
  ));
test("documented DC negotiation and voltage overlap match", () => {
  const v = wired({
    mode: "DC",
    interface_id: "ccs2",
    voltage_min: 300,
    voltage_max: 450,
    power_max_kw: 100,
  });
  const e = wired({
    mode: "DC",
    interface_id: "ccs2",
    voltage_min: 200,
    voltage_max: 1000,
    power_max_kw: 350,
  });
  assert.equal(evaluatePair(v, e).status, "COMPATIBLE");
  assert.equal(evaluatePair(v, e).effective_power_constraints.max_kw, 100);
});
test("manufacturer restrictions and absent approved portable equipment fail", () => {
  assert.equal(
    evaluatePair(wired(), wired({ restrictions_confirmed: false })).status,
    "INCOMPATIBLE",
  );
  const v = wired({
    mode: "PORTABLE",
    interface_id: "oem_fixture_socket",
    interface_kind: "outlet",
    required_equipment: ["oem_fixture_charger"],
  });
  assert.equal(
    evaluatePair(
      v,
      wired({ ...v, required_equipment: [], available_equipment: [] }),
    ).status,
    "INCOMPATIBLE",
  );
  assert.equal(
    evaluatePair(
      v,
      wired({
        ...v,
        required_equipment: [],
        available_equipment: ["oem_fixture_charger"],
      }),
    ).status,
    "COMPATIBLE",
  );
});
test("removable batteries alone cannot establish public charging compatibility", () =>
  assert.equal(
    evaluatePair(wired({ mode: "REMOVABLE" }), wired({ mode: "REMOVABLE" }))
      .status,
    "INSUFFICIENT_INFORMATION",
  ));
test("swapping requires a documented matching authorized ecosystem", () => {
  assert.equal(
    evaluatePair(swap("fixture_a"), swap("fixture_a")).status,
    "COMPATIBLE",
  );
  assert.equal(
    evaluatePair(swap("fixture_a"), swap("fixture_b")).status,
    "INCOMPATIBLE",
  );
  assert.equal(
    evaluatePair(swap(null), swap("fixture_a")).status,
    "INSUFFICIENT_INFORMATION",
  );
});
test("manual and estimated data cannot masquerade as reviewed specifications", () => {
  assert.equal(
    evaluatePair(untrustedCapability(wired()), wired()).status,
    "INSUFFICIENT_INFORMATION",
  );
  assert.equal(
    evaluatePair(wired({ provenance: "estimated" }), wired()).status,
    "INSUFFICIENT_INFORMATION",
  );
  assert.equal(
    evaluatePair(wired({ source_references: [] }), wired()).status,
    "INSUFFICIENT_INFORMATION",
  );
});
test("broad standard names are not treated as explicit inlets", () => {
  for (const interface_id of [
    "lev_ac",
    "lev_dc",
    "bharat_ac001",
    "leccs",
    "oem",
  ])
    assert.equal(
      evaluatePair(wired({ interface_id }), wired({ interface_id })).status,
      "INSUFFICIENT_INFORMATION",
    );
});
test("any valid path suffices; all paths must be incompatible to conclude incompatibility", () => {
  assert.equal(
    evaluateCompatibility([wired({ mode: "DC" }), wired()], wired()).status,
    "COMPATIBLE",
  );
  assert.equal(
    evaluateCompatibility(
      [wired({ mode: "DC" }), wired({ interface_id: null })],
      wired(),
    ).status,
    "INSUFFICIENT_INFORMATION",
  );
  assert.equal(
    evaluateCompatibility([], wired()).status,
    "INSUFFICIENT_INFORMATION",
  );
});
for (const scenario of [
  "electric bicycle",
  "scooter",
  "motorcycle",
  "three-wheeler",
  "car",
  "SUV",
  "bus",
  "truck",
])
  test(`${scenario}: category does not override the actual capability path`, () => {
    assert.equal(evaluatePair(wired(), wired()).status, "COMPATIBLE");
    assert.equal(
      evaluatePair(wired({ interface_id: null }), wired()).status,
      "INSUFFICIENT_INFORMATION",
    );
  });
test("schemas reject invalid power, reversed voltages, owner injection and impossible battery capacity", () => {
  for (const value of [-1, 0, 10001, NaN, Infinity])
    assert.equal(
      capabilitySchema.safeParse({ ...wired(), power_max_kw: value }).success,
      false,
    );
  assert.equal(
    capabilitySchema.safeParse({
      ...wired(),
      voltage_min: 800,
      voltage_max: 200,
    }).success,
    false,
  );
  const basic = {
    category_id: "scooter",
    manufacturer: "Synthetic fixture",
    model: "Test only",
  };
  assert.equal(
    vehicleCreate.safeParse({ ...basic, user_id: "forged" }).success,
    false,
  );
  assert.equal(
    vehicleCreate.safeParse({
      ...basic,
      specs: { battery_nominal_kwh: 2, battery_usable_kwh: 4 },
    }).success,
    false,
  );
  assert.equal(vehicleCreate.parse(basic).specs.battery_usable_kwh, null);
});
test("current operating ranges and equipment-side access restrictions are evaluated", () => {
  assert.equal(
    evaluatePair(wired(), wired({ current_min: 40, current_max: 100 })).status,
    "INCOMPATIBLE",
  );
  assert.equal(
    evaluatePair(wired({ current_min: null }), wired()).status,
    "INSUFFICIENT_INFORMATION",
  );
  assert.equal(
    evaluatePair(
      wired(),
      wired({ required_equipment: ["approved_access_fixture"] }),
    ).status,
    "INCOMPATIBLE",
  );
  assert.equal(
    evaluatePair(
      wired({ available_equipment: ["approved_access_fixture"] }),
      wired({ required_equipment: ["approved_access_fixture"] }),
    ).status,
    "COMPATIBLE",
  );
});
