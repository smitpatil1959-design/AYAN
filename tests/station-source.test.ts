import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeOCM } from "../worker/providers/ocm";
import { normalizeStation } from "../worker/station-service";
import { stationSourceDetails } from "../worker/station-source";
import {
  equipmentFor,
  equipmentLabel,
  liveStationStatus,
  phoneLink,
  mergeSourceDetails,
} from "../shared/station-facts";
import { app } from "../worker/index";

const id = "33333333-3333-4333-8333-333333333333";
const env = (name: string) => ({
  SUPABASE_URL: `https://${name}.fixture.invalid`,
  SUPABASE_PUBLISHABLE_KEY: "fixture-public",
  OCM_API_KEY: "SERVER_ONLY_FIXTURE",
  ALLOWED_ORIGINS: "http://127.0.0.1:5173",
  API_RATE_LIMITER: { limit: async () => ({ success: true }) },
});
const raw = (sourceId = 511111) => ({
  ID: sourceId,
  AddressInfo: {
    Title: "SYNTHETIC SOURCE ONLY",
    Latitude: 22,
    Longitude: 73,
    AddressLine1: "Test road",
    Town: "Test city",
    Country: { ISOCode: "IN" },
    ContactTelephone1: "+1 202-555-0123",
    RelatedURL: "https://station.fixture.invalid",
  },
  OperatorInfo: {
    Title: "TEST OPERATOR",
    WebsiteURL: "https://operator.fixture.invalid",
  },
  DataProvider: {
    Title: "TEST ONLY",
    License: "SYNTHETIC LICENCE",
    IsOpenDataLicensed: true,
  },
  DateLastStatusUpdate: "2026-11-01T00:00:00Z",
  StatusType: { Title: "Operational" },
  NumberOfPoints: 2,
  UsageType: {
    Title: "Public - Membership Required",
    IsMembershipRequired: true,
  },
  UsageCost: "TEST price note only; not a tariff",
  GeneralComments: "Confirm hours",
  Connections: [
    {
      ID: 42,
      ConnectionTypeID: 33,
      ConnectionType: { Title: "CCS (Type 2)" },
      CurrentTypeID: 30,
      PowerKW: 60,
      Quantity: 2,
      StatusType: { Title: "Currently Available" },
    },
  ],
});
const stored = (sourceId = 511111) =>
  normalizeStation({
    id,
    name: "SYNTHETIC SAVED ONLY",
    latitude: 22,
    longitude: 73,
    source_url: `https://openchargemap.org/site/poi/details/${sourceId}`,
    imported_at: "2026-11-01T00:00:00Z",
    access: "unknown",
    connectors: [
      {
        id: "stored-connector",
        provider_connector_id: "42",
        interface_id: "ccs2",
        mode: "DC",
        power_kw: 50,
        status: "UNKNOWN",
        observed_at: null,
        live_authorized: false,
      },
    ],
  })!;
async function withFetch(fn: typeof fetch, run: () => Promise<void>) {
  const original = globalThis.fetch;
  globalThis.fetch = fn;
  try {
    await run();
  } finally {
    globalThis.fetch = original;
  }
}

test("OCM import retains equipment, contact, membership and directory status without creating live observations", () => {
  const row = normalizeOCM([raw()])[0];
  const station = normalizeStation({
    ...row,
    id,
    imported_at: "2026-12-02T00:00:00Z",
    connectors: row.connectors.map((c) => ({ ...c, id: "stored-connector" })),
  })!;
  assert.equal(station.source_contact_phone, "+1 202-555-0123");
  assert.equal(station.source_membership_required, true);
  assert.equal(station.source_reported_status, "Operational");
  assert.equal(station.source_equipment?.[0].quantity, 2);
  assert.equal(
    equipmentLabel(equipmentFor(station)[0]),
    "CCS (Type 2) · 60 kW",
  );
  assert.equal(station.connectors[0].live_authorized, false);
  assert.equal(station.connectors[0].observed_at, null);
  assert.equal(station.connectors[0].capability?.provenance, "unknown");
  assert.equal(liveStationStatus(station).live, false);
  assert.equal(station.opening_hours, null);
  assert.equal(station.required_app, null);
});

test("Single station source refresh is bounded, credential-safe, coalesced and cached", async () => {
  let calls = 0;
  await withFetch(
    async (input, init) => {
      calls++;
      const url = new URL(String(input));
      assert.equal(url.origin, "https://api.openchargemap.io");
      assert.equal(url.searchParams.get("chargepointid"), "511111");
      assert.equal(url.searchParams.get("maxresults"), "1");
      assert.equal(url.searchParams.get("opendata"), "true");
      assert.equal(url.searchParams.has("key"), false);
      assert.equal(
        new Headers(init?.headers).get("X-API-Key"),
        "SERVER_ONLY_FIXTURE",
      );
      assert.equal(init?.redirect, "manual");
      await new Promise((resolve) => setImmediate(resolve));
      return Response.json([raw()]);
    },
    async () => {
      const settings = env("cache-source");
      const [a, b] = await Promise.all([
        stationSourceDetails(settings, stored()),
        stationSourceDetails(settings, stored()),
      ]);
      assert.equal(calls, 1);
      assert.equal(a.source_refresh_state, "updated");
      assert.equal(b.source_checked_at, a.source_checked_at);
      assert.equal(a.source_equipment?.[0].power_kw, 60);
      assert.equal(
        a.connectors[0].power_kw,
        50,
        "directory refresh must not overwrite canonical reviewed/calculation inputs",
      );
      assert.equal(a.connectors[0].live_authorized, false);
      const c = await stationSourceDetails(settings, stored());
      assert.equal(calls, 1);
      assert.equal(c.source_refresh_state, "cached");
      assert.ok(!JSON.stringify(c).includes("SERVER_ONLY_FIXTURE"));
    },
  );
});

