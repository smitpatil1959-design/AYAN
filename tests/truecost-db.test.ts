import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import {
  costTariff,
  costInput,
  costUser,
  costVehicle,
} from "./fixtures/truecost";
test("TrueCost migration enforces owner CRUD, foreign vehicle denial, tariff administrator access and anonymous isolation", async () => {
  const db = new PGlite(),
    other = "66666666-6666-4666-8666-666666666666";
  try {
    await db.exec(
      "create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon,service_role;",
    );
    const migrations = new URL("../supabase/migrations/", import.meta.url);
    for (const file of (await readdir(migrations))
      .filter((f) => f.endsWith(".sql"))
      .sort())
      await db.exec(await readFile(new URL(file, migrations), "utf8"));
    await db.query("insert into auth.users(id) values($1),($2)", [
      costUser,
      other,
    ]);
    await db.query(
      "insert into public.user_vehicles(id,user_id,category_id,manufacturer,model) values($1,$2,'scooter','TEST','ONLY')",
      [costVehicle.id, costUser],
    );
    await db.query(
      "insert into public.account_roles(user_id,role) values($1,'platform_administrator')",
      [costUser],
    );
    await db.exec(
      `insert into public.charging_stations(id,name,latitude,longitude,source_url,attribution) values('33333333-3333-4333-8333-000000000001','TEST ONLY',22,73,'https://example.invalid','TEST');insert into public.station_evses(id,station_id,provider_evse_id) values('77777777-7777-4777-8777-777777777777','33333333-3333-4333-8333-000000000001','TEST');insert into public.evse_connectors(id,evse_id,capability) values('44444444-4444-4444-8444-000000000001','77777777-7777-4777-8777-777777777777','{}');`,
    );
    const asUser = async (uid: string) =>
      db.exec(
        `reset role;set role authenticated;select set_config('request.jwt.claim.sub','${uid}',false);`,
      );
    await db.exec("set role service_role");
    const saved = await db.query<{ id: string }>(
      "insert into public.charging_comparisons(user_id,name,input,snapshot) values($1,'TEST ONLY',$2,'{}') returning id",
      [costUser, JSON.stringify(costInput)],
    );
    const sid = saved.rows[0].id;
    await asUser(costUser);
    await db.query(
      "insert into public.charging_tariffs(connector_id,terms,created_by) values($1,$2,$3)",
      [costTariff().connector_id, JSON.stringify(costTariff()), costUser],
    );
    await assert.rejects(
      db.query("update public.charging_tariffs set terms='{}'"),
    );
    await db.query(
      "update public.charging_tariffs set retired_at=now() where connector_id=$1",
      [costTariff().connector_id],
    );
    await asUser(other);
    assert.equal(
      (await db.query("select * from public.charging_comparisons")).rows.length,
      0,
    );
    assert.equal(
      (await db.query("select * from public.charging_tariffs")).rows.length,
      1,
    );
    assert.equal(
      (
        await db.query(
          "update public.charging_comparisons set name=$1 where id=$2 returning id",
          ["forged", sid],
        )
      ).rows.length,
      0,
    );
    assert.equal(
      (
        await db.query(
          "delete from public.charging_comparisons where id=$1 returning id",
          [sid],
        )
      ).rows.length,
      0,
    );
    await assert.rejects(
      db.query(
        "insert into public.charging_comparisons(user_id,name,input,snapshot) values($1,'forged',$2,'{}')",
        [other, JSON.stringify(costInput)],
      ),
    );
    await assert.rejects(
      db.query(
        "insert into public.charging_tariffs(connector_id,terms,created_by) values($1,$2,$3)",
        [costTariff().connector_id, JSON.stringify(costTariff()), other],
      ),
    );
    await asUser(costUser);
    await assert.rejects(
      db.query(
        "update public.charging_comparisons set user_id=$1 where id=$2",
        [other, sid],
      ),
    );
    await assert.rejects(
      db.query(
        "update public.charging_comparisons set snapshot='{}' where id=$1",
        [sid],
      ),
    );
    assert.equal(
      (
        await db.query(
          "update public.charging_comparisons set name='RENAMED',updated_at=now() where id=$1 returning id",
          [sid],
        )
      ).rows.length,
      1,
    );
    assert.equal(
      (
        await db.query(
          "delete from public.charging_comparisons where id=$1 returning id",
          [sid],
        )
      ).rows.length,
      1,
    );
    await db.exec("reset role;set role anon;");
    await assert.rejects(db.query("select * from public.charging_comparisons"));
    await assert.rejects(db.query("select * from public.charging_tariffs"));
  } finally {
    await db.close();
  }
});
