import { z } from "zod";
import type { JourneyResult, JourneyPoint, Backup } from "./saferoute";
import type { Station } from "./stations";
import { operationalStatus, siteFresh, readiness } from "./stations";
import { evaluateCompatibility } from "./ev/compatibility";
import type { Capability, CompatibilityResult } from "./ev/contracts";
import type { CostRow } from "./truecost";

export const generateProof = z
  .object({
    journey_id: z.uuid(),
    route: z.enum(["time", "distance"]),
    name: z.string().trim().min(1).max(100),
  })
  .strict();
export const shareProof = z
  .object({
    recipient_id: z.uuid(),
    days: z.union([z.literal(1), z.literal(7)]),
  })
  .strict();
export const renameProof = z
  .object({ name: z.string().trim().min(1).max(100) })
  .strict();
export type ProofStatus =
  "MODEL_FEASIBLE" | "NEEDS_VERIFICATION" | "NOT_FEASIBLE";
export const proofLabels: Record<ProofStatus, string> = {
  MODEL_FEASIBLE: "Battery model feasible",
  NEEDS_VERIFICATION: "Needs verification",
  NOT_FEASIBLE: "No feasible plan found",
};
export type ProofStop = {
  station_id: string;
  connector_id: string;
  name: string;
  arrival_pct: number;
  departure_pct: number;
  charge_kwh: number;
  compatibility: Pick<CompatibilityResult, "status" | "explanation">;
  availability: string;
  observed_at: string | null;
  access: string;
  payment_methods: string[] | null;
  required_app: string | null;
  required_account: boolean | null;
  requirements_confirmed: boolean;
  opening_hours: string | null;
  instructions: string | null;
  source_url: string | null;
  source_updated_at: string | null;
  access_source_url: string | null;
  access_observed_at: string | null;
  cost: CostRow | null;
  warnings: string[];
};
export type ProofSummary = {
  version: "journeyproof-1";
  generated_at: string;
  status: ProofStatus;
  vehicle: {
    id: string;
    name: string;
    usable_kwh: number | null;
    consumption_kwh_per_100km: number | null;
    evidence: string;
    verified: boolean;
    reviewed_at: string | null;
    garage_updated_at: string | null;
  };
  start: JourneyPoint;
  destination: JourneyPoint;
  departure_at: string;
  battery: {
    current_pct: number;
    reserve_pct: number;
    arrival_pct: number | null;
    minimum_pct: number | null;
  };
  route: {
    strategy: string;
    distance_m: number;
    driving_s: number;
    charging_minutes: number | null;
    elapsed_s: number | null;
    energy_kwh: number | null;
    detour_m: number | null;
    source: JourneyResult["source"];
  };
  charging_costs: { currency: string; amount: string }[];
  charging_cost_complete: boolean;
  total_journey_cost: null;
  stops: ProofStop[];
  backups: (Backup & { name: string | null })[];
  assumptions: string[];
  warnings: string[];
};
export type SavedProof = {
  calculation_verified_at?: string | null;
  id: string;
  name: string;
  journey_id: string | null;
  created_at: string;
  updated_at: string;
  summary: ProofSummary;
};
export type ProofList = {
  proofs: Omit<SavedProof, "summary">[];
  next_offset: number | null;
};
export type ReceivedProof = {
  version: "journeyproof-shared-1";
  generated_at: string;
  status: ProofStatus;
  battery: ProofSummary["battery"];
  distance_m: number;
  elapsed_s: number | null;
  charging_minutes: number | null;
  charging_costs: ProofSummary["charging_costs"];
  charging_cost_complete: boolean;
  stop_count: number;
  backup_count: number;
  warnings: string[];
};
export type ProofShare = {
  id: string;
  recipient_id: string;
  created_at: string;
  expires_at: string;
};
export function isProofStale(generated: string, now = Date.now()) {
  const age = now - Date.parse(generated);
  return !Number.isFinite(age) || age < 0 || age > 15 * 60000;
}

