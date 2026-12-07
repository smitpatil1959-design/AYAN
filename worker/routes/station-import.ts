import { Hono } from "hono";
import { z } from "zod";
import type { Env } from "../env";
import { requireAdministrator } from "../middleware/auth";
import { parseBody } from "./account";
import { fail } from "../errors";
import { synchronizeRegion } from "../providers/sync";
import { ProviderError } from "../providers/ocm";
import { capabilitySchema } from "../../shared/ev/contracts";
import { openingScheduleSchema } from "../station-service";
const https = z.url().refine((v) => v.startsWith("https://"));
const past = z.iso
  .datetime()
  .refine(
    (v) => Date.parse(v) <= Date.now(),
    "A source observation cannot be in the future",
  );
const providerMessages: Record<string, string> = {
  PROVIDER_REDIRECTED:
    "Open Charge Map redirected the server request. The API key was not forwarded. Review the provider endpoint before retrying.",
  PROVIDER_TIMEOUT:
    "Open Charge Map did not respond within the server timeout. Retry after the import cooldown.",
  PROVIDER_DNS_ERROR:
    "The AYAN server could not resolve Open Charge Map's hostname. Check the server's DNS connection.",
  PROVIDER_TLS_ERROR:
    "The AYAN server could not verify Open Charge Map's HTTPS connection. Check the server's certificate setup.",
  PROVIDER_CONNECTION_FAILED:
    "The AYAN server could not connect to Open Charge Map. Check the API server's network connection and logs.",
  PROVIDER_ACCESS_DENIED:
    "Open Charge Map rejected the server's API key. Check OCM_API_KEY in the Worker environment.",
  PROVIDER_RATE_LIMITED:
    "Open Charge Map requested a pause. Retry after the indicated Retry-After period.",
  SYNC_COOLDOWN:
    "This region has a 15-minute import cooldown. Wait before trying again.",
};
const region = z
  .object({
    name: z.string().trim().min(1).max(100),
    latitude: z.number().min(6).max(38),
    longitude: z.number().min(68).max(98),
    radius_km: z.number().min(1).max(50),
    enabled: z.boolean().default(false),
    refresh_seconds: z.number().int().min(3600).max(604800).default(86400),
  })
  .strict();
