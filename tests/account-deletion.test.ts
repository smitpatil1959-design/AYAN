import { test } from "node:test";
import assert from "node:assert/strict";
import { recentlyAuthenticated } from "../worker/account-deletion";
import { app } from "../worker/index";
import { databaseTransport } from "./fixtures/postgrest-db";
import { wired } from "./fixtures/ev";
const owner = "11111111-1111-4111-8111-111111111111",
  other = "22222222-2222-4222-8222-222222222222";
const now = Date.now();
const claims = (patch: Record<string, unknown> = {}) => ({
  sub: owner,
  session_id: other,
  amr: [{ method: "password", timestamp: Math.floor(now / 1000) }],
  ...patch,
});
const token = (value = claims()) =>
  `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify(value)).toString("base64url")}.SYNTHETIC_FIXTURE_ONLY`;
const env = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "fixture-public",
  SUPABASE_SERVICE_ROLE_KEY: "fixture-server",
  ALLOWED_ORIGINS: "http://127.0.0.1:5173",
  API_RATE_LIMITER: { limit: async () => ({ success: true }) },
};
test("freshness uses the verified token's authentication time, not a new refresh-token issue time", () => {
  assert.equal(recentlyAuthenticated(token(), owner, now), true);
  assert.equal(
    recentlyAuthenticated(token(claims({ sub: other })), owner, now),
    false,
  );
  for (const amr of [
    [],
    [{ method: "anonymous", timestamp: now / 1000 }],
    [{ method: "token_refresh", timestamp: now / 1000 }],
    [{ method: "password", timestamp: (now - 301000) / 1000 }],
    [{ method: "password", timestamp: (now + 60000) / 1000 }],
    [{ method: "password", timestamp: "recent" }],
  ])
    assert.equal(
      recentlyAuthenticated(
        token(claims({ amr, iat: now / 1000 })),
        owner,
        now,
      ),
      false,
    );
  assert.equal(
    recentlyAuthenticated(token(claims({ is_anonymous: true })), owner, now),
    false,
  );
  assert.equal(recentlyAuthenticated("invalid-token", owner, now), false);
});
type Options = {
  role?: string;
  signoutFailure?: boolean;
  deleteFailure?: boolean;
  missingSecret?: boolean;
};
async function run(
  body: unknown = { confirmation: "DELETE MY ACCOUNT" },
  jwt = token(),
  options: Options = {},
) {
  const previous = globalThis.fetch,
    calls: { path: string; method: string; auth: string | null }[] = [];
  globalThis.fetch = async (input, init) => {
    const url = new URL(
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url,
      ),
      method =
        init?.method ?? (input instanceof Request ? input.method : "GET"),
      auth = new Headers(
        init?.headers ?? (input instanceof Request ? input.headers : undefined),
      ).get("Authorization");
    calls.push({ path: url.pathname + url.search, method, auth });
    if (url.pathname === "/auth/v1/user")
      return Response.json({
        id: owner,
        aud: "authenticated",
        role: "authenticated",
        is_anonymous: false,
        app_metadata: {},
        user_metadata: {},
      });
    if (url.pathname.endsWith("account_roles"))
      return Response.json([{ role: options.role ?? "driver" }]);
    if (url.pathname.endsWith("/logout"))
      return options.signoutFailure
        ? Response.json({ message: "PRIVATE AUTH DETAIL" }, { status: 503 })
        : new Response(null, { status: 204 });
    if (url.pathname === `/auth/v1/admin/users/${owner}`)
      return options.deleteFailure && method === "DELETE"
        ? Response.json({ message: "PRIVATE DELETE DETAIL" }, { status: 500 })
        : Response.json({ id: owner });
    return Response.json(
      { message: "unexpected fixture request" },
      { status: 404 },
    );
  };
  try {
    const response = await app.request(
      "/api/account",
      {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${jwt}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      },
      {
        ...env,
        ...(options.missingSecret
          ? { SUPABASE_SERVICE_ROLE_KEY: undefined }
          : {}),
      },
    );
    return { response, calls };
  } finally {
    globalThis.fetch = previous;
  }
}
test("deletion requires authentication and exact typed confirmation with no alternate identity fields", async () => {
  assert.equal(
    (await app.request("/api/account", { method: "DELETE" }, env)).status,
    401,
  );
  for (const body of [
    { confirmation: "DELETE" },
    { confirmation: "DELETE MY ACCOUNT", user_id: other },
    {},
  ]) {
    const { response, calls } = await run(body);
    assert.equal(response.status, 400);
    assert.ok(!calls.some((c) => c.path.includes("admin/users")));
  }
});
test("old sessions, missing server configuration and administrator accounts cannot delete", async () => {
  for (const [jwt, options, status] of [
    [
      token(
        claims({
          amr: [{ method: "password", timestamp: (now - 600000) / 1000 }],
        }),
      ),
      {},
      403,
    ],
    [token(), { missingSecret: true }, 503],
    [token(), { role: "platform_administrator" }, 409],
  ] as const) {
    const { response, calls } = await run(undefined, jwt, options);
    assert.equal(response.status, status);
    assert.ok(
      !calls.some((c) => c.method === "DELETE" || c.path.includes("/logout")),
    );
  }
});
test("owner-only deletion revokes sessions first, then uses the server credential only for the verified owner", async () => {
  const jwt = token(),
    { response, calls } = await run(undefined, jwt);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).data.deleted, true);
  const logout = calls.findIndex(
      (c) => c.path === "/auth/v1/logout?scope=global",
    ),
    deletion = calls.findIndex(
      (c) =>
        c.path === `/auth/v1/admin/users/${owner}` && c.method === "DELETE",
    );
  assert.ok(logout > 0 && deletion > logout);
  assert.equal(calls[logout].auth, `Bearer ${jwt}`);
  assert.equal(calls[deletion].method, "DELETE");
  assert.equal(calls[deletion].auth, "Bearer fixture-server");
  assert.ok(!calls.some((c) => c.path.endsWith(other)));
});
test("session-revocation failure blocks deletion, and deletion failure is never reported as success", async () => {
  const failedSignout = await run(undefined, undefined, {
    signoutFailure: true,
  });
  assert.equal(failedSignout.response.status, 503);
  assert.ok(!failedSignout.calls.some((c) => c.method === "DELETE"));
  const failedDelete = await run(undefined, undefined, { deleteFailure: true });
  assert.equal(failedDelete.response.status, 503);
  assert.ok(!(await failedDelete.response.text()).includes("PRIVATE"));
});

