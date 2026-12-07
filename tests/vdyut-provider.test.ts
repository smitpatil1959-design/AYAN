import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeVdyut,
  fetchVdyut,
  VDYUT_ROOT,
} from "../worker/providers/vdyut";
import { vdyutFixture } from "./fixtures/vdyut";
import { operatorEnergyPrice } from "../shared/operator-feed";
import { tariffSchema } from "../shared/truecost";
test("CPO snapshots preserve gun identity, change time and unreviewed electrical evidence", () => {
  const f = vdyutFixture(),
    result = normalizeVdyut(f.locations, f.tariffs, f.snapshot, f.snapshot),
    guns = result.stations[0].evses;
  assert.equal(result.observed_at, f.snapshot);
  assert.deepEqual(
    guns.map((g) => g.status),
    ["AVAILABLE", "UNAVAILABLE"],
  );
  assert.notEqual(guns[0].source_updated_at, result.observed_at);
  assert.equal(guns[0].connectors[0].capability?.provenance, "unknown");
  assert.equal(guns[0].connectors[0].power_kw, 160);
});
test("operator prices preserve exclusive VAT and expire rather than double-count tax", () => {
  const f = vdyutFixture(),
    price = normalizeVdyut(f.locations, f.tariffs, f.snapshot, f.snapshot)
      .stations[0].evses[0].connectors[0].tariff!;
  const terms = {
    ...price.terms,
    connector_id: "11111111-1111-4111-8111-111111111111",
  };
  assert.ok(tariffSchema.safeParse(terms).success);
  assert.equal(terms.energy_step_wh, 1);
  const p = {
    ...terms,
    tariff_id: price.provider_tariff_id,
    source_updated_at: price.source_updated_at,
  };
  assert.equal(operatorEnergyPrice(p), "25.96");
  assert.equal(operatorEnergyPrice(p, Date.parse(terms.valid_until)), null);
});
test("stale/future snapshots, duplicate identities and other operators are rejected", () => {
  const now = Date.now(),
    f = vdyutFixture(now);
  for (const time of [
    new Date(now - 120000).toISOString(),
    new Date(now + 1000).toISOString(),
    "bad",
  ])
    assert.throws(() =>
      normalizeVdyut(f.locations, f.tariffs, time, f.snapshot, now),
    );
  assert.throws(() =>
    normalizeVdyut(
      [...f.locations, ...f.locations],
      f.tariffs,
      f.snapshot,
      f.snapshot,
    ),
  );
  assert.throws(() =>
    normalizeVdyut(
      [{ ...f.locations[0], party_id: "OTHER" }],
      f.tariffs,
      f.snapshot,
      f.snapshot,
    ),
  );
});
test("restricted, contradictory, missing and unsupported tariffs remain unpriced", () => {
  const f = vdyutFixture();
  for (const t of [
    {
      ...f.tariffs[0],
      elements: [
        { ...f.tariffs[0].elements[0], restrictions: { min_kwh: 10 } },
      ],
    },
    {
      ...f.tariffs[0],
      tariff_alt_text: [
        { language: "en", text: "₹99 per kWh, 18% GST included" },
      ],
    },
    {
      ...f.tariffs[0],
      elements: [
        {
          price_components: [
            { type: "TIME", price: 22, vat: 18, step_size: 60 },
          ],
        },
      ],
    },
  ])
    assert.equal(
      normalizeVdyut(f.locations, [t], f.snapshot, f.snapshot).stations[0]
        .evses[0].connectors[0].tariff,
      null,
    );
  assert.equal(
    normalizeVdyut(f.locations, [], f.snapshot, f.snapshot).stations[0].evses[0]
      .connectors[0].tariff,
    null,
  );
});
test("unknown protocol states never mean available; unpublished sites are excluded", () => {
  const f = vdyutFixture();
  f.locations[0].evses[0].status = "NEW_UNKNOWN_STATUS";
  assert.equal(
    normalizeVdyut(f.locations, f.tariffs, f.snapshot, f.snapshot).stations[0]
      .evses[0].status,
    "UNKNOWN",
  );
  f.locations[0].publish = false;
  assert.equal(
    normalizeVdyut(f.locations, f.tariffs, f.snapshot, f.snapshot).stations
      .length,
    0,
  );
});
test("fetches fixed public URLs without credentials and validates complete paginated envelopes", async () => {
  const f = vdyutFixture(),
    urls: string[] = [];
  const result = await fetchVdyut(async (url, init) => {
    urls.push(String(url));
    assert.ok(String(url).startsWith(VDYUT_ROOT));
    assert.equal(new Headers(init?.headers).has("Authorization"), false);
    assert.equal(init?.redirect, "manual");
    assert.ok(init?.signal);
    return Response.json(
      {
        status_code: 1000,
        timestamp: f.snapshot,
        data: String(url).includes("locations?") ? f.locations : f.tariffs,
      },
      { headers: { "X-Total-Count": "1" } },
    );
  });
  assert.equal(urls.length, 2);
  assert.equal(result.stations.length, 1);
});
test("redirects, HTTP/protocol failures and incomplete pages cannot authorize an import", async () => {
  for (const status of [302, 401, 429, 503])
    await assert.rejects(
      fetchVdyut(async () => new Response(null, { status })),
    );
  const f = vdyutFixture();
  await assert.rejects(
    fetchVdyut(async () =>
      Response.json({ status_code: 2000, timestamp: f.snapshot, data: [] }),
    ),
  );
  await assert.rejects(
    fetchVdyut(async () =>
      Response.json(
        { status_code: 1000, timestamp: f.snapshot, data: [] },
        { headers: { "X-Total-Count": "1" } },
      ),
    ),
  );
});
