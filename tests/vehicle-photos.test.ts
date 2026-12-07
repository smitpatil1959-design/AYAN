import test from "node:test";
import assert from "node:assert/strict";
import { resolveVehiclePhoto } from "../src/features/garage/vehiclePhoto";
import { vehicleDatabase } from "../src/features/garage/vehicleImages";

test("every named picker model resolves to its own saved vehicle photo", () => {
  for (const entry of vehicleDatabase.filter((entry) => entry.imageUrl)) {
    assert.equal(
      resolveVehiclePhoto({
        manufacturer: entry.manufacturer,
        model: entry.name,
        category_id: entry.category,
      })?.id,
      entry.id,
      entry.name,
    );
  }
});
test("Nexon photo survives saved-name forms, repeated brands, years and capacity labels", () => {
  for (const model of [
    "Nexon",
    "Nexon EV",
    "NexonEV",
    "2026 Nexon EV 40.5 kWh",
    "Tata Tata Nexon EV",
    "Nexon EV Max",
  ]) {
    assert.equal(
      resolveVehiclePhoto({
        manufacturer: "Tata Motors",
        model,
        category_id: "suv",
      })?.id,
      "tata-nexon-ev",
      model,
    );
  }
});
test("legacy iQube entries and the ST model resolve separately", () => {
  assert.equal(
    resolveVehiclePhoto({
      manufacturer: "2026",
      model: "iqube kwh",
      category_id: "scooter",
    })?.id,
    "tvs-iqube",
  );
  assert.equal(
    resolveVehiclePhoto({
      manufacturer: "TVS Motor Company",
      model: "iQube ST 5.3 kWh",
      category_id: "scooter",
    })?.id,
    "tvs-iqube-st",
  );
});
test("a changed active vehicle yields that model's photo rather than a global cached image", () => {
  const nexon = resolveVehiclePhoto({
    manufacturer: "Tata",
    model: "Nexon",
    category_id: "suv",
  });
  const comet = resolveVehiclePhoto({
    manufacturer: "MG Motor India",
    model: "Comet EV",
    category_id: "hatchback",
  });
  assert.equal(nexon?.id, "tata-nexon-ev");
  assert.equal(comet?.id, "mg-comet");
  assert.notEqual(nexon?.imageUrl, comet?.imageUrl);
});
test("unknown models, wrong manufacturers and incompatible families are never assigned a stock substitute", () => {
  for (const vehicle of [
    {
      manufacturer: "AYAN QA",
      model: "Browser test truck",
      category_id: "truck",
    },
    { manufacturer: "Honda", model: "Nexon", category_id: "suv" },
    { manufacturer: "Acme", model: "Nexon", category_id: "suv" },
    { manufacturer: "Tata", model: "Nexon", category_id: "scooter" },
    { manufacturer: "Unknown", model: "E", category_id: "hatchback" },
    { manufacturer: "Tesla", model: "Model", category_id: "sedan" },
  ])
    assert.equal(resolveVehiclePhoto(vehicle), undefined);
});
test("reviewed catalogue identities resolve without using private nicknames", () => {
  assert.equal(
    resolveVehiclePhoto({
      manufacturer: "",
      model: "",
      catalog: { manufacturer: "Tata", model: "Nexon EV", category_id: "suv" },
    })?.id,
    "tata-nexon-ev",
  );
  assert.equal(resolveVehiclePhoto(null), undefined);
});
