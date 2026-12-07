import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { app } from "../worker/index";
import {
  garageModels,
  sameCatalogModel,
  setupCreateSchema,
  setupReference,
  validVariantYear,
} from "../shared/ev/garageSetup";
import {
  manufacturerSpecifications,
  referencesForVehicle,
  matchingManufacturerSpecification,
} from "../shared/ev/manufacturerSpecifications";
import { specsSchema } from "../shared/ev/contracts";
import type { GarageVehicle, Variant } from "../shared/ev/contracts";

const uid = "11111111-1111-4111-8111-111111111111",
  other = "22222222-2222-4222-8222-222222222222",
  vid = "33333333-3333-4333-8333-333333333333";
const ref = manufacturerSpecifications.find(
  (r) => r.id === "tata-nexon-45-mr45-brochure",
)!;
const base = {
  model_id: "tata-nexon-ev",
  model_year: 2026,
  version_id: `reference:${ref.id}`,
  nickname: "Daily EV",
};
const env = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "fixture-key",
  ALLOWED_ORIGINS: "http://127.0.0.1:5173",
  API_RATE_LIMITER: { limit: async () => ({ success: true }) },
};
const headers = {
  Authorization: "Bearer garage-setup-fixture",
  "Content-Type": "application/json",
};
type Call = {
  url: URL;
  method: string;
  body: Record<string, any> | null;
  auth: string | null;
};
function savedVehicle(): GarageVehicle {
  return {
    id: vid,
    user_id: uid,
    manufacturer: "Tata",
    model: "Nexon EV",
    category_id: "suv",
    variant: "",
    nickname: "Personal nickname",
    model_year: 2026,
    notes: "Keep private notes",
    specs: specsSchema.parse({}),
    capabilities: [],
    catalog_variant_id: null,
    catalog: null,
    is_active: true,
    is_default: true,
    created_at: "2026-12-02T00:00:00Z",
    updated_at: "2026-12-02T00:00:00Z",
  };
}
async function transport(
  run: (
    request: (
      path: string,
      method: string,
      body?: unknown,
      auth?: boolean,
    ) => Promise<Response>,
    calls: Call[],
  ) => Promise<void>,
  options: {
    missing?: boolean;
    conflict?: boolean;
    current?: GarageVehicle;
    catalog?: Record<string, unknown>;
  } = {},
) {
  const previous = globalThis.fetch,
    calls: Call[] = [],
    current = options.current ?? savedVehicle();
  globalThis.fetch = async (input, init) => {
    const url = new URL(
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url,
    );
    const method =
        init?.method ?? (input instanceof Request ? input.method : "GET"),
      h = new Headers(
        init?.headers ?? (input instanceof Request ? input.headers : undefined),
      );
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ url, method, body, auth: h.get("Authorization") });
    let data: unknown = [];
    if (url.pathname === "/auth/v1/user")
      data = {
        id: uid,
        aud: "authenticated",
        role: "authenticated",
        email: "fixture@example.invalid",
        app_metadata: {},
        user_metadata: {},
      };
    else if (url.pathname.endsWith("ev_create_vehicle")) data = vid;
    else if (url.pathname.endsWith("ev_variants"))
      data = options.catalog ?? null;
    else if (url.pathname.endsWith("user_vehicles"))
      data =
        method === "PATCH"
          ? options.conflict
            ? null
            : { id: vid }
          : options.missing
            ? []
            : [{ ...current, custom: [] }];
    else if (url.pathname.endsWith("ev_garage_settings"))
      data = { active_vehicle_id: vid, default_vehicle_id: vid };
    return new Response(JSON.stringify(data), {
      headers: { "Content-Type": "application/json" },
    });
  };
  try {
    await run(
      (path, method, body, auth = true) =>
        app.request(
          `/api/ev/garage${path}`,
          {
            method,
            ...(auth ? { headers } : {}),
            ...(body ? { body: JSON.stringify(body) } : {}),
          },
          env,
        ),
      calls,
    );
  } finally {
    globalThis.fetch = previous;
  }
}

