import { test } from "node:test";
import assert from "node:assert/strict";
import { RoutingProvider } from "../worker/routing-provider";
import { tripInput } from "./fixtures/saferoute";
import type { Env } from "../worker/env";
test("One driver's cancellation does not cancel another driver's identical road request", async () => {
  const original = globalThis.fetch,
    firstController = new AbortController();
  const env = {
    ORS_USE_AUTHORIZED: "true",
    ORS_API_KEY: crypto.randomUUID(),
  } as Env["Bindings"];
  let requests = 0;
  globalThis.fetch = async (_url, init) => {
    requests++;
    const coordinates = JSON.parse(String(init?.body)).coordinates;
    if (requests === 1)
      return new Promise<Response>((_resolve, reject) =>
        init?.signal?.addEventListener(
          "abort",
          () => reject(new DOMException("TEST cancelled", "AbortError")),
          { once: true },
        ),
      );
    return Response.json({
      features: [
        {
          geometry: { type: "LineString", coordinates },
          properties: { summary: { distance: 200000, duration: 10000 } },
        },
      ],
    });
  };
  try {
    const a = new RoutingProvider(env, firstController.signal),
      b = new RoutingProvider(env, new AbortController().signal);
    const first = a.road(
      0,
      1,
      tripInput.start,
      tripInput.destination,
      "driving-car",
      tripInput,
      "car",
    );
    const firstOutcome = first.then(
      (value) => ({ value }),
      () => ({ cancelled: true }),
    );
    await new Promise((resolve) => setImmediate(resolve));
    const second = b.road(
      0,
      1,
      tripInput.start,
      tripInput.destination,
      "driving-car",
      tripInput,
      "car",
    );
    await new Promise((resolve) => setImmediate(resolve));
    firstController.abort();
    assert.deepEqual(await firstOutcome, { cancelled: true });
    assert.equal((await second)?.distance_m, 200000);
    assert.equal(requests, 2);
  } finally {
    globalThis.fetch = original;
  }
});
