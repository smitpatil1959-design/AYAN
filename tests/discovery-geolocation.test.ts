import test from "node:test";
import assert from "node:assert/strict";
import { discoveryPosition, locationFailure } from "../src/lib/geolocation";

const now = Date.now();
function fix(overrides: Partial<GeolocationCoordinates> = {}, timestamp = now) {
  return {
    coords: {
      latitude: 22.3072,
      longitude: 73.1812,
      accuracy: 15,
      ...overrides,
    } as GeolocationCoordinates,
    timestamp,
  };
}
test("nearby discovery accepts a fresh accurate device fix without moving its coordinates", () => {
  assert.deepEqual(discoveryPosition(fix(), now), {
    lat: 22.3072,
    lon: 73.1812,
    accuracy: 15,
  });
  assert.ok(discoveryPosition(fix({ accuracy: 1000 }), now));
});
test("nearby discovery rejects malformed, old, future and coarse positions", () => {
  for (const coords of [
    { latitude: NaN },
    { latitude: 91 },
    { longitude: -181 },
    { longitude: Infinity },
    { accuracy: -1 },
    { accuracy: 1001 },
    { accuracy: NaN },
  ])
    assert.equal(discoveryPosition(fix(coords), now), null);
  for (const timestamp of [NaN, now - 30001, now + 5001])
    assert.equal(discoveryPosition(fix({}, timestamp), now), null);
});
test("location failures explain permission, timeout and device recovery", () => {
  assert.match(locationFailure(1), /denied.*browser settings/i);
  assert.match(locationFailure(3), /in time.*Retry/i);
  assert.match(locationFailure(2), /device location services/i);
});