test("all picker models have unique stable IDs, supported garage categories and independently checked reference coverage", () => {
  assert.equal(garageModels.length, 123);
  assert.equal(
    new Set(garageModels.map((m) => m.id)).size,
    garageModels.length,
  );
  for (const model of garageModels) {
    assert.ok(model.manufacturer && model.model && model.category_id);
    for (const reference of referencesForVehicle(model))
      assert.ok(setupReference(model, `reference:${reference.id}`));
  }
  for (const reference of manufacturerSpecifications) {
    assert.ok(
      garageModels.some((m) => referencesForVehicle(m).includes(reference)),
      `Unreachable ${reference.id}`,
    );
    assert.ok(reference.id.length <= 100);
  }
});

test("five-field contract rejects technical fields, ownership and arbitrary metadata", () => {
  assert.ok(setupCreateSchema.safeParse(base).success);
  for (const field of [
    "user_id",
    "specs",
    "capabilities",
    "battery_usable_kwh",
    "source",
    "verified",
    "manufacturer",
    "category_id",
  ])
    assert.equal(
      setupCreateSchema.safeParse({ ...base, [field]: "injected" }).success,
      false,
    );
  assert.equal(
    setupCreateSchema.safeParse({ ...base, model_year: 2026.5 }).success,
    false,
  );
  assert.equal(
    setupCreateSchema.safeParse({ ...base, nickname: "x".repeat(81) }).success,
    false,
  );
});

test("reviewed version matching separates models, makes and years", () => {
  const identity = garageModels.find((m) => m.id === "tata-nexon-ev")!;
  const variant = {
    manufacturer: "Tata",
    model: "Nexon EV",
    category_id: "suv",
    year_from: 2024,
    year_to: 2025,
  } as Variant;
  assert.equal(sameCatalogModel(identity, variant), true);
  assert.equal(
    sameCatalogModel(identity, {
      ...variant,
      manufacturer: "Tata Motors",
      model: "Tata Nexon EV",
    }),
    true,
  );
  assert.equal(
    sameCatalogModel(identity, { ...variant, manufacturer: "MG" }),
    false,
  );
  assert.equal(
    sameCatalogModel(identity, { ...variant, model: "Punch EV" }),
    false,
  );
  assert.equal(validVariantYear(variant, 2023), false);
  assert.equal(validVariantYear(variant, 2025), true);
  assert.equal(validVariantYear(variant, 2026), false);
});

test("simple create resolves identity and specifications on server and forwards only existing RPC fields", async () =>
  transport(async (request, calls) => {
    const response = await request("/setup", "POST", base);
    assert.equal(response.status, 201);
    assert.equal((await response.json()).data.id, vid);
    const write = calls.find((c) =>
      c.url.pathname.endsWith("ev_create_vehicle"),
    )!;
    assert.equal(write.auth, headers.Authorization);
    const record = write.body!.p_vehicle;
    assert.equal(record.manufacturer, "Tata");
    assert.equal(record.model, "Nexon EV");
    assert.equal(record.specs.battery_nominal_kwh, 45);
    assert.equal(record.specs.range_km, 489);
    assert.equal(record.specs.battery_usable_kwh, null);
    assert.equal(record.specs.energy_kwh_per_100km, null);
    assert.equal(record.nickname, base.nickname);
    assert.equal(record.variant, ref.version);
    assert.equal("model_id" in record, false);
    assert.equal("version_id" in record, false);
    assert.equal("user_id" in record, false);
    assert.deepEqual(write.body!.p_capabilities, []);
  }));

test("all vehicles can be saved without invented specifications when no matching version is known", async () =>
  transport(async (request, calls) => {
    const response = await request("/setup", "POST", {
      ...base,
      model_id: "tesla-model-3",
      version_id: "unspecified",
    });
    assert.equal(response.status, 201);
    const record = calls.find((c) =>
      c.url.pathname.endsWith("ev_create_vehicle"),
    )!.body!.p_vehicle;
    assert.equal(record.manufacturer, "Tesla");
    assert.equal(record.specs.range_km, null);
    assert.equal(record.specs.battery_nominal_kwh, null);
  }));

