import { test } from "node:test";
import assert from "node:assert/strict";
import { app } from "../worker/index";
import { tripInput, tripNodes } from "./fixtures/saferoute";
import {
  costUser,
  costVehicle,
  costStation,
  currentCostTariff as costTariff,
} from "./fixtures/truecost";
import { wired, testSource } from "./fixtures/ev";
test("JourneyProof API recomputes owned input, persists, exports, shares, revokes, renames and deletes with explicit owner filters", async () =>
  mocked(async ({ env, stored, calls }) => {
    const send = (path: string, method = "GET", body?: unknown) =>
      app.request(
        "/api/journeyproof" + path,
        { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) },
        env,
      );
    stored.set(savedId, {
      id: savedId,
      input: tripInput,
      snapshot: { forged: "MUST NOT BE USED" },
    });
    const generated = await send("/proofs", "POST", {
      journey_id: savedId,
      route: "time",
      name: "PRIVATE TEST",
    });
    assert.equal(
      generated.status,
      201,
      JSON.stringify(await generated.clone().json()),
    );
    const row = (await generated.json()).data;
    assert.equal(row.summary.version, "journeyproof-1");
    assert.equal(row.summary.route.distance_m, 200000);
    assert.equal(row.summary.status, "NEEDS_VERIFICATION");
    assert.equal(row.summary.forged, undefined);
    assert.equal((await send("/proofs")).status, 200);
    assert.equal((await send("/proofs/" + row.id)).status, 200);
    const exported = await send("/proofs/" + row.id + "/export");
    assert.equal(exported.status, 200);
    assert.match(
      exported.headers.get("Content-Disposition") ?? "",
      /attachment/,
    );
    assert.equal((await exported.json()).summary.version, "journeyproof-1");
    assert.equal(
      (await send("/proofs/" + row.id, "PATCH", { name: "RENAMED" })).status,
      200,
    );
    const share = await send("/proofs/" + row.id + "/shares", "POST", {
      recipient_id: "66666666-6666-4666-8666-666666666666",
      days: 1,
    });
    assert.equal(share.status, 201);
    const shareId = (await share.json()).data.id;
    assert.equal((await send("/proofs/" + row.id + "/shares")).status, 200);
    assert.equal((await send("/shared/" + shareId)).status, 404);
    assert.equal(
      (await send("/proofs/" + row.id + "/shares/" + shareId, "DELETE")).status,
      200,
    );
    assert.equal((await send("/proofs/" + row.id, "DELETE")).status, 200);
    assert.equal((await send("/proofs/" + row.id)).status, 404);
    assert.ok(calls.some((c) => c.url.includes("openrouteservice")));
    assert.ok(
      calls
        .filter(
          (c) =>
            c.url.includes("/journeyproof_summaries") && c.method !== "POST",
        )
        .every((c) => c.url.includes("user_id=eq." + costUser)),
    );
    assert.ok(
      calls
        .filter(
          (c) => c.url.includes("/journeyproof_shares") && c.method !== "POST",
        )
        .every((c) => c.url.includes("owner_id=eq." + costUser)),
    );
  }));
test("JourneyProof API rejects foreign input, forged snapshots, bad pagination and missing authorized routing", async () => {
  await mocked(
    async ({ env, calls }) => {
      const response = await app.request(
        "/api/journeyproof/proofs",
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            journey_id: savedId,
            route: "time",
            name: "FORGED",
          }),
        },
        env,
      );
      assert.equal(response.status, 404);
      assert.ok(!calls.some((c) => c.url.includes("openrouteservice")));
    },
    { foreignSaved: true },
  );
  await mocked(async ({ stored }) => {
    stored.set(savedId, { id: savedId, input: tripInput });
    const send = (body: unknown) =>
      app.request(
        "/api/journeyproof/proofs",
        { method: "POST", headers, body: JSON.stringify(body) },
        base,
      );
    assert.equal(
      (
        await send({
          journey_id: savedId,
          route: "time",
          name: "TEST",
          summary: {},
        })
      ).status,
      400,
    );
    const missing = await send({
      journey_id: savedId,
      route: "time",
      name: "TEST",
    });
    assert.equal(missing.status, 503);
    assert.equal((await missing.json()).error.code, "ROUTING_NOT_CONFIGURED");
    assert.equal(
      (
        await app.request(
          "/api/journeyproof/proofs?offset=-1",
          { headers },
          base,
        )
      ).status,
      400,
    );
  });
});
const base = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "fixture",
  SUPABASE_SERVICE_ROLE_KEY: "fixture-server-only",
  ALLOWED_ORIGINS: "http://127.0.0.1:5173",
  API_RATE_LIMITER: { limit: async () => ({ success: true }) },
};
const headers = {
  Authorization: "Bearer fixture-token",
  "Content-Type": "application/json",
};
const savedId = "77777777-7777-4777-8777-777777777777",
  variantId = "88888888-8888-4888-8888-888888888888";
