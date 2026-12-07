import { Hono } from "hono";
import { boundedFetch } from "../bounded-fetch";
import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Env } from "../env";
import { fail } from "../errors";
import { parseBody } from "./account";
import { requireAdministrator } from "../middleware/auth";
import {
  capabilitySchema,
  specsSchema,
  vehicleCreate,
  personalPatch,
  evaluationSchema,
  catalogPublish,
  untrustedCapability,
} from "../../shared/ev/contracts";
import type {
  Capability,
  Variant,
  GarageVehicle,
  Garage,
} from "../../shared/ev/contracts";
import { evaluateCompatibility } from "../../shared/ev/compatibility";
import { interfaces } from "../../shared/ev/knowledge";
import {
  garageModels,
  setupCreateSchema,
  setupSchema,
  setupReference,
  sameCatalogModel,
  validVariantYear,
} from "../../shared/ev/garageSetup";
import {
  applyManufacturerSpecification,
  referencesForVehicle,
} from "../../shared/ev/manufacturerSpecifications";

const uuid = z.uuid();
const id = (value: string) => {
  const result = uuid.safeParse(value);
  if (!result.success) fail(400, "INVALID_ID", "Use a valid record ID.");
  return result.data;
};
function databaseError(error: { code?: string } | null) {
  if (!error) return;
  if (error.code === "P0002")
    fail(404, "NOT_FOUND", "This vehicle is not available.");
  if (error.code === "42501")
    fail(403, "FORBIDDEN", "This operation is not allowed.");
  if (["23503", "23514", "23505", "22023", "22P02"].includes(error.code ?? ""))
    fail(
      400,
      "INVALID_VEHICLE",
      "Check the vehicle specifications and try again.",
    );
  if (error.code === "PGRST205" || error.code === "PGRST202")
    fail(503, "GARAGE_NOT_READY", "The EV Garage is awaiting database setup.");
  fail(
    503,
    "DATABASE_UNAVAILABLE",
    "Vehicle data could not be loaded or saved. Please try again.",
  );
}
const selection =
  "*,sources:ev_data_sources(*),models:ev_models!inner(*,manufacturers:ev_manufacturers!inner(*)),caps:ev_charging_capabilities(capability,sources:ev_data_sources(*))";
