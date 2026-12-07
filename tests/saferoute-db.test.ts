import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import { costUser, costVehicle } from "./fixtures/truecost";
import { tripInput } from "./fixtures/saferoute";
test("SafeRoute migration enforces owner CRUD, foreign EV and owner transfer denial, anonymous isolation and document limits", async () => {
  const db = new PGlite(),
    other = "66666666-6666-4666-8666-666666666666";
  try {
    await db.exec(
      "create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon,service_role;",
    );
    const path = new URL("../supabase/migrations/", import.meta.url);
    for (const file of (await readdir(path))
      .filter((f) => f.endsWith(".sql"))
      .sort())
      await db.exec(await readFile(new URL(file, path), "utf8"));
    await db.query("insert into auth.users(id) values($1),($2)", [
      costUser,
      other,
    ]);
    await db.query(
      "insert into public.user_vehicles(id,user_id,category_id,manufacturer,model) values($1,$2,'scooter','TEST','ONLY')",
      [costVehicle.id, costUser],
    );
    const asUser = async (uid: string) =>
      db.exec(
        `reset role;set role authenticated;select set_config('request.jwt.claim.sub','${uid}',false);`,
      );
    await db.exec("set role service_role");
    const row = await db.query<{ id: string }>(
        "insert into public.journey_plans(user_id,name,input,snapshot) values($1,'TEST ONLY',$2,'{}') returning id",
        [costUser, JSON.stringify(tripInput)],
      ),
      id = row.rows[0].id;
    await asUser(other);
    assert.equal(
      (await db.query("select * from public.journey_plans")).rows.length,
      0,
    );
    assert.equal(
      (
        await db.query(
          "update public.journey_plans set name='FORGED' where id=$1 returning id",
          [id],
        )
      ).rows.length,
      0,
    );
    assert.equal(
      (
        await db.query(
          "delete from public.journey_plans where id=$1 returning id",
          [id],
        )
      ).rows.length,
      0,
    );
    await assert.rejects(
      db.query(
        "insert into public.journey_plans(user_id,name,input,snapshot) values($1,'FORGED',$2,'{}')",
        [other, JSON.stringify(tripInput)],
      ),
    );
    await asUser(costUser);
    await assert.rejects(
      db.query("update public.journey_plans set user_id=$1 where id=$2", [
        other,
        id,
      ]),
    );
    await assert.rejects(
      db.query("update public.journey_plans set input='{}' where id=$1", [id]),
    );
    await assert.rejects(
      db.query("update public.journey_plans set snapshot=$1 where id=$2", [
        JSON.stringify({ large: "x".repeat(2000001) }),
        id,
      ]),
    );
    await assert.rejects(
      db.query("update public.journey_plans set snapshot='{}' where id=$1", [
        id,
      ]),
    );
    assert.equal(
      (
        await db.query(
          "update public.journey_plans set name='EDITED',updated_at=now() where id=$1 returning id",
          [id],
        )
      ).rows.length,
      1,
    );
    assert.equal(
      (
        await db.query(
          "delete from public.journey_plans where id=$1 returning id",
          [id],
        )
      ).rows.length,
      1,
    );
    await db.exec("reset role;set role anon;");
    await assert.rejects(db.query("select * from public.journey_plans"));
    await assert.rejects(
      db.query(
        "insert into public.journey_plans(user_id,name,input,snapshot) values($1,'TEST',$2,'{}')",
        [costUser, JSON.stringify(tripInput)],
      ),
    );
  } finally {
    await db.close();
  }
});