async function mocked(
  run: (ctx: {
    calls: { url: string; body: any; method: string }[];
    env: typeof base & { ORS_USE_AUTHORIZED: string; ORS_API_KEY: string };
    stored: Map<string, any>;
  }) => Promise<void>,
  options: {
    incompatible?: boolean;
    missingTariffs?: boolean;
    category?: string;
    foreignSaved?: boolean;
  } = {},
) {
  const original = globalThis.fetch,
    calls: { url: string; body: any; method: string }[] = [],
    stored = new Map<string, any>(),
    env = {
      ...base,
      ORS_USE_AUTHORIZED: "true",
      ORS_API_KEY: crypto.randomUUID(),
    };
  globalThis.fetch = async (input, init) => {
    const url = String(input),
      body = init?.body ? JSON.parse(String(init.body)) : null,
      method = init?.method ?? "GET";
    calls.push({ url, body, method });
    let data: any = [];
    if (url.includes("api.heigit.org/openrouteservice")) {
      assert.equal(
        new Headers(init?.headers).get("Authorization"),
        env.ORS_API_KEY,
      );
      const [a, b] = body.coordinates,
        from = tripNodes().findIndex(
          (n) => Math.abs(n.point.lon - a[0]) < 0.00001,
        ),
        to = tripNodes().findIndex(
          (n) => Math.abs(n.point.lon - b[0]) < 0.00001,
        );
      const meters =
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
            properties: {
              summary: { distance: meters, duration: meters / 20 },
            },
          },
        ],
      });
    }
    if (url.includes("/auth/v1/user"))
      data = {
        id: costUser,
        aud: "authenticated",
        role: "authenticated",
        app_metadata: {},
        user_metadata: {},
        created_at: new Date().toISOString(),
      };
    else if (url.includes("/user_vehicles"))
      data = url.includes("id=eq.99999999")
        ? []
        : [
            {
              id: costVehicle.id,
              user_id: costUser,
              category_id: options.category ?? "suv",
              catalog_variant_id: variantId,
              model_year: null,
              manufacturer: "TEST",
              model: "ONLY",
              specs: {},
              custom: [],
            },
          ];
    else if (url.includes("/ev_garage_settings"))
      data = {
        active_vehicle_id: costVehicle.id,
        default_vehicle_id: costVehicle.id,
      };
    else if (url.includes("/ev_variants"))
      data = [
        {
          id: variantId,
          name: "TEST",
          specs: { battery_usable_kwh: 50, energy_kwh_per_100km: 20 },
          year_from: null,
          year_to: null,
          verified_at: testSource.verified_at,
          verification_status: "verified",
          sources: testSource,
          models: {
            name: "TEST",
            category_id: options.category ?? "suv",
            manufacturers: { name: "TEST", market: "IN" },
          },
          caps: [
            { capability: wired({ power_max_kw: 10 }), sources: testSource },
          ],
        },
      ];
    else if (url.includes("/rpc/discover_charging_stations"))
      data = [1, 2].map((i) => {
        const s = costStation(i);
        return {
          ...s,
          latitude: 22,
          longitude: tripNodes()[i].point.lon,
          connectors: s.connectors.map((conn) => ({
            ...conn,
            capability: options.incompatible
              ? wired({ interface_id: "type1" })
              : conn.capability,
            spec_reviewed_at: testSource.verified_at,
            source_url: testSource.reference,
          })),
        };
      });
    else if (url.includes("/charging_tariffs"))
      data = options.missingTariffs
        ? []
        : [1, 2].map((i) => {
            const { id, ...terms } = costTariff(i);
            return { id, connector_id: terms.connector_id, terms };
          });
    else if (url.includes("/rpc/charging_station_by_id")) {
      const s = [1, 2]
        .map((i) => costStation(i))
        .find((s) => s.id === body.p_id);
      data = s
        ? {
            ...s,
            connectors: s.connectors.map((conn) => ({
              ...conn,
              spec_reviewed_at: testSource.verified_at,
              source_url: testSource.reference,
            })),
          }
        : null;
    } else if (url.includes("/rpc/received_journeyproof")) data = null;
    else if (
      url.includes("/journeyproof_summaries") ||
      url.includes("/journeyproof_shares")
    ) {
      const sharing = url.includes("/journeyproof_shares"),
        parsed = new URL(url),
        filter = parsed.searchParams.get("id")?.replace("eq.", "");
      const newId = sharing
        ? "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
        : "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
      if (method === "POST") {
        data = {
          ...body,
          id: newId,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          _table: sharing ? "share" : "proof",
        };
        stored.set(newId, data);
      } else if (method === "PATCH") {
        data = stored.has(filter!) ? { ...stored.get(filter!), ...body } : null;
        if (data) stored.set(filter!, data);
      } else if (method === "DELETE") {
        stored.delete(filter!);
        data = null;
      } else
        data = filter
          ? (stored.get(filter) ?? null)
          : [...stored.values()].filter(
              (v) => v._table === (sharing ? "share" : "proof"),
            );
    } else if (url.includes("/journey_plans")) {
      const parsed = new URL(url),
        filter = parsed.searchParams.get("id")?.replace("eq.", "");
      if (options.foreignSaved && filter) data = null;
      else if (method === "POST") {
        stored.set(savedId, {
          ...body,
          id: savedId,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
        data = { id: savedId };
      } else if (method === "PATCH") {
        const row = stored.get(filter!);
        if (row) {
          stored.set(filter!, { ...row, ...body });
          data = { id: filter };
        } else data = null;
      } else if (method === "DELETE") {
        stored.delete(filter!);
        data = null;
      } else
        data = filter ? (stored.get(filter) ?? null) : [...stored.values()];
    }
    return Response.json(data);
  };
  try {
    await run({ calls, env, stored });
  } finally {
    globalThis.fetch = original;
  }
}
const request = (path: string, method = "GET", body?: unknown, env = base) =>
  app.request(
    "/api/saferoute" + path,
    { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) },
    env,
  );
