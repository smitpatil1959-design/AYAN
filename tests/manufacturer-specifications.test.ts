import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { specsSchema } from "../shared/ev/contracts";
import type { GarageVehicle } from "../shared/ev/contracts";
import {
  applyManufacturerSpecification,
  effectiveVehicleSpecs,
  manufacturerSpecifications,
  matchingManufacturerSpecification,
  referencesForVehicle,
} from "../shared/ev/manufacturerSpecifications";
import { app } from "../worker/index";

const uid = "11111111-1111-4111-8111-111111111111";
const vid = "33333333-3333-4333-8333-333333333333";
const vehicle = (): GarageVehicle => ({
  id: vid,
  user_id: uid,
  category_id: "suv",
  manufacturer: "Tata",
  model: "Nexon EV",
  variant: "",
  nickname: "Personal vehicle",
  model_year: 2026,
  notes: "Private note",
  specs: specsSchema.parse({}),
  capabilities: [],
  catalog_variant_id: null,
  catalog: null,
  is_active: true,
  is_default: true,
  created_at: "2026-12-02T00:00:00Z",
  updated_at: "2026-12-02T00:00:00Z",
});
const ref = manufacturerSpecifications.find(
  (r) => r.id === "tata-nexon-45-mr45-brochure",
)!;

test("manufacturer references have unique versions, official HTTPS sources and valid specifications", () => {
  assert.equal(
    new Set(manufacturerSpecifications.map((r) => r.id)).size,
    manufacturerSpecifications.length,
  );
  for (const r of manufacturerSpecifications) {
    assert.ok(
      [
        "ev.tatamotors.com",
        "ev.tata.cars",
        "www.tvsmotor.com",
        "www.tatamotors.com",
        "smalltrucks.tatamotors.com",
        "www.mgmotor.co.in",
        "www.mahindra.com",
        "www.mahindraelectricsuv.com",
        "www.hyundai.com",
        "bydautoindia.com",
        "www.atherenergy.com",
        "www.revoltmotors.com",
        "www.olaelectric.com",
        "www.vidaworld.com",
        "www.chetak.com",
        "www.kia.com",
        "piaggio-cv.co.in",
      ].includes(new URL(r.url).hostname),
    );
    assert.equal(new URL(r.url).protocol, "https:");
    assert.equal(r.checkedOn, "2026-12-02");
    assert.equal(
      applyManufacturerSpecification(specsSchema.parse({}), r)
        .battery_usable_kwh,
      null,
    );
  }
  assert.deepEqual(
    referencesForVehicle(vehicle())
      .map((r) => r.batteryKwh)
      .sort((a, b) => a - b),
    [30, 30.2, 40.5, 40.5, 45, 46.08],
  );
});

test("model suggestions never choose a pack automatically or use nickname to identify a vehicle", () => {
  assert.equal(matchingManufacturerSpecification(vehicle()), undefined);
  assert.equal(
    referencesForVehicle({
      manufacturer: "MG",
      model: "Nexon EV",
      category_id: "suv",
    }).length,
    0,
  );
  assert.equal(
    referencesForVehicle({
      manufacturer: "Tata",
      model: "Nexon Max",
      category_id: "suv",
    }).length,
    0,
  );
  assert.equal(
    referencesForVehicle({
      manufacturer: "TVS",
      model: "iQube",
      category_id: "suv",
    }).length,
    0,
  );
  assert.equal(
    referencesForVehicle({
      manufacturer: "2026",
      model: "iqube kwh",
      category_id: "scooter",
    }).length,
    7,
  );
  assert.equal(
    referencesForVehicle({
      manufacturer: "TVS",
      model: "iQube ST",
      category_id: "scooter",
    }).length,
    2,
  );
  assert.equal(
    referencesForVehicle({
      manufacturer: "TVS",
      model: "iQube Other",
      category_id: "scooter",
    }).length,
    0,
  );
  const linked = {
    ...vehicle(),
    specs: applyManufacturerSpecification(vehicle().specs, ref),
  };
  assert.equal(matchingManufacturerSpecification(linked)?.id, ref.id);
  assert.equal(
    matchingManufacturerSpecification({
      ...linked,
      specs: { ...linked.specs, range_km: 500 },
    }),
    undefined,
  );
  assert.equal(
    matchingManufacturerSpecification({ ...linked, catalog_variant_id: vid }),
    undefined,
  );
});

