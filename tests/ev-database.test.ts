import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { wired, testSource } from "./fixtures/ev";
const a = "11111111-1111-4111-8111-111111111111",
  b = "22222222-2222-4222-8222-222222222222";
async function setup() {
  const db = new PGlite();
  try {
    await db.exec(
      `create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;`,
    );
    for (const name of [
      "20261118134353_phase01_accounts.sql",
      "20261118141556_phase02_universalfit.sql",
    ])
      await db.exec(
        await readFile(
          new URL("../supabase/migrations/" + name, import.meta.url),
          "utf8",
        ),
      );
    await db.query("insert into auth.users(id) values($1),($2)", [a, b]);
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}
const custom = {
  category_id: "scooter",
  manufacturer: "SYNTHETIC TEST FIXTURE",
  model: "Fixture scooter",
  variant: "",
  nickname: "Daily fixture",
  model_year: null,
  notes: "",
  specs: { battery_nominal_kwh: 2 },
};
test("UniversalFit migrations, garage CRUD, default/active selection, duplicates and private ownership", async () => {
  const db = await setup();
  try {
    await db.exec(
      `set role authenticated;select set_config('request.jwt.claim.sub','${a}',false);`,
    );
    assert.equal(
      (await db.query("select * from public.user_vehicles")).rows.length,
      0,
    );
    const created = await db.query<{ id: string }>(
      "select public.ev_create_vehicle($1::jsonb,$2::jsonb) as id",
      [JSON.stringify(custom), "[]"],
    );
    const id = created.rows[0].id;
    const duplicate = await db.query<{ id: string }>(
      "select public.ev_create_vehicle($1::jsonb,$2::jsonb) as id",
      [JSON.stringify(custom), "[]"],
    );
    const second = duplicate.rows[0].id;
    assert.notEqual(id, second);
    assert.equal(
      (await db.query("select * from public.user_vehicles")).rows.length,
      2,
    );
    await db.query("select public.ev_select_vehicle($1,$2)", [
      second,
      "default",
    ]);
    await db.query("select public.ev_select_vehicle($1,$2)", [id, "active"]);
    let settings = (
      await db.query<{ default_vehicle_id: string; active_vehicle_id: string }>(
        "select * from public.ev_garage_settings",
      )
    ).rows[0];
    assert.equal(settings.default_vehicle_id, second);
    assert.equal(settings.active_vehicle_id, id);
    await db.query("select public.ev_update_vehicle($1,$2::jsonb,$3::jsonb)", [
      id,
      JSON.stringify({ nickname: "Edited fixture" }),
      JSON.stringify([{ ...wired(), provenance: "user_supplied" }]),
    ]);
    assert.equal(
      (
        await db.query<{ nickname: string }>(
          "select nickname from public.user_vehicles where id=$1",
          [id],
        )
      ).rows[0].nickname,
      "Edited fixture",
    );
    await assert.rejects(
      db.query("select public.ev_update_vehicle($1,$2::jsonb,$3::jsonb)", [
        id,
        "{}",
        JSON.stringify([wired()]),
      ]),
    );
    await assert.rejects(
      db.query("select public.ev_create_vehicle($1::jsonb,$2::jsonb)", [
        JSON.stringify({ ...custom, specs: { battery_nominal_kwh: -1 } }),
        "[]",
      ]),
    );
    await db.exec(`select set_config('request.jwt.claim.sub','${b}',false);`);
    assert.equal(
      (await db.query("select * from public.user_vehicles")).rows.length,
      0,
    );
    assert.equal(
      (await db.query("select * from public.user_custom_charging_capabilities"))
        .rows.length,
      0,
    );
    assert.equal(
      (
        await db.query(
          "update public.user_vehicles set nickname=$1 where id=$2 returning id",
          ["Hacked", id],
        )
      ).rows.length,
      0,
    );
    assert.equal(
      (
        await db.query(
          "delete from public.user_vehicles where id=$1 returning id",
          [id],
        )
      ).rows.length,
      0,
    );
    await assert.rejects(
      db.query("select public.ev_select_vehicle($1,$2)", [id, "active"]),
    );
    await assert.rejects(
      db.query(
        "insert into public.user_vehicles(user_id,category_id,manufacturer,model) values($1,$2,$3,$4)",
        [a, "scooter", "Forge", "Forge"],
      ),
    );
    await assert.rejects(
      db.query(
        "insert into public.ev_garage_settings(user_id,active_vehicle_id) values($1,$2)",
        [b, id],
      ),
    );
    await db.exec(`select set_config('request.jwt.claim.sub','${a}',false);`);
    await db.query("delete from public.user_vehicles where id=$1", [id]);
    assert.equal(
      (await db.query("select * from public.user_custom_charging_capabilities"))
        .rows.length,
      0,
    );
    settings = (
      await db.query<{ default_vehicle_id: string; active_vehicle_id: string }>(
        "select * from public.ev_garage_settings",
      )
    ).rows[0];
    assert.equal(settings.active_vehicle_id, null);
    assert.equal(settings.default_vehicle_id, second);
    await db.query("delete from public.user_vehicles where id=$1", [second]);
    assert.equal(
      (await db.query("select * from public.user_vehicles")).rows.length,
      0,
    );
    await db.exec("reset role;set role anon;");
    await assert.rejects(db.exec("select * from public.user_vehicles"));
    await assert.rejects(
      db.query("select public.ev_create_vehicle($1::jsonb,$2::jsonb)", [
        JSON.stringify(custom),
        "[]",
      ]),
    );
    assert.equal(
      (await db.query("select * from public.ev_categories")).rows.length,
      16,
    );
  } finally {
    await db.close();
  }
});
test("ordinary drivers cannot publish; reviewed admin catalog is public, drafts and private overrides stay isolated", async () => {
  const db = await setup();
  try {
    const record = {
      manufacturer: "TEST ONLY manufacturer",
      market: "IN",
      model: "SYNTHETIC model",
      category_id: "scooter",
      variant: "TEST variant",
      year_from: 2025,
      year_to: 2026,
      specs: { battery_nominal_kwh: 2 },
      source: { ...testSource, applicability: "Synthetic test fixture only" },
      capabilities: [wired()],
    };
    await db.exec(
      `set role authenticated;select set_config('request.jwt.claim.sub','${a}',false);`,
    );
    await assert.rejects(
      db.query("select public.ev_publish_catalog($1::jsonb)", [
        JSON.stringify(record),
      ]),
    );
    await assert.rejects(
      db.exec(
        "insert into public.ev_manufacturers(name,market,published) values('FORGED','IN',true)",
      ),
    );
    await db.exec(
      `reset role;insert into public.account_roles(user_id,role) values('${a}','platform_administrator');set role authenticated;`,
    );
    const variant = (
      await db.query<{ id: string }>(
        "select public.ev_publish_catalog($1::jsonb) as id",
        [JSON.stringify(record)],
      )
    ).rows[0].id;
    await db.exec("reset role;set role anon;");
    assert.equal(
      (await db.query("select * from public.ev_variants")).rows.length,
      1,
    );
    assert.equal(
      (await db.query("select * from public.ev_charging_capabilities")).rows
        .length,
      1,
    );
    await db.exec(
      `reset role;set role authenticated;select set_config('request.jwt.claim.sub','${b}',false);`,
    );
    assert.equal(
      (
        await db.query(
          "update public.ev_variants set specs=$1 where id=$2 returning id",
          [JSON.stringify({ battery_nominal_kwh: 999 }), variant],
        )
      ).rows.length,
      0,
    );
    const saved = (
      await db.query<{ id: string }>(
        "select public.ev_create_vehicle($1::jsonb,$2::jsonb) as id",
        [
          JSON.stringify({
            ...custom,
            catalog_variant_id: variant,
            manufacturer: "Forged catalog name",
          }),
          "[]",
        ],
      )
    ).rows[0].id;
    assert.equal(
      (
        await db.query<{ manufacturer: string }>(
          "select manufacturer from public.user_vehicles where id=$1",
          [saved],
        )
      ).rows[0].manufacturer,
      record.manufacturer,
    );
    await db.query("select public.ev_update_vehicle($1,$2::jsonb,null)", [
      saved,
      JSON.stringify({ specs: { battery_nominal_kwh: 3 } }),
    ]);
    assert.equal(
      (
        await db.query<{ specs: { battery_nominal_kwh: number } }>(
          "select specs from public.ev_variants where id=$1",
          [variant],
        )
      ).rows[0].specs.battery_nominal_kwh,
      2,
    );
    await db.exec(
      `reset role;update public.ev_manufacturers set published=false;set role anon;`,
    );
    assert.equal(
      (await db.query("select * from public.ev_variants")).rows.length,
      0,
    );
    await db.exec(
      `reset role;set role authenticated;select set_config('request.jwt.claim.sub','${b}',false);`,
    );
    await db.query("select public.ev_update_vehicle($1,$2::jsonb,null)", [
      saved,
      JSON.stringify({ nickname: "Private edit after catalog retirement" }),
    ]);
    assert.equal(
      (
        await db.query<{ nickname: string }>(
          "select nickname from public.user_vehicles where id=$1",
          [saved],
        )
      ).rows[0].nickname,
      "Private edit after catalog retirement",
    );
  } finally {
    await db.close();
  }
});
