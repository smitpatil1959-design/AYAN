import { Hono } from "hono";
import { saveCalculated } from "../calculated-save";
import { z } from "zod";
import type { Env } from "../env";
import {
  comparisonInput,
  saveComparison,
  tariffSchema,
  compareCosts,
} from "../../shared/truecost";
import type { ComparisonInput, Tariff } from "../../shared/truecost";
import { getGarage } from "./ev";
import { authorizedVehicle, stationById } from "../station-service";
import { parseBody } from "./account";
import { requireAdministrator } from "../middleware/auth";
import { fail } from "../errors";
import type { Context } from "hono";
import { trustedStorage, requireVerifiedCalculation } from "../trusted-storage";
import { refreshVdyut } from "../vdyut-service";
function id(value: string) {
  const p = z.uuid().safeParse(value);
  if (!p.success) fail(400, "INVALID_ID", "Invalid identifier.");
  return p.data;
}
function dbError(error: unknown) {
  if (error)
    fail(
      503,
      "TRUECOST_NOT_READY",
      "TrueCost storage is unavailable. Apply the current database migrations, including secure calculated storage, and try again.",
    );
}
export async function calculateComparison(
  c: Context<Env>,
  raw: ComparisonInput,
) {
  await refreshVdyut(c.env);
  const db = c.get("db"),
    user = c.get("user");
  const garage = await getGarage(
    db,
    user.id,
    raw.vehicle_id ? { vehicleId: raw.vehicle_id } : { limit: 1 },
  );
  const vehicleId =
    raw.vehicle_id ?? garage.active_vehicle_id ?? garage.default_vehicle_id;
  if (!vehicleId)
    fail(400, "VEHICLE_REQUIRED", "Select an EV in your Garage first.");
  const vehicle = raw.vehicle_id
    ? garage.vehicles[0]
    : (await getGarage(db, user.id, { vehicleId })).vehicles[0];
  if (!vehicle) fail(404, "VEHICLE_NOT_FOUND", "Your vehicle was not found.");
  const verified = await authorizedVehicle(db, user.id, vehicleId);
  const stations = await Promise.all(
    raw.stations.map(async (selection) => {
      const station = await stationById(db, selection.station_id);
      const connector = station.connectors.find(
        (v) => v.id === selection.connector_id,
      );
      if (!connector)
        fail(
          400,
          "CONNECTOR_MISMATCH",
          "Choose a current connector belonging to each selected station.",
        );
      return { station, connector };
    }),
  );
  const { data, error } = await db
    .from("charging_tariffs")
    .select("id,connector_id,terms")
    .in(
      "connector_id",
      stations.map((s) => s.connector.id),
    )
    .is("retired_at", null)
    .limit(251);
  dbError(error);
  if ((data?.length ?? 0) > 250)
    fail(
      503,
      "TARIFF_LIMIT",
      "Too many tariff records to compare safely. Ask an administrator to review this equipment.",
    );
  const tariffs: Tariff[] = [];
  // Malformed stored terms are surfaced as an incomplete tariff, never coerced to a zero price.
  const malformed = new Set<string>();
  for (const row of data ?? []) {
    const parsed = tariffSchema.safeParse(row.terms);
    if (parsed.success && parsed.data.connector_id === row.connector_id)
      tariffs.push({ ...parsed.data, id: row.id });
    else malformed.add(row.connector_id);
  }
  const rawCapacity =
    vehicle.specs.battery_usable_kwh ??
    (vehicle.applicability_warning
      ? null
      : vehicle.catalog?.specs.battery_usable_kwh) ??
    null;
  const capacity =
    typeof rawCapacity === "number" &&
    Number.isFinite(rawCapacity) &&
    rawCapacity > 0 &&
    rawCapacity <= 5000
      ? rawCapacity
      : null;
  const result = compareCosts(
    {
      id: vehicle.id,
      name: vehicle.nickname || `${vehicle.manufacturer} ${vehicle.model}`,
      usable_kwh: capacity === null ? null : capacity.toFixed(6),
      capacity_source:
        vehicle.specs.battery_usable_kwh != null
          ? "Personal Garage specification"
          : "Catalog specification",
      paths: verified.paths,
    },
    stations.map((s) => ({
      ...s,
      tariffs: malformed.has(s.connector.id) ? [] : tariffs,
    })),
    { ...raw, vehicle_id: vehicleId },
  );
  return result;
}
export const truecost = new Hono<Env>();
truecost.post("/calculate", async (c) =>
  c.json({
    data: await calculateComparison(
      c,
      await parseBody(c.req.raw, comparisonInput),
    ),
  }),
);
truecost.get("/tariffs/:connectorId", async (c) => {
  const connectorId = id(c.req.param("connectorId"));
  const { data, error } = await c
    .get("db")
    .from("charging_tariffs")
    .select("id,terms")
    .eq("connector_id", connectorId)
    .is("retired_at", null)
    .limit(251);
  dbError(error);
  return c.json({ data });
});
truecost.post("/tariffs", requireAdministrator, async (c) => {
  const terms = await parseBody(c.req.raw, tariffSchema);
  const { data: connector, error: ce } = await c
    .get("db")
    .from("evse_connectors")
    .select("id")
    .eq("id", terms.connector_id)
    .is("retired_at", null)
    .maybeSingle();
  dbError(ce);
  if (!connector) fail(404, "NOT_FOUND", "Active connector not found.");
  const { data, error } = await c
    .get("db")
    .from("charging_tariffs")
    .insert({
      connector_id: terms.connector_id,
      terms,
      created_by: c.get("user").id,
    })
    .select("id")
    .single();
  dbError(error);
  return c.json({ data }, 201);
});
truecost.delete("/tariffs/:id", requireAdministrator, async (c) => {
  const { data, error } = await c
    .get("db")
    .from("charging_tariffs")
    .update({ retired_at: new Date().toISOString() })
    .eq("id", id(c.req.param("id")))
    .is("retired_at", null)
    .select("id")
    .maybeSingle();
  dbError(error);
  if (!data) fail(404, "NOT_FOUND", "Active tariff not found.");
  return c.json({ data });
});
truecost.get("/comparisons", async (c) => {
  const p = z
    .object({ offset: z.coerce.number().int().min(0).max(10000).default(0) })
    .strict()
    .safeParse(c.req.query());
  if (!p.success) fail(400, "INVALID_QUERY", "Invalid comparison pagination.");
  const offset = p.data.offset;
  const { data, error } = await c
    .get("db")
    .from("charging_comparisons")
    .select("id,name,created_at,updated_at")
    .eq("user_id", c.get("user").id)
    .order("created_at", { ascending: false })
    .order("id")
    .range(offset, offset + 20);
  dbError(error);
  return c.json({
    data: {
      comparisons: (data ?? []).slice(0, 20),
      next_offset: (data?.length ?? 0) > 20 ? offset + 20 : null,
    },
  });
});
truecost.post("/comparisons", async (c) => {
  const b = await parseBody(c.req.raw, saveComparison);
  const data = await saveCalculated(c, "charging_comparisons", b, async () => {
    const snapshot = await calculateComparison(c, b.input);
    return {
      name: b.name,
      input: snapshot.input,
      snapshot,
      calculation_verified_at: new Date().toISOString(),
    };
  });
  return c.json({ data }, 201);
});

