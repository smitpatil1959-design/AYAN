import { capabilitySchema } from "../../shared/ev/contracts";
import type { Capability } from "../../shared/ev/contracts";
// Entirely synthetic, explicit engineering fixtures. Not manufacturer specifications.
// 'verified' here is a test condition that exercises the trusted-record branch.
export const testSource = {
  reference: "https://example.invalid/ayan-synthetic-engineering-fixture",
  publisher: "AYAN TEST FIXTURE ONLY",
  verified_at: "2026-11-18T00:00:00.000Z",
};
export function wired(overrides: Partial<Capability> = {}): Capability {
  return capabilitySchema.parse({
    mode: "AC",
    interface_id: "type2",
    interface_kind: "vehicle_inlet",
    protocols: ["control_pilot_fixture"],
    voltage_min: 220,
    voltage_max: 240,
    current_min: 0,
    current_max: 32,
    power_max_kw: 7.2,
    phases: [1],
    frequency_hz: 50,
    power_negotiation: true,
    required_equipment: [],
    available_equipment: [],
    restrictions_confirmed: true,
    provenance: "verified",
    source_references: [testSource],
    ...overrides,
  });
}
export function swap(ecosystem: string | null): Capability {
  return capabilitySchema.parse({
    mode: "SWAP",
    ecosystem,
    required_equipment: [],
    available_equipment: [],
    restrictions_confirmed: true,
    provenance: "verified",
    source_references: [testSource],
  });
}
