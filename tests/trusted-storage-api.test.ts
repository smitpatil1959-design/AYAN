import { test } from "node:test";
import assert from "node:assert/strict";
import { app } from "../worker/index";
import { costUser, costInput } from "./fixtures/truecost";
import { tripInput } from "./fixtures/saferoute";
const env = {
  SUPABASE_URL: "https://fixture.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "fixture",
  ALLOWED_ORIGINS: "https://ayan.example",
  API_RATE_LIMITER: { limit: async () => ({ success: true }) },
};
const id = "77777777-7777-4777-8777-777777777777";
const headers = {
  Authorization: "Bearer synthetic-session",
  "Content-Type": "application/json",
};

test("Readiness diagnostics require an authenticated administrator", async () => {
  assert.equal((await app.request("/api/admin/readiness",{},env)).status,401);
  const original=globalThis.fetch;
  globalThis.fetch=async input=>String(input).includes('/auth/v1/user')
    ? Response.json({id:costUser,aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{}})
    : Response.json([{role:'driver'}]);
  try { assert.equal((await app.request("/api/admin/readiness",{headers},env)).status,403); }
  finally {globalThis.fetch=original;}
});

test("Secure save fails closed before calculating when its server credential is absent", async () => {
  const original = globalThis.fetch,
    calls: string[] = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    calls.push(url);
    assert.ok(url.endsWith("/auth/v1/user"));
    return Response.json({
      id: costUser,
      aud: "authenticated",
      role: "authenticated",
      app_metadata: {},
      user_metadata: {},
    });
  };
  try {
    for (const [path, body] of [
      ["/truecost/comparisons", { name: "TEST", input: costInput }],
      ["/saferoute/journeys", { name: "TEST", input: tripInput }],
      ["/journeyproof/proofs", { name: "TEST", journey_id: id, route: "time" }],
    ] as const) {
      const response = await app.request(
        "/api" + path,
        { method: "POST", headers, body: JSON.stringify(body) },
        env,
      );
      assert.equal(response.status, 503);
      assert.equal(
        (await response.json()).error.code,
        "TRUSTED_STORAGE_NOT_CONFIGURED",
      );
    }
    assert.equal(calls.length, 3);
  } finally {
    globalThis.fetch = original;
  }
});

test("Historical unverified results cannot be read, exported or newly shared; owners can still delete them", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    if (String(input).includes("/auth/v1/user"))
      return Response.json({
        id: costUser,
        aud: "authenticated",
        role: "authenticated",
        app_metadata: {},
        user_metadata: {},
      });
    if (init?.method === "DELETE") return Response.json([]);
    // Deliberately valid-looking but historically untrusted computed content.
    return Response.json([
      {
        id,
        user_id: costUser,
        calculation_verified_at: null,
        summary: { version: "journeyproof-1", status: "MODEL_FEASIBLE" },
      },
    ]);
  };
  try {
    for (const [path, method, body] of [
      [`/truecost/comparisons/${id}`, "GET", undefined],
      [`/saferoute/journeys/${id}`, "GET", undefined],
      [`/journeyproof/proofs/${id}`, "GET", undefined],
      [`/journeyproof/proofs/${id}/export`, "GET", undefined],
      [
        `/journeyproof/proofs/${id}/shares`,
        "POST",
        { recipient_id: "66666666-6666-4666-8666-666666666666", days: 1 },
      ],
    ] as const) {
      const response = await app.request(
        "/api" + path,
        { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) },
        env,
      );
      assert.equal(response.status, 409, path);
      assert.equal(
        (await response.json()).error.code,
        "RECALCULATION_REQUIRED",
      );
    }
    assert.equal(
      (
        await app.request(
          `/api/journeyproof/proofs/${id}`,
          { method: "DELETE", headers },
          env,
        )
      ).status,
      200,
    );
  } finally {
    globalThis.fetch = original;
  }
});
