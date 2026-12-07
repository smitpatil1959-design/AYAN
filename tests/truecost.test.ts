import { test } from "node:test";
import assert from "node:assert/strict";
import {
  compareCosts,
  comparisonInput,
  money,
  fixed,
  tariffSchema,
} from "../shared/truecost";
import {
  costVehicle,
  costSites,
  costInput,
  costNow,
  costTariff,
} from "./fixtures/truecost";
test("TrueCost includes energy, session, charging-time, parking and exclusive tax exactly", () => {
  const result = compareCosts(costVehicle, costSites(), costInput, costNow),
    r = result.rows[0];
  assert.equal(r.battery_kwh, "30.000000");
  assert.equal(r.minutes, "180.000000");
  assert.equal(r.total, "391.76");
  assert.deepEqual(
    r.lines.map((l) => l.amount),
    ["300.00", "5.00", "18.00", "9.00", "59.76"],
  );
  assert.equal(result.cheapest_station_ids.length, 2);
  assert.equal(r.compatibility.status, "COMPATIBLE");
});
test("TrueCost inclusive tax is not added twice and decimals round by currency minor unit", () => {
  const sites = costSites();
  sites.forEach((s) => (s.tariffs[0].tax_mode = "inclusive"));
  const r = compareCosts(costVehicle, sites, costInput, costNow).rows[0];
  assert.equal(r.total, "332.00");
  assert.equal(r.lines.at(-1)?.amount, "50.64");
  assert.equal(money(fixed("0.105"), "INR"), "0.11");
  assert.equal(money(fixed("1.5"), "JPY"), "2");
  assert.equal(money(fixed("1.2345"), "KWD"), "1.235");
});
test("TrueCost selects the lowest eligible total and accepts documented free fees", () => {
  const sites = costSites();
  sites[1].tariffs[0].energy_per_kwh = "12";
  assert.deepEqual(
    compareCosts(costVehicle, sites, costInput, costNow).cheapest_station_ids,
    [sites[0].station.id],
  );
  sites.forEach((s) =>
    Object.assign(s.tariffs[0], {
      energy_per_kwh: "0",
      session_fee: "0",
      charging_per_minute: "0",
      parking_per_minute: "0",
      tax_percent: "0",
    }),
  );
  const free = compareCosts(costVehicle, sites, costInput, costNow);
  assert.equal(free.rows[0].total, "0.00");
  assert.equal(free.cheapest_station_ids.length, 2);
});
test("OCPI energy billing rounds to the documented Wh step and displays that same billed quantity", () => {
  const sites = costSites();
  sites.forEach((s) =>
    Object.assign(s.tariffs[0], {
      energy_step_wh: 1000,
      energy_per_kwh: "22",
      session_fee: "0",
      charging_per_minute: "0",
      parking_per_minute: "0",
      tax_percent: "18",
      tax_mode: "exclusive",
    }),
  );
  const result = compareCosts(
    costVehicle,
    sites,
    { ...costInput, efficiency_pct: 90 },
    costNow,
  ).rows[0];
  assert.equal(result.billed_kwh, "34.000000");
  assert.equal(result.lines[0].amount, "748.00");
  assert.equal(result.total, "882.64");
});

test("TrueCost losses, taper assumption and billing steps affect time and total deterministically", () => {
  const sites = costSites();
  sites.forEach((s) => (s.tariffs[0].billing_step_minutes = 10));
  const r = compareCosts(
    costVehicle,
    sites,
    {
      ...costInput,
      efficiency_pct: 90,
      average_power_pct: 80,
      extra_parking_minutes: 11,
    },
    costNow,
  ).rows[0];
  assert.equal(r.billed_kwh, "33.333333");
  assert.equal(r.minutes, "250.000000");
  assert.equal(r.lines[2].amount, "25.00");
  assert.equal(r.lines[3].amount, "13.50");
});
test("TrueCost never ranks missing, conditional, conflicting, expired, stale or different-currency tariffs", () => {
  const variants = [
    (s: ReturnType<typeof costSites>) => (s[1].tariffs = []),
    (s: ReturnType<typeof costSites>) => s[1].tariffs.push(costTariff(2)),
    (s: ReturnType<typeof costSites>) => (s[1].tariffs[0].session_fee = null),
    (s: ReturnType<typeof costSites>) => (s[1].tariffs[0].tax_percent = null),
    (s: ReturnType<typeof costSites>) =>
      (s[1].tariffs[0].terms_complete = false),
    (s: ReturnType<typeof costSites>) =>
      (s[1].tariffs[0].restrictions = "Members only"),
    (s: ReturnType<typeof costSites>) =>
      (s[1].tariffs[0].valid_until = "2026-11-02T00:00:00Z"),
    (s: ReturnType<typeof costSites>) =>
      (s[1].tariffs[0].verified_at = "2026-09-01T00:00:00Z"),
    (s: ReturnType<typeof costSites>) => (s[1].tariffs[0].currency = "USD"),
  ];
  for (const change of variants) {
    const sites = costSites();
    change(sites);
    const r = compareCosts(costVehicle, sites, costInput, costNow);
    assert.equal(r.cheapest_station_ids.length, 0);
  }
});
test("TrueCost never prices incompatible or swap equipment and missing capacity prevents a total", () => {
  const sites = costSites();
  sites[0].connector.capability = {
    ...sites[0].connector.capability!,
    interface_id: "type1",
  };
  assert.equal(
    compareCosts(costVehicle, sites, costInput, costNow).rows[0].total,
    null,
  );
  sites[1].connector.mode = "SWAP";
  assert.equal(
    compareCosts(costVehicle, sites, costInput, costNow).rows[1].total,
    null,
  );
  assert.ok(
    compareCosts(
      { ...costVehicle, usable_kwh: null },
      costSites(),
      costInput,
      costNow,
    ).rows.every((r) => r.total === null),
  );
  const unknown = costSites();
  unknown[0].connector.capability = null;
  assert.equal(
    compareCosts(costVehicle, unknown, costInput, costNow).cheapest_station_ids
      .length,
    0,
  );
});
test("TrueCost validation rejects forged fields, negative rates, duplicate stations and invalid battery ranges", () => {
  for (const raw of [
    { ...costInput, current_pct: 90, target_pct: 80 },
    { ...costInput, stations: [costInput.stations[0], costInput.stations[0]] },
    { ...costInput, stations: [costInput.stations[0]] },
    { ...costInput, current_pct: 1.5 },
    { ...costInput, total: "0" },
    { ...costInput, efficiency_pct: 0 },
  ])
    assert.equal(comparisonInput.safeParse(raw).success, false);
  const { id: _, ...tariff } = costTariff();
  assert.equal(
    tariffSchema.safeParse({ ...tariff, energy_per_kwh: "-1" }).success,
    false,
  );
  assert.equal(
    tariffSchema.safeParse({ ...tariff, currency: "XYZ" }).success,
    false,
  );
});
