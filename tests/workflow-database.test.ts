import { test } from "node:test";
import assert from "node:assert/strict";
import { app } from "../worker/index";
import { databaseTransport } from "./fixtures/postgrest-db";
import { wired, testSource } from "./fixtures/ev";
import {
  costUser,
  costStation,
  currentCostTariff as costTariff,
  costInput,
} from "./fixtures/truecost";
import { tripInput, tripNodes } from "./fixtures/saferoute";

test("Integrated backend workflow persists Garage, discovery, costs, routes, proofs and recipient shares in the actual migrated database", async () => {
  const recipient = "66666666-6666-4666-8666-666666666666";
  const fixture = await databaseTransport(
    { "driver-token": costUser, "recipient-token": recipient },
    async (input, init) => {
      assert.equal(
        new URL(String(input)).hostname,
        "api.heigit.org",
        "No test request may reach a real external service",
      );
      const body = JSON.parse(String(init?.body)),
        [a, b] = body.coordinates;
      const from = tripNodes().findIndex(
          (n) => Math.abs(n.point.lon - a[0]) < 0.00001,
        ),
        to = tripNodes().findIndex(
          (n) => Math.abs(n.point.lon - b[0]) < 0.00001,
        );
      const distance =
        from === 0 && to === 3
          ? 200000
          : from === 0 && to === 1
            ? 50000
            : from === 0 && to === 2
              ? 60000
              : (from === 1 && to === 2) || (from === 2 && to === 1)
                ? 10000
                : to === 3
                  ? from === 1
                    ? 150000
                    : 140000
                  : 200000;
      return Response.json({
        features: [
          {
            geometry: {
              type: "LineString",
              coordinates: Array.from({ length: 21 }, (_, i) => [
                a[0] + ((b[0] - a[0]) * i) / 20,
                a[1] + ((b[1] - a[1]) * i) / 20,
              ]),
            },
            properties: { summary: { distance, duration: distance / 20 } },
          },
        ],
      });
    },
  );
  const original = globalThis.fetch;
  try {
    const { db } = fixture;
    // Synthetic reviewed evidence is confined to this disposable database.
    await db.query(
      "insert into public.account_roles(user_id,role) values($1,'platform_administrator')",
      [costUser],
    );
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      costUser,
    ]);
    const variant = (
      await db.query<{ id: string }>(
        "select public.ev_publish_catalog($1::jsonb) as id",
        [
          JSON.stringify({
            manufacturer: "SYNTHETIC TEST ONLY",
            market: "IN",
            model: "Fixture EV",
            category_id: "suv",
            variant: "Engineering fixture",
            specs: { battery_usable_kwh: 50, energy_kwh_per_100km: 20 },
            source: {
              ...testSource,
              applicability: "Disposable automated test only",
            },
            capabilities: [wired({ power_max_kw: 10 })],
          }),
        ],
      )
    ).rows[0].id;
    for (const i of [1, 2]) {
      const station = costStation(i),
        connector = station.connectors[0],
        evse = crypto.randomUUID();
      await db.query(
        "insert into public.charging_stations(id,name,latitude,longitude,access,source_url,attribution,source_updated_at) values($1,$2,22,$3,'public',$4,'TEST ONLY',now())",
        [
          station.id,
          station.name,
          tripNodes()[i].point.lon,
          testSource.reference,
        ],
      );
      await db.query(
        "insert into public.station_evses(id,station_id,provider_evse_id) values($1,$2,'TEST ONLY')",
        [evse, station.id],
      );
      await db.query(
        "insert into public.evse_connectors(id,evse_id,interface_id,mode,power_kw,capability,reviewed_capability,spec_reviewed_at,spec_source_url) values($1,$2,'type2','AC',10,$3,$3,$5,$4)",
        [
          connector.id,
          evse,
          JSON.stringify(wired({ power_max_kw: 10 })),
          testSource.reference,
          testSource.verified_at,
        ],
      );
      const { id: _, ...terms } = costTariff(i);
      await db.query(
        "insert into public.charging_tariffs(connector_id,terms,created_by) values($1,$2,$3)",
        [connector.id, JSON.stringify(terms), costUser],
      );
    }
    // Actual driver sessions have no administrator role.
    await db.query(
      "delete from public.account_roles where user_id=$1 and role='platform_administrator'",
      [costUser],
    );
    globalThis.fetch = fixture.transport;
    const env = {
      SUPABASE_URL: "https://database.fixture.invalid",
      SUPABASE_PUBLISHABLE_KEY: "fixture-public",
      SUPABASE_SERVICE_ROLE_KEY: "fixture-server-only",
      ALLOWED_ORIGINS: "http://127.0.0.1:5173",
      ORS_USE_AUTHORIZED: "true",
      ORS_API_KEY: crypto.randomUUID(),
      API_RATE_LIMITER: { limit: async () => ({ success: true }) },
    };
    async function request(
      path: string,
      method = "GET",
      body?: unknown,
      token = "driver-token",
      expected = 200,
    ) {
      const response = await app.request(
        "/api" + path,
        {
          method,
          headers: {
            Authorization: "Bearer " + token,
            "Content-Type": "application/json",
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        },
        env,
      );
      const json = await response.json();
      assert.equal(
        response.status,
        expected,
        method + " " + path + " " + JSON.stringify(json),
      );
      return path.endsWith("/export") ? json : json.data;
    }
    await request("/auth/me");
    await request("/profile", "PATCH", { full_name: "Workflow fixture" });
    assert.equal((await request("/profile")).full_name, "Workflow fixture");
    const created = await request(
      "/ev/garage",
      "POST",
      {
        catalog_variant_id: variant,
        category_id: "suv",
        manufacturer: "SYNTHETIC TEST ONLY",
        model: "Fixture EV",
      },
      "driver-token",
      201,
    );
    const vehicleId = created.id;
    await request(`/ev/garage/${vehicleId}/active`, "PATCH");
    await request(`/ev/garage/${vehicleId}`, "PATCH", {
      nickname: "Private engineering fixture",
    });
    assert.equal((await request("/ev/garage")).active_vehicle_id, vehicleId);
    const stations = await request("/stations?country=IN&limit=25");
    assert.equal(stations.stations.length, 2);
    await request(
      "/favorites/stations",
      "POST",
      { station_id: costStation(1).id },
      "driver-token",
      201,
    );
    assert.equal((await request("/favorites/stations")).favorites.length, 1);
    const input = { ...costInput, vehicle_id: vehicleId };
    const costs = await request("/truecost/calculate", "POST", input);
    assert.equal(costs.rows.length, 2);
    assert.ok(costs.rows.every((row: any) => row.total !== null));
    await db.exec("update public.charging_tariffs set retired_at=now()");
    const missingPrices = await request("/truecost/calculate", "POST", input);
    assert.ok(missingPrices.rows.every((row: any) => row.total === null));
    assert.equal(missingPrices.cheapest_station_ids.length, 0);
    await db.exec("update public.charging_tariffs set retired_at=null");
    const comparison = await request(
      "/truecost/comparisons",
      "POST",
      { name: "SQL-backed comparison", input },
      "driver-token",
      201,
    );
    assert.equal(
      (await request(`/truecost/comparisons/${comparison.id}`)).snapshot
        .engine_version,
      "truecost-1",
    );
    await request(`/truecost/comparisons/${comparison.id}/recalculate`, "POST");
    const journeyInput = { ...tripInput, vehicle_id: vehicleId };
    const depleted = await request("/saferoute/plan", "POST", {
      ...journeyInput,
      current_pct: 5,
    });
    assert.ok(depleted.routes.every((r: any) => r.battery_feasible === false));
    const planned = await request("/saferoute/plan", "POST", journeyInput);
    assert.ok(
      planned.routes.some((r: any) => r.battery_feasible && r.stops.length > 0),
      JSON.stringify(planned),
    );
    assert.ok(planned.routes[0].backups.length > 0);
    await request("/saferoute/simulate", "POST", {
      input: journeyInput,
      failed_station_id: planned.routes[0].stops[0].station_id,
    });
    const journey = await request(
      "/saferoute/journeys",
      "POST",
      { name: "SQL-backed journey", input: journeyInput },
      "driver-token",
      201,
    );
    assert.equal(
      (await request(`/saferoute/journeys/${journey.id}`)).snapshot
        .engine_version,
      "saferoute-1",
    );
    await request(`/saferoute/journeys/${journey.id}`, "PATCH", {
      name: "Edited journey",
      input: journeyInput,
    });
    await request(`/saferoute/journeys/${journey.id}/recalculate`, "POST");
    const proof = await request(
      "/journeyproof/proofs",
      "POST",
      { journey_id: journey.id, route: "time", name: "SQL-backed proof" },
      "driver-token",
      201,
    );
    assert.ok(proof.calculation_verified_at);
    const exported = await request(`/journeyproof/proofs/${proof.id}/export`);
    assert.equal(exported.version, "ayan-private-export-1");
    assert.equal(exported.summary.version, "journeyproof-1");
    await request(`/journeyproof/proofs/${proof.id}`, "PATCH", {
      name: "Renamed proof",
    });
    const share = await request(
      `/journeyproof/proofs/${proof.id}/shares`,
      "POST",
      { recipient_id: recipient, days: 1 },
      "driver-token",
      201,
    );
    const received = await request(
      `/journeyproof/shared/${share.id}`,
      "GET",
      undefined,
      "recipient-token",
    );
    assert.equal(received.summary.version, "journeyproof-shared-1");
    assert.ok(
      !JSON.stringify(received).includes("Private engineering fixture"),
    );
    for (const path of [
      `/ev/garage/${vehicleId}`,
      `/truecost/comparisons/${comparison.id}`,
      `/saferoute/journeys/${journey.id}`,
      `/journeyproof/proofs/${proof.id}`,
    ])
      await request(path, "GET", undefined, "recipient-token", 404);
    await request(
      `/journeyproof/proofs/${proof.id}/shares/${share.id}`,
      "DELETE",
    );
    await request(
      `/journeyproof/shared/${share.id}`,
      "GET",
      undefined,
      "recipient-token",
      404,
    );
    // Restarting API clients reuses SQL persistence, not in-memory response maps.
    assert.equal(
      (await request(`/journeyproof/proofs/${proof.id}`)).name,
      "Renamed proof",
    );
    await request(`/journeyproof/proofs/${proof.id}`, "DELETE");
    await request(`/saferoute/journeys/${journey.id}`, "DELETE");
    await request(`/truecost/comparisons/${comparison.id}`, "DELETE");
    await request(`/favorites/stations/${costStation(1).id}`, "DELETE");
    await request(`/ev/garage/${vehicleId}`, "DELETE");
    await request("/profile", "GET", undefined, "expired-token", 401);
    assert.ok(
      fixture.calls
        .filter(
          (c) =>
            [
              "journey_plans",
              "charging_comparisons",
              "journeyproof_summaries",
            ].includes(c.table) && ["POST", "PATCH"].includes(c.method),
        )
        .every((c) => c.method === "PATCH" || c.role === "service_role"),
    );
  } finally {
    globalThis.fetch = original;
    await fixture.db.close();
  }
});
