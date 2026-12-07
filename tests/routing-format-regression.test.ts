import { test } from "node:test";
import assert from "node:assert/strict";
import { RoutingProvider } from "../worker/routing-provider";
import type { Env } from "../worker/env";
import { tripInput } from "./fixtures/saferoute";
const bindings = () =>
  ({
    ORS_USE_AUTHORIZED: "true",
    ORS_API_KEY: crypto.randomUUID(),
  }) as Env["Bindings"];
const run = (p: RoutingProvider) =>
  p.road(
    0,
    1,
    tripInput.start,
    tripInput.destination,
    "driving-car",
    tripInput,
    "car",
  );

test("GeoJSON road requests negotiate GeoJSON, including shortest preference", async () => {
  const original = globalThis.fetch;
  let count = 0;
  globalThis.fetch = async (_input, init) => {
    count++;
    const accept = new Headers(init?.headers).get("Accept");
    if (accept !== "application/geo+json")
      return Response.json(
        {
          error: {
            code: 2007,
            message: "This response format is not supported",
          },
        },
        { status: 406 },
      );
    const body = JSON.parse(String(init?.body));
    return Response.json(
      {
        features: [
          {
            geometry: { type: "LineString", coordinates: body.coordinates },
            properties: { summary: { distance: 403675.5, duration: 16544.5 } },
          },
        ],
      },
      { headers: { "Content-Type": "application/geo+json" } },
    );
  };
  try {
    const provider = new RoutingProvider(bindings());
    assert.equal((await run(provider))?.distance_m, 403675.5);
    assert.ok(
      await provider.road(
        0,
        1,
        tripInput.start,
        tripInput.destination,
        "driving-car",
        tripInput,
        "car",
        "shortest",
      ),
    );
    assert.equal(count, 2);
  } finally {
    globalThis.fetch = original;
  }
});
test("Provider media-type failures are service errors, not bad-location advice", async () => {
  const original = globalThis.fetch;
  try {
    for (const response of [
      new Response("unsupported media", { status: 406 }),
      new Response("unsupported request type", { status: 415 }),
      Response.json({ error: { code: 2007 } }, { status: 400 }),
    ]) {
      globalThis.fetch = async () => response;
      await assert.rejects(run(new RoutingProvider(bindings())), (error) => {
        assert.equal((error as { status: number }).status, 503);
        assert.match((error as Error).message, /ROUTING_FORMAT_REJECTED/);
        assert.doesNotMatch(
          (error as Error).message,
          /Check the inputs or use a shorter journey/,
        );
        return true;
      });
    }
  } finally {
    globalThis.fetch = original;
  }
});
test("Actual provider limit errors remain explicit instead of silently dropping restrictions", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () =>
    Response.json({ error: { code: 2004 } }, { status: 400 });
  try {
    await assert.rejects(
      run(new RoutingProvider(bindings())),
      /ROUTING_LIMIT_EXCEEDED/,
    );
  } finally {
    globalThis.fetch = original;
  }
});
