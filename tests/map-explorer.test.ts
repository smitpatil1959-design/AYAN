import { test } from "node:test";
import assert from "node:assert/strict";
import { app } from "../worker/index";
import { fetchOCM } from "../worker/providers/ocm";
import { databaseTransport } from "./fixtures/postgrest-db";
const env = {
  SUPABASE_URL: "https://database.fixture.invalid",
  SUPABASE_PUBLISHABLE_KEY: "fixture-public",
  ALLOWED_ORIGINS: "http://127.0.0.1:5173",
  API_RATE_LIMITER: { limit: async () => ({ success: true }) },
};
function source(id: number, licensed = true, country = "IN") {
  return {
    ID: id,
    AddressInfo: {
      Title: "SYNTHETIC INVENTORY FIXTURE ONLY " + id,
      Latitude: 22.3,
      Longitude: 73.18,
      Country: { ISOCode: country },
    },
    DataProvider: {
      Title: "TEST ONLY",
      License: "TEST LICENSE ONLY",
      IsOpenDataLicensed: licensed,
    },
    Connections: [
      { ID: id * 10, ConnectionTypeID: 1036, CurrentTypeID: 10, PowerKW: 7 },
    ],
  };
}
test("National map pages expose more than 25 stored stations with independent cursors and no private payload", async () => {
  const fixture = await databaseTransport({}, async () => {
    throw new Error("No upstream call expected");
  });
  const original = globalThis.fetch;
  globalThis.fetch = fixture.transport;
  try {
    await fixture.db
      .exec(`insert into public.charging_stations(name,latitude,longitude,country_code,source_url,attribution)
      select 'SYNTHETIC MAP FIXTURE '||i,22.3+i*0.001,73.18,'IN','https://example.invalid/source','TEST ONLY' from generate_series(1,960) as i;`);
    const first = await app.request("/api/stations/map?country=IN", {}, env);
    assert.equal(first.status, 200);
    const a = (await first.json()).data;
    assert.equal(a.stations.length, 900);
    assert.equal(a.pagination.next_offset, 900);
    assert.deepEqual(Object.keys(a.stations[0]).sort(), [
      "id",
      "latitude",
      "longitude",
      "name",
    ]);
    const second = await app.request(
      "/api/stations/map?country=IN&offset=900",
      {},
      env,
    );
    const b = (await second.json()).data;
    assert.equal(b.stations.length, 60);
    assert.equal(b.pagination.next_offset, null);
    assert.equal(
      new Set([...a.stations, ...b.stations].map((s) => s.id)).size,
      960,
    );
    const filtered = await app.request("/api/stations/map?mode=DC", {}, env);
    assert.deepEqual((await filtered.json()).data.stations, []);
    assert.equal(
      (await app.request("/api/stations/map?favorites=true", {}, env)).status,
      401,
    );
    assert.equal(
      (await app.request("/api/stations/map?offset=-1", {}, env)).status,
      400,
    );
  } finally {
    globalThis.fetch = original;
    await fixture.db.close();
  }
});
test("Nationwide source refresh imports licensed India records only, advances past withheld records and reuses its cache", async () => {
  let calls = 0;
  const fixture = await databaseTransport({}, async (input, init) => {
    calls++;
    const url = new URL(String(input));
    assert.equal(url.hostname, "api.openchargemap.io");
    assert.equal(url.searchParams.get("countrycode"), "IN");
    assert.equal(url.searchParams.get("sortby"), "id_asc");
    assert.ok(["0", "100"].includes(url.searchParams.get("greaterthanid")!));
    assert.equal(url.searchParams.has("latitude"), false);
    assert.equal(url.searchParams.get("maxresults"), "100");
    assert.equal(new Headers(init?.headers).get("Authorization"), null);
    if (url.searchParams.get("greaterthanid") === "100")
      return Response.json([]);
    return Response.json(
      Array.from({ length: 100 }, (_, i) =>
        source(i + 1, i < 98, i === 0 ? "US" : "IN"),
      ),
    );
  });
  const original = globalThis.fetch;
  globalThis.fetch = fixture.transport;
  const bindings = {
    ...env,
    SUPABASE_SERVICE_ROLE_KEY: "fixture-server-only",
    OCM_API_KEY: "fixture-provider",
  };
  try {
    for (let i = 0; i < 2; i++) {
      const response = await app.request(
        "/api/stations/coverage/india",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: '{"after":0}',
        },
        bindings,
      );
      assert.equal(response.status, 200, await response.clone().text());
      const page = (await response.json()).data;
      assert.equal(page.imported, 97);
      assert.equal(page.next_after, 100);
      assert.equal(page.complete, false);
    }
    assert.equal(calls, 1);
    assert.equal(
      (
        await fixture.db.query(
          "select count(*)::integer as n from public.charging_stations",
        )
      ).rows[0].n,
      97,
    );
    const writes = fixture.calls.filter(
      (c) => c.table === "import_ocm_stations_v2",
    );
    assert.equal(writes.length, 1);
    assert.equal(writes[0].role, "service_role");
    assert.ok(!fixture.calls.some((c) => c.table === "user_vehicles"));
    const terminal = await app.request(
      "/api/stations/coverage/india",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: '{"after":100}',
      },
      bindings,
    );
    assert.equal(terminal.status, 200);
    const completed = (await terminal.json()).data;
    assert.equal(completed.next_after, null);
    assert.equal(completed.complete, true);
    assert.equal(calls, 2);
    const bad = await app.request(
      "/api/stations/coverage/india",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: '{"after":-1}',
      },
      bindings,
    );
    assert.equal(bad.status, 400);
  } finally {
    globalThis.fetch = original;
    await fixture.db.close();
  }
});

