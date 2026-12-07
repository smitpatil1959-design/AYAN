import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { app } from "../worker/index";
import { accountExportResource } from "../shared/accountExport";

const owner = "11111111-1111-4111-8111-111111111111",
  other = "22222222-2222-4222-8222-222222222222";
const env = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "fixture-key",
  ALLOWED_ORIGINS: "http://127.0.0.1:5173",
  API_RATE_LIMITER: { limit: async () => ({ success: true }) },
};
const headers = {
  Authorization: "Bearer recovery-fixture",
  "Content-Type": "application/json",
};
async function transport(
  run: (
    calls: { url: URL; method: string; body: unknown; auth: string | null }[],
  ) => Promise<void>,
  options: { rows?: unknown[]; code?: string; queryError?: boolean } = {},
) {
  const original = globalThis.fetch;
  const calls: {
    url: URL;
    method: string;
    body: unknown;
    auth: string | null;
  }[] = [];
  globalThis.fetch = async (input, init) => {
    const url = new URL(
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url,
    );
    const method =
        init?.method ?? (input instanceof Request ? input.method : "GET"),
      auth = new Headers(
        init?.headers ?? (input instanceof Request ? input.headers : undefined),
      ).get("Authorization");
    if (url.pathname === "/auth/v1/user")
      return Response.json({
        id: owner,
        email: "fixture@example.invalid",
        aud: "authenticated",
        role: "authenticated",
        app_metadata: {},
        user_metadata: {},
      });
    calls.push({
      url,
      method,
      body: init?.body ? JSON.parse(String(init.body)) : null,
      auth,
    });
    if (options.queryError || options.code)
      return Response.json(
        { code: options.code ?? "57014", message: "PRIVATE UPSTREAM DETAIL" },
        { status: options.code === "PGRST202" ? 404 : 403 },
      );
    return Response.json(
      url.pathname.includes("/rpc/") ? null : (options.rows ?? []),
    );
  };
  try {
    await run(calls);
  } finally {
    globalThis.fetch = original;
  }
}
test("repair and application-data export require an authenticated user", async () => {
  for (const [path, method] of [
    ["/account/repair", "POST"],
    ["/account/export", "GET"],
  ])
    assert.equal(
      (await app.request(`/api${path}`, { method }, env)).status,
      401,
    );
});
test("repair uses the caller JWT, accepts no identity or role input, and does not use service-role credentials", async () =>
  transport(async (calls) => {
    const result = await app.request(
      "/api/account/repair",
      { method: "POST", headers, body: "{}" },
      env,
    );
    assert.equal(result.status, 200);
    const rpc = calls.find((call) =>
      call.url.pathname.endsWith("repair_own_account"),
    )!;
    assert.equal(rpc.auth, headers.Authorization);
    assert.deepEqual(rpc.body, {});
    for (const body of [
      { user_id: other },
      { role: "platform_administrator" },
      { full_name: "Injected" },
    ])
      assert.equal(
        (
          await app.request(
            "/api/account/repair",
            { method: "POST", headers, body: JSON.stringify(body) },
            env,
          )
        ).status,
        400,
      );
    assert.equal(calls.length, 1);
  }));
test("missing repair migration and database failures return safe actionable errors", async () => {
  for (const [code, status] of [
    ["PGRST202", 503],
    ["42501", 403],
    ["57014", 503],
  ] as const)
    await transport(
      async () => {
        const response = await app.request(
          "/api/account/repair",
          { method: "POST", headers, body: "{}" },
          env,
        );
        assert.equal(response.status, status);
        assert.ok(!(await response.text()).includes("PRIVATE UPSTREAM"));
      },
      { code },
    );
});
test("every exported resource carries an explicit owner filter and the caller JWT, including joined vehicle paths", async () =>
  transport(async (calls) => {
    for (const resource of accountExportResource.options) {
      const response = await app.request(
        `/api/account/export?resource=${resource}`,
        { headers },
        env,
      );
      assert.equal(response.status, 200, resource);
      const page = (await response.json()).data;
      assert.equal(page.account_id, owner);
      assert.equal(page.resource, resource);
      const call = calls.at(-1)!;
      assert.equal(call.auth, headers.Authorization);
      assert.equal(
        call.url.searchParams.get(
          resource === "profile"
            ? "id"
            : resource === "shares"
              ? "owner_id"
              : resource === "charging_paths"
                ? "user_vehicles.user_id"
                : "user_id",
        ),
        `eq.${owner}`,
      );
      assert.equal(call.url.searchParams.get("limit"), "26");
      assert.equal(call.method, "GET");
    }
  }));
