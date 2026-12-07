import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeOCM, fetchOCM } from "../worker/providers/ocm";
import { readiness, stationQuery, ocmCapability } from "../shared/stations";
import type { Station } from "../shared/stations";
import { wired } from "./fixtures/ev";
const site: Station = {
  id: "test-only",
  name: "SYNTHETIC TEST FIXTURE",
  latitude: 22,
  longitude: 73,
  city: null,
  address: null,
  country_code: "IN",
  operator_name: null,
  access: "unknown",
  source_updated_at: null,
  imported_at: "2026-11-18T00:00:00Z",
  source_url: "https://example.invalid",
  attribution: "TEST ONLY",
  connectors: [],
  instructions: null,
  opening_hours: null,
  payment_methods: null,
  required_app: null,
};
test("geographic inputs reject invalid bounds and unpaired coordinates", () => {
  assert.equal(stationQuery.safeParse({ lat: 91, lon: 0 }).success, false);
  assert.equal(stationQuery.safeParse({ lat: 22 }).success, false);
  assert.equal(stationQuery.safeParse({ limit: 999 }).success, false);
});
test("OCM normalization rejects bad coordinates, preserves unknown and does not invent live status", () => {
  const raw = {
    ID: 1,
    AddressInfo: { Title: "TEST ONLY", Latitude: 22, Longitude: 73 },
    Connections: [{ ID: 2, PowerKW: 50, CurrentTypeID: 30 }],
  };
  const rows = normalizeOCM([
    raw,
    { ...raw, AddressInfo: { ...raw.AddressInfo, Latitude: 99 } },
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].connectors[0].interface_id, null);
  assert.equal(rows[0].connectors[0].status, "UNKNOWN");
  assert.equal(rows[0].license_review_required, true);
  assert.equal(rows[0].connectors[0].capability.provenance, "unknown");
});
test("invalid JSON and empty regions are handled by provider adapter", async () => {
  assert.deepEqual(
    await fetchOCM("test", 22, 73, 5, async () => new Response("[]")),
    [],
  );
  await assert.rejects(
    fetchOCM("test", 22, 73, 5, async () => new Response("broken")),
  );
});
test("unknown data cannot produce ready-to-attempt", () => {
  const r = readiness([], site);
  assert.equal(r.category, "CHECK_BEFORE_TRAVEL");
  assert.ok(r.missing_requirements.includes("Payment requirements"));
});
test("technical incompatibility is separate from operational availability", () => {
  const s = {
    ...site,
    connectors: [
      {
        id: "fixture",
        interface_id: "type1",
        mode: "AC" as const,
        power_kw: 7,
        capability: wired({ interface_id: "type1" }),
        status: "AVAILABLE",
        observed_at: new Date().toISOString(),
        live_authorized: false,
      },
    ],
  };
  const r = readiness([wired()], s);
  assert.equal(r.category, "NOT_SUITABLE");
  assert.equal(r.technical[0].status, "STALE");
});
test("provider connector mappings do not supply absent electrical requirements", () => {
  const c = ocmCapability(33, 30, 150);
  assert.equal(c.interface_id, "ccs2");
  assert.equal(c.voltage_min, null);
  assert.equal(c.protocols, null);
});
