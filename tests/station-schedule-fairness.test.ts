import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import { runStationSchedule } from "../worker/station-schedule";
import { cachedOCM } from "../worker/providers/sync";
const env = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "fixture",
  SUPABASE_SERVICE_ROLE_KEY: "fixture-server-only",
  OCM_API_KEY: "fixture-provider",
  ALLOWED_ORIGINS: "http://127.0.0.1:5173",
  STATION_SYNC_ENABLED: "true",
  API_RATE_LIMITER: { limit: async () => ({ success: true }) },
};
test("scheduled sync stays disabled unless explicitly configured", async () => {
  const previous = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    throw new Error("unexpected fetch");
  };
  try {
    assert.equal(
      (await runStationSchedule({ ...env, STATION_SYNC_ENABLED: "false" }))
        .skipped,
      true,
    );
    assert.equal(called, false);
  } finally {
    globalThis.fetch = previous;
  }
});
test("scheduler uses due-region selection and keeps processing remaining regions after a failure", async () => {
  const previous = globalThis.fetch,
    calls: string[] = [];
  let selections = 0;
  globalThis.fetch = async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push(url);
    let data: unknown = null;
    if (url.includes("due_charging_sync_regions")) {
      selections++;
      data = [
        { id: "a", latitude: 22, longitude: 73, radius_km: 25 },
        { id: "b", latitude: 23, longitude: 74, radius_km: 25 },
      ];
    } else if (url.includes("data_providers")) data = { retry_after_at: null };
    else if (url.includes("claim_charging_sync")) data = false;
    return Response.json(data);
  };
  try {
    const result = await runStationSchedule(env);
    assert.equal(selections, 1);
    assert.equal(result.refreshed, 0);
    assert.equal(result.failed, 2);
    assert.equal(
      calls.filter((url) => url.includes("claim_charging_sync")).length,
      2,
    );
    assert.ok(!calls.some((url) => url.includes("api.openchargemap.io")));
  } finally {
    globalThis.fetch = previous;
  }
});
test("a cancelled refresh cannot start another provider request", async () => {
  const abort = new AbortController();
  abort.abort();
  let loaded = false;
  await assert.rejects(
    cachedOCM(
      "fixture",
      { id: "r", latitude: 22, longitude: 73, radius_km: 25 },
      undefined,
      async () => {
        loaded = true;
        return [];
      },
      abort.signal,
    ),
  );
  assert.equal(loaded, false);
});
test("actual due-region SQL prevents fresh rows starving overdue ones, respects cooldown, bounds slots and rejects browser roles", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;",
    );
    for (const name of (
      await readdir(new URL("../supabase/migrations/", import.meta.url))
    )
      .filter((name) => name.endsWith(".sql"))
      .sort())
      await db.exec(
        await readFile(
          new URL("../supabase/migrations/" + name, import.meta.url),
          "utf8",
        ),
      );
    for (let i = 0; i < 4; i++)
      await db.query(
        "insert into public.charging_sync_regions(name,latitude,longitude,radius_km,enabled,refresh_seconds,last_success_at,last_attempt_at) values($1,22,73,25,true,604800,now()-interval '1 hour',now()-interval '1 hour')",
        ["Fresh slow interval " + i],
      );
    await db.query(
      "insert into public.charging_sync_regions(name,latitude,longitude,radius_km,enabled,refresh_seconds,last_success_at,last_attempt_at) values('Overdue after fresh rows',22,73,25,true,3600,now()-interval '2 hours',now()-interval '30 minutes'),('Cooldown',22,73,25,true,3600,now()-interval '2 hours',now()-interval '1 minute'),('Disabled',22,73,25,false,3600,null,null)",
    );
    await db.exec("set role service_role;");
    let due = (
      await db.query<{ name: string }>(
        "select * from public.due_charging_sync_regions(4)",
      )
    ).rows;
    assert.deepEqual(
      due.map((row) => row.name),
      ["Overdue after fresh rows"],
    );
    await db.exec("reset role;");
    for (let i = 0; i < 8; i++)
      await db.query(
        "insert into public.charging_sync_regions(name,latitude,longitude,radius_km,enabled,refresh_seconds) values($1,22,73,25,true,3600)",
        ["Unattempted " + i],
      );
    await db.exec("set role service_role;");
    for (const limit of [100000, null, -1]) {
      due = (
        await db.query<{ name: string }>(
          "select * from public.due_charging_sync_regions($1)",
          [limit],
        )
      ).rows;
      assert.ok(due.length > 0 && due.length <= 4);
    }
    await db.exec("reset role;set role anon;");
    await assert.rejects(
      db.query("select * from public.due_charging_sync_regions(4)"),
    );
    await db.exec("reset role;set role authenticated;");
    await assert.rejects(
      db.query("select * from public.due_charging_sync_regions(4)"),
    );
  } finally {
    await db.close();
  }
});