const catalogFixture = () => ({
  id: vid,
  model_id: other,
  name: "SYNTHETIC REVIEWED VERSION",
  specs: specsSchema.parse({ battery_nominal_kwh: 45, range_km: 489 }),
  models: {
    name: "Nexon EV",
    category_id: "suv",
    manufacturers: { name: "Tata Motors", market: "IN" },
  },
  year_from: 2024,
  year_to: 2026,
  verification_status: "verified",
  verified_at: "2026-12-01T00:00:00Z",
  source_id: uid,
  sources: {
    id: uid,
    publisher: "TEST FIXTURE ONLY",
    reference: "https://example.invalid/catalog",
    verified_at: "2026-12-01T00:00:00Z",
    applicability: "Synthetic test only",
  },
  caps: [],
});
test("reviewed database versions resolve through the real normalization boundary and keep catalog specifications separate", async () => {
  await transport(
    async (request, calls) => {
      const response = await request("/setup", "POST", {
        ...base,
        version_id: `catalog:${vid}`,
      });
      assert.equal(response.status, 201);
      const record = calls.find((c) =>
        c.url.pathname.endsWith("ev_create_vehicle"),
      )!.body!.p_vehicle;
      assert.equal(record.catalog_variant_id, vid);
      assert.equal(record.manufacturer, "Tata Motors");
      assert.equal(record.specs.battery_nominal_kwh, null);
      assert.equal(record.specs.battery_usable_kwh, null);
    },
    { catalog: catalogFixture() },
  );
});
test("unreviewed, year-mismatched and wrong-model database versions cannot be attached", async () => {
  for (const catalog of [
    { ...catalogFixture(), verification_status: "unreviewed" },
    { ...catalogFixture(), year_to: 2025 },
    {
      ...catalogFixture(),
      sources: { ...catalogFixture().sources, verified_at: null },
    },
    {
      ...catalogFixture(),
      models: { ...catalogFixture().models, name: "Punch EV" },
    },
  ]) {
    await transport(
      async (request, calls) => {
        assert.equal(
          (
            await request("/setup", "POST", {
              ...base,
              version_id: `catalog:${vid}`,
            })
          ).status,
          400,
        );
        assert.ok(
          !calls.some((c) => c.url.pathname.endsWith("ev_create_vehicle")),
        );
      },
      { catalog },
    );
  }
});

test("authentication, wrong-model reference, invalid year, unknown model, and injected specs fail before any write", async () =>
  transport(async (request, calls) => {
    assert.equal((await request("/setup", "POST", base, false)).status, 401);
    assert.equal(
      (await request(`/${vid}/setup`, "PATCH", base, false)).status,
      401,
    );
    for (const body of [
      { ...base, model_id: "missing" },
      { ...base, model_id: "mg-comet" },
      { ...base, model_year: 2100 },
      { ...base, specs: { battery_usable_kwh: 45 } },
      { ...base, version_id: "saved" },
      { ...base, version_id: "catalog:not-a-uuid" },
    ])
      assert.equal((await request("/setup", "POST", body)).status, 400);
    assert.ok(!calls.some((c) => c.url.pathname.endsWith("ev_create_vehicle")));
  }));

test("simple edit atomically saves profile and sourced specs, preserves unrelated fields and rejects stale writes", async () =>
  transport(async (request, calls) => {
    const response = await request(`/${vid}/setup`, "PATCH", {
      model_year: 2025,
      nickname: "Updated EV",
      version_id: base.version_id,
    });
    assert.equal(response.status, 200);
    const write = calls.find((c) => c.method === "PATCH")!;
    assert.deepEqual(Object.keys(write.body!).sort(), [
      "model_year",
      "nickname",
      "specs",
    ]);
    assert.equal(write.body!.specs.range_km, 489);
    assert.equal(write.url.searchParams.get("user_id"), `eq.${uid}`);
    assert.equal(
      write.url.searchParams.get("updated_at"),
      `eq.${savedVehicle().updated_at}`,
    );
    assert.ok(!calls.some((c) => /capabilities/.test(c.url.pathname)));
  }));

