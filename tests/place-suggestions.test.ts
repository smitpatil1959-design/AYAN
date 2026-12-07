import { test } from "node:test";
import assert from "node:assert/strict";
import { schedulePlaceSuggestions } from "../src/features/saferoute/placeSuggestions";
import type {
  PlaceCache,
  SuggestionState,
} from "../src/features/saferoute/placeSuggestions";
import type { JourneyPoint } from "../shared/saferoute";

const place = { label: "TEST Vadodara, Gujarat, India", lat: 22.3, lon: 73.2 };
const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

test("malformed place responses become recoverable errors without caching invalid coordinates", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const cache: PlaceCache = new Map();
  const states: SuggestionState[] = [];
  for (const response of [
    null,
    {},
    [null],
    [{ ...place, lat: 999 }],
    [{ ...place, label: "" }],
  ]) {
    schedulePlaceSuggestions(
      "Vadodara",
      async () => response,
      (s) => states.push(s),
      cache,
    );
    t.mock.timers.tick(450);
    await flush();
    assert.equal(states.at(-1)?.status, "error");
    assert.deepEqual(states.at(-1)?.places, []);
    assert.equal(
      states.at(-1)?.error,
      "Place suggestions are unavailable. Please try again.",
    );
    assert.equal(cache.size, 0);
  }
  schedulePlaceSuggestions(
    "Vadodara",
    async () => [place],
    (s) => states.push(s),
    cache,
  );
  t.mock.timers.tick(450);
  await flush();
  assert.equal(states.at(-1)?.status, "success");
  assert.deepEqual(states.at(-1)?.places, [place]);
});

test("typeahead starts at two characters after a typing delay, never on each keystroke", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let calls = 0;
  const updates: SuggestionState[] = [];
  const read = async (query: string) => {
    calls++;
    assert.equal(query, "Va");
    return [place];
  };
  const cache: PlaceCache = new Map();
  schedulePlaceSuggestions("V", read, (s) => updates.push(s), cache);
  t.mock.timers.tick(1000);
  assert.equal(calls, 0);
  assert.equal(updates.at(-1)?.status, "idle");
  schedulePlaceSuggestions("  Va  ", read, (s) => updates.push(s), cache);
  t.mock.timers.tick(449);
  assert.equal(calls, 0);
  t.mock.timers.tick(1);
  await flush();
  assert.equal(calls, 1);
  assert.deepEqual(updates.at(-1)?.places, [place]);
});

test("rapid typing cancels scheduled queries and aborts an in-flight query", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const seen: string[] = [];
  let signal: AbortSignal | undefined;
  const read = (query: string, next: AbortSignal) => {
    signal = next;
    seen.push(query);
    return new Promise<JourneyPoint[]>(() => {});
  };
  const cache: PlaceCache = new Map();
  const cancel = schedulePlaceSuggestions("Va", read, () => {}, cache);
  cancel();
  t.mock.timers.tick(1000);
  assert.deepEqual(seen, []);
  const stop = schedulePlaceSuggestions("Vad", read, () => {}, cache);
  t.mock.timers.tick(450);
  assert.deepEqual(seen, ["Vad"]);
  stop();
  assert.equal(signal?.aborted, true);
});

test("a slow old response cannot overwrite or cache newer suggestions", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let finishOld!: (value: JourneyPoint[]) => void;
  const updates: SuggestionState[] = [];
  const cache: PlaceCache = new Map();
  const stop = schedulePlaceSuggestions(
    "Va",
    () =>
      new Promise((resolve) => {
        finishOld = resolve;
      }),
    (s) => updates.push(s),
    cache,
  );
  t.mock.timers.tick(450);
  stop();
  schedulePlaceSuggestions(
    "Dhule",
    async () => [place],
    (s) => updates.push(s),
    cache,
  );
  t.mock.timers.tick(450);
  await flush();
  const last = updates.at(-1);
  finishOld([{ label: "STALE TEST", lat: 22, lon: 73 }]);
  await flush();
  assert.equal(updates.at(-1), last);
  assert.equal(last?.query, "Dhule");
  assert.equal(cache.has("Va"), false);
});

test("repeated queries reuse the field cache; expired queries fetch again", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let calls = 0;
  const read = async () => {
    calls++;
    return [place];
  };
  const cache: PlaceCache = new Map();
  schedulePlaceSuggestions("Vadodara", read, () => {}, cache);
  t.mock.timers.tick(450);
  await flush();
  const states: SuggestionState[] = [];
  schedulePlaceSuggestions("Vadodara", read, (s) => states.push(s), cache);
  assert.equal(calls, 1);
  assert.equal(states.at(-1)?.status, "success");
  cache.get("Vadodara")!.expires = 0;
  schedulePlaceSuggestions("Vadodara", read, () => {}, cache);
  t.mock.timers.tick(450);
  await flush();
  assert.equal(calls, 2);
});

test("provider errors and missing results are distinct, and cancellation produces no error", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const states: SuggestionState[] = [];
  const cache: PlaceCache = new Map();
  schedulePlaceSuggestions(
    "Unknown",
    async () => [],
    (s) => states.push(s),
    cache,
  );
  t.mock.timers.tick(450);
  await flush();
  assert.equal(states.at(-1)?.status, "success");
  assert.deepEqual(states.at(-1)?.places, []);
  schedulePlaceSuggestions(
    "Failure",
    async () => {
      throw new Error("TEST source unavailable");
    },
    (s) => states.push(s),
    cache,
  );
  t.mock.timers.tick(450);
  await flush();
  assert.equal(states.at(-1)?.status, "error");
  assert.equal(states.at(-1)?.error, "TEST source unavailable");
  let fail!: (error: Error) => void;
  const cancel = schedulePlaceSuggestions(
    "Abort",
    () =>
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
    (s) => states.push(s),
    cache,
  );
  t.mock.timers.tick(450);
  cancel();
  const count = states.length;
  fail(new Error("Aborted"));
  await flush();
  assert.equal(states.length, count);
});

test("start and destination have independent timers and bounded ephemeral caches", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const start: PlaceCache = new Map();
  const destination: PlaceCache = new Map();
  for (let i = 0; i < 32; i++)
    start.set(`TEST-${i}`, { expires: Date.now() + 10000, places: [place] });
  schedulePlaceSuggestions(
    "Vadodara",
    async () => [place],
    () => {},
    start,
  );
  schedulePlaceSuggestions(
    "Dhule",
    async () => [place],
    () => {},
    destination,
  );
  t.mock.timers.tick(450);
  await flush();
  assert.equal(start.size, 32);
  assert.equal(start.has("TEST-0"), false);
  assert.equal(start.has("Vadodara"), true);
  assert.equal(destination.has("Dhule"), true);
  assert.equal(destination.has("Vadodara"), false);
});
