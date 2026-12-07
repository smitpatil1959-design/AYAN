import { test } from "node:test";
import assert from "node:assert/strict";
import { boundedFetch } from "../worker/bounded-fetch";
import { app } from "../worker/index";
test("Database transport combines caller, existing request and deadline cancellation without dropping headers", async () => {
  const original = globalThis.fetch,
    controller = new AbortController();
  let seen: AbortSignal | undefined;
  globalThis.fetch = async (_input, init) => {
    seen = init?.signal ?? undefined;
    assert.equal(
      new Headers(init?.headers).get("Authorization"),
      "Bearer TEST ONLY",
    );
    return Response.json({});
  };
  try {
    await boundedFetch(controller.signal)("https://example.invalid", {
      headers: { Authorization: "Bearer TEST ONLY" },
    });
    assert.ok(seen);
    assert.equal(seen.aborted, false);
    controller.abort();
    assert.equal(seen.aborted, true);
    assert.throws(
      () => boundedFetch(controller.signal)("https://example.invalid"),
      { name: "AbortError" },
    );
  } finally {
    globalThis.fetch = original;
  }
});
test("Auth upstream outages return service errors instead of falsely rejecting a driver's session", async () => {
  const original = globalThis.fetch;
  try {
    for (const status of [429, 503]) {
      globalThis.fetch = async () =>
        Response.json({ message: "TEST upstream failure" }, { status });
      const response = await app.request(
        "/api/profile",
        { headers: { Authorization: "Bearer fixture-token" } },
        {
          SUPABASE_URL: "https://example.invalid",
          SUPABASE_PUBLISHABLE_KEY: "fixture",
          ALLOWED_ORIGINS: "",
          API_RATE_LIMITER: { limit: async () => ({ success: true }) },
        },
      );
      assert.equal(response.status, 503);
      assert.equal((await response.json()).error.code, "AUTH_UNAVAILABLE");
    }
  } finally {
    globalThis.fetch = original;
  }
});
