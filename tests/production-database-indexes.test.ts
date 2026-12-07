import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { databaseTransport } from "./fixtures/postgrest-db";

test("production foreign key indexes support delete cascades and preserve access controls", async () => {
  const fixture = await databaseTransport({}, async () => {
    throw Error("No external calls allowed");
  });
  try {
    const sql = await readFile(
      new URL(
        "../supabase/migrations/20261203052113_production_foreign_key_indexes.sql",
        import.meta.url,
      ),
      "utf8",
    );
    await fixture.db.exec(sql);
    const rows = await fixture.db.query<{ indexname: string }>(
      "select indexname from pg_indexes where schemaname='public'",
    );
    const names = new Set(rows.rows.map((r) => r.indexname));
    for (const name of [
      "charging_tariffs_created_by",
      "garage_owner_active_vehicle",
      "garage_owner_default_vehicle",
      "proof_shares_proof",
      "proof_summaries_journey",
    ])
      assert.ok(names.has(name), name);
    const rls = await fixture.db.query(
      "select tablename from pg_tables where schemaname='public' and not rowsecurity",
    );
    assert.equal(rls.rows.length, 0);
    await fixture.db.exec("set role anon");
    await assert.rejects(
      fixture.db.query("select * from public.journeyproof_summaries"),
    );
  } finally {
    await fixture.db.close();
  }
});