test("SafeRoute requires verified sessions for planning, locations, configuration and private journeys", async () => {
  for (const path of [
    "/config",
    "/locations?q=Vadodara",
    "/journeys",
    "/journeys/" + savedId,
  ])
    assert.equal(
      (await app.request("/api/saferoute" + path, {}, base)).status,
      401,
    );
});
test("SafeRoute missing authorized provider is a clear blocker and makes no external routing call", async () =>
  mocked(async ({ calls }) => {
    assert.equal((await request("/config")).status, 200);
    const r = await request("/plan", "POST", tripInput);
    assert.equal(r.status, 503);
    assert.equal((await r.json()).error.code, "ROUTING_NOT_CONFIGURED");
    assert.ok(!calls.some((c) => c.url.includes("openrouteservice")));
  }));
test("SafeRoute API resolves selected owned EV, actual road legs, compatible stops, sourced TrueCost and recovery", async () =>
  mocked(async ({ env, calls }) => {
    const { vehicle_id: _, ...input } = tripInput,
      r = await request("/plan", "POST", input, env);
    assert.equal(r.status, 200);
    const result = (await r.json()).data;
    assert.equal(result.model.vehicle_id, costVehicle.id);
    assert.equal(result.model.verified, true);
    assert.equal(result.routes[0].battery_feasible, true);
    assert.equal(result.routes[0].stops[0].station_id, costStation(1).id);
    assert.ok(result.routes[0].stops[0].cost.total);
    assert.equal(result.routes[0].status, "UNCERTAIN");
    assert.ok(
      calls
        .filter((c) => c.url.includes("/user_vehicles"))
        .every((c) => c.url.includes("user_id=eq." + costUser)),
    );
    assert.ok(
      calls.filter((c) => c.url.includes("openrouteservice")).length <= 22,
    );
    const simulated = await request(
      "/simulate",
      "POST",
      { input: tripInput, failed_station_id: costStation(1).id },
      env,
    );
    assert.equal(simulated.status, 200);
    const recovery = (await simulated.json()).data.routes[0];
    assert.equal(recovery.stops[0].station_id, costStation(2).id);
    assert.equal(recovery.stops[0].arrival_pct, 11);
  }));
