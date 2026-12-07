import { test } from "node:test";
import assert from "node:assert/strict";
import { app } from "../worker/index";
import { wired, testSource } from "./fixtures/ev";
const userId = "11111111-1111-4111-8111-111111111111",
  vehicleId = "22222222-2222-4222-8222-222222222222",
  stationId = "33333333-3333-4333-8333-333333333333",
  variantId = "44444444-4444-4444-8444-444444444444";
const env = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "fixture",
  ALLOWED_ORIGINS: "http://127.0.0.1:5173",
  API_RATE_LIMITER: { limit: async () => ({ success: true }) },
};
const headers = {
  Authorization: "Bearer fixture-token",
  "Content-Type": "application/json",
};
const site = {
  id: stationId,
  name: "SYNTHETIC API TEST ONLY",
  latitude: 22,
  longitude: 73,
  city: null,
  address: null,
  country_code: "IN",
  operator_name: null,
  access: "unknown",
  source_updated_at: null,
  imported_at: new Date().toISOString(),
  source_url: "https://example.invalid",
  attribution: "TEST ONLY",
  connectors: [
    {
      id: "test-equipment",
      interface_id: "type2",
      mode: "AC",
      power_kw: 22,
      capability: wired(),
      status: "UNKNOWN",
      observed_at: null,
      live_authorized: false,
      spec_reviewed_at: testSource.verified_at,
      source_url: testSource.reference,
    },
  ],
};
async function mock(
  run: (calls: { url: string; body: unknown }[]) => Promise<void>,
) {
  const original = globalThis.fetch,
    calls: { url: string; body: unknown }[] = [];
  globalThis.fetch = async (input, init) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ url, body });
    let data: unknown = [];
    if (url.includes("/auth/v1/user"))
      data = {
        id: userId,
        email: "fixture@example.invalid",
        aud: "authenticated",
        role: "authenticated",
        app_metadata: {},
        user_metadata: {},
        created_at: new Date().toISOString(),
      };
    else if (url.includes("/rpc/discover_charging_stations")) data = [site];
    else if (url.includes("/rpc/charging_station_by_id")) data = site;
    else if (url.includes("/user_vehicles")) {
      if (url.includes("id=eq." + vehicleId))
        data = [
          {
            id: vehicleId,
            user_id: userId,
            catalog_variant_id: variantId,
            category_id: "suv",
            manufacturer: "TEST ONLY",
            model: "Fixture",
            nickname: "Fixture",
            variant: "",
            model_year: null,
            notes: "",
            specs: {},
            custom: [],
          },
        ];
    } else if (url.includes("/ev_variants"))
      data = [
        {
          id: variantId,
          name: "TEST VARIANT",
          model_id: variantId,
          specs: {},
          year_from: null,
          year_to: null,
          sources: testSource,
          models: {
            name: "TEST MODEL",
            category_id: "suv",
            manufacturers: { name: "TEST MANUFACTURER", market: "IN" },
          },
          caps: [{ capability: wired(), sources: testSource }],
        },
      ];
    else if (url.includes("/ev_garage_settings")) data = null;
    else if (url.includes("/account_roles")) data = [{ role: "driver" }];
    return new Response(JSON.stringify(data), {
      headers: { "Content-Type": "application/json" },
    });
  };
  try {
    await run(calls);
  } finally {
    globalThis.fetch = original;
  }
}
test("public station lists, details and connectors work without authentication and never expose owner data", async () =>
  mock(async (calls) => {
    const r = await app.request("/api/stations?q=Vadodara", {}, env);
    assert.equal(r.status, 200);
    const data = (await r.json()).data;
    assert.equal(data.stations.length, 1);
    assert.equal(data.stations[0].is_favorite, false);
    assert.equal(r.headers.get("Cache-Control"), "no-store");
    assert.ok(calls.every((c) => !c.url.includes("/user_vehicles")));
    const connectors = await app.request(
      "/api/stations/" + stationId + "/connectors",
      {},
      env,
    );
    assert.equal(connectors.status, 200);
    assert.equal((await connectors.json()).data[0].id, "test-equipment");
  }));