// PostgREST relations are normalized once at the API boundary.
function normalizeVariant(row: Record<string, unknown>): Variant {
  const m = row.models as {
    name: string;
    category_id: string;
    manufacturers: { name: string; market: string };
  };
  const source = row.sources as Variant["sources"];
  const caps = (row.caps ?? []) as {
    capability: unknown;
    sources: Variant["sources"];
  }[];
  const capabilities = caps.flatMap((entry) => {
    const parsed = capabilitySchema.safeParse(entry.capability);
    if (!parsed.success || !entry.sources?.verified_at) return [];
    return [
      {
        ...parsed.data,
        provenance: "verified" as const,
        source_references: [
          {
            reference: entry.sources.reference,
            publisher: entry.sources.publisher,
            verified_at: entry.sources.verified_at,
          },
        ],
      },
    ];
  });
  return {
    ...row,
    id: String(row.id),
    name: String(row.name),
    model_id: String(row.model_id),
    manufacturer: m.manufacturers.name,
    model: m.name,
    category_id: m.category_id,
    market: m.manufacturers.market,
    sources: source,
    capabilities,
  } as Variant;
}
async function getVariant(db: SupabaseClient, variantId: string) {
  const { data, error } = await db
    .from("ev_variants")
    .select(selection)
    .eq("id", variantId)
    .eq("published", true)
    .maybeSingle();
  databaseError(error);
  if (!data) fail(404, "NOT_FOUND", "This catalog variant is not available.");
  return normalizeVariant(data as unknown as Record<string, unknown>);
}
export async function getGarage(
  db: SupabaseClient,
  userId: string,
  options: { vehicleId?: string; offset?: number; limit?: number } = {},
): Promise<Garage> {
  const offset = options.offset ?? 0,
    limit = options.limit ?? 30;
  let vehicleQuery = db
    .from("user_vehicles")
    .select("*,custom:user_custom_charging_capabilities(capability)")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .order("id");
  vehicleQuery = options.vehicleId
    ? vehicleQuery.eq("id", options.vehicleId).limit(1)
    : vehicleQuery.range(offset, offset + limit);
  const [
    { data: allVehicles, error },
    { data: settings, error: settingsError },
  ] = await Promise.all([
    vehicleQuery,
    db
      .from("ev_garage_settings")
      .select("default_vehicle_id,active_vehicle_id")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);
  databaseError(error);
  databaseError(settingsError);
  const more = !options.vehicleId && (allVehicles?.length ?? 0) > limit;
  const vehicles = options.vehicleId
    ? allVehicles
    : allVehicles?.slice(0, limit);
  const variantIds = [
    ...new Set(
      (vehicles ?? []).map((v) => v.catalog_variant_id).filter(Boolean),
    ),
  ];
  const catalogMap = new Map<string, Variant>();
  if (variantIds.length) {
    const { data, error } = await db
      .from("ev_variants")
      .select(selection)
      .in("id", variantIds)
      .eq("published", true);
    databaseError(error);
    for (const row of data ?? []) {
      const v = normalizeVariant(row as unknown as Record<string, unknown>);
      catalogMap.set(v.id, v);
    }
  }
  const defaultId = settings?.default_vehicle_id ?? null,
    activeId = settings?.active_vehicle_id ?? null;
  return {
    vehicles: (vehicles ?? []).map((v) => {
      const custom = (v.custom ?? []) as { capability: unknown }[];
      const catalog = catalogMap.get(v.catalog_variant_id) ?? null;
      const outOfYear =
        !!catalog &&
        v.model_year !== null &&
        ((catalog.year_from !== null && v.model_year < catalog.year_from) ||
          (catalog.year_to !== null && v.model_year > catalog.year_to));
      return {
        ...v,
        custom: undefined,
        has_custom_capabilities: custom.length > 0,
        applicability_warning: outOfYear
          ? "The selected year is outside the catalog source applicability. Charging capabilities are not verified for this vehicle year."
          : null,
        capabilities: custom.flatMap((c) => {
          const p = capabilitySchema.safeParse(c.capability);
          return p.success ? [untrustedCapability(p.data)] : [];
        }),
        catalog: outOfYear
          ? {
              ...catalog,
              capabilities: catalog!.capabilities?.map((c) => ({
                ...c,
                provenance: "unknown",
              })),
            }
          : catalog,
        is_default: v.id === defaultId,
        is_active: v.id === activeId,
      };
    }) as GarageVehicle[],
    default_vehicle_id: defaultId,
    active_vehicle_id: activeId,
    next_offset: more ? offset + limit : null,
  };
}

export const publicCatalog = new Hono<Env>();
publicCatalog.get("/interfaces", (c) =>
  c.json({
    data: interfaces.map(([id, label, kind]) => ({
      id,
      label,
      kind,
      interchangeable: false,
    })),
  }),
);
publicCatalog.use("/catalog/*", async (c, next) => {
  if (!c.env.SUPABASE_URL || !c.env.SUPABASE_PUBLISHABLE_KEY)
    fail(
      503,
      "NOT_CONFIGURED",
      "The vehicle catalog is awaiting configuration.",
    );
  c.set(
    "db",
    createClient(c.env.SUPABASE_URL, c.env.SUPABASE_PUBLISHABLE_KEY, {
      global: { fetch: boundedFetch(c.req.raw.signal) },
      auth: { persistSession: false, autoRefreshToken: false },
    }),
  );
  await next();
});
publicCatalog.get("/catalog/categories", async (c) => {
  const { data, error } = await c
    .get("db")
    .from("ev_categories")
    .select("*")
    .order("family")
    .order("label");
  databaseError(error);
  return c.json({ data });
});
for (const resource of ["manufacturers", "models", "variants"] as const) {
  publicCatalog.get(`/catalog/${resource}`, async (c) => {
    const params = z
      .object({
        q: z
          .string()
          .max(80)
          .regex(/^[\p{L}\p{N}\s._-]*$/u)
          .default(""),
        category_id: z
          .string()
          .max(100)
          .regex(/^[a-z0-9_]+$/)
          .optional(),
        manufacturer_id: z.uuid().optional(),
        model_id: z.uuid().optional(),
        offset: z.coerce.number().int().min(0).max(10000).default(0),
        limit: z.coerce.number().int().min(1).max(50).default(30),
      })
      .safeParse(c.req.query());
    if (!params.success)
      fail(400, "INVALID_QUERY", "Check the catalog filters.");
    const p = params.data;
    let query = c
      .get("db")
      .from(`ev_${resource}`)
      .select(resource === "variants" ? selection : "*")
      .eq("published", true)
      .order("name")
      .order("id")
      .range(p.offset, p.offset + p.limit - 1);
    if (p.q) query = query.ilike("name", `%${p.q}%`);
    if (resource === "models") {
      if (p.category_id) query = query.eq("category_id", p.category_id);
      if (p.manufacturer_id)
        query = query.eq("manufacturer_id", p.manufacturer_id);
    }
    if (resource === "variants") {
      if (p.model_id) query = query.eq("model_id", p.model_id);
      if (p.category_id) query = query.eq("models.category_id", p.category_id);
    }
    const { data, error } = await query;
    databaseError(error);
    return c.json({
      data:
        resource === "variants"
          ? (data ?? []).map((r) =>
              normalizeVariant(r as unknown as Record<string, unknown>),
            )
          : (data ?? []),
      pagination: { offset: p.offset, limit: p.limit },
    });
  });
}
publicCatalog.get("/catalog/variants/:id", async (c) =>
  c.json({ data: await getVariant(c.get("db"), id(c.req.param("id"))) }),
);

export const ev = new Hono<Env>();
ev.get("/garage", async (c) => {
  const page = z
    .object({
      offset: z.coerce.number().int().min(0).max(10000).default(0),
      limit: z.coerce.number().int().min(1).max(100).default(30),
    })
    .safeParse(c.req.query());
  if (!page.success) fail(400, "INVALID_QUERY", "Check the garage pagination.");
  return c.json({
    data: await getGarage(c.get("db"), c.get("user").id, page.data),
  });
});
ev.get("/garage/:id", async (c) => {
  const vehicleId = id(c.req.param("id"));
  const garage = await getGarage(c.get("db"), c.get("user").id, { vehicleId });
  const vehicle = garage.vehicles[0];
  if (!vehicle) fail(404, "NOT_FOUND", "This vehicle is not available.");
  return c.json({ data: vehicle });
});
ev.post("/garage", async (c) => {
  const body = await parseBody(c.req.raw, vehicleCreate);
  // All personal overrides remain user supplied, even for a catalog vehicle.
  const { capabilities, ...vehicle } = body;
  const { data, error } = await c.get("db").rpc("ev_create_vehicle", {
    p_vehicle: vehicle,
    p_capabilities: capabilities.map(untrustedCapability),
  });
  databaseError(error);
  return c.json({ data: { id: data } }, 201);
});

ev.post("/garage/setup", async (c) => {
  const body = await parseBody(c.req.raw, setupCreateSchema);
  if (body.model_year > new Date().getUTCFullYear() + 1)
    fail(400, "INVALID_YEAR", "Choose your vehicle's model year.");
  const model = garageModels.find((m) => m.id === body.model_id);
  if (!model)
    fail(400, "INVALID_MODEL", "Choose a vehicle from the model list.");
  const reference = setupReference(model, body.version_id);
  let catalog: Variant | null = null;
  if (body.version_id.startsWith("catalog:")) {
    catalog = await getVariant(c.get("db"), id(body.version_id.slice(8)));
    if (
      catalog.verification_status !== "verified" ||
      !catalog.verified_at ||
      !catalog.sources?.verified_at ||
      !sameCatalogModel(model, catalog) ||
      !validVariantYear(catalog, body.model_year)
    )
      fail(
        400,
        "INVALID_VERSION",
        "Choose a reviewed version matching your model and year.",
      );
  } else if (!reference && body.version_id !== "unspecified")
    fail(400, "INVALID_VERSION", "Choose a version for this vehicle.");
  const vehicle = vehicleCreate.parse({
    manufacturer: catalog?.manufacturer ?? model.manufacturer,
    model: catalog?.model ?? model.model,
    category_id: model.category_id,
    catalog_variant_id: catalog?.id ?? null,
    variant: catalog?.name ?? reference?.version ?? "",
    nickname: body.nickname,
    model_year: body.model_year,
    specs: reference
      ? applyManufacturerSpecification(specsSchema.parse({}), reference)
      : {},
    capabilities: [],
  });
  const { capabilities, ...record } = vehicle;
  const { data, error } = await c.get("db").rpc("ev_create_vehicle", {
    p_vehicle: record,
    p_capabilities: capabilities,
  });
  databaseError(error);
  return c.json({ data: { id: data } }, 201);
});

ev.patch("/garage/:id/setup", async (c) => {
  const vehicleId = id(c.req.param("id"));
  const body = await parseBody(c.req.raw, setupSchema);
  if (body.model_year > new Date().getUTCFullYear() + 1)
    fail(400, "INVALID_YEAR", "Choose your vehicle's model year.");
  const garage = await getGarage(c.get("db"), c.get("user").id, { vehicleId });
  const vehicle = garage.vehicles[0];
  if (!vehicle) fail(404, "NOT_FOUND", "This vehicle is not available.");
  const reference = setupReference(vehicle, body.version_id);
  const keepCatalog =
    vehicle.catalog_variant_id &&
    body.version_id === `catalog:${vehicle.catalog_variant_id}`;
  if (vehicle.catalog_variant_id && !keepCatalog)
    fail(
      400,
      "INVALID_VERSION",
      "Keep the catalog version for this saved vehicle.",
    );
  if (!reference && body.version_id !== "saved" && !keepCatalog)
    fail(400, "INVALID_VERSION", "Choose a version for this vehicle.");
  if (
    keepCatalog &&
    vehicle.catalog &&
    !validVariantYear(vehicle.catalog, body.model_year)
  )
    fail(
      400,
      "INVALID_YEAR",
      "This model year doesn't match your saved vehicle version.",
    );
  const patch = {
    nickname: body.nickname,
    model_year: body.model_year,
    ...(reference
      ? { specs: applyManufacturerSpecification(vehicle.specs, reference) }
      : {}),
  };
  const { data, error } = await c
    .get("db")
    .from("user_vehicles")
    .update(patch)
    .eq("id", vehicleId)
    .eq("user_id", c.get("user").id)
    .eq("updated_at", vehicle.updated_at)
    .select("id")
    .maybeSingle();
  databaseError(error);
  if (!data)
    fail(
      409,
      "VEHICLE_CHANGED",
      "Your vehicle changed while saving. Reload and try again.",
    );
  return c.json({ data: { id: vehicleId } });
});
ev.patch("/garage/:id", async (c) => {
  const vehicleId = id(c.req.param("id"));
  const body = await parseBody(c.req.raw, personalPatch);
  const { capabilities, ...patch } = body;
  const { error } = await c.get("db").rpc("ev_update_vehicle", {
    p_id: vehicleId,
    p_patch: patch,
    p_capabilities: capabilities?.map(untrustedCapability) ?? null,
  });
  databaseError(error);
  return c.json({ data: { id: vehicleId } });
});

ev.patch("/garage/:id/specifications", async (c) => {
  const vehicleId = id(c.req.param("id"));
  const body = await parseBody(
    c.req.raw,
    z
      .object({
        reference_id: z.string().min(1).max(100),
        confirmed_variant: z.literal(true),
      })
      .strict(),
  );
  const garage = await getGarage(c.get("db"), c.get("user").id, { vehicleId });
  const vehicle = garage.vehicles[0];
  if (!vehicle) fail(404, "NOT_FOUND", "This vehicle is not available.");
  if (vehicle.catalog_variant_id)
    fail(
      409,
      "CATALOG_VEHICLE",
      "This EV already uses a catalog version. Edit personal overrides separately.",
    );
  const reference = referencesForVehicle(vehicle).find(
    (r) => r.id === body.reference_id,
  );
  if (!reference)
    fail(
      400,
      "INVALID_REFERENCE",
      "Choose a manufacturer specification for this vehicle.",
    );
  const specs = applyManufacturerSpecification(vehicle.specs, reference);
  // Preserve identity, notes, nickname, selection and electrical paths. A reference
  // never changes verified compatibility. Conditional write rejects concurrent edits.
  const { data, error } = await c
    .get("db")
    .from("user_vehicles")
    .update({ specs })
    .eq("id", vehicleId)
    .eq("user_id", c.get("user").id)
    .eq("updated_at", vehicle.updated_at)
    .select("id")
    .maybeSingle();
  databaseError(error);
  if (!data)
    fail(
      409,
      "VEHICLE_CHANGED",
      "Your EV changed while saving. Reload its details and try again.",
    );
  return c.json({ data: { id: vehicleId } });
});
ev.delete("/garage/:id", async (c) => {
  const vehicleId = id(c.req.param("id"));
  const { data, error } = await c
    .get("db")
    .from("user_vehicles")
    .delete()
    .eq("id", vehicleId)
    .eq("user_id", c.get("user").id)
    .select("id")
    .maybeSingle();
  databaseError(error);
  if (!data) fail(404, "NOT_FOUND", "This vehicle is not available.");
  return c.json({ data: { id: vehicleId } });
});
for (const kind of ["default", "active"] as const)
  ev.patch(`/garage/:id/${kind}`, async (c) => {
    const vehicleId = id(c.req.param("id"));
    const { error } = await c
      .get("db")
      .rpc("ev_select_vehicle", { p_id: vehicleId, p_kind: kind });
    databaseError(error);
    return c.json({ data: { id: vehicleId } });
  });
ev.post("/compatibility/evaluate", async (c) => {
  const body = await parseBody(c.req.raw, evaluationSchema);
  let paths: Capability[] = [];
  if (body.vehicle_id) {
    const garage = await getGarage(c.get("db"), c.get("user").id, {
      vehicleId: body.vehicle_id,
    });
    const v = garage.vehicles[0];
    if (!v) fail(404, "NOT_FOUND", "This vehicle is not available.");
    paths =
      v.has_custom_capabilities || v.capabilities.length
        ? v.capabilities
        : (v.catalog?.capabilities ?? []);
  } else if (body.variant_id)
    paths = (await getVariant(c.get("db"), body.variant_id)).capabilities ?? [];
  else paths = body.vehicle_capabilities!.map(untrustedCapability);
  // Equipment in Phase 02 is always manual. A client cannot assert trusted verification.
  return c.json({
    data: evaluateCompatibility(paths, untrustedCapability(body.equipment)),
  });
});
ev.use("/admin/*", requireAdministrator);
ev.patch("/admin/catalog/variants/:id", async (c) => {
  const variantId = id(c.req.param("id"));
  const patch = await parseBody(
    c.req.raw,
    z.object({ published: z.literal(false) }).strict(),
  );
  const { data, error } = await c
    .get("db")
    .from("ev_variants")
    .update(patch)
    .eq("id", variantId)
    .select("id")
    .maybeSingle();
  databaseError(error);
  if (!data) fail(404, "NOT_FOUND", "This catalog variant is not available.");
  return c.json({ data });
});
ev.post("/admin/catalog", async (c) => {
  const body = await parseBody(c.req.raw, catalogPublish);
  const caps = body.capabilities.map((cap) => ({
    ...cap,
    provenance: "verified",
    source_references: [body.source],
  }));
  const { data, error } = await c
    .get("db")
    .rpc("ev_publish_catalog", { p_record: { ...body, capabilities: caps } });
  databaseError(error);
  return c.json({ data: { id: data } }, 201);
});
