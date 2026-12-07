import { test } from "node:test";
import assert from "node:assert/strict";
import { RoutingProvider, routingConfig } from "../worker/routing-provider";
import { checkJourneySnapshot } from "../worker/routes/saferoute";
import type { Env } from "../worker/env";
import { tripInput } from "./fixtures/saferoute";
const env = () =>
  ({
    ORS_USE_AUTHORIZED: "true",
    ORS_API_KEY: crypto.randomUUID(),
  }) as Env["Bindings"];
async function mocked(fn: typeof fetch, run: () => Promise<void>) {
  const old = globalThis.fetch;
  globalThis.fetch = fn;
  try {
    await run();
  } finally {
    globalThis.fetch = old;
  }
}
const road = (p: RoutingProvider) =>
  p.road(
    0,
    1,
    tripInput.start,
    tripInput.destination,
    "driving-car",
    tripInput,
    "car",
  );
test("Current hosted routing and Pelias geocoding use their separate HeiGIT service paths", async () => {
  const config = env(),
    urls: string[] = [];
  await mocked(
    async (input, init) => {
      const url = String(input);
      urls.push(url);
      assert.equal(
        new Headers(init?.headers).get("Authorization"),
        config.ORS_API_KEY,
      );
      if (url.includes("/pelias/v1/"))
        assert.equal(
          new Headers(init?.headers).get("Accept"),
          "application/json",
        );
      else
        assert.equal(
          new Headers(init?.headers).get("Accept"),
          "application/geo+json",
        );
      if (url.includes("/pelias/v1/"))
        return Response.json({
          features: [
            {
              geometry: { coordinates: [73, 22] },
              properties: { label: "TEST PLACE" },
            },
          ],
        });
      const body = JSON.parse(String(init?.body));
      return Response.json({
        features: [
          {
            geometry: { type: "LineString", coordinates: body.coordinates },
            properties: { summary: { distance: 200000, duration: 10000 } },
          },
        ],
      });
    },
    async () => {
      const p = new RoutingProvider(config);
      await road(p);
      assert.equal((await p.locations("TEST PLACE"))[0].label, "TEST PLACE");
    },
  );
  assert.equal(
    urls[0],
    "https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson",
  );
  assert.equal(
    urls[1],
    "https://api.heigit.org/pelias/v1/search?text=TEST%20PLACE&size=5",
  );
  assert.equal(
    routingConfig({ ...config, ORS_BASE_URL: "https://api.heigit.org/" }).base,
    "https://api.heigit.org/openrouteservice",
  );
  assert.throws(
    () => routingConfig({ ...config, ORS_API_KEY: undefined }),
    /ROUTING_NOT_CONFIGURED/,
  );
});
test("Detailed geometry and saved UTF-8 snapshots are bounded before memory or database limits", async () => {
  const coordinates = Array.from({ length: 50000 }, (_, i) =>
    i === 49999 ? [74.5, 22] : [73, 22],
  );
  await mocked(
    async () =>
      Response.json({
        features: [
          {
            geometry: { type: "LineString", coordinates },
            properties: { summary: { distance: 200000, duration: 10000 } },
          },
        ],
      }),
    async () => {
      const p = new RoutingProvider(env());
      for (let i = 0; i < 3; i++) assert.ok(await road(p));
      await assert.rejects(road(p), /ROUTING_GEOMETRY_BUDGET/);
    },
  );
  assert.throws(
    () => checkJourneySnapshot({ name: "界".repeat(500001) }),
    /JOURNEY_TOO_LARGE/,
  );
  assert.deepEqual(checkJourneySnapshot({ small: true }), { small: true });
});
test("Routing requires explicit authorized configuration and never falls back to a public demo", () => {
  assert.throws(
    () => routingConfig({} as Env["Bindings"]),
    /ROUTING_NOT_CONFIGURED/,
  );
  assert.throws(
    () => routingConfig({ ...env(), ORS_API_KEY: undefined }),
    /ROUTING_NOT_CONFIGURED/,
  );
  assert.throws(
    () => routingConfig({ ...env(), ORS_BASE_URL: "http://insecure.invalid" }),
    /ROUTING_NOT_CONFIGURED/,
  );
});

