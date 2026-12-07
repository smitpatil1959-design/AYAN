import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { databaseTransport } from "./fixtures/postgrest-db";
import { vdyutFixture } from "./fixtures/vdyut";
import { normalizeVdyut } from "../worker/providers/vdyut";
import { normalizeStation } from "../worker/station-service";
import { operationalStatus } from "../shared/stations";
test("SQL import enforces trusted writes, stable identities, bounded observations, freshness and tariff ownership", async () => {
  const fixture = await databaseTransport({}, async () => {
      throw Error("No external calls");
    }),
    db = fixture.db;
  try {
    await db.exec(
      await readFile(
        new URL("../docs/migrations/vdyut_operator_feed.sql", import.meta.url),
        "utf8",
      ),
    );
    const now = Date.now(),
      f = vdyutFixture(now),
      snapshot = normalizeVdyut(
        f.locations,
        f.tariffs,
        new Date(now - 20000).toISOString(),
        f.snapshot,
      );
    await db.exec("set role anon");
    await assert.rejects(
      db.query("select public.import_vdyut_feed($1::jsonb)", [
        JSON.stringify(snapshot),
      ]),
    );
    await db.exec("reset role;set role authenticated");
    await assert.rejects(db.query("select public.claim_vdyut_refresh()"));
    await assert.rejects(
      db.query("select public.import_vdyut_feed($1::jsonb)", [
        JSON.stringify(snapshot),
      ]),
    );
    await db.exec("reset role;set role service_role");
    assert.equal(
      (
        await db.query<{ claimed: boolean }>(
          "select public.claim_vdyut_refresh() claimed",
        )
      ).rows[0].claimed,
      true,
    );
    assert.equal(
      (
        await db.query<{ claimed: boolean }>(
          "select public.claim_vdyut_refresh() claimed",
        )
      ).rows[0].claimed,
      false,
    );
    const apply = async (value: unknown) =>
      (
        await db.query<{ imported: number }>(
          "select public.import_vdyut_feed($1::jsonb) imported",
          [JSON.stringify(value)],
        )
      ).rows[0].imported;
    assert.equal(await apply(snapshot), 1);
    const sid = (
      await db.query<{ station_id: string }>(
        "select station_id from public.provider_station_references where provider_id='vdyut'",
      )
    ).rows[0].station_id;
    const document = async () =>
      (
        await db.query<{ doc: unknown }>(
          "select public.charging_station_by_id($1) doc",
          [sid],
        )
      ).rows[0].doc;
    const first = normalizeStation(await document())!;
    assert.equal(first.connectors.length, 2);
    assert.equal(first.connectors[0].logical_aggregate, false);
    assert.equal(first.connectors[0].capability?.provenance, "unknown");
    assert.equal(first.operator_feed?.prices.length, 2);
    assert.equal(
      operationalStatus(
        first.connectors.find((c) => c.status === "AVAILABLE")!,
      ),
      "AVAILABLE",
    );
    assert.equal(operationalStatus(first.connectors[0], now + 120000), "STALE");
    const prices = (
      await db.query<{
        terms: { connector_id: string; energy_per_kwh: string };
        created_by: string | null;
      }>(
        "select terms,created_by from public.charging_tariffs where retired_at is null",
      )
    ).rows;
    assert.equal(prices.length, 2);
    assert.equal(prices[0].created_by, null);
    assert.equal(prices[0].terms.energy_per_kwh, "22.000000");
    assert.ok(
      first.connectors.some((c) => c.id === prices[0].terms.connector_id),
    );
    const next = {
      ...snapshot,
      observed_at: new Date(now - 10000).toISOString(),
    };
    await apply(next);
    assert.deepEqual(
      normalizeStation(await document())!
        .connectors.map((c) => c.id)
        .sort(),
      first.connectors.map((c) => c.id).sort(),
    );
    assert.equal(
      (
        await db.query<{ count: number }>(
          "select count(*)::int count from public.station_status_observations",
        )
      ).rows[0].count,
      2,
    );
    assert.equal(await apply(snapshot), 0);
    await assert.rejects(
      apply({ ...next, observed_at: new Date(now - 300000).toISOString() }),
    );
    await apply({
      ...next,
      observed_at: new Date(now - 5000).toISOString(),
      stations: [],
    });
    assert.equal(await document(), null);
    assert.equal(
      (
        await db.query<{ count: number }>(
          "select count(*)::int count from public.charging_tariffs where retired_at is null",
        )
      ).rows[0].count,
      0,
    );
  } finally {
    await db.close();
  }
});
