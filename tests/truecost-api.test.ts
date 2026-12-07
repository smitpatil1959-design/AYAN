import { test } from "node:test";
import assert from "node:assert/strict";
import { app } from "../worker/index";
import {
  costUser,
  costInput,
  costStation,
  currentCostTariff as costTariff,
  costVehicle,
} from "./fixtures/truecost";
const env = {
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
async function mocked(
  run: (calls: { url: string; body: any; method: string }[]) => Promise<void>,
  role = "driver",
) {
  const original = globalThis.fetch,
    calls: { url: string; body: any; method: string }[] = [];
  globalThis.fetch = async (input, init) => {
    const url = String(input),
      body = init?.body ? JSON.parse(String(init.body)) : null,
      method = init?.method ?? "GET";
    calls.push({ url, body, method });
    let data: unknown = [];
    if (url.includes("/auth/v1/user"))
      data = {
        id: costUser,
        aud: "authenticated",
        role: "authenticated",
        app_metadata: {},
        user_metadata: {},
        created_at: new Date().toISOString(),
      };
    else if (url.includes("/account_roles")) data = [{ role }];
    else if (url.includes("/user_vehicles"))
      data = url.includes("id=eq.99999999")
        ? []
        : [
            {
              id: costVehicle.id,
              user_id: costUser,
              category_id: "scooter",
              manufacturer: "TEST",
              model: "ONLY",
              catalog_variant_id: null,
              model_year: null,
              specs: { battery_usable_kwh: 50 },
              custom: [],
              created_at: new Date().toISOString(),
            },
          ];
    else if (url.includes("/ev_garage_settings"))
      data = {
        active_vehicle_id: costVehicle.id,
        default_vehicle_id: costVehicle.id,
      };
    else if (url.includes("/rpc/charging_station_by_id"))
      data = body.p_id === costStation(1).id ? costStation(1) : costStation(2);
    else if (url.includes("/charging_comparisons"))
      data =
        method === "POST"
          ? { id: "77777777-7777-4777-8777-777777777777" }
          : url.includes("id=eq.")
            ? null
            : [];
    else if (url.includes("/evse_connectors"))
      data = { id: costTariff().connector_id };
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
test("TrueCost endpoints require authentication and driver tariff publishing is forbidden", async () => {
  for (const path of [
    "/calculate",
    "/comparisons",
    "/tariffs/" + costTariff().connector_id,
  ])
    assert.equal(
      (await app.request("/api/truecost" + path, {}, env)).status,
      401,
    );
  await mocked(async () => {
    const { id: _, ...terms } = costTariff();
    assert.equal(
      (
        await app.request(
          "/api/truecost/tariffs",
          { method: "POST", headers, body: JSON.stringify(terms) },
          env,
        )
      ).status,
      403,
    );
  });
});
test("TrueCost resolves the active owned vehicle and does not invent missing tariffs", async () =>
  mocked(async (calls) => {
    const { vehicle_id: _, ...input } = costInput;
    const r = await app.request(
      "/api/truecost/calculate",
      { method: "POST", headers, body: JSON.stringify(input) },
      env,
    );
    assert.equal(r.status, 200);
    const result = (await r.json()).data;
    assert.equal(result.input.vehicle_id, costVehicle.id);
    assert.ok(result.rows.every((s: any) => s.total === null));
    assert.deepEqual(result.cheapest_station_ids, []);
    assert.ok(
      calls
        .filter((c) => c.url.includes("/user_vehicles"))
        .every((c) => c.url.includes("user_id=eq." + costUser)),
    );
  }));
test("TrueCost rejects forged result payloads, foreign EVs and equipment from another station", async () =>
  mocked(async () => {
    const request = (body: unknown) =>
      app.request(
        "/api/truecost/calculate",
        { method: "POST", headers, body: JSON.stringify(body) },
        env,
      );
    assert.equal((await request({ ...costInput, total: "0" })).status, 400);
    assert.equal(
      (
        await request({
          ...costInput,
          vehicle_id: "99999999-9999-4999-8999-999999999999",
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await request({
          ...costInput,
          stations: [
            {
              ...costInput.stations[0],
              connector_id: costInput.stations[1].connector_id,
            },
            costInput.stations[1],
          ],
        })
      ).status,
      400,
    );
  }));
test("TrueCost save recomputes on the server and saved reads, recalculation and deletion cannot access another owner", async () =>
  mocked(async (calls) => {
    const save = await app.request(
      "/api/truecost/comparisons",
      {
        method: "POST",
        headers,
        body: JSON.stringify({ name: "TEST ONLY", input: costInput }),
      },
      env,
    );
    assert.equal(save.status, 201);
    const write = calls.find(
      (c) => c.url.includes("/charging_comparisons") && c.method === "POST",
    )!;
    assert.equal(write.body.user_id, costUser);
    assert.equal(write.body.snapshot.engine_version, "truecost-1");
    assert.equal(write.body.input.vehicle_id, costVehicle.id);
    const id = "88888888-8888-4888-8888-888888888888";
    for (const [suffix, method] of [
      ["", "GET"],
      ["/recalculate", "POST"],
      ["", "DELETE"],
    ])
      assert.equal(
        (
          await app.request(
            "/api/truecost/comparisons/" + id + suffix,
            { headers, method },
            env,
          )
        ).status,
        404,
      );
    assert.ok(
      calls
        .filter(
          (c) => c.url.includes("/charging_comparisons") && c.method === "GET",
        )
        .every((c) => c.url.includes("user_id=eq." + costUser)),
    );
  }));
