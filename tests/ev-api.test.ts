import { test } from "node:test";
import assert from "node:assert/strict";
import { app } from "../worker/index";
import { wired } from "./fixtures/ev";
const env = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "test-key",
  ALLOWED_ORIGINS: "http://127.0.0.1:5173",
  API_RATE_LIMITER: { limit: async () => ({ success: true }) },
};
const userId = "11111111-1111-4111-8111-111111111111";
const headers = {
  Authorization: "Bearer fixture-token",
  "Content-Type": "application/json",
};
async function withAuth(
  run: (
    calls: { url: string; body: unknown; auth: string | null }[],
  ) => Promise<void>,
) {
  const original = globalThis.fetch;
  const calls: { url: string; body: unknown; auth: string | null }[] = [];
  globalThis.fetch = async (input, init) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const h = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined),
    );
    if (url.includes("/auth/v1/user"))
      return new Response(
        JSON.stringify({
          id: userId,
          email: "fixture@example.invalid",
          aud: "authenticated",
          role: "authenticated",
          app_metadata: {},
          user_metadata: {},
          created_at: new Date().toISOString(),
        }),
        { headers: { "Content-Type": "application/json" } },
      );
    calls.push({
      url,
      body: init?.body ? JSON.parse(String(init.body)) : null,
      auth: h.get("Authorization"),
    });
    let result: unknown = [];
    if (url.includes("/rpc/ev_create_vehicle"))
      result = "33333333-3333-4333-8333-333333333333";
    return new Response(JSON.stringify(result), {
      headers: { "Content-Type": "application/json" },
    });
  };
  try {
    await run(calls);
  } finally {
    globalThis.fetch = original;
  }
}
test("public recognition vocabulary works without a token", async () => {
  const r = await app.request("/api/ev/interfaces", {}, env);
  assert.equal(r.status, 200);
  assert.ok((await r.json()).data.some((i: { id: string }) => i.id === "ccs2"));
});
test("garage writes, reads and evaluations require authentication", async () => {
  for (const [method, path] of [
    ["GET", "/garage"],
    ["POST", "/garage"],
    ["PATCH", "/garage/33333333-3333-4333-8333-333333333333"],
    ["DELETE", "/garage/33333333-3333-4333-8333-333333333333"],
    ["POST", "/compatibility/evaluate"],
  ])
    assert.equal(
      (await app.request("/api/ev" + path, { method }, env)).status,
      401,
    );
});
test("CORS permits authenticated POST and DELETE preflights", async () => {
  for (const method of ["POST", "DELETE"]) {
    const r = await app.request(
      "/api/ev/garage",
      {
        method: "OPTIONS",
        headers: {
          Origin: "http://127.0.0.1:5173",
          "Access-Control-Request-Method": method,
        },
      },
      env,
    );
    assert.equal(r.status, 204);
    assert.ok(r.headers.get("Access-Control-Allow-Methods")?.includes(method));
  }
});
test("manual compatibility inputs cannot spoof verified provenance", async () =>
  withAuth(async () => {
    const r = await app.request(
      "/api/ev/compatibility/evaluate",
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          vehicle_capabilities: [wired()],
          equipment: wired(),
        }),
      },
      env,
    );
    assert.equal(r.status, 200);
    const data = (await r.json()).data;
    assert.equal(data.status, "INSUFFICIENT_INFORMATION");
    assert.ok(data.reason_codes.includes("UNVERIFIED_INPUT"));
    assert.ok(
      data.source_references.every(
        (s: { verified_at: null }) => s.verified_at === null,
      ),
    );
  }));
test("garage creation rejects forged owners and forces private capability provenance", async () =>
  withAuth(async (calls) => {
    const base = {
      category_id: "scooter",
      manufacturer: "SYNTHETIC FIXTURE",
      model: "Test scooter",
      capabilities: [wired()],
    };
    const bad = await app.request(
      "/api/ev/garage",
      {
        method: "POST",
        headers,
        body: JSON.stringify({ ...base, user_id: "forged" }),
      },
      env,
    );
    assert.equal(bad.status, 400);
    const good = await app.request(
      "/api/ev/garage",
      { method: "POST", headers, body: JSON.stringify(base) },
      env,
    );
    assert.equal(good.status, 201);
    const rpc = calls.find((c) => c.url.includes("ev_create_vehicle"));
    assert.ok(rpc);
    const body = rpc.body as {
      p_vehicle: Record<string, unknown>;
      p_capabilities: { provenance: string }[];
    };
    assert.ok(!("user_id" in body.p_vehicle));
    assert.equal(body.p_capabilities[0].provenance, "user_supplied");
    assert.equal(rpc.auth, "Bearer fixture-token");
  }));
test("garage queries are scoped to verified owner and missing records return 404", async () =>
  withAuth(async (calls) => {
    const r = await app.request(
      "/api/ev/garage?user_id=forged",
      { headers },
      env,
    );
    assert.equal(r.status, 200);
    assert.equal((await r.json()).data.vehicles.length, 0);
    assert.ok(
      calls
        .filter(
          (c) =>
            c.url.includes("/user_vehicles") ||
            c.url.includes("/ev_garage_settings"),
        )
        .every((c) => c.url.includes(`user_id=eq.${userId}`)),
    );
    const missing = await app.request(
      "/api/ev/garage/33333333-3333-4333-8333-333333333333",
      { headers },
      env,
    );
    assert.equal(missing.status, 404);
  }));
test("invalid pagination, record IDs, specifications and catalog publication are rejected", async () => {
  assert.equal(
    (await app.request("/api/ev/catalog/models?limit=999", {}, env)).status,
    400,
  );
  await withAuth(async () => {
    assert.equal(
      (await app.request("/api/ev/garage/not-a-uuid", { headers }, env)).status,
      400,
    );
    assert.equal(
      (
        await app.request(
          "/api/ev/garage",
          {
            method: "POST",
            headers,
            body: JSON.stringify({
              category_id: "car",
              manufacturer: "Fixture",
              model: "Fixture",
              specs: { battery_nominal_kwh: -1 },
            }),
          },
          env,
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await app.request(
          "/api/ev/admin/catalog",
          { method: "POST", headers, body: "{}" },
          env,
        )
      ).status,
      403,
    );
  });
});