test("changing packs clears old driving assumptions; same-pack source update preserves personal measurements", () => {
  const old = specsSchema.parse({
    battery_nominal_kwh: 45,
    battery_usable_kwh: 42,
    energy_kwh_per_100km: 15,
    removable: false,
  });
  const same = applyManufacturerSpecification(old, ref);
  assert.equal(same.battery_usable_kwh, 42);
  assert.equal(same.energy_kwh_per_100km, 15);
  const smaller = applyManufacturerSpecification(
    old,
    manufacturerSpecifications.find((r) => r.batteryKwh === 30)!,
  );
  assert.equal(smaller.battery_usable_kwh, null);
  assert.equal(smaller.energy_kwh_per_100km, null);
  assert.equal(smaller.removable, null);
  assert.equal(smaller.range_cycle, "MIDC Part 1 + Part 2");
});

test("catalog battery values fill absent overrides in garage and detail, retaining personal values", () => {
  const s = specsSchema.parse({ battery_nominal_kwh: 45, range_km: 489 });
  const catalog = { specs: s } as GarageVehicle["catalog"];
  const effective = effectiveVehicleSpecs({
    specs: specsSchema.parse({ range_km: 400 }),
    catalog,
  });
  assert.equal(effective.battery_nominal_kwh, 45);
  assert.equal(effective.range_km, 400);
  assert.equal(effective.battery_usable_kwh, null);
  assert.equal(effective.range_cycle, null);
  const changedPack = effectiveVehicleSpecs({
    specs: specsSchema.parse({ battery_nominal_kwh: 30 }),
    catalog,
  });
  assert.equal(changedPack.range_km, null);
  const inconsistent = effectiveVehicleSpecs({
    specs: specsSchema.parse({ battery_usable_kwh: 50 }),
    catalog,
  });
  assert.equal(inconsistent.battery_nominal_kwh, null);
  assert.equal(inconsistent.battery_usable_kwh, 50);
});

const env = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "fixture-key",
  ALLOWED_ORIGINS: "http://127.0.0.1:5173",
  API_RATE_LIMITER: { limit: async () => ({ success: true }) },
};
const headers = {
  Authorization: "Bearer garage-reference-fixture",
  "Content-Type": "application/json",
};
async function requestReference(
  body: unknown,
  options: {
    missing?: boolean;
    conflict?: boolean;
    current?: GarageVehicle;
  } = {},
) {
  const previous = globalThis.fetch;
  const calls: {
    url: URL;
    method: string;
    body: unknown;
    auth: string | null;
  }[] = [];
  const current = options.current ?? vehicle();
  globalThis.fetch = async (input, init) => {
    const url = new URL(
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url,
    );
    const method =
      init?.method ?? (input instanceof Request ? input.method : "GET");
    const h = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined),
    );
    calls.push({
      url,
      method,
      body: init?.body ? JSON.parse(String(init.body)) : null,
      auth: h.get("Authorization"),
    });
    let data: unknown = [];
    if (url.pathname === "/auth/v1/user")
      data = {
        id: uid,
        email: "fixture@example.invalid",
        role: "authenticated",
        aud: "authenticated",
        app_metadata: {},
        user_metadata: {},
      };
    else if (url.pathname.endsWith("/user_vehicles")) {
      data =
        method === "PATCH"
          ? options.conflict
            ? null
            : { id: vid }
          : options.missing
            ? []
            : [{ ...current, custom: [] }];
    } else if (url.pathname.endsWith("/ev_garage_settings"))
      data = { active_vehicle_id: vid, default_vehicle_id: vid };
    return new Response(JSON.stringify(data), {
      headers: { "Content-Type": "application/json" },
    });
  };
  try {
    const response = await app.request(
      `/api/ev/garage/${vid}/specifications`,
      { method: "PATCH", headers, body: JSON.stringify(body) },
      env,
    );
    return { response, calls };
  } finally {
    globalThis.fetch = previous;
  }
}

test("specification endpoint requires authentication, exact confirmation and rejects client fields", async () => {
  assert.equal(
    (
      await app.request(
        `/api/ev/garage/${vid}/specifications`,
        { method: "PATCH" },
        env,
      )
    ).status,
    401,
  );
  for (const b of [
    { reference_id: ref.id },
    { reference_id: ref.id, confirmed_variant: false },
    { reference_id: ref.id, confirmed_variant: true, user_id: uid },
    {
      reference_id: ref.id,
      confirmed_variant: true,
      specs: { battery_usable_kwh: 45 },
    },
  ]) {
    const { response, calls } = await requestReference(b);
    assert.equal(response.status, 400);
    assert.ok(!calls.some((c) => c.method === "PATCH"));
  }
});