test("actual migrated database cascades a deleted driver's private records and both share directions without deleting another driver or public stations", async () => {
  const fixture = await databaseTransport({ owner, other }, async () => {
    throw new Error("No external requests are permitted in this SQL test");
  });
  const { db } = fixture;
  try {
    const station = crypto.randomUUID();
    await db.query(
      "insert into public.charging_stations(id,name,latitude,longitude,source_url,attribution) values($1,'SYNTHETIC TEST ONLY',22,73,'https://example.invalid','TEST ONLY')",
      [station],
    );
    const proofIds: string[] = [];
    for (const uid of [owner, other]) {
      const vehicle = crypto.randomUUID(),
        journey = crypto.randomUUID(),
        proof = crypto.randomUUID();
      proofIds.push(proof);
      await db.query(
        "insert into public.user_vehicles(id,user_id,category_id,manufacturer,model) values($1,$2,'suv','TEST ONLY','TEST ONLY')",
        [vehicle, uid],
      );
      await db.query(
        "insert into public.user_custom_charging_capabilities(user_vehicle_id,capability) values($1,$2)",
        [vehicle, JSON.stringify(wired({ provenance: "user_supplied" }))],
      );
      await db.query(
        "insert into public.ev_garage_settings(user_id,active_vehicle_id,default_vehicle_id) values($2,$1,$1) on conflict(user_id) do update set active_vehicle_id=excluded.active_vehicle_id,default_vehicle_id=excluded.default_vehicle_id",
        [vehicle, uid],
      );
      await db.query(
        "insert into public.user_favorite_stations(user_id,station_id) values($1,$2)",
        [uid, station],
      );
      const input = JSON.stringify({ vehicle_id: vehicle });
      await db.query(
        "insert into public.charging_comparisons(user_id,name,input,snapshot,calculation_verified_at) values($1,'TEST ONLY',$2,'{}',now())",
        [uid, input],
      );
      await db.query(
        "insert into public.journey_plans(id,user_id,name,input,snapshot,calculation_verified_at) values($1,$2,'TEST ONLY',$3,'{}',now())",
        [journey, uid, input],
      );
      await db.query(
        "insert into public.journeyproof_summaries(id,user_id,journey_id,name,summary,calculation_verified_at) values($1,$2,$3,'TEST ONLY',$4,now())",
        [proof, uid, journey, JSON.stringify({ version: "journeyproof-1" })],
      );
    }
    for (const [proof, from, to] of [
      [proofIds[0], owner, other],
      [proofIds[1], other, owner],
    ])
      await db.query(
        "insert into public.journeyproof_shares(proof_id,owner_id,recipient_id,expires_at) values($1,$2,$3,now()+interval '1 day')",
        [proof, from, to],
      );

    // Models the Auth hard-delete FK effect, entirely inside this disposable DB.
    await db.query("delete from auth.users where id=$1", [owner]);
    for (const [table, key] of [
      ["profiles", "id"],
      ["user_preferences", "user_id"],
      ["account_roles", "user_id"],
      ["user_vehicles", "user_id"],
      ["ev_garage_settings", "user_id"],
      ["user_favorite_stations", "user_id"],
      ["charging_comparisons", "user_id"],
      ["journey_plans", "user_id"],
      ["journeyproof_summaries", "user_id"],
    ]) {
      const rows = (
        await db.query<{ owner_id: string }>(
          `select ${key} as owner_id from public.${table}`,
        )
      ).rows;
      assert.deepEqual(
        rows.map((row) => row.owner_id),
        [other],
        table,
      );
    }
    assert.equal(
      (
        await db.query(
          "select id from public.user_custom_charging_capabilities",
        )
      ).rows.length,
      1,
    );
    assert.equal(
      (await db.query("select id from public.journeyproof_shares")).rows.length,
      0,
    );
    assert.equal(
      (await db.query("select id from public.charging_stations")).rows.length,
      1,
    );
    assert.deepEqual((await db.query("select id from auth.users")).rows, [
      { id: other },
    ]);
  } finally {
    await db.close();
  }
});
