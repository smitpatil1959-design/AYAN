import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import {
  costUser,
  costVehicle,
  costInput,
  costStation,
} from "./fixtures/truecost";
import { tripInput, tripResult } from "./fixtures/saferoute";
import { buildProof } from "../shared/journeyproof";

test("Hardening migration withdraws legacy attestations and prevents owner forgery across all calculated documents", async () => {
  const db = new PGlite(),
    recipient = "66666666-6666-4666-8666-666666666666";
  try {
    await db.exec(
      "create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon,service_role;",
    );
    const folder = new URL("../supabase/migrations/", import.meta.url);
    const migrations = (await readdir(folder))
      .filter((f) => f.endsWith(".sql"))
      .sort();
    for (const file of migrations.filter(
      (f) => !f.includes("trusted_calculated_storage"),
    ))
      await db.exec(await readFile(new URL(file, folder), "utf8"));
    await db.query("insert into auth.users(id) values($1),($2)", [
      costUser,
      recipient,
    ]);
    await db.query(
      "insert into public.user_vehicles(id,user_id,category_id,manufacturer,model) values($1,$2,'suv','TEST ONLY','SYNTHETIC')",
      [costVehicle.id, costUser],
    );
    const asUser = async (uid: string) =>
      db.exec(
        `reset role;set role authenticated;select set_config('request.jwt.claim.sub','${uid}',false);`,
      );
    await asUser(costUser);
    const comparison = (
      await db.query<{ id: string }>(
        "insert into public.charging_comparisons(user_id,name,input,snapshot) values($1,'LEGACY',$2,'{}') returning id",
        [costUser, JSON.stringify(costInput)],
      )
    ).rows[0].id;
    const journey = (
      await db.query<{ id: string }>(
        "insert into public.journey_plans(user_id,name,input,snapshot) values($1,'LEGACY',$2,'{}') returning id",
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
        "insert into public.journeyproof_summaries(user_id,journey_id,name,summary) values($1,$2,'LEGACY',$3) returning id",
        [costUser, journey, JSON.stringify(summary)],
      )
    ).rows[0].id;
    const share = (
      await db.query<{ id: string }>(
        "insert into public.journeyproof_shares(proof_id,owner_id,recipient_id,expires_at) values($1,$2,$3,now()+interval '1 day') returning id",
        [proof, costUser, recipient],
      )
    ).rows[0].id;
    await db.exec("reset role");
    await db.exec(
      await readFile(
        new URL(
          migrations.find((f) => f.includes("trusted_calculated_storage"))!,
          folder,
        ),
        "utf8",
      ),
    );
    await asUser(recipient);
    assert.equal(
      (
        await db.query<{ v: unknown }>(
          "select public.received_journeyproof($1) as v",
          [share],
        )
      ).rows[0].v,
      null,
    );
    await assert.rejects(
      db.query("select public.received_journeyproof_projection($1)", [share]),
      /permission denied/,
    );
    await asUser(costUser);
    for (const [table, column, value, id] of [
      ["charging_comparisons", "snapshot", "{}", comparison],
      ["journey_plans", "snapshot", "{}", journey],
      [
        "journeyproof_summaries",
        "summary",
        JSON.stringify({ ...summary, status: "MODEL_FEASIBLE" }),
        proof,
      ],
    ]) {
      await assert.rejects(
        db.query(`update public.${table} set ${column}=$1 where id=$2`, [
          value,
          id,
        ]),
        /permission denied/,
      );
      await assert.rejects(
        db.query(
          `update public.${table} set calculation_verified_at=now() where id=$1`,
          [id],
        ),
        /permission denied/,
      );
      assert.equal(
        (
          await db.query(
            `update public.${table} set name='RENAMED',updated_at=now() where id=$1 returning id`,
            [id],
          )
        ).rows.length,
        1,
      );
    }
    await assert.rejects(
      db.query(
        "insert into public.journey_plans(user_id,name,input,snapshot) values($1,'FORGED',$2,'{}')",
        [costUser, JSON.stringify(tripInput)],
      ),
      /permission denied/,
    );
    await assert.rejects(
      db.query(
        "insert into public.charging_comparisons(user_id,name,input,snapshot) values($1,'FORGED',$2,'{}')",
        [costUser, JSON.stringify(costInput)],
      ),
      /permission denied/,
    );
    await assert.rejects(
      db.query(
        "insert into public.journeyproof_summaries(user_id,journey_id,name,summary) values($1,$2,'FORGED',$3)",
        [costUser, journey, JSON.stringify(summary)],
      ),
      /permission denied/,
    );
    await assert.rejects(
      db.query(
        "insert into public.journeyproof_shares(proof_id,owner_id,recipient_id,expires_at) values($1,$2,$3,now()+interval '1 day')",
        [proof, costUser, recipient],
      ),
      /row-level security/,
    );
    await db.exec("reset role;set role service_role");
    await assert.rejects(
      db.query(
        "insert into public.journey_plans(user_id,name,input,snapshot,calculation_verified_at) values($1,'WRONG OWNER',$2,'{}',now())",
        [recipient, JSON.stringify(tripInput)],
      ),
      /ownership mismatch/,
    );
    await assert.rejects(
      db.query(
        "insert into public.journeyproof_summaries(user_id,journey_id,name,summary,calculation_verified_at) values($1,$2,'WRONG OWNER',$3,now())",
        [recipient, journey, JSON.stringify(summary)],
      ),
      /ownership mismatch/,
    );
    // Recompute and attest from the trusted server path, never by copying legacy status.
    await db.query(
      "update public.journeyproof_summaries set summary=$1,calculation_verified_at=now() where id=$2",
      [JSON.stringify(summary), proof],
    );
    await asUser(recipient);
    const received = (
      await db.query<{ v: any }>(
        "select public.received_journeyproof($1) as v",
        [share],
      )
    ).rows[0].v;
    assert.equal(received.summary.status, summary.status);
    assert.equal(received.summary.vehicle, undefined);
    assert.equal(
      (await db.query("select id from public.journeyproof_summaries")).rows
        .length,
      0,
    );
    await asUser(costUser);
    await db.query("delete from public.journeyproof_summaries where id=$1", [
      proof,
    ]);
    await asUser(recipient);
    assert.equal(
      (
        await db.query<{ v: unknown }>(
          "select public.received_journeyproof($1) as v",
          [share],
        )
      ).rows[0].v,
      null,
    );
  } finally {
    await db.close();
  }
});