test("Refresh failures preserve saved facts and expose no provider body, credentials or invented freshness", async () => {
  await withFetch(
    async () => new Response("PRIVATE_PROVIDER_DETAIL", { status: 503 }),
    async () => {
      const value = await stationSourceDetails(env("failure-source"), stored());
      assert.equal(value.name, stored().name);
      assert.equal(value.source_refresh_state, "unavailable");
      assert.equal(value.source_checked_at, undefined);
      assert.doesNotMatch(
        JSON.stringify(value),
        /PRIVATE_PROVIDER_DETAIL|SERVER_ONLY_FIXTURE/,
      );
    },
  );
});

test("Unlicensed, mismatched or redirected sources cannot replace saved station facts", async () => {
  const unlicensed = raw();
  unlicensed.DataProvider.IsOpenDataLicensed = false;
  for (const [name, response] of [
    ["unlicensed-source", () => Response.json([unlicensed])],
    ["mismatch-source", () => Response.json([raw(999999)])],
    [
      "redirect-source",
      () =>
        new Response(null, {
          status: 302,
          headers: { Location: "https://untrusted.fixture.invalid" },
        }),
    ],
  ] as const) {
    let calls = 0;
    await withFetch(
      async () => {
        calls++;
        return response();
      },
      async () => {
        const value = await stationSourceDetails(env(name), stored());
        assert.equal(value.source_refresh_state, "unavailable");
        assert.equal(value.source_contact_phone, null);
        assert.equal(calls, 1);
      },
    );
  }
});

test("Public source detail endpoint performs only source reads and preserves station authorization boundary", async () => {
  const calls: string[] = [];
  await withFetch(
    async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("/rpc/charging_station_by_id"))
        return Response.json(stored());
      assert.equal(new URL(url).hostname, "api.openchargemap.io");
      return Response.json([raw()]);
    },
    async () => {
      const response = await app.request(
        `/api/stations/${id}/source`,
        {},
        env("public-source"),
      );
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.equal(body.data.source_equipment[0].power_kw, 60);
      assert.equal(body.data.connectors[0].live_authorized, false);
      assert.doesNotMatch(JSON.stringify(body), /SERVER_ONLY_FIXTURE/);
      assert.equal(
        calls.filter((url) => url.includes("fixture.invalid")).length,
        1,
      );
      assert.equal(
        (
          await app.request(
            "/api/stations/not-an-id/source",
            {},
            env("public-source"),
          )
        ).status,
        400,
      );
    },
  );
});

test("Live badges require fresh authorized status; phone links reject scripts and dial control characters", () => {
  const station = stored();
  const now = Date.now();
  station.connectors[0] = {
    ...station.connectors[0],
    status: "AVAILABLE",
    observed_at: new Date(now - 1000).toISOString(),
    status_ttl_seconds: 60,
    live_authorized: false,
  };
  assert.equal(liveStationStatus(station, now).live, false);
  station.connectors[0].live_authorized = true;
  assert.equal(liveStationStatus(station, now).live, true);
  assert.equal(liveStationStatus(station, now + 120000).live, false);
  assert.equal(phoneLink("+1 202-555-0123"), "tel:+12025550123");
  assert.equal(phoneLink("javascript:alert(1)"), null);
  assert.equal(phoneLink("*123#"), null);
  assert.equal(phoneLink("123;456789"), null);
});

test("A failed later refresh keeps the last known source facts without claiming a new successful check", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  let failed = false;
  await withFetch(
    async () =>
      failed ? new Response(null, { status: 503 }) : Response.json([raw()]),
    async () => {
      const settings = env("stale-fallback-source");
      const first = await stationSourceDetails(settings, stored());
      t.mock.timers.tick(300001);
      failed = true;
      const next = await stationSourceDetails(settings, stored());
      assert.equal(next.source_refresh_state, "unavailable");
      assert.equal(next.source_equipment?.[0].power_kw, 60);
      assert.equal(next.source_checked_at, first.source_checked_at);
      assert.equal(next.connectors[0].status, "UNKNOWN");
    },
  );
});

test("Cached source records cannot be reused for a different physical station", async () => {
  await withFetch(
    async () => Response.json([raw()]),
    async () => {
      const settings = env("cache-identity-source");
      await stationSourceDetails(settings, stored());
      const next = await stationSourceDetails(settings, {
        ...stored(),
        latitude: 28,
        longitude: 77,
      });
      assert.equal(next.source_refresh_state, "unavailable");
      assert.equal(next.source_contact_phone, null);
    },
  );
});

test("Background directory responses do not overwrite newer live observations, reviewed power or favorites", () => {
  const base = stored();
  base.is_favorite = true;
  base.connectors[0] = {
    ...base.connectors[0],
    power_kw: 120,
    live_authorized: true,
    status: "AVAILABLE",
    observed_at: new Date().toISOString(),
    status_ttl_seconds: 60,
  };
  const older = {
    ...stored(),
    source_contact_phone: "+1 202-555-0123",
    is_favorite: false,
  };
  const merged = mergeSourceDetails(base, older);
  assert.equal(merged.source_contact_phone, "+1 202-555-0123");
  assert.equal(merged.is_favorite, true);
  assert.equal(merged.connectors[0].power_kw, 120);
  assert.equal(liveStationStatus(merged).live, true);
  assert.equal(mergeSourceDetails(base, { ...older, id: "different" }), base);
});