test("source update writes only specifications, scopes owner, checks concurrent edits and keeps bearer identity", async () => {
  const { response, calls } = await requestReference({
    reference_id: ref.id,
    confirmed_variant: true,
  });
  assert.equal(response.status, 200);
  const update = calls.find((c) => c.method === "PATCH")!;
  assert.deepEqual(Object.keys(update.body as object), ["specs"]);
  assert.equal(update.url.searchParams.get("user_id"), `eq.${uid}`);
  assert.equal(update.url.searchParams.get("id"), `eq.${vid}`);
  assert.equal(
    update.url.searchParams.get("updated_at"),
    `eq.${vehicle().updated_at}`,
  );
  assert.equal(update.auth, headers.Authorization);
  assert.equal(
    (update.body as { specs: { range_km: number } }).specs.range_km,
    489,
  );
  assert.ok(!calls.some((c) => /capabilities/.test(c.url.pathname)));
  const conflict = await requestReference(
    { reference_id: ref.id, confirmed_variant: true },
    { conflict: true },
  );
  assert.equal(conflict.response.status, 409);
});

test("missing owner, wrong model, reviewed vehicle and unknown reference never write", async () => {
  for (const [options, reference_id, status] of [
    [{ missing: true }, ref.id, 404],
    [
      { current: { ...vehicle(), manufacturer: "MG", model: "Comet EV" } },
      ref.id,
      400,
    ],
    [{ current: { ...vehicle(), catalog_variant_id: vid } }, ref.id, 409],
    [{}, "unknown-reference", 400],
  ] as const) {
    const { response, calls } = await requestReference(
      { reference_id, confirmed_variant: true },
      options,
    );
    assert.equal(response.status, status);
    assert.ok(!calls.some((c) => c.method === "PATCH"));
  }
});

test("real garage schema saves and reloads manufacturer values under RLS without a migration; selection survives", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;",
    );
    for (const filename of [
      "20261118134353_phase01_accounts.sql",
      "20261118141556_phase02_universalfit.sql",
    ])
      await db.exec(
        await readFile(
          new URL(`../supabase/migrations/${filename}`, import.meta.url),
          "utf8",
        ),
      );
    const other = "22222222-2222-4222-8222-222222222222";
    await db.query("insert into auth.users(id) values($1),($2)", [uid, other]);
    await db.exec(
      `set role authenticated;select set_config('request.jwt.claim.sub','${uid}',false);`,
    );
    const created = await db.query<{ id: string }>(
      "select public.ev_create_vehicle($1::jsonb,'[]'::jsonb) as id",
      [JSON.stringify(vehicle())],
    );
    const id = created.rows[0].id;
    await db.query("select public.ev_select_vehicle($1,'active')", [id]);
    const updated = await db.query(
      "update public.user_vehicles set specs=$1::jsonb where id=$2 and user_id=$3 returning id",
      [
        JSON.stringify(applyManufacturerSpecification(vehicle().specs, ref)),
        id,
        uid,
      ],
    );
    assert.equal(updated.rows.length, 1);
    const loaded = (
      await db.query<GarageVehicle>(
        "select * from public.user_vehicles where id=$1",
        [id],
      )
    ).rows[0];
    assert.equal(matchingManufacturerSpecification(loaded)?.id, ref.id);
    assert.equal(loaded.nickname, vehicle().nickname);
    assert.equal(loaded.notes, vehicle().notes);
    const selected = (
      await db.query<{ active_vehicle_id: string }>(
        "select active_vehicle_id from public.ev_garage_settings",
      )
    ).rows[0];
    assert.equal(selected.active_vehicle_id, id);
    await db.exec(
      `select set_config('request.jwt.claim.sub','${other}',false);`,
    );
    assert.equal(
      (
        await db.query(
          "update public.user_vehicles set specs='{}'::jsonb where id=$1 returning id",
          [id],
        )
      ).rows.length,
      0,
    );
    assert.equal(
      (await db.query("select * from public.user_vehicles where id=$1", [id]))
        .rows.length,
      0,
    );
  } finally {
    await db.close();
  }
});
