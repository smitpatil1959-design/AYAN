import { test } from "node:test";
import assert from "node:assert/strict";
import { app } from "../worker/index";
import { pointSchema } from "../shared/saferoute";

const env = {
  SUPABASE_URL: "https://trip-places-fixture.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "fixture-public-only",
  ALLOWED_ORIGINS: "http://127.0.0.1:5173",
  API_RATE_LIMITER: { limit: async () => ({ success: true }) },
};
const user = "11111111-1111-4111-8111-111111111111";
const headers = { Authorization: "Bearer synthetic-test-token" };
const feature = (name: string | undefined, countrycode = "IN", extra = {}) => ({
  type: "Feature",
  geometry: { type: "Point", coordinates: [73.2, 22.3] },
  properties: {
    name,
    countrycode,
    osm_id: 12345,
    osm_type: "N",
    state: "Gujarat",
    ...extra,
  },
});
async function mocked(
  run: (queries: string[]) => Promise<void>,
  source: () => Response,
) {
  const original = globalThis.fetch;
  const queries: string[] = [];
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    if (
      url.hostname === "trip-places-fixture.supabase.co" &&
      url.pathname === "/auth/v1/user"
    )
      return Response.json({
        id: user,
        aud: "authenticated",
        role: "authenticated",
        app_metadata: {},
        user_metadata: {},
        created_at: "2026-12-02T00:00:00Z",
      });
    assert.equal(url.hostname, "photon.komoot.io");
    assert.equal(url.searchParams.get("countrycode"), "IN");
    assert.equal(url.searchParams.get("bbox"), "68,6,98,38");
    assert.equal(new Headers(init?.headers).get("Authorization"), null);
    assert.equal(new Headers(init?.headers).get("apikey"), null);
    assert.equal(init?.redirect, "manual");
    queries.push(url.searchParams.get("q")!);
    return source();
  };
  try {
    await run(queries);
  } finally {
    globalThis.fetch = original;
  }
}
const search = (q: string, authorized = true) =>
  app.request(
    `/api/saferoute/locations?q=${encodeURIComponent(q)}`,
    { headers: authorized ? headers : {} },
    env,
  );

test("authenticated two-character trip search works without a routing key and excludes foreign results", async () => {
  await mocked(
    async (queries) => {
      const response = await search("Va");
      assert.equal(response.status, 200);
      const { data } = await response.json();
      assert.deepEqual(data, [
        { label: "Vadodara, Gujarat, India", lat: 22.3, lon: 73.2 },
      ]);
      assert.equal(pointSchema.safeParse(data[0]).success, true);
      assert.deepEqual(queries, ["Va"]);
      await search("Va");
      assert.equal(queries.length, 1);
      assert.equal((await search("x")).status, 400);
      assert.equal((await search(" ")).status, 400);
      assert.equal((await search("x".repeat(181))).status, 400);
      assert.equal((await search("Va", false)).status, 401);
    },
    () =>
      Response.json({
        features: [
          feature("Vadodara"),
          feature("Foreign test", "US", { osm_id: 999 }),
        ],
      }),
  );
});

test("India locality and street suggestions preserve sourced context and support Indian-script queries", async () => {
  await mocked(
    async (queries) => {
      const response = await search("મકરપુરા");
      assert.equal(response.status, 200);
      const { data } = await response.json();
      assert.equal(data[0].label, "Makarpura, Vadodara, Gujarat, India");
      assert.equal(data[1].label, "7 Test Road, Vadodara, Gujarat, India");
      assert.equal(data.length, 2);
      assert.deepEqual(queries, ["મકરપુરા"]);
    },
    () =>
      Response.json({
        features: [
          feature("Makarpura", "in", { city: "Vadodara", county: "Vadodara" }),
          feature(undefined, "IN", {
            osm_id: 555,
            street: "Test Road",
            housenumber: "7",
            city: "Vadodara",
          }),
          feature(undefined, "IN", { osm_id: 556 }),
        ],
      }),
  );
});

test("empty trip results and upstream outages are honest and never leak source response details", async () => {
  await mocked(
    async () => {
      const response = await search("TripUnknownFixture");
      assert.equal(response.status, 200);
      assert.deepEqual((await response.json()).data, []);
    },
    () => Response.json({ features: [] }),
  );
  await mocked(
    async () => {
      const response = await search("TripFailureFixture");
      assert.equal(response.status, 503);
      const text = await response.text();
      assert.match(text, /PLACE_SEARCH_UNAVAILABLE/);
      assert.doesNotMatch(text, /PRIVATE_SOURCE_FIXTURE/);
    },
    () => new Response("PRIVATE_SOURCE_FIXTURE", { status: 503 }),
  );
});

test("long source names remain selectable within the saved journey label limit", async () => {
  await mocked(
    async () => {
      const response = await search("TripLongNameFixture");
      assert.equal(response.status, 200);
      const { data } = await response.json();
      assert.equal(data.length, 1);
      assert.equal(data[0].label, "TEST " + "A".repeat(175));
      assert.equal(pointSchema.safeParse(data[0]).success, true);
    },
    () => Response.json({ features: [feature("TEST " + "A".repeat(175))] }),
  );
});
