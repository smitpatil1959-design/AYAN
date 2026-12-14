import { test } from "node:test";
import assert from "node:assert/strict";
import { app } from "../worker/index";
import { normalizeOCM } from "../worker/providers/ocm";
import { databaseTransport } from "./fixtures/postgrest-db";
import { normalizePlaceText } from "../shared/places";
import { stationQuery } from "../shared/stations";
import { ensureStationCoverage } from "../worker/station-coverage";
const env = {
  SUPABASE_URL: "https://fixture.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "fixture-public",
  ALLOWED_ORIGINS: "http://127.0.0.1:5173",
  API_RATE_LIMITER: { limit: async () => ({ success: true }) },
};
test("India place search filters foreign results, sends no credentials and caches submitted city queries", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (input, init) => {
    calls++;
    const url = new URL(String(input));
    assert.equal(url.hostname, "photon.komoot.io");
    assert.equal(url.searchParams.get("bbox"), "68,6,98,38");
    assert.equal(url.searchParams.get("limit"), "20");
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("Authorization"), null);
    assert.equal(headers.get("apikey"), null);
    assert.equal(init?.redirect, "manual");
    const feature = (name: string, countrycode: string, id: number) => ({
      geometry: { type: "Point", coordinates: [77.22, 28.63] },
      properties: {
        name,
        countrycode,
        osm_id: id,
        osm_type: "R",
        state: "Delhi",
      },
    });
    return Response.json({
      features: [
        feature("Delhi", "IN", 1942586),
        feature("Foreign fixture", "CN", 999),
      ],
    });
  };
  try {
    for (let i = 0; i < 2; i++) {
      const response = await app.request(
        "/api/stations/places?q=Delhi",
        {},
        env,
      );
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.equal(body.data.length, 1);
      assert.equal(body.data[0].name, "Delhi");
      assert.equal(body.data[0].id, "R:1942586");
    }
    assert.equal(calls, 1);
    assert.equal(
      (await app.request("/api/stations/places?q=x", {}, env)).status,
      400,
    );
  } finally {
    globalThis.fetch = original;
  }
});
test("India place search returns relevant towns and facilities beyond the former eight-result cap", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (input) => {
    assert.equal(new URL(String(input)).searchParams.get("limit"), "20");
    const features = Array.from({ length: 14 }, (_, index) => ({
      geometry: { type: "Point", coordinates: [77.22 + index / 100, 28.63] },
      properties: {
        name: `Mapped place ${index + 1}`,
        countrycode: "IN",
        osm_id: 2000 + index,
        osm_type: "N",
        osm_key: "place",
        osm_value: "village",
        state: "Delhi",
      },
    }));
    features.push({
      geometry: { type: "Point", coordinates: [77.4, 28.7] },
      properties: {
        name: "Maharaja Agrasen Polytechnic College",
        countrycode: "IN",
        osm_id: 3000,
        osm_type: "N",
        osm_key: "amenity",
        osm_value: "college",
        state: "Delhi",
      },
    });
    return Response.json({ features });
  };
  try {
    const response = await app.request(
      "/api/stations/places?q=" +
        encodeURIComponent("Maharaja Agrasen Polytechnic College"),
      {},
      env,
    );
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.data.length, 15);
    assert.equal(
      body.data[0].name,
      "Maharaja Agrasen Polytechnic College",
    );
  } finally {
    globalThis.fetch = original;
  }
});
test("City provider failures never manufacture a location or expose source details", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response("PRIVATE_PROVIDER_DETAIL", { status: 503 });
  try {
    const response = await app.request(
      "/api/stations/places?q=FailureCityFixture",
      {},
      env,
    );
    assert.equal(response.status, 503);
    assert.ok(!(await response.text()).includes("PRIVATE_PROVIDER_DETAIL"));
  } finally {
    globalThis.fetch = original;
  }
});

