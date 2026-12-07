import { z } from "zod";
import { capabilitySchema } from "./ev/contracts";
import { evaluateCompatibility } from "./ev/compatibility";
import type { Capability } from "./ev/contracts";
import type { EquipmentFact } from "./station-facts";
import type { OperatorFeed } from "./operator-feed";
const number = (min: number, max: number) =>
  z.preprocess(
    (v) => (v === "" ? NaN : v),
    z.coerce.number().finite().min(min).max(max),
  );
export const stationQuery = z
  .object({
    q: z
      .string()
      .trim()
      .max(80)
      .regex(/^[\p{L}\p{M}\p{N}\s.,'()/_-]*$/u)
      .default(""),
    lat: number(-90, 90).optional(),
    lon: number(-180, 180).optional(),
    radius: number(1, 100).default(25),
    offset: number(0, 10000).pipe(z.number().int()).default(0),
    limit: number(1, 50).pipe(z.number().int()).default(25),
    west: number(-180, 180).optional(),
    east: number(-180, 180).optional(),
    south: number(-90, 90).optional(),
    north: number(-90, 90).optional(),
    mode: z.enum(["AC", "DC", "SWAP"]).optional(),
    connector: z
      .string()
      .regex(/^[a-zA-Z0-9_.:-]{1,100}$/)
      .optional(),
    access: z.enum(["public", "restricted", "unknown"]).optional(),
    operator: z.uuid().optional(),
    country: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .default("IN"),
    min_power: number(0, 10000).optional(),
    max_power: number(0, 10000).optional(),
    status: z.enum(["AVAILABLE", "UNAVAILABLE", "UNKNOWN", "STALE"]).optional(),
    compatibility: z
      .enum(["all", "compatible", "unknown", "not_incompatible"])
      .default("all"),
    vehicle_id: z.uuid().optional(),
    place_id: z
      .string()
      .regex(/^[NWR]:\d{1,16}$/)
      .optional(),
    sort: z
      .enum(["distance", "power", "freshness", "compatibility"])
      .default("distance"),
    favorites: z.enum(["true", "false"]).default("false"),
    open_at: z.iso.datetime({ offset: true }).optional(),
  })
  .strict()
  .superRefine((v, c) => {
    const issue = (message: string) => c.addIssue({ code: "custom", message });
    if ((v.lat === undefined) !== (v.lon === undefined))
      issue("Provide both coordinates");
    const b = [v.west, v.east, v.south, v.north];
    if (b.some((x) => x !== undefined) && b.some((x) => x === undefined))
      issue("Provide all viewport bounds");
    if (v.south !== undefined && v.north !== undefined && v.south >= v.north)
      issue("Invalid bounds");
    if (
      v.min_power !== undefined &&
      v.max_power !== undefined &&
      v.min_power > v.max_power
    )
      issue("Invalid power range");
    if (
      (v.compatibility !== "all" || v.sort === "compatibility") &&
      !v.vehicle_id
    )
      issue("Choose an authorized vehicle");
  });
export type StationQuery = z.infer<typeof stationQuery>;
export type Bounds = {
  west: number;
  east: number;
  south: number;
  north: number;
};
export type StationPin = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
};
export type StationPinPage = {
  stations: StationPin[];
  pagination: {
    next_offset: number | null;
    next_cursor?: string | null;
    scan_limited: boolean;
  };
};
export type NationalCoveragePage = {
  imported: number;
  next_after: number | null;
  checked_at: string;
  complete: boolean;
  message: string;
};
export type OperatingStatus = "AVAILABLE" | "UNAVAILABLE" | "UNKNOWN" | "STALE";
export type OpeningSchedule = {
  time_zone: string;
  weekly: { day: number; start: string; end: string }[];
  source: string;
  observed_at: string;
};
export interface Connector {
  id: string;
  provider_connector_id?: string;
  evse_id?: string;
  logical_aggregate?: boolean;
  interface_id: string | null;
  mode: "AC" | "DC" | "SWAP" | null;
  power_kw: number | null;
  capability: Capability | null;
  status: string;
  observed_at: string | null;
  live_authorized: boolean;
  status_ttl_seconds?: number;
  spec_reviewed_at?: string | null;
  source_url?: string;
  source_voltage_v?: number | null;
  source_current_a?: number | null;
}
export interface Station {
  operator_feed?: OperatorFeed;
  source_contact_phone?: string | null;
  source_related_url?: string | null;
  source_reported_status?: string | null;
  source_number_of_points?: number | null;
  source_membership_required?: boolean | null;
  source_equipment?: EquipmentFact[];
  source_checked_at?: string | null;
  source_refresh_state?: "updated" | "cached" | "unavailable" | "not_connected";
  source_price_note?: string | null;
  source_access_note?: string | null;
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  city: string | null;
  address: string | null;
  country_code: string;
  operator_name: string | null;
  operator_id?: string | null;
  operator_website?: string | null;
  region?: string | null;
  postal_code?: string | null;
  time_zone?: string | null;
  location_type?: string | null;
  facilities?: string[] | null;
  access: "public" | "restricted" | "unknown";
  source_updated_at: string | null;
  imported_at: string;
  source_url: string;
  attribution: string;
  connectors: Connector[];
  instructions: string | null;
  opening_hours: string | null;
  payment_methods: string[] | null;
  required_app: string | null;
  required_account?: boolean | null;
  operator_requirements_confirmed?: boolean;
  access_observed_at?: string | null;
  access_source_url?: string | null;
  opening_schedule?: OpeningSchedule | null;
  allowed_categories?: string[] | null;
  source_conflicts?: string[];
  possible_duplicate?: boolean;
  site_freshness_days?: number;
  access_open_now?: boolean | null;
  access_allowed?: boolean | null;
  distance_km?: number | null;
  assessment?: ReturnType<typeof readiness>;
  is_favorite?: boolean;
}
export function operationalStatus(
  c: Connector,
  now = Date.now(),
): OperatingStatus {
  if (!c.observed_at) return "UNKNOWN";
  const age = now - Date.parse(c.observed_at);
  if (
    !Number.isFinite(age) ||
    age < 0 ||
    !c.live_authorized ||
    !c.status_ttl_seconds ||
    age >= Math.min(c.status_ttl_seconds, 3600) * 1000
  )
    return "STALE";
  return c.status === "AVAILABLE"
    ? "AVAILABLE"
    : c.status === "UNAVAILABLE"
      ? "UNAVAILABLE"
      : "UNKNOWN";
}
export function siteFresh(s: Station, now = Date.now()) {
  const age = now - Date.parse(s.source_updated_at ?? "");
  return (
    Number.isFinite(age) &&
    age >= 0 &&
    age <= (s.site_freshness_days ?? 90) * 86400000
  );
}
export function openAt(
  schedule: OpeningSchedule | null | undefined,
  at: number,
): boolean | null {
  if (!schedule?.weekly.length || !Number.isFinite(at)) return null;
  const age = at - Date.parse(schedule.observed_at);
  if (!Number.isFinite(age) || age < 0 || age > 90 * 86400000) return null;
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: schedule.time_zone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(at);
    const part = (key: string) =>
      parts.find((p) => p.type === key)?.value ?? "";
    const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(
      part("weekday"),
    );
    const minute = Number(part("hour")) * 60 + Number(part("minute"));
    const minutes = (s: string) =>
      Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
    return schedule.weekly.some((w) => {
      const start = minutes(w.start),
        end = minutes(w.end);
      return start < end
        ? w.day === day && minute >= start && minute < end
        : (w.day === day && minute >= start) ||
            ((w.day + 1) % 7 === day && minute < end);
    });
  } catch {
    return null;
  }
}
export function readiness(
  paths: Capability[],
  s: Station,
  now = Date.now(),
  categoryId?: string,
) {
  const technical = s.connectors.map((c) => ({
    connector_id: c.id,
    technical: evaluateCompatibility(paths, c.capability),
    status: operationalStatus(c, now),
    observed_at: c.observed_at,
  }));
  const compatible = technical.filter(
    (e) => e.technical.status === "COMPATIBLE",
  );
  const allBad =
    technical.length > 0 &&
    technical.every((e) => e.technical.status === "INCOMPATIBLE");
  const technical_status = compatible.length
    ? "COMPATIBLE"
    : allBad
      ? "INCOMPATIBLE"
      : "INSUFFICIENT_INFORMATION";
  const open = openAt(s.opening_schedule, now) ?? s.access_open_now ?? null;
  const accessAge = now - Date.parse(s.access_observed_at ?? "");
  const currentAccess =
    Number.isFinite(accessAge) &&
    accessAge >= 0 &&
    accessAge < 90 * 86400000 &&
    !!s.access_source_url;
  const categoryBlocked =
    !!categoryId &&
    !!s.allowed_categories &&
    !s.allowed_categories.includes(categoryId);
  const conflicts = s.source_conflicts ?? [];
  const missing: string[] = [];
  if (!compatible.length) missing.push("Established technical compatibility");
  if (!compatible.some((e) => e.status === "AVAILABLE"))
    missing.push("Recent authorized availability");
  if (s.access !== "public" || !currentAccess)
    missing.push("Current public access confirmation");
  if (open === null)
    missing.push("Documented opening hours at the selected time");
  if (!s.payment_methods?.length) missing.push("Payment requirements");
  if (!s.operator_name) missing.push("Operator information");
  if (!s.operator_requirements_confirmed || s.required_account == null)
    missing.push("Operator app/account requirements");
  if (!siteFresh(s, now)) missing.push("Current site information");
  if (conflicts.length)
    missing.push("Resolution of conflicting source information");
  const blocked =
    allBad ||
    s.access === "restricted" ||
    s.access_allowed === false ||
    categoryBlocked ||
    open === false;
  const category = blocked
    ? "NOT_SUITABLE"
    : missing.length
      ? "CHECK_BEFORE_TRAVEL"
      : "READY_TO_ATTEMPT";
  return {
    category,
    technical_status,
    technical,
    operational_evidence: {
      available_compatible_connectors: compatible.filter(
        (e) => e.status === "AVAILABLE",
      ).length,
      observations: technical.map((e) => ({
        connector_id: e.connector_id,
        status: e.status,
        observed_at: e.observed_at,
      })),
    },
    access: {
      classification: s.access,
      open_at_selected_time: open,
      category_allowed: categoryBlocked ? false : null,
      evidence_at: s.access_observed_at ?? null,
      evidence_source: s.access_source_url ?? null,
      opening_hours: s.opening_hours,
      instructions: s.instructions,
      required_app: s.required_app,
      required_account: s.required_account ?? null,
      payment_methods: s.payment_methods,
    },
    missing_requirements: missing,
    source_conflicts: conflicts,
    warnings: [
      "Charging success is not guaranteed. Operational status and technical compatibility are separate.",
      ...(!currentAccess ? ["Access evidence is missing or stale."] : []),
      ...(s.possible_duplicate
        ? [
            "Possible duplicate location: compare source evidence before travelling.",
          ]
        : []),
    ],
    source_updated_at: s.source_updated_at,
    assessed_at: new Date(now).toISOString(),
    next_action: blocked
      ? "Choose another location or confirm that the documented access restriction has been resolved."
      : missing.length
        ? "Confirm equipment, access, payment and current availability with the operator before travelling."
        : "Follow the documented operator and manufacturer instructions; check availability again on arrival.",
  };
}
export function ocmCapability(
  typeId: number | undefined,
  currentType: number | undefined,
  power: number | null,
): Capability | null {
  const ids: Record<number, string> = {
    1: "type1",
    2: "chademo",
    25: "type2",
    32: "ccs1",
    33: "ccs2",
    1036: "type2",
    1038: "gbt_ac",
    1039: "gbt_ac",
    1040: "gbt_dc",
  };
  if (![10, 20, 30].includes(currentType ?? -1)) return null;
  return capabilitySchema.parse({
    mode: currentType === 30 ? "DC" : "AC",
    interface_id: typeId ? (ids[typeId] ?? null) : null,
    interface_kind: null,
    power_max_kw: power,
    provenance: "unknown",
  });
}