test("Country cursor traverses 52,718 synthetic database locations beyond 10,000 without exposing private records", async () => {
  const fixture = await databaseTransport({}, async () => {
    throw new Error("No upstream call expected");
  });
  const original = globalThis.fetch;
  globalThis.fetch = fixture.transport;
  try {
    // Test database only. No generated station is ever written to hosted Supabase.
    await fixture.db
      .exec(`insert into public.charging_stations(name,latitude,longitude,country_code,source_url,attribution)
      select 'SYNTHETIC SCALE FIXTURE '||i,22.3,73.18,'IN','https://example.invalid/source','TEST ONLY'
      from generate_series(1,52718) as i;
      insert into public.charging_stations(name,latitude,longitude,country_code,source_url,attribution,archived_at)
      values ('SYNTHETIC ARCHIVED',22.3,73.18,'IN','https://example.invalid','TEST ONLY',now()),
      ('SYNTHETIC FOREIGN',22.3,73.18,'US','https://example.invalid','TEST ONLY',null);`);
    const ids = new Set<string>();
    let cursor: string | null = null,
      pages = 0;
    do {
      const response = await app.request(
        `/api/stations/map?country=IN&pagination=cursor${cursor ? `&after_id=${cursor}` : ""}`,
        {},
        env,
      );
      assert.equal(response.status, 200);
      const page = (await response.json()).data;
      assert.equal(page.pagination.scan_limited, false);
      assert.equal(page.pagination.next_offset, null);
      assert.ok(page.stations.length <= 900);
      for (const pin of page.stations) {
        assert.ok(pin.name.startsWith("SYNTHETIC SCALE FIXTURE "));
        assert.deepEqual(Object.keys(pin).sort(), [
          "id",
          "latitude",
          "longitude",
          "name",
        ]);
        assert.ok(!ids.has(pin.id));
        if (cursor) assert.ok(pin.id > cursor);
        ids.add(pin.id);
      }
      cursor = page.pagination.next_cursor;
      assert.notEqual(cursor, undefined);
      pages++;
      assert.ok(pages < 61);
    } while (cursor);
    assert.equal(ids.size, 52718);
    assert.equal(pages, 59);
    for (const query of [
      "pagination=cursor&after_id=bad",
      "after_id=11111111-1111-4111-8111-111111111111",
      "pagination=cursor&offset=0",
      "pagination=other",
      "pagination=cursor&mode=DC",
      "pagination=cursor&favorites=true",
      "pagination=cursor&q=Vadodara",
      "pagination=cursor&vehicle_id=11111111-1111-4111-8111-111111111111",
    ])
      assert.equal(
        (await app.request("/api/stations/map?" + query, {}, env)).status,
        400,
        query,
      );
    assert.ok(
      fixture.calls.every(
        (c) => c.table === "charging_stations" && c.role === "anon",
      ),
    );
  } finally {
    globalThis.fetch = original;
    await fixture.db.close();
  }
});
test("Inventory continuation rejects a nonadvancing source cursor instead of silently looping", async () => {
  await assert.rejects(
    fetchOCM(
      "fixture-key",
      0,
      0,
      0,
      async () => Response.json([source(5)]),
      "IN",
      undefined,
      undefined,
      1,
      1000,
      { after: 5, onPage: () => assert.fail("Invalid page must not advance") },
    ),
    { code: "PROVIDER_INVALID_RESPONSE" },
  );
});
test("Missing source configuration fails clearly without claiming nationwide completeness", async () => {
  const response = await app.request(
    "/api/stations/coverage/india",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"after":0}',
    },
    env,
  );
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, "COVERAGE_NOT_CONFIGURED");
});
test("Provider Retry-After pauses further country pages and retains stored records", async () => {
  let calls = 0;
  const fixture = await databaseTransport({}, async () => {
    calls++;
    return new Response("TEST PROVIDER BACKOFF", {
      status: 429,
      headers: { "Retry-After": "60" },
    });
  });
  const original = globalThis.fetch;
  globalThis.fetch = fixture.transport;
  const bindings = {
    ...env,
    SUPABASE_SERVICE_ROLE_KEY: "fixture-server-only",
    OCM_API_KEY: "fixture-provider",
  };
  try {
    for (const after of [200, 300]) {
      const result = await app.request(
        "/api/stations/coverage/india",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ after }),
        },
        bindings,
      );
      assert.equal(result.status, 503);
      assert.ok(!(await result.text()).includes("TEST PROVIDER BACKOFF"));
    }
    assert.equal(calls, 1);
    const provider = (
      await fixture.db.query(
        "select retry_after_at from public.data_providers where id='ocm'",
      )
    ).rows[0];
    assert.ok(Date.parse(String(provider.retry_after_at)) > Date.now());
  } finally {
    globalThis.fetch = original;
    await fixture.db.close();
  }
});