test("SafeRoute never recommends incompatible chargers or turns unknown tariffs into free charging", async () => {
  await mocked(
    async ({ env }) => {
      const r = await request("/plan", "POST", tripInput, env);
      assert.equal(r.status, 200);
      const route = (await r.json()).data.routes[0];
      assert.equal(route.battery_feasible, false);
      assert.equal(route.stops.length, 0);
    },
    { incompatible: true },
  );
  await mocked(
    async ({ env }) => {
      const r = await request("/plan", "POST", tripInput, env);
      assert.equal(r.status, 200);
      const route = (await r.json()).data.routes[0];
      assert.equal(route.battery_feasible, true);
      assert.equal(route.charging_cost_complete, false);
      assert.equal(route.stops[0].cost.total, null);
    },
    { missingTariffs: true },
  );
});
test("SafeRoute rejects client-supplied road results, foreign EVs, invalid IDs, constraints and failure sites", async () =>
  mocked(async ({ env }) => {
    assert.equal(
      (await request("/plan", "POST", { ...tripInput, legs: [] }, env)).status,
      400,
    );
    assert.equal(
      (
        await request(
          "/plan",
          "POST",
          { ...tripInput, vehicle_id: "99999999-9999-4999-8999-999999999999" },
          env,
        )
      ).status,
      404,
    );
    assert.equal(
      (await request("/journeys/not-a-uuid", "GET", undefined, env)).status,
      400,
    );
    assert.equal(
      (
        await request(
          "/simulate",
          "POST",
          { input: tripInput, failed_station_id: savedId },
          env,
        )
      ).status,
      400,
    );
  }));
test("SafeRoute commercial routing requires real dimensions and operating loads", async () =>
  mocked(
    async ({ env }) => {
      const r = await request("/plan", "POST", tripInput, env);
      assert.equal(r.status, 400);
      assert.equal((await r.json()).error.code, "HEAVY_RESTRICTIONS_REQUIRED");
    },
    { category: "truck" },
  ));
test("SafeRoute private journey lifecycle recomputes results and owner-filters every query", async () =>
  mocked(async ({ env, stored, calls }) => {
    assert.equal(
      (
        await request(
          "/journeys",
          "POST",
          { name: "TEST ONLY", input: tripInput },
          env,
        )
      ).status,
      201,
    );
    assert.equal(stored.get(savedId).user_id, costUser);
    assert.equal(stored.get(savedId).snapshot.engine_version, "saferoute-1");
    assert.equal(
      (await request("/journeys/" + savedId, "GET", undefined, env)).status,
      200,
    );
    assert.equal(
      (
        await request(
          "/journeys/" + savedId,
          "PATCH",
          { name: "EDITED", input: { ...tripInput, current_pct: 100 } },
          env,
        )
      ).status,
      200,
    );
    assert.equal(stored.get(savedId).snapshot.routes[0].stops.length, 0);
    assert.equal(
      (
        await request(
          "/journeys/" + savedId + "/recalculate",
          "POST",
          undefined,
          env,
        )
      ).status,
      200,
    );
    assert.equal(
      (await request("/journeys/" + savedId, "DELETE", undefined, env)).status,
      200,
    );
    assert.equal(stored.size, 0);
    assert.ok(
      calls
        .filter((c) => c.url.includes("/journey_plans") && c.method !== "POST")
        .every((c) => c.url.includes("user_id=eq." + costUser)),
    );
  }));
test("SafeRoute cannot read, edit, recalculate or delete another user journey", async () =>
  mocked(
    async ({ env, calls }) => {
      for (const [method, suffix] of [
        ["GET", ""],
        ["PATCH", ""],
        ["POST", "/recalculate"],
        ["DELETE", ""],
      ])
        assert.equal(
          (
            await request(
              "/journeys/" + savedId + suffix,
              method,
              method === "GET"
                ? undefined
                : { name: "FORGED", input: tripInput },
              env,
            )
          ).status,
          404,
        );
      assert.ok(
        !calls.some((c) => c.method === "PATCH" || c.method === "DELETE"),
      );
    },
    { foreignSaved: true },
  ));