test("private station filters and favorite endpoints require a verified user", async () => {
  for (const path of [
    "/api/stations?vehicle_id=" + vehicleId,
    "/api/stations?favorites=true",
    "/api/favorites/stations",
    "/api/stations/" + stationId + "/readiness?vehicle_id=" + vehicleId,
  ]) {
    assert.equal((await app.request(path, {}, env)).status, 401, path);
  }
  assert.equal(
    (
      await app.request(
        "/api/stations/" + stationId + "/compatibility",
        { method: "POST", body: JSON.stringify({ vehicle_id: vehicleId }) },
        env,
      )
    ).status,
    401,
  );
});
test("trusted vehicle specifications retain provenance through the reused Garage loader", async () =>
  mock(async (calls) => {
    const r = await app.request(
      "/api/stations/" + stationId + "/readiness?vehicle_id=" + vehicleId,
      { headers },
      env,
    );
    assert.equal(r.status, 200);
    const data = (await r.json()).data;
    assert.equal(data.technical_status, "COMPATIBLE");
    assert.equal(
      data.category,
      "CHECK_BEFORE_TRAVEL",
      "unknown station status cannot become ready",
    );
    assert.ok(
      calls.some(
        (c) =>
          c.url.includes("/user_vehicles") &&
          c.url.includes("user_id=eq." + userId),
      ),
    );
  }));
test("another owner's vehicle cannot be used in station readiness or discovery", async () =>
  mock(async (calls) => {
    const foreign = "55555555-5555-4555-8555-555555555555";
    const r = await app.request(
      "/api/stations/" + stationId + "/readiness?vehicle_id=" + foreign,
      { headers },
      env,
    );
    assert.equal(r.status, 404);
    const search = await app.request(
      "/api/stations?vehicle_id=" + foreign,
      { headers },
      env,
    );
    assert.equal(search.status, 404);
    assert.ok(
      calls
        .filter((c) => c.url.includes("/user_vehicles"))
        .every((c) => c.url.includes("user_id=eq." + userId)),
    );
  }));
test("favorite mutation rejects forged ownership and administrator imports reject drivers", async () =>
  mock(async () => {
    const r = await app.request(
      "/api/favorites/stations",
      {
        method: "POST",
        headers,
        body: JSON.stringify({ station_id: stationId, user_id: "forged" }),
      },
      env,
    );
    assert.equal(r.status, 400);
    const admin = await app.request(
      "/api/admin/stations/sync",
      { method: "POST", headers, body: "{}" },
      env,
    );
    assert.equal(admin.status, 403);
  }));
test("malformed station IDs, pagination, partial geography and unknown query parameters fail safely", async () => {
  for (const path of [
    "/api/stations/bad",
    "/api/stations?lat=22",
    "/api/stations?offset=-1",
    "/api/stations?min_power=100&max_power=1",
    "/api/stations?user_id=forged",
    "/api/stations/nearby",
  ]) {
    assert.equal((await app.request(path, {}, env)).status, 400, path);
  }
});
test("invalid tokens are rejected by Supabase before private station queries", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ message: "Invalid JWT", code: "bad_jwt" }), {
      status: 401,
    });
  try {
    assert.equal(
      (
        await app.request(
          "/api/stations?vehicle_id=" + vehicleId,
          { headers: { Authorization: "Bearer forged" } },
          env,
        )
      ).status,
      401,
    );
  } finally {
    globalThis.fetch = original;
  }
});

test("filter metadata distinguishes configured feeds from recent physical connector observations", async () => {
  const original = globalThis.fetch;
  let state: "fresh" | "empty" | "failed" = "empty";
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    assert.equal(url.pathname, "/rest/v1/evse_connectors");
    assert.equal(url.searchParams.get("live_authorized"), "eq.true");
    assert.equal(
      url.searchParams.get("station_evses.logical_aggregate"),
      "eq.false",
    );
    assert.equal(url.searchParams.get("retired_at"), "is.null");
    assert.equal(
      url.searchParams.get("station_evses.charging_stations.archived_at"),
      "is.null",
    );
    assert.equal(url.searchParams.get("status_ttl_seconds"), "eq.120");
    assert.equal(url.searchParams.get("limit"), "1");
    const dates = url.searchParams.getAll("observed_at");
    assert.equal(dates.length, 2);
    assert.equal(
      Date.parse(dates[1].slice(4)) - Date.parse(dates[0].slice(3)),
      120000,
    );
    return state === "failed"
      ? Response.json(
          { message: "SYNTHETIC PRIVATE DATABASE ERROR" },
          { status: 503 },
        )
      : Response.json(state === "fresh" ? [{ id: stationId }] : []);
  };
  try {
    for (const value of ["empty", "fresh", "failed"] as const) {
      state = value;
      const r = await app.request(
        "/api/stations/filters",
        {},
        { ...env, VDYUT_FEED_ENABLED: "true" },
      );
      assert.equal(r.status, 200);
      const body = await r.json();
      assert.equal(body.data.operator_feed_configured, true);
      assert.equal(body.data.live_available, value === "fresh");
      assert.ok(!JSON.stringify(body).includes("PRIVATE DATABASE ERROR"));
    }
  } finally {
    globalThis.fetch = original;
  }
});
