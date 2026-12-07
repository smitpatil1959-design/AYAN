import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { capabilitySchema } from "../shared/ev/contracts";
import { readiness, openAt, operationalStatus } from "../shared/stations";
import type {
  Station,
  StationQuery,
  OpeningSchedule,
} from "../shared/stations";
import { getGarage } from "./routes/ev";
import { fail } from "./errors";
import { stationSearchScope } from "../shared/station-search";
import { readSourceFacts } from "../shared/station-facts";
import { operatorFeedSchema } from "../shared/operator-feed";
export const openingScheduleSchema = z
  .object({
    time_zone: z
      .string()
      .max(100)
      .refine((v) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: v });
          return true;
        } catch {
          return false;
        }
      }),
    weekly: z
      .array(
        z
          .object({
            day: z.number().int().min(0).max(6),
            start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
            end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
          })
          .strict(),
      )
      .min(1)
      .max(28),
    source: z.url().refine((v) => v.startsWith("https://")),
    observed_at: z.iso.datetime().refine((v) => Date.parse(v) <= Date.now()),
  })
  .strict();
const record = z
  .object({
    id: z.uuid(),
    name: z.string().min(1).max(300),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    connectors: z.array(z.unknown()).max(200),
  })
  .passthrough();
export function normalizeStation(input: unknown): Station | null {
  const result = record.safeParse(input);
  if (!result.success) return null;
  const s = result.data;
  const text = (v: unknown) => (typeof v === "string" ? v : null);
  const safeUrl = (v: unknown) =>
    typeof v === "string" && /^https:\/\/[^ ]+$/i.test(v) ? v : null;
  const strings = (v: unknown) =>
    Array.isArray(v) && v.every((x) => typeof x === "string")
      ? (v as string[])
      : null;
  const schedule = openingScheduleSchema.safeParse(s.opening_schedule);
  const conflicts = strings(s.source_conflicts) ?? [];
  const metadata =
    s.source_metadata && typeof s.source_metadata === "object"
      ? (s.source_metadata as Record<string, unknown>)
      : {};
  const facts = readSourceFacts(metadata);
  const feed = operatorFeedSchema.safeParse(metadata.operator_feed);
  return {
    ...s,
    operator_feed: feed.success ? feed.data : undefined,
    source_price_note: text(metadata.price_note),
    source_access_note: text(metadata.access_note),
    source_contact_phone: facts.contact_phone ?? null,
    source_related_url: safeUrl(facts.related_url),
    source_reported_status: facts.reported_status ?? null,
    source_number_of_points: facts.number_of_points ?? null,
    source_membership_required: facts.membership_required ?? null,
    source_equipment: facts.connection_details,
    city: text(s.city),
    address: text(s.address),
    country_code: text(s.country_code) ?? "IN",
    operator_name: text(s.operator_name),
    operator_website: safeUrl(s.operator_website),
    source_updated_at: text(s.source_updated_at),
    imported_at: text(s.imported_at) ?? "",
    source_url: safeUrl(s.source_url) ?? "",
    attribution: text(s.attribution) ?? "Source attribution unavailable",
    instructions: text(s.instructions),
    opening_hours: text(s.opening_hours),
    access: ["public", "restricted"].includes(String(s.access))
      ? (s.access as "public" | "restricted")
      : "unknown",
    payment_methods: strings(s.payment_methods),
    required_app: text(s.required_app),
    required_account:
      typeof s.required_account === "boolean" ? s.required_account : null,
    operator_requirements_confirmed: s.operator_requirements_confirmed === true,
    access_observed_at: text(s.access_observed_at),
    access_source_url: safeUrl(s.access_source_url),
    opening_schedule: schedule.success
      ? (schedule.data as OpeningSchedule)
      : null,
    allowed_categories: strings(s.allowed_categories),
    facilities: strings(s.facilities),
    source_conflicts: conflicts,
    connectors: s.connectors.flatMap((raw) => {
      if (!raw || typeof raw !== "object") return [];
      const c = raw as Record<string, unknown>;
      if (typeof c.id !== "string") return [];
      const p = capabilitySchema.safeParse(c.capability);
      const reviewed =
        typeof c.spec_reviewed_at === "string" &&
        Number.isFinite(Date.parse(c.spec_reviewed_at)) &&
        Date.parse(c.spec_reviewed_at) <= Date.now() &&
        safeUrl(c.source_url);
      const consistent =
        p.success &&
        (!c.mode || c.mode === p.data.mode) &&
        (!c.interface_id || c.interface_id === p.data.interface_id);
      const evidence =
        p.success &&
        p.data.source_references.some(
          (ref) =>
            ref.reference === c.source_url &&
            Date.parse(ref.verified_at ?? "") ===
              Date.parse(String(c.spec_reviewed_at)) &&
            Date.parse(ref.verified_at ?? "") <= Date.now(),
        );
      if (reviewed && (!consistent || !evidence))
        conflicts.push(
          "A connector review conflicts with its source record or has incomplete review evidence.",
        );
      const cap = p.success
        ? {
            ...p.data,
            provenance:
              reviewed &&
              consistent &&
              evidence &&
              p.data.provenance === "verified"
                ? ("verified" as const)
                : ("unknown" as const),
          }
        : null;
      return [
        {
          id: c.id,
          provider_connector_id: text(c.provider_connector_id) ?? undefined,
          evse_id: text(c.evse_id) ?? undefined,
          logical_aggregate: c.logical_aggregate === true,
          interface_id:
            text(c.interface_id) ??
            (cap?.provenance === "verified" ? cap.interface_id : null),
          mode: ["AC", "DC", "SWAP"].includes(String(c.mode))
            ? (c.mode as "AC" | "DC" | "SWAP")
            : cap?.provenance === "verified" &&
                ["AC", "DC", "SWAP"].includes(cap.mode)
              ? (cap.mode as "AC" | "DC" | "SWAP")
              : null,
          power_kw:
            typeof c.power_kw === "number" && c.power_kw > 0
              ? c.power_kw
              : null,
          capability: cap,
          status: typeof c.status === "string" ? c.status : "UNKNOWN",
          observed_at: text(c.observed_at),
          live_authorized: c.live_authorized === true,
          status_ttl_seconds:
            typeof c.status_ttl_seconds === "number"
              ? Math.min(3600, Math.max(0, c.status_ttl_seconds))
              : 0,
          source_voltage_v:
            typeof c.source_voltage_v === "number" ? c.source_voltage_v : null,
          source_current_a:
            typeof c.source_current_a === "number" ? c.source_current_a : null,
          spec_reviewed_at: reviewed ? String(c.spec_reviewed_at) : null,
          source_url: safeUrl(c.source_url) ?? undefined,
        },
      ];
    }),
  } as Station;
}
export async function authorizedVehicle(
  db: SupabaseClient,
  userId: string,
  id: string,
) {
  const garage = await getGarage(db, userId, { vehicleId: id });
  const v = garage.vehicles[0];
  if (!v)
    fail(404, "VEHICLE_NOT_FOUND", "Your saved vehicle could not be found.");
  return {
    category: v.category_id,
    catalog_reviewed_at: v.applicability_warning
      ? null
      : (v.catalog?.verified_at ?? null),
    garage_updated_at: v.updated_at ?? null,
    paths: (v.has_custom_capabilities || v.capabilities.length
      ? v.capabilities
      : (v.catalog?.capabilities ?? [])
    ).map((cap) =>
      cap.provenance === "verified" &&
      !cap.source_references.some(
        (ref) =>
          ref.verified_at &&
          Number.isFinite(Date.parse(ref.verified_at)) &&
          Date.parse(ref.verified_at) <= Date.now(),
      )
        ? { ...cap, provenance: "unknown" as const }
        : cap,
    ),
  };
}
export async function stationById(db: SupabaseClient, id: string) {
  const { data, error } = await db.rpc("charging_station_by_id", { p_id: id });
  if (error)
    fail(
      503,
      "DISCOVERY_NOT_READY",
      "Station discovery needs its latest database migration or is temporarily unavailable.",
    );
  const station = normalizeStation(data);
  if (!station) fail(404, "NOT_FOUND", "Station not found.");
  return station;
}
export async function decorateFavorites(
  db: SupabaseClient,
  stations: Station[],
  userId?: string,
) {
  if (!userId || !stations.length)
    return stations.map((s) => ({ ...s, is_favorite: false }));
  const { data, error } = await db
    .from("user_favorite_stations")
    .select("station_id")
    .eq("user_id", userId)
    .in(
      "station_id",
      stations.map((s) => s.id),
    );
  if (error)
    fail(
      503,
      "FAVORITES_UNAVAILABLE",
      "Your saved locations could not be checked. Please try again.",
    );
  const ids = new Set((data ?? []).map((r) => r.station_id));
  return stations.map((s) => ({ ...s, is_favorite: ids.has(s.id) }));
}
export async function discover(
  db: SupabaseClient,
  query: StationQuery,
  userId?: string,
) {
  const searchScope = stationSearchScope(query);
  const privateSearch = !!query.vehicle_id || query.favorites === "true";
  if (privateSearch && !userId)
    fail(401, "UNAUTHORIZED", "Sign in to use your saved EV or favorites.");
  const vehicle = query.vehicle_id
    ? await authorizedVehicle(db, userId!, query.vehicle_id)
    : null;
  const now = query.open_at ? Date.parse(query.open_at) : Date.now();
  // Post-filters use UniversalFit in the Worker, over a bounded SQL candidate scan.
  // Cursor refers to database candidates, so skipped uncertain/closed sites do not repeat.
  const result: Station[] = [];
  let cursor = query.offset,
    hasMore = false,
    scanned = 0;
  while (result.length <= query.limit && scanned < 250 && cursor <= 10000) {
    const { data, error } = await db.rpc("discover_charging_stations", {
      p_query: {
        ...searchScope,
        offset: cursor,
        limit: 50,
      },
    });
    if (error)
      fail(
        503,
        "DISCOVERY_NOT_READY",
        "Charging discovery needs its latest database migration or is temporarily unavailable.",
      );
    const batch = Array.isArray(data) ? data : [];
    if (!batch.length) {
      hasMore = false;
      break;
    }
    hasMore = false;
    for (const row of batch) {
      const station = normalizeStation(row);
      cursor++;
      scanned++;
      if (!station) continue;
      const assessment = vehicle
        ? readiness(vehicle.paths, station, now, vehicle.category)
        : undefined;
      if (query.open_at && openAt(station.opening_schedule, now) !== true)
        continue;
      if (assessment && query.compatibility !== "all") {
        const status = assessment.technical_status;
        if (query.compatibility === "compatible" && status !== "COMPATIBLE")
          continue;
        if (
          query.compatibility === "unknown" &&
          status !== "INSUFFICIENT_INFORMATION"
        )
          continue;
        if (
          query.compatibility === "not_incompatible" &&
          status === "INCOMPATIBLE"
        )
          continue;
      }
      if (result.length === query.limit) {
        cursor--;
        hasMore = true;
        break;
      }
      result.push({ ...station, ...(assessment ? { assessment } : {}) });
    }
    if (hasMore) break;
    if (batch.length < 50) {
      hasMore = false;
      break;
    }
    hasMore = true;
  }
  if (query.sort === "compatibility")
    result.sort(
      (a, b) =>
        (a.assessment?.technical_status === "COMPATIBLE"
          ? 0
          : a.assessment?.technical_status === "INCOMPATIBLE"
            ? 2
            : 1) -
        (b.assessment?.technical_status === "COMPATIBLE"
          ? 0
          : b.assessment?.technical_status === "INCOMPATIBLE"
            ? 2
            : 1),
    );
  return {
    stations: await decorateFavorites(db, result, userId),
    pagination: {
      offset: query.offset,
      limit: query.limit,
      next_offset: hasMore && cursor <= 10000 ? cursor : null,
      scanned,
      scan_limited: scanned >= 250,
      sort_scope:
        query.sort === "compatibility"
          ? "current_page"
          : "all_filtered_records",
    },
  };
}
export function stationAvailability(s: Station) {
  const values = s.connectors.map((c) => operationalStatus(c));
  return values.includes("AVAILABLE")
    ? "AVAILABLE"
    : values.includes("UNAVAILABLE")
      ? "UNAVAILABLE"
      : values.includes("STALE")
        ? "STALE"
        : "UNKNOWN";
}