test("keep saved version edits only nickname and year; conflicts and absent ownership are explicit", async () => {
  await transport(async (request, calls) => {
    assert.equal(
      (
        await request(`/${vid}/setup`, "PATCH", {
          model_year: 2025,
          nickname: "Renamed",
          version_id: "saved",
        })
      ).status,
      200,
    );
    assert.deepEqual(
      Object.keys(calls.find((c) => c.method === "PATCH")!.body!).sort(),
      ["model_year", "nickname"],
    );
  });
  for (const [options, status] of [
    [{ missing: true }, 404],
    [{ conflict: true }, 409],
  ] as const)
    await transport(async (request) => {
      assert.equal(
        (
          await request(`/${vid}/setup`, "PATCH", {
            model_year: 2025,
            nickname: "Renamed",
            version_id: base.version_id,
          })
        ).status,
        status,
      );
    }, options);
});

test("simple five-field create and edit persist under real database constraints and RLS without schema changes", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;",
    );
    for (const name of [
      "20261118134353_phase01_accounts.sql",
      "20261118141556_phase02_universalfit.sql",
    ])
      await db.exec(
        await readFile(
          new URL(`../supabase/migrations/${name}`, import.meta.url),
          "utf8",
        ),
      );
    await db.query("insert into auth.users(id) values($1),($2)", [uid, other]);
    await db.exec(
      `set role authenticated;select set_config('request.jwt.claim.sub','${uid}',false);`,
    );
    let record: Record<string, any> | undefined;
    await transport(async (request, calls) => {
      assert.equal((await request("/setup", "POST", base)).status, 201);
      record = calls.find((c) => c.url.pathname.endsWith("ev_create_vehicle"))!
        .body!.p_vehicle;
    });
    const id = (
      await db.query<{ id: string }>(
        "select public.ev_create_vehicle($1::jsonb,'[]'::jsonb) as id",
        [JSON.stringify(record)],
      )
    ).rows[0].id;
    let patch: Record<string, any> | null = null;
    const iq = manufacturerSpecifications.find(
      (r) => r.id === "tata-nexon-30-mr45-brochure",
    )!;
    await transport(async (request, calls) => {
      assert.equal(
        (
          await request(`/${vid}/setup`, "PATCH", {
            model_year: 2025,
            nickname: "Smaller pack",
            version_id: `reference:${iq.id}`,
          })
        ).status,
        200,
      );
      patch = calls.find((c) => c.method === "PATCH")!.body;
    });
    await db.query(
      "update public.user_vehicles set nickname=$1,model_year=$2,specs=$3::jsonb where id=$4 and user_id=$5",
      [
        patch!.nickname,
        patch!.model_year,
        JSON.stringify(patch!.specs),
        id,
        uid,
      ],
    );
    const loaded = (
      await db.query<GarageVehicle>(
        "select * from public.user_vehicles where id=$1",
        [id],
      )
    ).rows[0];
    assert.equal(loaded.nickname, "Smaller pack");
    assert.equal(matchingManufacturerSpecification(loaded)?.id, iq.id);
    assert.equal(loaded.specs.battery_nominal_kwh, 30);
    assert.equal(
      (
        await db.query<{ active_vehicle_id: string }>(
          "select active_vehicle_id from public.ev_garage_settings",
        )
      ).rows[0].active_vehicle_id,
      id,
    );
    // Exercise every dropdown identity against the actual category/FK/check constraints.
    // Capture each real route's RPC payload, then persist it only in this local PGlite DB.
    await transport(async (request, calls) => {
      for (const model of garageModels) {
        const reference = referencesForVehicle(model)[0];
        const response = await request("/setup", "POST", {
          ...base,
          model_id: model.id,
          version_id: reference ? `reference:${reference.id}` : "unspecified",
        });
        assert.equal(response.status, 201, model.name);
        const record = calls
          .filter((call) => call.url.pathname.endsWith("ev_create_vehicle"))
          .at(-1)!.body!.p_vehicle;
        const created = await db.query<{ id: string }>(
          "select public.ev_create_vehicle($1::jsonb,'[]'::jsonb) as id",
          [JSON.stringify(record)],
        );
        assert.ok(created.rows[0].id, model.name);
      }
    });
    assert.equal(
      (await db.query("select id from public.user_vehicles")).rows.length,
      garageModels.length + 1,
    );
    await db.exec(
      `select set_config('request.jwt.claim.sub','${other}',false);`,
    );
    assert.equal(
      (
        await db.query(
          "update public.user_vehicles set nickname='forged' where id=$1 returning id",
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
