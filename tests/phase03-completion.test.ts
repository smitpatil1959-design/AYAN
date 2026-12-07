import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeOCM, fetchOCM, ProviderError } from "../worker/providers/ocm";
import { cachedOCM } from "../worker/providers/sync";
import {
  readiness,
  operationalStatus,
  openAt,
  stationQuery,
} from "../shared/stations";
import type { Station, OpeningSchedule } from "../shared/stations";
import { wired } from "./fixtures/ev";
import { normalizeStation } from "../worker/station-service";
import { runStationSchedule } from "../worker/station-schedule";
const now = Date.parse("2026-11-18T10:00:00Z");
const observation = new Date(now - 60000).toISOString();
const schedule: OpeningSchedule = {
  time_zone: "Asia/Kolkata",
  weekly: Array.from({ length: 7 }, (_, day) => ({
    day,
    start: "00:00",
    end: "23:59",
  })),
  source: "https://example.invalid/source",
  observed_at: observation,
};
const site: Station = {
  id: "33333333-3333-4333-8333-333333333333",
  name: "SYNTHETIC TEST ONLY",
  latitude: 22.3,
  longitude: 73.18,
  city: null,
  address: null,
  country_code: "IN",
  operator_name: "TEST OPERATOR",
  access: "public",
  source_updated_at: observation,
  imported_at: observation,
  source_url: "https://example.invalid",
  attribution: "TEST ONLY",
  instructions: null,
  opening_hours: "Documented test schedule",
  opening_schedule: schedule,
  payment_methods: ["TEST METHOD"],
  required_app: null,
  required_account: false,
  operator_requirements_confirmed: true,
  access_observed_at: observation,
  access_source_url: "https://example.invalid/access",
  connectors: [
    {
      id: "fixture",
      interface_id: "type2",
      mode: "AC",
      power_kw: 22,
      capability: wired(),
      status: "AVAILABLE",
      observed_at: observation,
      live_authorized: true,
      status_ttl_seconds: 300,
    },
  ],
};
test("readiness requires compatibility, recent authorized status, access, schedule, operator and payment evidence", () => {
  const good = readiness([wired()], site, now, "suv");
  assert.equal(good.category, "READY_TO_ATTEMPT");
  for (const patch of [
    { payment_methods: null },
    { operator_name: null },
    { operator_requirements_confirmed: false },
    { required_account: null },
    { access_observed_at: null },
    { opening_schedule: null, access_open_now: null },
    { source_updated_at: "2020-01-01T00:00:00Z" },
    { source_conflicts: ["Conflicting access report"] },
  ]) {
    assert.equal(
      readiness([wired()], { ...site, ...patch }, now, "suv").category,
      "CHECK_BEFORE_TRAVEL",
      JSON.stringify(patch),
    );
  }
  assert.equal(
    readiness([wired()], { ...site, access: "restricted" }, now).category,
    "NOT_SUITABLE",
  );
  assert.equal(
    readiness(
      [wired()],
      { ...site, allowed_categories: ["bicycle"] },
      now,
      "truck",
    ).category,
    "NOT_SUITABLE",
  );
  assert.equal(
    readiness([wired({ interface_id: "type1" })], site, now).category,
    "NOT_SUITABLE",
  );
});
test("unknown modes and missing station specifications never become an AC match", () => {
  const row = normalizeOCM([
    {
      ID: 1,
      AddressInfo: { Title: "TEST", Latitude: 22, Longitude: 73 },
      Connections: [{ ID: 1 }],
    },
  ])[0];
  assert.equal(row.connectors[0].mode, null);
  assert.equal(row.connectors[0].capability, null);
  assert.equal(
    readiness(
      [wired()],
      { ...site, connectors: [{ ...site.connectors[0], capability: null }] },
      now,
    ).technical_status,
    "INSUFFICIENT_INFORMATION",
  );
});
test("stale, future and unauthorized operating observations cannot establish availability", () => {
  const c = site.connectors[0];
  assert.equal(operationalStatus(c, now), "AVAILABLE");
  for (const patch of [
    { live_authorized: false },
    { observed_at: new Date(now + 1000).toISOString() },
    { observed_at: new Date(now - 600000).toISOString() },
    { status_ttl_seconds: 0 },
  ])
    assert.equal(operationalStatus({ ...c, ...patch }, now), "STALE");
  assert.equal(operationalStatus({ ...c, observed_at: null }, now), "UNKNOWN");
});
test("opening schedules handle time zones, overnight hours, stale evidence and free text conservatively", () => {
  assert.equal(openAt(schedule, now), true);
  const overnight = {
    ...schedule,
    time_zone: "UTC",
    observed_at: "2026-11-17T00:00:00Z",
    weekly: [{ day: 2, start: "22:00", end: "02:00" }],
  };
  assert.equal(openAt(overnight, Date.parse("2026-11-18T01:00:00Z")), true);
  assert.equal(openAt(overnight, now), false);
  assert.equal(openAt({ ...schedule, time_zone: "INVALID" }, now), null);
  assert.equal(
    openAt({ ...schedule, observed_at: "2020-01-01T00:00:00Z" }, now),
    null,
  );
  assert.equal(openAt(null, now), null);
});
test("provider normalization deduplicates IDs and records inconsistent source timestamps", () => {
  const raw = {
    ID: 1,
    AddressInfo: { Title: "TEST", Latitude: 22, Longitude: 73 },
    DateLastStatusUpdate: "2026-11-19T00:00:00Z",
    DataProvider: { IsOpenDataLicensed: true, License: "TEST FIXTURE LICENSE" },
    Connections: [
      { ID: 1, CurrentTypeID: 30, PowerKW: 150 },
      { ID: 1, CurrentTypeID: 10 },
    ],
  };
  const rows = normalizeOCM([raw, raw], now);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].connectors.length, 1);
  assert.equal(rows[0].source_updated_at, null);
  assert.ok(rows[0].source_conflicts.length);
  assert.equal(rows[0].license_review_required, false);
});
test("OCM key stays in the header, rate limits back off, and access denial is not retried", async () => {
  let calls = 0;
  const delays: number[] = [];
  const rows = await fetchOCM(
    "private-fixture-key",
    22,
    73,
    10,
    async (input, init) => {
      calls++;
      const url = String(input);
      assert.equal(init?.redirect, "manual");
      assert.ok(!url.includes("private-fixture-key"));
      assert.equal(
        new Headers(init?.headers).get("X-API-Key"),
        "private-fixture-key",
      );
      return calls === 1
        ? new Response("", { status: 429, headers: { "Retry-After": "1" } })
        : new Response("[]");
    },
    "IN",
    async (ms) => {
      delays.push(ms);
    },
  );
  assert.deepEqual(rows, []);
  assert.equal(calls, 2);
  assert.deepEqual(delays, [1000]);
  calls = 0;
  await assert.rejects(
    fetchOCM(
      "key",
      22,
      73,
      10,
      async () => {
        calls++;
        return new Response("", { status: 403 });
      },
      "IN",
      async () => {},
    ),
    /PROVIDER_ACCESS_DENIED/,
  );
  assert.equal(calls, 1);
});
test("provider redirects are refused without forwarding the API key or retrying", async () => {
  let calls = 0;
  await assert.rejects(
    fetchOCM(
      "private-fixture-key",
      22,
      73,
      5,
      async (input, init) => {
        calls++;
        assert.equal(
          new URL(String(input)).origin,
          "https://api.openchargemap.io",
        );
        assert.equal(init?.redirect, "manual");
        return new Response("Redirect", {
          status: 302,
          headers: { Location: "https://example.invalid/collect" },
        });
      },
      "IN",
      async () => {},
    ),
    /PROVIDER_REDIRECTED/,
  );
  assert.equal(calls, 1);
});
test("provider timeout retries are bounded and long Retry-After is respected without retrying early", async () => {
  let calls = 0;
  await assert.rejects(
    fetchOCM(
      "key",
      22,
      73,
      5,
      async () => {
        calls++;
        throw new DOMException("Request timed out", "TimeoutError");
      },
      "IN",
      async () => {},
    ),
    /PROVIDER_TIMEOUT/,
  );
  assert.equal(calls, 3);
  calls = 0;
  await assert.rejects(
    fetchOCM(
      "key",
      22,
      73,
      5,
      async () => {
        calls++;
        return new Response("", {
          status: 429,
          headers: { "Retry-After": "120" },
        });
      },
      "IN",
      async () => {},
    ),
    (e) => e instanceof ProviderError && e.retryAfter === 120,
  );
  assert.equal(calls, 1);
});
test("provider transport failures distinguish DNS, TLS and network errors without leaking credentials", async () => {
  const cases = [
    { cause: "ENOTFOUND", expected: "PROVIDER_DNS_ERROR", attempts: 3 },
    { cause: "EAI_AGAIN", expected: "PROVIDER_DNS_ERROR", attempts: 3 },
    { cause: "CERT_HAS_EXPIRED", expected: "PROVIDER_TLS_ERROR", attempts: 1 },
    {
      cause: "ERR_TLS_CERT_ALTNAME_INVALID",
      expected: "PROVIDER_TLS_ERROR",
      attempts: 1,
    },
    {
      cause: "ECONNRESET",
      expected: "PROVIDER_CONNECTION_FAILED",
      attempts: 3,
    },
    {
      cause: "UND_ERR_CONNECT_TIMEOUT",
      expected: "PROVIDER_TIMEOUT",
      attempts: 3,
    },
  ];
  for (const scenario of cases) {
    let calls = 0;
    await assert.rejects(
      fetchOCM(
        "private-fixture-key",
        22,
        73,
        5,
        async () => {
          calls++;
          throw new TypeError("request containing private-fixture-key failed", {
            cause: Object.assign(new Error("transport failure"), {
              code: scenario.cause,
            }),
          });
        },
        "IN",
        async () => {},
      ),
      (error: unknown) => {
        assert.ok(error instanceof ProviderError);
        assert.equal(error.code, scenario.expected);
        assert.ok(!String(error).includes("private-fixture-key"));
        return true;
      },
    );
    assert.equal(calls, scenario.attempts);
  }
});
test("oversized provider responses are rejected even without Content-Length", async () => {
  await assert.rejects(
    fetchOCM(
      "key",
      22,
      73,
      5,
      async () => new Response("x".repeat(2000001)),
      "IN",
      async () => {},
    ),
    /PROVIDER_RESPONSE_TOO_LARGE/,
  );
});
test("server provider cache avoids duplicate requests and changes keys when a region changes", async () => {
  const values = new Map<string, Response>();
  let calls = 0;
  const cache = {
    match: async (req: Request) => values.get(req.url)?.clone(),
    put: async (req: Request, res: Response) => {
      values.set(req.url, res);
    },
  };
  const loader = async () => {
    calls++;
    return [];
  };
  const r = { id: "fixture", latitude: 22, longitude: 73, radius_km: 10 };
  assert.equal((await cachedOCM("key", r, cache, loader)).cached, false);
  assert.equal((await cachedOCM("key", r, cache, loader)).cached, true);
  assert.equal(calls, 1);
  await cachedOCM("key", { ...r, latitude: 23 }, cache, loader);
  assert.equal(calls, 2);
});
test("station normalization removes unsafe links and does not trust unreviewed connector provenance", () => {
  const s = normalizeStation({
    ...site,
    source_url: "javascript:alert(1)",
    opening_schedule: undefined,
    connectors: [{ ...site.connectors[0], capability: wired() }],
  })!;
  assert.equal(s.source_url, "");
  assert.equal(s.connectors[0].capability?.provenance, "unknown");
});
test("geographic and private-filter validation rejects partial bounds, empty coordinates and invalid ranges", () => {
  for (const query of [
    { lat: "", lon: "" },
    { west: 70 },
    { south: 23, north: 22, west: 70, east: 80 },
    { min_power: 100, max_power: 5 },
    { compatibility: "compatible" },
    { favorites: "maybe" },
    { country: "IND" },
  ])
    assert.equal(
      stationQuery.safeParse(query).success,
      false,
      JSON.stringify(query),
    );
  assert.equal(
    stationQuery.safeParse({ west: 170, east: -170, south: -10, north: 10 })
      .success,
    true,
  );
});
test("scheduled imports skip safely without explicit opt-in and server-only credentials", async () => {
  assert.deepEqual(await runStationSchedule({} as never), {
    skipped: true,
    reason: "SCHEDULE_NOT_CONFIGURED",
  });
});
test("review evidence compares timestamps by instant and fails closed on conflicts", () => {
  const cap = wired(),
    source = cap.source_references[0];
  const good = normalizeStation({
    ...site,
    connectors: [
      {
        ...site.connectors[0],
        capability: cap,
        spec_reviewed_at: source.verified_at!.replace(".000Z", "+00:00"),
        source_url: source.reference,
      },
    ],
  })!;
  assert.equal(good.connectors[0].capability?.provenance, "verified");
  const bad = normalizeStation({
    ...site,
    connectors: [
      {
        ...site.connectors[0],
        mode: "DC",
        capability: cap,
        spec_reviewed_at: source.verified_at,
        source_url: source.reference,
      },
    ],
  })!;
  assert.equal(bad.connectors[0].capability?.provenance, "unknown");
  assert.ok(bad.source_conflicts?.length);
});
test("incremental OCM requests preserve an overlapping source checkpoint", async () => {
  let requested = "";
  await fetchOCM(
    "key",
    22,
    73,
    10,
    async (input) => {
      requested = String(input);
      return new Response("[]");
    },
    "IN",
    async () => {},
    "2026-11-18T10:00:00Z",
  );
  assert.equal(
    new URL(requested).searchParams.get("modifiedsince"),
    "2026-11-18T09:55:00.000Z",
  );
});
test("open-data marker without a license description still requires source review", () => {
  const row = normalizeOCM([
    {
      ID: 1,
      AddressInfo: { Title: "TEST", Latitude: 22, Longitude: 73 },
      DataProvider: { IsOpenDataLicensed: true },
    },
  ])[0];
  assert.equal(row.license_review_required, true);
});
