import { test } from "node:test";
import assert from "node:assert/strict";
import { productionIssues } from "../worker/configuration";
import { app } from "../worker/index";
const valid = {
  APP_ENV: "production",
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_examplevalue",
  ALLOWED_ORIGINS: "https://ayan.example",
  API_RATE_LIMITER: { limit: async () => ({ success: true }) },
  JOURNEY_RATE_LIMITER: { limit: async () => ({ success: true }) },
};
test("Production configuration fails closed on unsafe CORS, absent rate limits and privileged keys", async () => {
  assert.deepEqual(productionIssues(valid), []);
  for (const origin of [
    "",
    "*",
    "http://localhost:5173",
    "https://ayan.example/",
    "https://ayan.example/path",
    "https://ayan.example,https://user:pass@evil.example",
  ])
    assert.ok(
      productionIssues({ ...valid, ALLOWED_ORIGINS: origin }).includes(
        "ALLOWED_ORIGINS",
      ),
    );
  assert.ok(
    productionIssues({
      ...valid,
      SUPABASE_PUBLISHABLE_KEY: "sb_secret_secretvalue",
    }).includes("PRIVILEGED_API_KEY"),
  );
  assert.ok(
    productionIssues({ ...valid, JOURNEY_RATE_LIMITER: undefined }).includes(
      "JOURNEY_RATE_LIMITER",
    ),
  );
  assert.equal(
    (await app.request("/api/health", {}, { ...valid, ALLOWED_ORIGINS: "" }))
      .status,
    503,
  );
  const response = await app.request(
    "/api/health",
    { headers: { Origin: "https://evil.example" } },
    valid,
  );
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), null);
});
test("Expensive calculation quota is applied after authentication and does not return fake results", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () =>
    Response.json({
      id: "11111111-1111-4111-8111-111111111111",
      aud: "authenticated",
      role: "authenticated",
      app_metadata: {},
      user_metadata: {},
    });
  try {
    for (const [method, path] of [
      ["POST", "/api/saferoute/plan"],
      ["POST", "/api/saferoute/simulate"],
      ["POST", "/api/saferoute/journeys"],
      ["POST", "/api/journeyproof/proofs"],
      ["PATCH", "/api/saferoute/journeys/77777777-7777-4777-8777-777777777777"],
      [
        "POST",
        "/api/saferoute/journeys/77777777-7777-4777-8777-777777777777/recalculate",
      ],
    ]) {
      const response = await app.request(
        path,
        {
          method,
          headers: {
            Authorization: "Bearer test",
            "Content-Type": "application/json",
          },
          body: "{}",
        },
        {
          ...valid,
          JOURNEY_RATE_LIMITER: { limit: async () => ({ success: false }) },
        },
      );
      assert.equal(response.status, 429);
      assert.equal(response.headers.get("Retry-After"), "60");
      assert.equal((await response.json()).error.code, "JOURNEY_RATE_LIMITED");
    }
  } finally {
    globalThis.fetch = original;
  }
});
