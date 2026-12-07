import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import { costUser, costVehicle, costStation } from "./fixtures/truecost";
import { tripInput, tripResult } from "./fixtures/saferoute";
import { buildProof } from "../shared/journeyproof";
test("JourneyProof RLS protects CRUD, recipient-only redacted sharing, expiry, revocation, cascading deletion and anonymous isolation", async () => {
  const db = new PGlite(),
    recipient = "66666666-6666-4666-8666-666666666666",
    stranger = "99999999-9999-4999-8999-999999999999";
  try {
    await db.exec(
      "create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon,service_role;",
    );
    const path = new URL("../supabase/migrations/", import.meta.url);
    for (const file of (await readdir(path))
      .filter((f) => f.endsWith(".sql"))
      .sort())
      await db.exec(await readFile(new URL(file, path), "utf8"));
    await db.query("insert into auth.users(id) values($1),($2),($3)", [
      costUser,
      recipient,
      stranger,
    ]);
    await db.query(
      "insert into public.user_vehicles(id,user_id,category_id,manufacturer,model) values($1,$2,'suv','TEST','ONLY')",
      [costVehicle.id, costUser],
    );
    const asUser = async (uid: string) =>
      db.exec(
        `reset role;set role authenticated;select set_config('request.jwt.claim.sub','${uid}',false);`,
      );
    await db.exec("set role service_role");
    const journey = (
      await db.query<{ id: string }>(
        "insert into public.journey_plans(user_id,name,input,snapshot) values($1,'PRIVATE JOURNEY',$2,'{}') returning id",
        [costUser, JSON.stringify(tripInput)],
      )
    ).rows[0].id;
    const summary = buildProof(
      tripResult(),
      "time",
      new Map([1, 2].map((i) => [costStation(i).id, costStation(i)])),
      costVehicle.paths,
      "suv",
    );
    const proof = (
      await db.query<{ id: string }>(
        "insert into public.journeyproof_summaries(user_id,journey_id,name,summary,calculation_verified_at) values($1,$2,$3,$4,now()) returning id",
        [costUser, journey, "PRIVATE TITLE", JSON.stringify(summary)],
      )
    ).rows[0].id;
    await asUser(costUser);
    const share = (
      await db.query<{ id: string }>(
        "insert into public.journeyproof_shares(proof_id,owner_id,recipient_id,expires_at) values($1,$2,$3,now()+interval '1 day') returning id",
        [proof, costUser, recipient],
      )
    ).rows[0].id;
    await assert.rejects(
      db.query(
        "update public.journeyproof_summaries set user_id=$1 where id=$2",
        [recipient, proof],
      ),
    );
    await assert.rejects(
      db.query(
        "insert into public.journeyproof_shares(proof_id,owner_id,recipient_id,expires_at) values($1,$2,$3,now()+interval '8 days')",
        [proof, costUser, recipient],
      ),
    );
    await assert.rejects(
      db.query(
        "update public.journeyproof_summaries set summary='{}' where id=$1",
        [proof],
      ),
    );
    await assert.rejects(
      db.query(
        "update public.journeyproof_shares set recipient_id=$1 where id=$2",
        [stranger, share],
      ),
    );
    await asUser(recipient);
    assert.equal(
      (await db.query("select * from public.journeyproof_summaries")).rows
        .length,
      0,
    );
    assert.equal(
      (await db.query("select * from public.journeyproof_shares")).rows.length,
      0,
    );
    assert.equal(
      (
        await db.query(
          "delete from public.journeyproof_summaries where id=$1 returning id",
          [proof],
        )
      ).rows.length,
      0,
    );
    await assert.rejects(
      db.query(
        "insert into public.journeyproof_summaries(user_id,journey_id,name,summary) values($1,$2,$3,$4)",
        [recipient, journey, "FORGED", JSON.stringify(summary)],
      ),
    );
    const projection = (
      await db.query<{ value: any }>(
        "select public.received_journeyproof($1) as value",
        [share],
      )
    ).rows[0].value;
    assert.equal(projection.summary.version, "journeyproof-shared-1");
    assert.equal(projection.summary.distance_m, summary.route.distance_m);
    assert.equal(
      projection.summary.battery.arrival_pct,
      summary.battery.arrival_pct,
    );
    const text = JSON.stringify(projection);
    for (const secret of [
      "PRIVATE TITLE",
      "TEST START",
      "TEST DESTINATION",
      summary.vehicle.name,
      costUser,
      costVehicle.id,
      summary.stops[0].name,
    ])
      assert.ok(!text.includes(secret), secret);
    for (const key of [
      "start",
      "destination",
      "departure_at",
      "vehicle",
      "stops",
      "user_id",
      "owner_id",
      "journey_id",
    ])
      assert.equal(projection.summary[key], undefined);
    await asUser(stranger);
    assert.equal(
      (
        await db.query<{ value: unknown }>(
          "select public.received_journeyproof($1) as value",
          [share],
        )
      ).rows[0].value,
      null,
    );
    await asUser(costUser);
    await db.query("delete from public.journeyproof_shares where id=$1", [
      share,
    ]);
    await asUser(recipient);
    assert.equal(
      (
        await db.query<{ value: unknown }>(
          "select public.received_journeyproof($1) as value",
          [share],
        )
      ).rows[0].value,
      null,
    );
    await db.exec("reset role");
    await db.query(
      "insert into public.journeyproof_shares(proof_id,owner_id,recipient_id,created_at,expires_at) values($1,$2,$3,now()-interval '2 days',now()-interval '1 day')",
      [proof, costUser, recipient],
    );
    const expired = (
      await db.query<{ id: string }>(
        "select id from public.journeyproof_shares",
      )
    ).rows[0].id;
    await asUser(recipient);
    assert.equal(
      (
        await db.query<{ value: unknown }>(
          "select public.received_journeyproof($1) as value",
          [expired],
        )
      ).rows[0].value,
      null,
    );
    await asUser(costUser);
    await db.query("delete from public.journeyproof_summaries where id=$1", [
      proof,
    ]);
    assert.equal(
      (await db.query("select * from public.journeyproof_shares")).rows.length,
      0,
    );
    await db.exec("reset role;set role anon");
    await assert.rejects(
      db.query("select * from public.journeyproof_summaries"),
    );
    await assert.rejects(
      db.query("select public.received_journeyproof($1)", [share]),
    );
  } finally {
    await db.close();
  }
});
