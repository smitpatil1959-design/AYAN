import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { databaseTransport } from "./fixtures/postgrest-db";
import { vdyutFixture } from "./fixtures/vdyut";
import { refreshVdyut } from "../worker/vdyut-service";
test("concurrent refreshes share one claim; provider failure cannot renew saved observations", async () => {
  const original = globalThis.fetch,
    originalNow = Date.now;
  let requests = 0,
    failing = false;
  const data = vdyutFixture();
  const fixture = await databaseTransport({}, async (url) => {
    assert.ok(String(url).startsWith("https://api.vdyut.in/ocpi/2.2.1/"));
    requests++;
    return failing
      ? new Response(null, { status: 503 })
      : Response.json(
          {
            status_code: 1000,
            timestamp: data.snapshot,
            data: String(url).includes("locations?")
              ? data.locations
              : data.tariffs,
          },
          { headers: { "X-Total-Count": "1" } },
        );
  });
  try {
    await fixture.db.exec(
      await readFile(
        new URL("../docs/migrations/vdyut_operator_feed.sql", import.meta.url),
        "utf8",
      ),
    );
    globalThis.fetch = fixture.transport;
    const env = {
      SUPABASE_URL: "https://database.fixture.invalid",
      SUPABASE_PUBLISHABLE_KEY: "fixture-public",
      SUPABASE_SERVICE_ROLE_KEY: "fixture-server-only",
      ALLOWED_ORIGINS: "",
      VDYUT_FEED_ENABLED: "true",
      API_RATE_LIMITER: { limit: async () => ({ success: true }) },
    };
    const results = await Promise.all(
      Array.from({ length: 8 }, () => refreshVdyut(env)),
    );
    assert.ok(results.every((r) => r?.state === "updated"));
    assert.equal(requests, 2);
    const before = (
      await fixture.db.query<{ observed_at: string }>(
        "select max(observed_at)::text observed_at from public.station_status_observations",
      )
    ).rows[0].observed_at;
    await fixture.db.exec(
      "update public.data_providers set last_attempt_at=now()-interval '2 minutes' where id='vdyut'",
    );
    const clock = originalNow() + 61000;
    Date.now = () => clock;
    failing = true;
    assert.equal((await refreshVdyut(env))?.state, "unavailable");
    const after = (
      await fixture.db.query<{ observed_at: string }>(
        "select max(observed_at)::text observed_at from public.station_status_observations",
      )
    ).rows[0].observed_at;
    assert.equal(after, before);
  } finally {
    globalThis.fetch = original;
    Date.now = originalNow;
    await fixture.db.close();
  }
});
