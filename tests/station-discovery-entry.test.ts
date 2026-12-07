import { test } from "node:test";
import assert from "node:assert/strict";
import { app } from "../worker/index";
import {
  stationSearchText,
  stationSearchScope,
} from "../shared/station-search";
import { stationQuery } from "../shared/stations";
const env = {
  SUPABASE_URL: "",
  SUPABASE_PUBLISHABLE_KEY: "",
  ALLOWED_ORIGINS: "http://127.0.0.1:5173",
  API_RATE_LIMITER: { limit: async () => ({ success: true }) },
};
test("Bare backend origin explains API entry points without pretending to be the frontend", async () => {
  const response = await app.request("/", {}, env),
    body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.data.health, "/api/health");
  assert.equal(body.data.stations, "/api/stations");
  assert.equal((await app.request("/missing", {}, env)).status, 404);
  assert.equal(
    (await app.request("/api/this-route-does-not-exist", {}, env)).status,
    401,
  );
});
test("City coordinates resolved by the place service retain explicit geography", () => {
  const value = stationSearchScope(
    stationQuery.parse({
      lat: 28.63,
      lon: 77.22,
      place_id: "R:1942586",
      radius: 30,
    }),
  );
  assert.equal(value.lat, 28.63);
  assert.equal(value.lon, 77.22);
  assert.equal(value.place_id, "R:1942586");
  assert.equal(value.q, "");
  assert.equal(stationSearchText("  Anand  "), "Anand");
});