test("exports are keyset paginated without truncation or leaking owner-join metadata", async () => {
  const rows = Array.from({ length: 26 }, (_, i) => ({
    id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
    user_vehicles: { user_id: owner },
    capability: { mode: "AC" },
  }));
  await transport(
    async (calls) => {
      const response = await app.request(
        "/api/account/export?resource=charging_paths",
        { headers },
        env,
      );
      const page = (await response.json()).data;
      assert.equal(page.records.length, 25);
      assert.equal(page.next.after, rows[24].id);
      assert.ok(!("user_vehicles" in page.records[0]));
      await app.request(
        `/api/account/export?resource=charging_paths&after=${page.next.after}`,
        { headers },
        env,
      );
      assert.equal(
        calls.at(-1)!.url.searchParams.get("id"),
        `gt.${rows[24].id}`,
      );
    },
    { rows },
  );
});
test("invalid export cursors, alternate owners and arbitrary table names are rejected before data access", async () =>
  transport(async (calls) => {
    for (const query of [
      "resource=auth.users",
      "resource=garage&user_id=" + other,
      "resource=garage&after=driver",
      "resource=roles&after=" + owner,
      "resource=garage&after=not-a-uuid",
    ])
      assert.equal(
        (await app.request("/api/account/export?" + query, { headers }, env))
          .status,
        400,
      );
    assert.equal(calls.length, 0);
  }));
test("an unreadable export resource fails explicitly and never claims complete data", async () =>
  transport(
    async () => {
      const response = await app.request(
        "/api/account/export?resource=proofs",
        { headers },
        env,
      );
      assert.equal(response.status, 503);
      const body = await response.text();
      assert.ok(!body.includes("PRIVATE UPSTREAM"));
      assert.ok(!body.includes('"records"'));
    },
    { queryError: true },
  ));

test("actual repair migration restores only missing owner rows, preserves edits and never trusts metadata roles", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;",
    );
    const migrations = await readdir(
      new URL("../supabase/migrations/", import.meta.url),
    );
    for (const migration of migrations
      .filter((name) => name.endsWith(".sql"))
      .sort())
      await db.exec(
        await readFile(
          new URL("../supabase/migrations/" + migration, import.meta.url),
          "utf8",
        ),
      );
    await db.query(
      "insert into auth.users(id,raw_user_meta_data) values($1,$3::jsonb),($2,'{}')",
      [
        owner,
        other,
        JSON.stringify({
          full_name: "Account owner",
          role: "platform_administrator",
        }),
      ],
    );
    await db.query("delete from public.profiles where id=$1", [owner]);
    await db.exec(
      `set role authenticated;select set_config('request.jwt.claim.sub','${owner}',false);`,
    );
    await db.query("select public.repair_own_account()");
    assert.deepEqual(
      (await db.query("select role from public.account_roles")).rows,
      [{ role: "driver" }],
    );
    assert.equal(
      (
        await db.query<{ full_name: string }>(
          "select full_name from public.profiles",
        )
      ).rows[0].full_name,
      "Account owner",
    );
    assert.equal(
      (await db.query("select * from public.ev_garage_settings")).rows.length,
      1,
    );
    await db.query(
      "update public.profiles set full_name='Personal edit' where id=$1",
      [owner],
    );
    await db.query(
      "update public.user_preferences set preferred_currency='USD' where user_id=$1",
      [owner],
    );
    await db.query("select public.repair_own_account()");
    assert.equal(
      (
        await db.query<{ full_name: string }>(
          "select full_name from public.profiles",
        )
      ).rows[0].full_name,
      "Personal edit",
    );
    assert.equal(
      (
        await db.query<{ preferred_currency: string }>(
          "select preferred_currency from public.user_preferences",
        )
      ).rows[0].preferred_currency,
      "USD",
    );
    await assert.rejects(
      db.query("select public.repair_own_account($1)", [other]),
    );
    await db.exec("reset role;");
    await db.query("delete from public.user_preferences where user_id=$1", [
      owner,
    ]);
    await db.exec(
      `set role authenticated;select set_config('request.jwt.claim.sub','${owner}',false);`,
    );
    await db.query("select public.repair_own_account()");
    assert.equal(
      (await db.query("select * from public.user_preferences")).rows.length,
      1,
    );
    await db.exec(`select set_config('request.jwt.claim.sub','',false);`);
    await assert.rejects(db.query("select public.repair_own_account()"));
    await db.exec(
      `select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);`,
    );
    await assert.rejects(db.query("select public.repair_own_account()"));
    await db.exec("reset role;set role anon;");
    await assert.rejects(db.query("select public.repair_own_account()"));
    await db.exec("reset role;");
    assert.equal(
      (await db.query("select * from public.profiles where id=$1", [other]))
        .rows.length,
      1,
    );
    const privileges = (
      await db.query<{ anon: boolean; authenticated: boolean }>(
        "select has_function_privilege('anon','public.repair_own_account()','execute') as anon,has_function_privilege('authenticated','public.repair_own_account()','execute') as authenticated",
      )
    ).rows[0];
    assert.equal(privileges.anon, false);
    assert.equal(privileges.authenticated, true);
  } finally {
    await db.close();
  }
});