test("Indian-script queries retain vowel marks and a locality ranks ahead of a district centroid", async () => {
  assert.equal(normalizePlaceText("  आणंद, गुजरात  "), "आणंद गुजरात");
  assert.equal(stationQuery.parse({ q: "दिल्ली" }).q, "दिल्ली");
  const original = globalThis.fetch;
  globalThis.fetch = async (input) => {
    assert.equal(new URL(String(input)).searchParams.get("q"), "आणंद");
    const feature = (id: number, kind: string, lat: number) => ({
      geometry: { type: "Point", coordinates: [72.95, lat] },
      properties: {
        name: "आणंद",
        countrycode: "IN",
        osm_id: id,
        osm_type: "N",
        state: "Gujarat",
        osm_value: kind,
      },
    });
    return Response.json({
      features: [
        feature(2, "administrative", 22.47),
        feature(3, "city", 22.56),
      ],
    });
  };
  try {
    const response = await app.request(
      "/api/stations/places?q=" + encodeURIComponent("आणंद"),
      {},
      env,
    );
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.data[0].lat, 22.56);
    assert.equal(body.data[0].id, "N:3");
  } finally {
    globalThis.fetch = original;
  }
});
test("Current sourced connector IDs and operator placeholders are normalized honestly", () => {
  const row = normalizeOCM([
    {
      ID: 987654,
      AddressInfo: {
        Title: "SYNTHETIC TEST ONLY",
        Latitude: 22.55,
        Longitude: 75.85,
      },
      OperatorInfo: { Title: "(Unknown Operator)" },
      UsageCost: "SYNTHETIC tariff text - not a calculated price",
      Connections: [
        { ID: 1, ConnectionTypeID: 1036, CurrentTypeID: 10, PowerKW: 7 },
      ],
    },
  ])[0];
  assert.equal(row.operator_name, null);
  assert.equal(row.connectors[0].interface_id, "type2");
  assert.equal(row.connectors[0].status, "UNKNOWN");
  assert.equal(row.connectors[0].capability?.provenance, "unknown");
  assert.equal(row.license_review_required, true);
});
test("A normal geographic search automatically imports licensed public records through real SQL and then uses its cache", async () => {
  let providerCalls = 0;
  const fixture = await databaseTransport({}, async (input) => {
    assert.equal(new URL(String(input)).hostname, "api.openchargemap.io");
    providerCalls++;
    return Response.json([
      {
        ID: 987654321,
        AddressInfo: {
          Title: "SYNTHETIC SQL SOURCE FIXTURE ONLY",
          Latitude: 22.55,
          Longitude: 75.85,
          Town: "Fixture City",
          ContactTelephone1: "+1 202-555-0123",
          Country: { ISOCode: "IN" },
        },
        DateLastStatusUpdate: new Date().toISOString(),
        StatusType: { Title: "Operational" },
        NumberOfPoints: 2,
        UsageType: {
          Title: "Public - Membership Required",
          IsMembershipRequired: true,
        },
        DataProvider: {
          Title: "TEST FIXTURE ONLY",
          License: "TEST LICENSE ONLY",
          IsOpenDataLicensed: true,
        },
        Connections: [
          {
            ID: 987654322,
            ConnectionTypeID: 1036,
            CurrentTypeID: 10,
            PowerKW: 7,
            Quantity: 2,
            ConnectionType: { Title: "Type 2" },
          },
        ],
      },
    ]);
  });
  const original = globalThis.fetch;
  globalThis.fetch = fixture.transport;
  try {
    const bindings = {
      ...env,
      SUPABASE_URL: "https://database.fixture.invalid",
      SUPABASE_SERVICE_ROLE_KEY: "fixture-server-only",
      OCM_API_KEY: "fixture-provider-only",
    };
    for (let i = 0; i < 2; i++) {
      const response = await app.request(
        "/api/stations?lat=22.55&lon=75.85&country=IN",
        {},
        bindings,
      );
      const body = await response.json();
      assert.equal(response.status, 200, JSON.stringify(body));
      assert.equal(body.data.stations.length, 1, JSON.stringify(body));
      assert.equal(body.data.stations[0].connectors[0].interface_id, "type2");
      assert.equal(body.data.stations[0].connectors[0].status, "UNKNOWN");
      assert.equal(
        body.data.stations[0].source_contact_phone,
        "+1 202-555-0123",
      );
      assert.equal(body.data.stations[0].source_reported_status, "Operational");
      assert.equal(body.data.stations[0].source_equipment[0].power_kw, 7);
      assert.equal(body.data.stations[0].source_equipment[0].quantity, 2);
      assert.equal(body.data.coverage.state, i === 0 ? "updated" : "cached");
    }
    assert.equal(providerCalls, 1);
    const controlled = await ensureStationCoverage(
      bindings,
      stationQuery.parse({ lat: 22.56, lon: 75.85, country: "IN" }),
      new AbortController().signal,
    );
    assert.equal(controlled?.state, "updated");
    assert.equal(providerCalls, 2);
    assert.equal(
      (await fixture.db.query("select * from public.charging_stations")).rows
        .length,
      1,
    );
    assert.ok(
      fixture.calls
        .filter((c) => c.table === "import_ocm_stations_v2")
        .every((c) => c.role === "service_role"),
    );
  } finally {
    globalThis.fetch = original;
    await fixture.db.close();
  }
});
