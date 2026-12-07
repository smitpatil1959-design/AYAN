import { test } from "node:test";
import assert from "node:assert/strict";
import {
  loadJourneyCorridor,
  selectJourneySites,
  journeyRoadPairs,
} from "../worker/journey-corridor";
import { tripResult } from "./fixtures/saferoute";
import { costStation } from "./fixtures/truecost";
import type { Station } from "../shared/stations";

const edge = () => ({
  ...tripResult().routes[0].legs[0],
  coordinates: [
    [73, 22],
    [78, 28],
  ] as [number, number][],
});
const site = (id: string, longitude: number, latitude: number) =>
  ({ ...costStation(1), id, latitude, longitude }) as Station;
test("Planner hydrates sources before discovery, and new source stations enter the same plan", async () => {
  const events: string[] = [];
  let hydrated = false;
  const result = await loadJourneyCorridor(
    [edge()],
    async () => {
      events.push("refresh");
      hydrated = true;
      return { state: "updated", message: "TEST" };
    },
    async () => {
      events.push("scan");
      assert.ok(hydrated);
      return [site("middle", 75.5, 25), site("off-road", 73.1, 27)];
    },
    new AbortController().signal,
  );
  assert.ok(events.indexOf("scan") > events.lastIndexOf("refresh"));
  assert.deepEqual(
    result.stations.map((s) => s.station.id),
    ["middle"],
  );
});
test("Source outages preserve cached candidates and make coverage uncertainty explicit", async () => {
  const result = await loadJourneyCorridor(
    [edge()],
    async () => {
      throw new Error("TEST source outage");
    },
    async () => [site("cached", 75.5, 25)],
    new AbortController().signal,
  );
  assert.equal(result.limited, true);
  assert.equal(result.stations.length, 1);
  assert.ok(result.warnings.length);
});
test("Alternative-road source budgets retain coverage near both ends of long trips", async () => {
  const areas: { lat: number; lon: number }[] = [];
  await loadJourneyCorridor(
    [
      {
        ...edge(),
        coordinates: [
          [73, 22],
          [77, 30],
        ],
      },
      {
        ...edge(),
        coordinates: [
          [73.2, 22],
          [77.2, 30],
        ],
      },
    ],
    async (p) => {
      areas.push(p);
      return { state: "cached", message: "TEST" };
    },
    async () => [],
    new AbortController().signal,
  );
  assert.ok(areas.length <= 12);
  assert.ok(areas.some((p) => p.lat < 23));
  assert.ok(areas.some((p) => p.lat > 29));
});
test("Cancellation prevents further discovery and provider calls", async () => {
  const controller = new AbortController();
  let scans = 0;
  await assert.rejects(
    loadJourneyCorridor(
      [edge()],
      async () => {
        controller.abort();
        return undefined;
      },
      async () => {
        scans++;
        return [];
      },
      controller.signal,
    ),
    { name: "AbortError" },
  );
  assert.equal(scans, 0);
});
test("Candidates cover the whole road, remain deterministic and do not mutate the input", () => {
  const all = Array.from({ length: 100 }, (_, i) => ({
    station: { id: String(i) },
    near: i % 3,
    progress: i / 100,
  }));
  const before = JSON.stringify(all),
    result = selectJourneySites(all);
  assert.equal(result.length, 10);
  assert.ok(result[0].progress < 0.1);
  assert.ok(result.at(-1)!.progress >= 0.9);
  assert.deepEqual(selectJourneySites([...all].reverse()), result);
  assert.equal(JSON.stringify(all), before);
});
test("Ten-stop graphs keep every candidate connected while fitting the road budget", () => {
  for (let n = 0; n <= 10; n++) {
    const pairs = journeyRoadPairs(n),
      seen = new Set([0]);
    for (let i = 0; i < 12; i++)
      for (const p of pairs) if (seen.has(p.from)) seen.add(p.to);
    if (n) assert.ok(seen.has(n + 1));
    assert.ok(pairs.length + 2 <= 24);
    assert.equal(
      new Set(pairs.map((p) => `${p.from}:${p.to}`)).size,
      pairs.length,
    );
  }
  assert.throws(() => journeyRoadPairs(11));
});
test("Truncated station pages and non-India coverage remain explicitly limited", async () => {
  const data = await loadJourneyCorridor(
    [edge()],
    async () => ({ state: "cached", message: "TEST" }),
    async () => Array.from({ length: 100 }, () => site("same", 75.5, 25)),
    new AbortController().signal,
  );
  assert.equal(data.limited, true);
  assert.equal(data.stations.length, 1);
  const outside = await loadJourneyCorridor(
    [
      {
        ...edge(),
        coordinates: [
          [0, 0],
          [1, 1],
        ],
      },
    ],
    async () => {
      throw new Error("Must not refresh outside supported coverage");
    },
    async () => [],
    new AbortController().signal,
  );
  assert.equal(outside.limited, true);
  assert.equal(outside.areas, 0);
});
