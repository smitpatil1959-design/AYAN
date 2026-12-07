import { comparisonInput, tariffSchema } from "../../shared/truecost";
import type { CostVehicle, Tariff } from "../../shared/truecost";
import type { Station } from "../../shared/stations";
import { wired } from "./ev";
export const costNow = Date.parse("2026-11-19T07:00:00Z");
export const costUser = "11111111-1111-4111-8111-111111111111";
export const costVehicle: CostVehicle = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "SYNTHETIC TEST EV",
  usable_kwh: "50",
  capacity_source: "TEST FIXTURE ONLY",
  paths: [wired({ power_max_kw: 10 })],
};
export function costStation(i = 1): Station {
  return {
    id: `33333333-3333-4333-8333-${String(i).padStart(12, "0")}`,
    name: "SYNTHETIC TEST STATION " + i,
    latitude: 22.3,
    longitude: 73.18,
    city: "Fixture City",
    address: null,
    country_code: "IN",
    operator_name: null,
    source_updated_at: "2026-11-18T00:00:00Z",
    imported_at: "2026-11-18T00:00:00Z",
    source_url: "https://example.invalid",
    attribution: "TEST ONLY",
    access: "public",
    instructions: null,
    opening_hours: null,
    payment_methods: null,
    required_app: null,
    connectors: [
      {
        id: `44444444-4444-4444-8444-${String(i).padStart(12, "0")}`,
        interface_id: "type2",
        mode: "AC",
        power_kw: 22,
        capability: wired({ power_max_kw: 22 }),
        status: "UNKNOWN",
        observed_at: null,
        live_authorized: false,
      },
    ],
  };
}
export function costTariff(i = 1, overrides: Partial<Tariff> = {}): Tariff {
  return {
    ...tariffSchema.parse({
      connector_id: costStation(i).connectors[0].id,
      currency: "INR",
      energy_per_kwh: "10",
      session_fee: "5",
      charging_per_minute: "0.1",
      parking_per_minute: "0.05",
      billing_step_minutes: 1,
      tax_percent: "18",
      tax_mode: "exclusive",
      tax_scope: "all_charges",
      terms_complete: true,
      restrictions: "",
      source_url: "https://example.invalid/test-tariff",
      publisher: "SYNTHETIC TEST ONLY",
      verified_at: "2026-11-18T00:00:00Z",
      valid_from: "2026-11-01T00:00:00Z",
      valid_until: "2026-12-01T00:00:00Z",
    }),
    id: `55555555-5555-4555-8555-${String(i).padStart(12, "0")}`,
    ...overrides,
  };
}
export const costInput = comparisonInput.parse({
  vehicle_id: costVehicle.id,
  stations: [1, 2].map((i) => ({
    station_id: costStation(i).id,
    connector_id: costStation(i).connectors[0].id,
  })),
  current_pct: 20,
  target_pct: 80,
  efficiency_pct: 100,
  average_power_pct: 100,
  extra_parking_minutes: 0,
});
export const costSites = () =>
  [1, 2].map((i) => ({
    station: costStation(i),
    connector: costStation(i).connectors[0],
    tariffs: [costTariff(i)],
  }));

/** Live-clock API/journey fixtures; fixed-clock engine tests keep costTariff/costNow. */
export function currentCostTariff(
  i = 1,
  overrides: Partial<Tariff> = {},
): Tariff {
  const now = Date.now();
  return costTariff(i, {
    verified_at: new Date(now - 86400000).toISOString(),
    valid_from: new Date(now - 7 * 86400000).toISOString(),
    valid_until: new Date(now + 7 * 86400000).toISOString(),
    ...overrides,
  });
}
