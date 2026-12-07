import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import {
  googleSignInOptions,
  readGoogleCallback,
  googleSignInError,
  googleProviderStatus,
} from "../src/auth/google";

test("Google sign-in uses the app callback and preserves a permitted workspace destination", () => {
  const options = googleSignInOptions(
    "http://127.0.0.1:5173",
    "/app/garage/new",
  );
  assert.equal(options.provider, "google");
  assert.deepEqual(options.options.queryParams, { prompt: "select_account" });
  const url = new URL(options.options.redirectTo);
  assert.equal(url.origin, "http://127.0.0.1:5173");
  assert.equal(url.pathname, "/auth/callback");
  assert.equal(url.searchParams.get("flow"), "google");
  assert.equal(url.searchParams.get("next"), "/app/garage/new");
});
test("Google OAuth cannot turn return destinations into an external redirect or credential carrier", () => {
  for (const target of [
    "https://evil.example",
    "//evil.example",
    "/app/../evil",
    "/app?access_token=private",
    "/app\\evil",
    null,
    42,
  ]) {
    const options = googleSignInOptions("https://ayan.example", target);
    assert.equal(
      new URL(options.options.redirectTo).searchParams.get("next"),
      "/app",
    );
  }
  assert.throws(() => googleSignInOptions("javascript:alert(1)", "/app"));
  assert.throws(() => googleSignInOptions("http://insecure.example", "/app"));
});
test("Google callback preserves safe destinations and rejects untrusted targets", () => {
  assert.deepEqual(
    readGoogleCallback("?flow=google&next=%2Fapp%2Fjourneyproof"),
    { isGoogle: true, next: "/app/journeyproof", error: null },
  );
  assert.equal(
    readGoogleCallback("?flow=google&next=https%3A%2F%2Fevil.example").next,
    "/app",
  );
  assert.equal(readGoogleCallback("?code=fixture").isGoogle, false);
});
test("Google cancellation and errors are human-readable and never reflect provider details", () => {
  const cancelled = readGoogleCallback(
    "?flow=google&error=access_denied&error_description=PRIVATE_PROVIDER_DETAIL",
  );
  assert.match(cancelled.error!, /cancelled/);
  assert.ok(!JSON.stringify(cancelled).includes("PRIVATE_PROVIDER_DETAIL"));
  assert.match(
    readGoogleCallback(
      "?flow=google",
      "#error=provider_disabled&error_description=PRIVATE",
    ).error!,
    /not enabled/,
  );
  assert.ok(!googleSignInError("PRIVATE_ERROR").includes("PRIVATE_ERROR"));
});

test("Google public settings distinguish disabled, enabled and unknown without account data", async () => {
  for (const [value, expected] of [
    [true, "enabled"],
    [false, "disabled"],
    ["true", "unknown"],
  ] as const) {
    const result = await googleProviderStatus(
      "https://fixture.supabase.co",
      "sb_publishable_fixture",
      async (input, init) => {
        assert.equal(
          String(input),
          "https://fixture.supabase.co/auth/v1/settings",
        );
        assert.equal(
          new Headers(init?.headers).get("apikey"),
          "sb_publishable_fixture",
        );
        assert.equal(new Headers(init?.headers).get("Authorization"), null);
        assert.equal(init?.redirect, "error");
        return Response.json({ external: { google: value } });
      },
    );
    assert.equal(result, expected);
  }
});
test("Google settings outages or malformed responses never falsely disable sign-in", async () => {
  for (const response of [
    Response.json({}, { status: 503 }),
    Response.json({}),
    new Response("invalid json"),
  ])
    assert.equal(
      await googleProviderStatus(
        "https://fixture.supabase.co",
        "fixture",
        async () => response,
      ),
      "unknown",
    );
  assert.equal(
    await googleProviderStatus(
      "https://fixture.supabase.co",
      "fixture",
      async () => {
        throw new Error("TEST offline");
      },
    ),
    "unknown",
  );
});
test("Google settings preflight rejects unsafe targets without making a request", async () => {
  let calls = 0;
  for (const url of [
    "javascript:alert(1)",
    "http://untrusted.example",
    "https://user:pass@fixture.supabase.co",
    "https://fixture.supabase.co?key=secret",
  ])
    assert.equal(
      await googleProviderStatus(url, "fixture", async () => {
        calls++;
        return Response.json({});
      }),
      "unknown",
    );
  assert.equal(calls, 0);
});
test("the installed Supabase SDK creates a PKCE Google authorization URL without a network request", async () => {
  const values = new Map<string, string>();
  let requests = 0;
  const client = createClient(
    "https://google-auth-fixture.supabase.co",
    "sb_publishable_test_fixture_only",
    {
      auth: {
        flowType: "pkce",
        persistSession: true,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storageKey: "ayan-google-auth-test",
        storage: {
          getItem: (key: string) => values.get(key) ?? null,
          setItem: (key: string, value: string) => {
            values.set(key, value);
          },
          removeItem: (key: string) => {
            values.delete(key);
          },
        },
      },
      global: {
        fetch: async () => {
          requests++;
          throw Error("Unexpected network access in offline OAuth test");
        },
      },
    },
  );
  const result = await client.auth.signInWithOAuth(
    googleSignInOptions("https://ayan.example", "/app/compare"),
  );
  assert.equal(result.error, null);
  const url = new URL(result.data.url!);
  assert.equal(url.origin, "https://google-auth-fixture.supabase.co");
  assert.equal(url.pathname, "/auth/v1/authorize");
  assert.equal(url.searchParams.get("provider"), "google");
  assert.match(url.searchParams.get("code_challenge_method")!, /^s256$/i);
  assert.ok(url.searchParams.get("code_challenge"));
  assert.equal(
    new URL(url.searchParams.get("redirect_to")!).searchParams.get("next"),
    "/app/compare",
  );
  assert.ok(values.size > 0, "PKCE state must be retained for the callback");
  assert.equal(requests, 0);
});