// Accepts only a server-recomputed SafeRoute result. No client-supplied snapshot is an input to the API.
export function buildProof(
  result: JourneyResult,
  strategy: "time" | "distance",
  stations: Map<string, Station>,
  paths: Capability[],
  category: string,
  now = Date.now(),
  vehicleEvidence: { reviewed_at: string | null; updated_at: string | null } = {
    reviewed_at: null,
    updated_at: null,
  },
): ProofSummary {
  const route = result.routes.find((r) => r.strategy === strategy);
  if (!route)
    throw new Error(
      "Requested road alternative was not returned. Replan the journey.",
    );
  const warnings = new Set<string>([
    ...route.warnings,
    route.scope,
    "Readiness is an estimate, not a safety guarantee, reservation or confirmation of future charger availability.",
  ]);
  if (result.search_limited)
    warnings.add(
      "The candidate search was bounded. Other charging options may exist.",
    );
  if (Date.parse(result.input.departure_at) < now)
    warnings.add(
      "The planned departure is in the past. Update your journey and recalculate before travel.",
    );
  if (!result.model.verified)
    warnings.add(
      "Battery predictions use personal or incompletely verified vehicle assumptions.",
    );
  if (!vehicleEvidence.reviewed_at)
    warnings.add(
      "The vehicle battery review date is unavailable. Check its specifications before travel.",
    );
  if (!result.model.profile_certain)
    warnings.add(
      "The road-routing profile is not confirmed for this vehicle category. Check local access restrictions.",
    );
  if (isProofStale(result.calculated_at, now))
    warnings.add(
      "The road calculation is stale or has an invalid timestamp. Recalculate before travel.",
    );
  const stops: ProofStop[] = route.stops.map((stop) => {
    const s = stations.get(stop.station_id),
      connector = s?.connectors.find((c) => c.id === stop.connector_id);
    const technical = evaluateCompatibility(
      paths,
      connector?.capability ?? null,
    );
    const issues = new Set([...stop.warnings]);
    if (!s)
      issues.add(
        "Station evidence is unavailable. Confirm this stop before travel.",
      );
    if (s && !siteFresh(s, now))
      issues.add("Site evidence is stale or undated.");
    if (technical.status !== "COMPATIBLE") issues.add(technical.explanation);
    const availability = connector
      ? operationalStatus(connector, now)
      : "UNKNOWN";
    if (availability !== "AVAILABLE")
      issues.add(
        "No current authorized availability confirmation for this connector.",
      );
    issues.add("Availability at the future arrival time is unconfirmed.");
    if (s) {
      const assessed = readiness(paths, s, now, category);
      assessed.missing_requirements.forEach((w) => issues.add(w));
      assessed.warnings.forEach((w) => issues.add(w));
      if (assessed.category === "NOT_SUITABLE")
        issues.add(
          "Current evidence marks this stop unsuitable. Replan instead of relying on it.",
        );
    }
    if (!stop.cost?.complete)
      issues.add(
        "Charging price is incomplete or unavailable; missing charges are not zero.",
      );
    const value: ProofStop = {
      station_id: stop.station_id,
      connector_id: stop.connector_id,
      name: s?.name ?? stop.name,
      arrival_pct: stop.arrival_pct,
      departure_pct: stop.departure_pct,
      charge_kwh: stop.charge_kwh,
      compatibility: {
        status: technical.status,
        explanation: technical.explanation,
      },
      availability,
      observed_at: connector?.observed_at ?? null,
      access: s?.access ?? "unknown",
      payment_methods: s?.payment_methods ?? null,
      required_app: s?.required_app ?? null,
      required_account: s?.required_account ?? null,
      requirements_confirmed: s?.operator_requirements_confirmed === true,
      opening_hours: s?.opening_hours ?? null,
      instructions: s?.instructions ?? null,
      source_url: s?.source_url || null,
      source_updated_at: s?.source_updated_at ?? null,
      access_source_url: s?.access_source_url ?? null,
      access_observed_at: s?.access_observed_at ?? null,
      cost: stop.cost,
      warnings: [...issues],
    };
    issues.forEach((w) => warnings.add(`${value.name}: ${w}`));
    return value;
  });
  const backups = route.backups.map((b) => ({
    ...b,
    name: stations.get(b.alternative_station_id ?? "")?.name ?? null,
  }));
  backups.forEach((b) => {
    if (!b.energy_feasible || !b.alternative_station_id)
      warnings.add(
        "At least one charging stop has no battery-feasible backup in the evaluated graph.",
      );
  });
  if (!route.charging_cost_complete)
    warnings.add(
      "Charging costs are incomplete. No complete journey price is available.",
    );
  const status: ProofStatus =
    route.battery_feasible === false || route.status === "NOT_FEASIBLE"
      ? "NOT_FEASIBLE"
      : route.status === "FEASIBLE" &&
          route.battery_feasible === true &&
          result.model.verified &&
          result.model.profile_certain &&
          !result.search_limited &&
          !isProofStale(result.calculated_at, now) &&
          Number.isFinite(Date.parse(vehicleEvidence.reviewed_at ?? "")) &&
          Date.parse(vehicleEvidence.reviewed_at ?? "") <= now &&
          Date.parse(result.input.departure_at) >= now &&
          !stops.length
        ? "MODEL_FEASIBLE"
        : "NEEDS_VERIFICATION";
  return {
    version: "journeyproof-1",
    generated_at: new Date(now).toISOString(),
    status,
    vehicle: {
      id: result.model.vehicle_id,
      name: result.model.vehicle_name,
      usable_kwh: result.model.usable_kwh,
      consumption_kwh_per_100km: result.model.consumption,
      evidence: result.model.source,
      verified: result.model.verified,
      reviewed_at: result.model.verified ? vehicleEvidence.reviewed_at : null,
      garage_updated_at: vehicleEvidence.updated_at,
    },
    start: result.input.start,
    destination: result.input.destination,
    departure_at: result.input.departure_at,
    battery: {
      current_pct: result.input.current_pct,
      reserve_pct: result.input.reserve_pct,
      arrival_pct: route.arrival_pct,
      minimum_pct: route.min_battery_pct,
    },
    route: {
      strategy,
      distance_m: route.distance_m,
      driving_s: route.driving_s,
      charging_minutes: route.charging_minutes,
      elapsed_s: route.elapsed_s,
      energy_kwh: route.energy_kwh,
      detour_m: route.detour_m,
      source: result.source,
    },
    charging_costs: route.charging_costs,
    charging_cost_complete: route.charging_cost_complete,
    total_journey_cost: null,
    stops,
    backups,
    assumptions: result.assumptions,
    warnings: [...warnings],
  };
}
