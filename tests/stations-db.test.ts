import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
test("Phase 03 migration and private favorite ownership", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;",
    );
    for (const name of [
      "20261118134353_phase01_accounts.sql",
      "20261118141556_phase02_universalfit.sql",
      "20261118150003_phase03_chargeready.sql",
    ])
      await db.exec(
        await readFile(
          new URL("../supabase/migrations/" + name, import.meta.url),
          "utf8",
        ),
      );
    const a = "11111111-1111-4111-8111-111111111111",
      b = "22222222-2222-4222-8222-222222222222";
    await db.query("insert into auth.users(id) values($1),($2)", [a, b]);
    const s = (
      await db.query<{ id: string }>(
        "insert into public.charging_stations(name,latitude,longitude,source_url,attribution) values('TEST FIXTURE',22,73,'https://example.invalid','TEST ONLY') returning id",
      )
    ).rows[0].id;
    await db.exec(
      `set role authenticated;select set_config('request.jwt.claim.sub','${a}',false);`,
    );
    await db.query(
      "insert into public.user_favorite_stations(user_id,station_id) values($1,$2)",
      [a, s],
    );
    await assert.rejects(
      db.query(
        "insert into public.user_favorite_stations(user_id,station_id) values($1,$2)",
        [a, s],
      ),
    );
    await db.exec(`select set_config('request.jwt.claim.sub','${b}',false);`);
    assert.equal(
      (await db.query("select * from public.user_favorite_stations")).rows
        .length,
      0,
    );
    assert.equal(
      (
        await db.query(
          "delete from public.user_favorite_stations returning station_id",
        )
      ).rows.length,
      0,
    );
    await assert.rejects(
      db.query(
        "insert into public.user_favorite_stations(user_id,station_id) values($1,$2)",
        [a, s],
      ),
    );
    assert.equal(
      (
        await db.query(
          "select * from public.search_charging_stations('TEST',22,73,25,0,25,null,null,null)",
        )
      ).rows.length,
      1,
    );
  } finally {
    await db.close();
  }
});