export const stationImport = new Hono<Env>();
stationImport.use("*", requireAdministrator);
stationImport.get("/configuration", async (c) => {
  const { data, error } = await c
    .get("db")
    .from("charging_sync_regions")
    .select("*")
    .order("name")
    .limit(100);
  if (error)
    fail(503, "SYNC_NOT_READY", "Apply the ChargeReady completion migration.");
  return c.json({
    data: {
      provider_key_configured: Boolean(c.env.OCM_API_KEY),
      scheduled_sync_enabled: c.env.STATION_SYNC_ENABLED === "true",
      regions: data,
    },
  });
});
stationImport.post("/regions", async (c) => {
  const b = await parseBody(c.req.raw, region);
  const { data, error } = await c
    .get("db")
    .from("charging_sync_regions")
    .upsert(b, { onConflict: "name" })
    .select("id")
    .single();
  if (error)
    fail(503, "SYNC_NOT_READY", "The import region could not be saved.");
  return c.json({ data }, 201);
});
stationImport.post("/sync", async (c) => {
  if (!c.env.OCM_API_KEY)
    fail(
      503,
      "PROVIDER_NOT_CONFIGURED",
      "Configure an authorized Open Charge Map key in the server environment.",
    );
  const b = await parseBody(
    c.req.raw,
    z.union([
      z.object({ region_id: z.uuid() }).strict(),
      z
        .object({
          lat: z.number().min(6).max(38),
          lon: z.number().min(68).max(98),
          radius: z.number().min(1).max(50),
        })
        .strict(),
    ]),
  );
  let id: string;
  if ("region_id" in b) id = b.region_id;
  else {
    const { data, error } = await c
      .get("db")
      .from("charging_sync_regions")
      .upsert(
        {
          name:
            "OCM " + b.lat.toFixed(3) + "," + b.lon.toFixed(3) + "/" + b.radius,
          latitude: b.lat,
          longitude: b.lon,
          radius_km: b.radius,
        },
        { onConflict: "name", ignoreDuplicates: true },
      );
    if (error)
      fail(503, "SYNC_NOT_READY", "The import region could not be prepared.");
    void data;
    const found = await c
      .get("db")
      .from("charging_sync_regions")
      .select("id")
      .eq(
        "name",
        "OCM " + b.lat.toFixed(3) + "," + b.lon.toFixed(3) + "/" + b.radius,
      )
      .single();
    if (found.error || !found.data)
      fail(503, "SYNC_NOT_READY", "The import region could not be found.");
    id = found.data.id;
  }
  const found = await c
    .get("db")
    .from("charging_sync_regions")
    .select("*")
    .eq("id", id)
    .single();
  if (found.error || !found.data)
    fail(404, "NOT_FOUND", "Import region not found.");
  try {
    return c.json({
      data: await synchronizeRegion(c.get("db"), c.env, found.data),
    });
  } catch (error) {
    const code =
      error instanceof ProviderError ? error.code : "PROVIDER_UNAVAILABLE";
    if (error instanceof ProviderError && error.retryAfter)
      c.header("Retry-After", String(error.retryAfter));
    fail(
      code === "SYNC_COOLDOWN" ? 429 : 503,
      code,
      providerMessages[code] ??
        "The source could not be refreshed. Stored station information is preserved.",
    );
  }
});
stationImport.patch("/connectors/:id/review", async (c) => {
  const id = z.uuid().safeParse(c.req.param("id"));
  if (!id.success) fail(400, "INVALID_ID", "Invalid connector ID.");
  const b = await parseBody(
    c.req.raw,
    z
      .object({
        capability: capabilitySchema,
        source_url: https,
        publisher: z.string().min(1).max(150),
        reviewed_at: past,
      })
      .strict(),
  );
  const capability = {
    ...b.capability,
    provenance: "verified",
    source_references: [
      {
        reference: b.source_url,
        publisher: b.publisher,
        verified_at: b.reviewed_at,
      },
    ],
  };
  const { data, error } = await c
    .get("db")
    .from("evse_connectors")
    .update({
      reviewed_capability: capability,
      spec_reviewed_at: b.reviewed_at,
      spec_source_url: b.source_url,
    })
    .eq("id", id.data)
    .is("retired_at", null)
    .select("id")
    .maybeSingle();
  if (error)
    fail(
      503,
      "REVIEW_FAILED",
      "The reviewed specification could not be saved.",
    );
  if (!data) fail(404, "NOT_FOUND", "Connector not found.");
  return c.json({ data });
});
stationImport.patch("/:id/access", async (c) => {
  const id = z.uuid().safeParse(c.req.param("id"));
  if (!id.success) fail(400, "INVALID_ID", "Invalid station ID.");
  const b = await parseBody(
    c.req.raw,
    z
      .object({
        access_classification: z.enum(["public", "restricted", "unknown"]),
        required_app: z.string().max(150).nullable(),
        required_account: z.boolean().nullable(),
        operator_requirements_confirmed: z.boolean(),
        payment_methods: z.array(z.string().min(1).max(100)).max(12).nullable(),
        instructions: z.string().max(3000).nullable(),
        restrictions: z.string().max(1000).nullable(),
        allowed_categories: z
          .array(z.string().regex(/^[a-z0-9_]{1,100}$/))
          .max(50)
          .nullable(),
        opening_schedule: openingScheduleSchema.nullable(),
        evidence_source: https,
        observed_at: past,
      })
      .strict(),
  );
  const { error } = await c
    .get("db")
    .from("station_access_information")
    .upsert({ station_id: id.data, ...b });
  if (error)
    fail(
      503,
      "REVIEW_FAILED",
      "The documented access information could not be saved.",
    );
  return c.json({ data: { id: id.data } });
});
