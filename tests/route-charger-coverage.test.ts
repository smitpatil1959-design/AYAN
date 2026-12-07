import { test } from "node:test";
import assert from "node:assert/strict";
import { loadRouteChargerCoverage } from "../src/features/saferoute/routeChargerCoverage";
import type { StationPage } from "../src/features/stations/data";
import type { Station } from "../shared/stations";

const samples = Array.from({ length: 5 }, (_, i) => ({ lat: 22 + i, lon: 73 }));
const signal = () => new AbortController().signal;
const page = (): StationPage => ({
  stations: [],
  pagination: {
    next_offset: null,
    scan_limited: false,
    scanned: 0,
    sort_scope: "TEST ONLY",
  },
  coverage: { state: "cached", message: "SYNTHETIC TEST SOURCE" },
});
const noWait = async () => {};

test("Source refresh uses bounded public geographic discovery with two concurrent requests", async () => {
  let active = 0,
    maxActive = 0,
    waits = 0;
  const progress: number[] = [],
    paths: string[] = [];
  const result = await loadRouteChargerCoverage(
    samples,
    signal(),
    async (path) => {
      paths.push(path);
      active++;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setImmediate(resolve));
      active--;
      return page();
    },
    (p) => progress.push(p.checked),
    async () => {
      waits++;
    },
  );
  assert.equal(result.failed, 0);
  assert.equal(maxActive, 2);
  assert.equal(waits, 2);
  assert.deepEqual(progress, [2, 4, 5]);
  for (const path of paths) {
    const u = new URL(path, "https://example.invalid");
    assert.equal(u.pathname, "/stations");
    assert.equal(u.searchParams.get("radius"), "50");
    assert.equal(u.searchParams.get("country"), "IN");
    assert.equal(u.searchParams.has("vehicle_id"), false);
    assert.equal(u.searchParams.has("key"), false);
  }
});
test("Failed source areas retain other real responses and report partial coverage", async () => {
  let index = 0;
  const result = await loadRouteChargerCoverage(
    samples.slice(0, 3),
    signal(),
    async () => {
      index++;
      if (index === 1) throw new Error("TEST network failure");
      const data = page();
      data.stations = [
        {
          id: "TEST_SITE",
          name: "TEST ONLY",
          latitude: 22,
          longitude: 73,
          private_extra: "must not copy",
        } as unknown as Station,
      ];
      if (index === 2) data.coverage!.state = "unavailable";
      return data;
    },
    () => {},
    noWait,
  );
  assert.equal(result.failed, 2);
  assert.equal(result.observed.length, 2);
  assert.equal("private_extra" in result.observed[0], false);
  assert.equal("private_extra" in result.details[0], false);
});
test("Truncated source and card pages are explicitly marked partial", async () => {
  const result = await loadRouteChargerCoverage(
    samples.slice(0, 1),
    signal(),
    async () => {
      const data = page();
      data.pagination.next_offset = 50;
      return data;
    },
    () => {},
    noWait,
  );
  assert.equal(result.limited, true);
});
test("Cancellation suppresses old route responses and stops later requests", async () => {
  const controller = new AbortController();
  let requests = 0,
    updates = 0;
  await assert.rejects(
    loadRouteChargerCoverage(
      samples,
      controller.signal,
      async () => {
        requests++;
        controller.abort();
        return page();
      },
      () => updates++,
      noWait,
    ),
    { name: "AbortError" },
  );
  assert.equal(requests, 2);
  assert.equal(updates, 0);
});
test("Refresh never exceeds twelve source areas and empty scope performs no requests", async () => {
  let requests = 0;
  const read = async () => {
    requests++;
    return page();
  };
  const result = await loadRouteChargerCoverage(
    Array.from({ length: 20 }, () => samples[0]),
    signal(),
    read,
    () => {},
    noWait,
  );
  assert.equal(requests, 12);
  assert.equal(result.limited, true);
  await loadRouteChargerCoverage([], signal(), read, () => {}, noWait);
  assert.equal(requests, 12);
});
