import { test } from "node:test";
import assert from "node:assert/strict";
import { app } from "../worker/index";
import {
  currentNetworkAvailability,
  indiaStationReference,
  networkCoverageSchema,
} from "../shared/network-coverage";
const env = {
  SUPABASE_URL: "https://coverage.fixture.invalid",
  SUPABASE_PUBLISHABLE_KEY: "fixture-public",
  ALLOWED_ORIGINS: "http://127.0.0.1:5173",
  API_RATE_LIMITER: { limit: async () => ({ success: true }) },
};

async function coverage(
  options: {
    age?: number;
    fail?: boolean;
    changed?: boolean;
    missingCount?: boolean;
  } = {},
) {
  const original = globalThis.fetch;
  const at = new Date(Date.now() - (options.age ?? 1000)).toISOString();
  const calls: { url: URL; method: string }[] = [];
  let snapshots = 0;
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    calls.push({ url, method: init?.method ?? "GET" });
    assert.equal(new Headers(init?.headers).get("apikey"), "fixture-public");
    if (options.fail)
      return Response.json(
        { message: "SECRET DATABASE ERROR" },
        { status: 500 },
      );
    if (url.pathname.endsWith("/data_providers")) {
      snapshots++;
      return Response.json([
        {
          last_success_at:
            options.changed && snapshots > 1 ? new Date().toISOString() : at,
        },
      ]);
    }
    const count = url.pathname.endsWith("/charging_stations")
      ? url.searchParams.has("source_metadata->operator_feed->>provider")
        ? 1
        : 52718
      : url.searchParams.get("status") === "eq.AVAILABLE"
        ? 2
        : 4;
    return new Response(null, {
      status: 200,
      headers: options.missingCount ? {} : { "content-range": `*/${count}` },
    });
  };
  try {
    const response = await app.request("/api/stations/coverage", {}, env);
    return { response, body: await response.json(), at, calls };
  } finally {
    globalThis.fetch = original;
  }
}

test("Coverage separates exact inventory counts, operator sites, physical connector readings and a dated government reference", async () => {
  const { response, body, at, calls } = await coverage();
  assert.equal(response.status, 200, JSON.stringify(body));
  const value = networkCoverageSchema.parse(body.data);
  assert.equal(value.imported_location_records, 52718);
  assert.equal(value.direct_operator_location_records, 1);
  assert.equal(value.availability.reporting_connectors, 4);
  assert.equal(value.availability.available_connectors, 2);
  assert.equal(
    value.availability.expires_at,
    new Date(Date.parse(at) + 120000).toISOString(),
  );
  assert.deepEqual(value.reference, indiaStationReference);
  assert.equal(value.reference.as_of, "2026-07-29");
  assert.ok(calls.every((c) => ["GET", "HEAD"].includes(c.method)));
  assert.ok(!calls.some((c) => /user_|auth|rpc/.test(c.url.pathname)));
  for (const c of calls.filter((c) =>
    c.url.pathname.endsWith("evse_connectors"),
  )) {
    const p = c.url.searchParams;
    assert.equal(c.method, "HEAD");
    assert.equal(p.get("live_authorized"), "eq.true");
    assert.equal(p.get("station_evses.logical_aggregate"), "eq.false");
    assert.equal(p.get("retired_at"), "is.null");
    assert.equal(
      p.get("station_evses.charging_stations.archived_at"),
      "is.null",
    );
    assert.equal(
      p.get("station_evses.charging_stations.country_code"),
      "eq.IN",
    );
    assert.equal(
      p.get(
        "station_evses.charging_stations.source_metadata->operator_feed->>provider",
      ),
      "eq.vdyut",
    );
    assert.equal(p.get("observed_at"), "eq." + at);
  }
});
test("Coverage expires without network access, and expired or future snapshots never report availability", async () => {
  const { body, at } = await coverage();
  assert.equal(
    currentNetworkAvailability(body.data, Date.parse(at) + 119999)
      ?.available_connectors,
    2,
  );
  assert.equal(
    currentNetworkAvailability(body.data, Date.parse(at) + 120000),
    null,
  );
  assert.equal(currentNetworkAvailability(body.data, Date.parse(at) - 1), null);
  for (const age of [120001, -60000]) {
    const result = await coverage({ age });
    assert.equal(result.response.status, 200);
    assert.equal(result.body.data.availability.reporting_connectors, 0);
    assert.equal(result.body.data.availability.snapshot_at, null);
    assert.ok(
      !result.calls.some((c) => c.url.pathname.endsWith("evse_connectors")),
    );
  }
});
test("Failed, incomplete or concurrently changed coverage reads fail safely without fabricated zeroes or internal errors", async () => {
  for (const options of [
    { fail: true },
    { missingCount: true },
    { changed: true },
  ]) {
    const { response, body } = await coverage(options);
    assert.equal(response.status, 503);
    assert.equal(body.data, undefined);
    assert.equal(body.error.code, "COVERAGE_UNAVAILABLE");
    assert.ok(!JSON.stringify(body).includes("SECRET DATABASE ERROR"));
  }
});
