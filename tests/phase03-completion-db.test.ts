import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { normalizeOCM } from "../worker/providers/ocm";
const a = "11111111-1111-4111-8111-111111111111",
  b = "22222222-2222-4222-8222-222222222222";
test("ChargeReady completion migration: normalized imports, public filters, idempotency, retirement and favorite RLS", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon,service_role;",
    );
    for (const file of [
      "20261118134353_phase01_accounts.sql",
      "20261118141556_phase02_universalfit.sql",
      "20261118150003_phase03_chargeready.sql",
      "20261118161408_chargeready_completion.sql",
    ])
      await db.exec(
        await readFile(
          new URL("../supabase/migrations/" + file, import.meta.url),
          "utf8",
        ),
      );
    await db.query("insert into auth.users(id) values($1),($2)", [a, b]);
    await db.query(
      "insert into public.account_roles(user_id,role) values($1,'platform_administrator')",
      [a],
    );
    await db.exec(
      "set role authenticated;select set_config('request.jwt.claim.sub','" +
        a +
        "',false);",
    );
    const raw = {
      ID: 991,
      AddressInfo: {
        Title: "SYNTHETIC DATABASE TEST ONLY",
        Latitude: 22.3,
        Longitude: 73.18,
        Town: "Fixture City",
        Country: { ISOCode: "IN" },
      },
      OperatorInfo: { Title: "SYNTHETIC OPERATOR" },
      DateLastStatusUpdate: new Date().toISOString(),
      DataProvider: {
        Title: "TEST ONLY",
        IsOpenDataLicensed: true,
        License: "TEST FIXTURE",
      },
      UsageTypeID: 1,
      Connections: [
        { ID: 11, ConnectionTypeID: 33, CurrentTypeID: 30, PowerKW: 150 },
        { ID: 12, ConnectionTypeID: 25, CurrentTypeID: 10, PowerKW: 7 },
      ],
    };
    const rows = normalizeOCM([raw]);
    const ingest = () =>
      db.query("select public.import_ocm_stations_v2($1::jsonb)", [
        JSON.stringify(rows),
      ]);
    await ingest();
    await ingest();
    assert.equal(
      (await db.query("select * from public.charging_stations")).rows.length,
      1,
    );
    assert.equal(
      (await db.query("select * from public.evse_connectors")).rows.length,
      2,
    );
    const id = (
      await db.query<{ id: string }>("select id from public.charging_stations")
    ).rows[0].id;
    const search = async (q: unknown) =>
      (
        await db.query<{ doc: Record<string, unknown> }>(
          "select public.discover_charging_stations($1::jsonb) as doc",
          [JSON.stringify(q)],
        )
      ).rows;
    assert.equal(
      (await search({ q: "Fixture", mode: "DC", min_power: 100 })).length,
      1,
    );
    assert.equal(
      (await search({ mode: "AC", min_power: 100 })).length,
      0,
      "mode and power must apply to the same connector",
    );
    assert.equal((await search({ lat: 23, lon: 74, radius: 1 })).length, 0);
    assert.equal(
      (await search({ west: 73, east: 74, south: 22, north: 23 })).length,
      1,
    );
    assert.equal((await search({ status: "AVAILABLE" })).length, 0);
    assert.equal((await search({ status: "UNKNOWN" })).length, 1);
    const doc = (await search({}))[0].doc;
    assert.ok(
      (doc.connectors as { id: string }[]).every(
        (c) => c.id && c.id !== "undefined",
      ),
    );
    assert.ok(doc.operator_id);
    await db.query(
      "insert into public.user_favorite_stations(user_id,station_id) values($1,$2)",
      [a, id],
    );
    assert.equal((await search({ favorites: "true" })).length, 1);
    await db.exec(
      "select set_config('request.jwt.claim.sub','" + b + "',false);",
    );
    assert.equal((await search({ favorites: "true" })).length, 0);
    await assert.rejects(ingest());
    assert.equal(
      (
        await db.query(
          "update public.charging_stations set name='FORGED' returning id",
        )
      ).rows.length,
      0,
    );
    await assert.rejects(
      db.query(
        "insert into public.user_favorite_stations(user_id,station_id) values($1,$2)",
        [a, id],
      ),
    );
    await db.exec(
      "reset role;select set_config('request.jwt.claim.sub','',false);set role anon;",
    );
    assert.equal(
      (await search({})).length,
      1,
      "guests can discover without access to private favorites",
    );
    assert.equal((await search({ favorites: "true" })).length, 0);
    await assert.rejects(
      db.query("select * from public.user_favorite_stations"),
    );
    await db.exec(
      "reset role;set role authenticated;select set_config('request.jwt.claim.sub','" +
        a +
        "',false);",
    );
    rows[0].connectors = rows[0].connectors.slice(0, 1);
    await ingest();
    assert.equal(
      (
        await db.query(
          "select * from public.evse_connectors where retired_at is null",
        )
      ).rows.length,
      1,
    );
    const moved = normalizeOCM([
      {
        ...raw,
        AddressInfo: { ...raw.AddressInfo, Latitude: 22.31, Longitude: 73.19 },
      },
    ]);
    await db.query("select public.import_ocm_stations_v2($1::jsonb)", [
      JSON.stringify(moved),
    ]);
    assert.equal(
      (
        await db.query<{ latitude: number }>(
          "select latitude from public.charging_stations",
        )
      ).rows[0].latitude,
      22.31,
    );
    await db.query("select public.import_ocm_stations_v2($1::jsonb)", [
      JSON.stringify(
        normalizeOCM([
          {
            ...raw,
            ID: 992,
            AddressInfo: {
              ...raw.AddressInfo,
              Latitude: 22.31,
              Longitude: 73.19,
            },
          },
        ]),
      ),
    ]);
    assert.equal(
      (await db.query("select * from public.charging_stations")).rows.length,
      2,
      "nearby sites are flagged rather than merged",
    );
    assert.equal(
      (
        await db.query(
          "select * from public.charging_stations where possible_duplicate",
        )
      ).rows.length,
      2,
    );
    const regionId = (
      await db.query<{ id: string }>(
        "insert into public.charging_sync_regions(name,latitude,longitude,radius_km) values('TEST REGION',22,73,10) returning id",
      )
    ).rows[0].id;
    assert.equal(
      (
        await db.query<{ claimed: boolean }>(
          "select public.claim_charging_sync($1) as claimed",
          [regionId],
        )
      ).rows[0].claimed,
      true,
    );
    assert.equal(
      (
        await db.query<{ claimed: boolean }>(
          "select public.claim_charging_sync($1) as claimed",
          [regionId],
        )
      ).rows[0].claimed,
      false,
    );
    await db.query(
      "update public.charging_sync_regions set source_cursor_at=now() where id=$1",
      [regionId],
    );
    await db.query(
      "update public.charging_sync_regions set latitude=22.1 where id=$1",
      [regionId],
    );
    assert.equal(
      (
        await db.query<{ source_cursor_at: null }>(
          "select source_cursor_at from public.charging_sync_regions where id=$1",
          [regionId],
        )
      ).rows[0].source_cursor_at,
      null,
    );
    await db.exec(
      "select set_config('request.jwt.claim.sub','" + b + "',false);",
    );
    assert.equal(
      (await db.query("select * from public.charging_sync_regions")).rows
        .length,
      0,
    );
    await assert.rejects(
      db.query(
        "insert into public.charging_sync_regions(name,latitude,longitude,radius_km) values('FORGED',22,73,10)",
      ),
    );
    await db.exec("reset role;set role service_role;");
    await ingest(); // Trusted scheduled importer works without a user-session administrator token.
  } finally {
    await db.close();
  }
});