async function saved(c: Context<Env>) {
  const { data, error } = await c
    .get("db")
    .from("charging_comparisons")
    .select("*")
    .eq("id", id(c.req.param("id")!))
    .eq("user_id", c.get("user").id)
    .maybeSingle();
  dbError(error);
  if (!data) fail(404, "NOT_FOUND", "Saved comparison not found.");
  return data;
}
truecost.get("/comparisons/:id", async (c) => {
  const row = await saved(c);
  requireVerifiedCalculation(row);
  return c.json({ data: row });
});
truecost.post("/comparisons/:id/recalculate", async (c) => {
  const row = await saved(c),
    parsed = comparisonInput.safeParse(row.input);
  const storage = trustedStorage(c);
  if (!parsed.success)
    fail(
      400,
      "INVALID_SNAPSHOT",
      "Saved inputs are invalid; create a new comparison.",
    );
  const snapshot = await calculateComparison(c, parsed.data);
  const { data, error } = await storage
    .from("charging_comparisons")
    .update({
      snapshot,
      input: snapshot.input,
      updated_at: new Date().toISOString(),
      calculation_verified_at: new Date().toISOString(),
    })
    .eq("id", row.id)
    .eq("user_id", c.get("user").id)
    .select("id")
    .maybeSingle();
  dbError(error);
  if (!data) fail(404, "NOT_FOUND", "Saved comparison no longer exists.");
  return c.json({ data: snapshot });
});
truecost.delete("/comparisons/:id", async (c) => {
  const row = await saved(c);
  const { error } = await c
    .get("db")
    .from("charging_comparisons")
    .delete()
    .eq("id", row.id)
    .eq("user_id", c.get("user").id);
  dbError(error);
  return c.json({ data: { id: row.id } });
});