test("Missing routing endpoints are service failures rather than user-input errors", async () => {
  for (const response of [
    new Response("Not Found", { status: 404 }),
    Response.json({ message: "Not found" }, { status: 404 }),
  ]) {
    await mocked(
      async () => response,
      async () => {
        await assert.rejects(road(new RoutingProvider(env())), (error) => {
          const value = error as { status: number; message: string };
          assert.equal(value.status, 503);
          assert.match(value.message, /ROUTING_ENDPOINT_UNAVAILABLE/);
          return true;
        });
      },
    );
  }
});
test("Routing sends server authorization, uses actual road summaries and reuses a bounded cache", async () => {
  let count = 0;
  const config = env();
  await mocked(
    async (_url, init) => {
      count++;
      assert.equal(
        new Headers(init?.headers).get("Authorization"),
        config.ORS_API_KEY,
      );
      assert.equal(init?.redirect, "manual");
      const body = JSON.parse(String(init?.body));
      assert.equal(body.preference, "fastest");
      assert.deepEqual(body.coordinates, [
        [73, 22],
        [74.5, 22],
      ]);
      return Response.json({
        features: [
          {
            geometry: { type: "LineString", coordinates: body.coordinates },
            properties: { summary: { distance: 200000, duration: 10000 } },
          },
        ],
      });
    },
    async () => {
      const p = new RoutingProvider(config),
        r = await road(p);
      assert.equal(r?.distance_m, 200000);
      assert.equal((await road(p))?.duration_s, 10000);
      assert.equal(count, 1);
    },
  );
});
test("Routing rejects redirects, credentials/quota failures, fabricated response shapes and distant snapped endpoints", async () => {
  for (const [response, code] of [
    [
      new Response(null, {
        status: 302,
        headers: { Location: "https://example.invalid" },
      }),
      "ROUTING_REDIRECT",
    ],
    [new Response(null, { status: 403 }), "ROUTING_AUTHORIZATION"],
    [new Response(null, { status: 429 }), "ROUTING_RATE_LIMIT"],
    [Response.json({ distance: 123 }), "ROUTING_RESPONSE_INVALID"],
    [
      Response.json({
        features: [
          {
            geometry: {
              type: "LineString",
              coordinates: [
                [0, 0],
                [1, 1],
              ],
            },
            properties: { summary: { distance: 20, duration: 1 } },
          },
        ],
      }),
      "ROUTING_ENDPOINT_MISMATCH",
    ],
  ] as const) {
    await mocked(
      async () => response,
      async () => {
        await assert.rejects(
          road(new RoutingProvider(env())),
          new RegExp(code),
        );
      },
    );
  }
});
test("Routing has no straight-line fallback for unroutable points, rejects oversized payloads and network failures", async () => {
  await mocked(
    async () => Response.json({ error: { code: 2009 } }, { status: 404 }),
    async () => {
      assert.equal(await road(new RoutingProvider(env())), null);
    },
  );
  await mocked(
    async () => new Response(" ".repeat(2000001)),
    async () => {
      await assert.rejects(
        road(new RoutingProvider(env())),
        /ROUTING_RESPONSE_LIMIT/,
      );
    },
  );
  await mocked(
    async () => {
      throw new Error("secret upstream address");
    },
    async () => {
      await assert.rejects(
        road(new RoutingProvider(env())),
        /ROUTING_UNAVAILABLE/,
      );
    },
  );
});
test("Heavy restrictions and limited vehicle highway avoidance reach the real provider request", async () => {
  const bodies: any[] = [];
  await mocked(
    async (_url, init) => {
      const b = JSON.parse(String(init?.body));
      bodies.push(b);
      return Response.json({
        features: [
          {
            geometry: { type: "LineString", coordinates: b.coordinates },
            properties: { summary: { distance: 200000, duration: 10000 } },
          },
        ],
      });
    },
    async () => {
      const p = new RoutingProvider(env());
      await p.road(
        0,
        1,
        tripInput.start,
        tripInput.destination,
        "driving-hgv",
        {
          ...tripInput,
          heavy: { height: 3, width: 2, length: 6, weight: 8, axleload: 4 },
        },
        "bus",
      );
      await p.road(
        0,
        1,
        tripInput.start,
        tripInput.destination,
        "driving-car",
        tripInput,
        "limited",
      );
      assert.equal(bodies[0].options.vehicle_type, "bus");
      assert.equal(bodies[0].options.profile_params.restrictions.weight, 8);
      assert.deepEqual(bodies[1].options.avoid_features, ["highways"]);
    },
  );
});
