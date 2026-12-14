import { z } from "zod";
import type { CostRow } from "./truecost";
export const pointSchema = z
  .object({
    label: z.string().trim().min(1).max(180),
    lon: z.number().finite().min(-180).max(180),
    lat: z.number().finite().min(-85).max(85),
  })
  .strict();
export type JourneyPoint = z.infer<typeof pointSchema>;
export const journeyInput = z
  .object({
    vehicle_id: z.uuid().optional(),
    start: pointSchema,
    destination: pointSchema,
    current_pct: z.number().int().min(0).max(100),
    reserve_pct: z.number().int().min(1).max(50),
    charge_to_pct: z.number().int().min(51).max(100).default(90),
    consumption_kwh_per_100km: z
      .number()
      .finite()
      .positive()
      .max(1000)
      .optional(),
    consumption_margin_pct: z.number().int().min(0).max(100).default(15),
    efficiency_pct: z.number().int().min(50).max(100).default(90),
    average_power_pct: z.number().int().min(10).max(100).default(80),
    departure_at: z.iso.datetime(),
    avoid_highways: z.boolean().default(false),
    heavy: z
      .object({
        height: z.number().positive().max(10),
        width: z.number().positive().max(10),
        length: z.number().positive().max(100),
        weight: z.number().positive().max(200),
        axleload: z.number().positive().max(100),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine(
    (v) =>
      v.start.lon !== v.destination.lon || v.start.lat !== v.destination.lat,
    "Choose distinct endpoints",
  );
export type JourneyInput = z.infer<typeof journeyInput>;
export const saveJourney = z
  .object({ name: z.string().trim().min(1).max(100), input: journeyInput })
  .strict();
export type RouteProfile = "driving-car" | "driving-hgv" | "cycling-electric";
export type RouteInstruction = {
  instruction: string;
  name: string;
  distance_m: number;
  duration_s: number;
  type: number;
  way_points: [number, number];
};
export type RoadEdge = {
  from: number;
  to: number;
  distance_m: number;
  duration_s: number;
  coordinates: [number, number][];
  steps?: RouteInstruction[];
  fetched_at: string;
  warnings: string[];
};
export type JourneyModel = {
  usable_kwh: number | null;
  consumption: number | null;
  verified: boolean;
  source: string;
  profile: RouteProfile;
  profile_certain: boolean;
  vehicle_name: string;
  vehicle_id: string;
};
export type RouteNode = {
  point: JourneyPoint;
  station_id?: string;
  connector_id?: string;
  station_source?: {
    url: string;
    updated_at: string | null;
    attribution: string;
  };
  ready: boolean;
  warnings: string[];
  availableAt?: (arrivalTime: number) => boolean;
  price?: (fromPct: number, toPct: number, arrivalTime: number) => CostRow;
};
export type StopPrediction = {
  node: number;
  station_id: string;
  connector_id: string;
  name: string;
  arrival_pct: number;
  departure_pct: number;
  charge_kwh: number;
  cost: CostRow | null;
  warnings: string[];
};
export type RoutePlan = {
  id: string;
  strategy: "time" | "distance";
  status: "FEASIBLE" | "UNCERTAIN" | "NOT_FEASIBLE";
  battery_feasible: boolean | null;
  scope: string;
  distance_m: number;
  driving_s: number;
  charging_minutes: number | null;
  elapsed_s: number | null;
  energy_kwh: number | null;
  arrival_pct: number | null;
  min_battery_pct: number | null;
  detour_m: number | null;
  legs: (RoadEdge & {
    arrival_pct: number | null;
    departure_pct: number | null;
    energy_kwh: number | null;
  })[];
  stops: StopPrediction[];
  charging_costs: { currency: string; amount: string }[];
  charging_cost_complete: boolean;
  total_journey_cost: null;
  warnings: string[];
  backups: Backup[];
};
export type Backup = {
  failed_station_id: string;
  alternative_station_id: string | null;
  energy_feasible: boolean;
  status: "FEASIBLE" | "UNCERTAIN" | "NOT_FEASIBLE";
  arrival_pct: number | null;
  distance_m: number | null;
  warnings: string[];
};
export type JourneyResult = {
  engine_version: "saferoute-1";
  calculated_at: string;
  input: JourneyInput;
  model: JourneyModel;
  routes: RoutePlan[];
  nodes: Omit<RouteNode, "price" | "availableAt">[];
  source: {
    provider: "openrouteservice";
    attribution: string;
    fetched_at: string;
    profile: RouteProfile;
  };
  assumptions: string[];
  search_limited: boolean;
  failed_simulation?: { station_id: string; baseline_route_id: string };
};
const round = (v: number) => Math.round(v * 1000000) / 1000000;
// Geographic distance only shortlists candidates. Never used for trip distance, time or feasibility.
export function geographicKm(a: JourneyPoint, b: JourneyPoint) {
  const r = Math.PI / 180,
    dlat = (b.lat - a.lat) * r,
    dlon = (b.lon - a.lon) * r;
  return (
    6371 *
    2 *
    Math.asin(
      Math.min(
        1,
        Math.sqrt(
          Math.sin(dlat / 2) ** 2 +
            Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dlon / 2) ** 2,
        ),
      ),
    )
  );
}
export function selectProfile(category: string): {
  profile: RouteProfile;
  certain: boolean;
  heavy: boolean;
} {
  if (category === "bicycle")
    return { profile: "cycling-electric", certain: true, heavy: false };
  if (
    ["bus", "truck", "delivery_van", "van", "other_commercial"].includes(
      category,
    )
  )
    return { profile: "driving-hgv", certain: true, heavy: true };
  if (["hatchback", "sedan", "suv", "mpv", "taxi"].includes(category))
    return { profile: "driving-car", certain: true, heavy: false };
  return { profile: "driving-car", certain: false, heavy: false };
}
type Walk = {
  path: number[];
  arrivals: number[];
  departures: number[];
  edges: RoadEdge[];
  stops: StopPrediction[];
  min: number;
  arrival: number;
  energy: number;
  score: number;
};
export function buildPlan(
  nodes: RouteNode[],
  edges: RoadEdge[],
  model: JourneyModel,
  input: JourneyInput,
  strategy: "time" | "distance",
  limited = false,
  startNode = 0,
  startPct = input.current_pct,
  failed = new Set<number>(),
  elapsedBefore = 0,
): RoutePlan {
  const dest = nodes.length - 1,
    capacity = model.usable_kwh,
    consumption = model.consumption;
  const base = edges.find((e) => e.from === startNode && e.to === dest);
  const empty: RoutePlan = {
    id: strategy,
    strategy,
    status: "UNCERTAIN",
    battery_feasible: null,
    scope:
      "Only the bounded, road-routed candidate graph was evaluated; this is not an exhaustive road/charger search.",
    distance_m: base?.distance_m ?? 0,
    driving_s: base?.duration_s ?? 0,
    charging_minutes: null,
    elapsed_s: null,
    energy_kwh: null,
    arrival_pct: null,
    min_battery_pct: null,
    detour_m: null,
    legs: base
      ? [{ ...base, arrival_pct: null, departure_pct: null, energy_kwh: null }]
      : [],
    stops: [],
    charging_costs: [],
    charging_cost_complete: false,
    total_journey_cost: null,
    warnings: [],
    backups: [],
  };
  if (!capacity || !consumption) {
    empty.warnings.push(
      "Usable battery capacity and consumption are required. No battery prediction is fabricated.",
    );
    return empty;
  }
  const rate = (consumption * (1 + input.consumption_margin_pct / 100)) / 100;
  const options: Walk[] = [];
  function visit(
    node: number,
    pct: number,
    path: number[],
    arrivals: number[],
    departures: number[],
    usedEdges: RoadEdge[],
    stops: StopPrediction[],
    minimum: number,
    energy: number,
    score: number,
    elapsed: number,
  ) {
    if (node === dest) {
      options.push({
        path,
        arrivals,
        departures,
        edges: usedEdges,
        stops,
        min: minimum,
        arrival: pct,
        energy,
        score,
      });
      return;
    }
    let depart = pct,
      nextStops = stops,
      chargeMinutes = 0;
    if (
      node !== 0 &&
      node !== startNode &&
      nodes[node].station_id &&
      !failed.has(node) &&
      pct < input.charge_to_pct
    ) {
      const at =
        Date.parse(input.departure_at) + (elapsedBefore + elapsed) * 1000;
      if (nodes[node].availableAt && !nodes[node].availableAt!(at)) return;
      depart = Math.max(pct, input.charge_to_pct);
      const from = Math.max(0, Math.floor(pct)),
        to = Math.min(100, Math.ceil(depart));
      const cost = nodes[node].price?.(from, to, at) ?? null;
      // charge at most to the configured target; TrueCost uses conservative integer SOC bounds for billing.
      chargeMinutes = cost?.minutes ? Number(cost.minutes) : 0;
      if (cost?.minutes == null) elapsed = NaN;
      nextStops = [
        ...stops,
        {
          node,
          station_id: nodes[node].station_id!,
          connector_id: nodes[node].connector_id!,
          name: nodes[node].point.label,
          arrival_pct: round(pct),
          departure_pct: round(depart),
          charge_kwh: round(((depart - pct) / 100) * capacity!),
          cost,
          warnings: nodes[node].warnings,
        },
      ];
    }
    for (const edge of edges.filter((e) => e.from === node)) {
      if (path.includes(edge.to) || failed.has(edge.to) || path.length > 6)
        continue;
      const use = (edge.distance_m / 1000) * rate,
        arrival = depart - (use / capacity!) * 100;
      if (arrival + 1e-8 < input.reserve_pct) continue;
      const overhead = nextStops.length > stops.length ? 300 : 0;
      visit(
        edge.to,
        arrival,
        [...path, edge.to],
        [...arrivals, arrival],
        [...departures, depart],
        [...usedEdges, edge],
        nextStops,
        Math.min(minimum, arrival),
        energy + use,
        score +
          (strategy === "distance"
            ? edge.distance_m
            : edge.duration_s + chargeMinutes * 60 + overhead),
        elapsed + edge.duration_s + chargeMinutes * 60 + overhead,
      );
    }
  }
  if (startPct >= input.reserve_pct)
    visit(startNode, startPct, [startNode], [], [], [], [], startPct, 0, 0, 0);
  const best = options.sort(
    (a, b) =>
      a.score - b.score ||
      a.stops.length - b.stops.length ||
      a.path.join(",").localeCompare(b.path.join(",")),
  )[0];
  if (!best) {
    empty.status = limited ? "UNCERTAIN" : "NOT_FEASIBLE";
    empty.battery_feasible = false;
    empty.warnings.push(
      "No reserve-respecting journey was found in the evaluated graph. Other chargers or routes may exist.",
    );
    if (startPct < input.reserve_pct)
      empty.warnings.push(
        "Starting battery is already below the requested reserve.",
      );
    return empty;
  }
  const warnings = [
    ...new Set(
      best.stops
        .flatMap((s) => s.warnings)
        .concat(best.edges.flatMap((e) => e.warnings)),
    ),
  ];
  if (!model.verified)
    warnings.push(
      "Consumption/capacity are user-supplied or unverified; battery predictions are scenario estimates.",
    );
  if (!model.profile_certain)
    warnings.push(
      "The provider has no dedicated profile for this EV category. Driving-car with highways avoided does not prove two-/three-wheeler road legality.",
    );
  if (input.heavy)
    warnings.push(
      "Commercial dimensions and operating loads are user-supplied. Road restriction data may be incomplete; verify permits and site access.",
    );
  if (limited)
    warnings.push(
      "Candidate scan or routing request budget was bounded. This is not an optimal-route claim.",
    );
  if (best.stops.length)
    warnings.push(
      "Charging curves, queues, weather, elevation, payload and future charger availability are not predicted. Confirm each stop before travel.",
    );
  if (Date.parse(input.departure_at) < Date.now() - 300000)
    warnings.push(
      "Departure is in the past. Update the departure time before relying on time-dependent information.",
    );
  const allDurations = best.stops.every((s) => s.cost?.minutes != null);
  const charging = allDurations
    ? best.stops.reduce((sum, s) => sum + Number(s.cost!.minutes), 0)
    : null;
  const complete = best.stops.every((s) => s.cost?.complete);
  const amounts = new Map<string, bigint>();
  for (const s of best.stops)
    if (
      s.cost?.currency &&
      s.cost.total !== null &&
      s.cost.total !== undefined
    ) {
      const c = s.cost.currency;
      const [whole, fraction = ""] = s.cost.total.split(".");
      const n = BigInt(whole) * 1000000n + BigInt(fraction.padEnd(6, "0"));
      amounts.set(c, (amounts.get(c) ?? 0n) + n);
    }
  if (!complete)
    warnings.push(
      "One or more charging costs are unknown, conditional or stale. Known amounts are partial subtotals.",
    );
  const ready = best.stops.every((s) => nodes[s.node].ready);
  if (!ready)
    warnings.push(
      "Charging access or authorized operating evidence is incomplete. Availability at future arrival is never guaranteed.",
    );
  const distance = best.edges.reduce((s, e) => s + e.distance_m, 0),
    driving = best.edges.reduce((s, e) => s + e.duration_s, 0);
  return {
    ...empty,
    status: warnings.length ? "UNCERTAIN" : "FEASIBLE",
    battery_feasible: true,
    distance_m: distance,
    driving_s: driving,
    charging_minutes: charging,
    elapsed_s:
      charging === null
        ? null
        : driving + charging * 60 + best.stops.length * 300,
    energy_kwh: round(best.energy),
    arrival_pct: round(best.arrival),
    min_battery_pct: round(best.min),
    detour_m: base ? Math.max(0, distance - base.distance_m) : null,
    legs: best.edges.map((e, i) => ({
      ...e,
      departure_pct: round(best.departures[i]),
      arrival_pct: round(best.arrivals[i]),
      energy_kwh: round((e.distance_m / 1000) * rate),
    })),
    stops: best.stops,
    charging_costs: [...amounts].map(([currency, n]) => ({
      currency,
      amount: `${n / 1000000n}.${(n % 1000000n).toString().padStart(6, "0")}`,
    })),
    charging_cost_complete: complete,
    warnings,
  };
}
export function attachBackups(
  plan: RoutePlan,
  nodes: RouteNode[],
  edges: RoadEdge[],
  model: JourneyModel,
  input: JourneyInput,
  limited: boolean,
) {
  plan.backups = plan.stops.map((stop) => {
    const blocked = new Set(
      plan.stops.filter((s) => s.node === stop.node).map((s) => s.node),
    );
    const index = plan.legs.findIndex((e) => e.to === stop.node),
      prefix = plan.legs.slice(0, index + 1);
    const before = plan.stops.filter((s) =>
      prefix.slice(0, -1).some((e) => e.to === s.node),
    );
    const elapsed =
      prefix.reduce((n, e) => n + e.duration_s, 0) +
      before.reduce(
        (n, s) =>
          n +
          (s.cost?.minutes != null ? Number(s.cost.minutes) * 60 : NaN) +
          300,
        0,
      );
    const suffix = buildPlan(
      nodes,
      edges,
      model,
      input,
      "time",
      limited,
      stop.node,
      stop.arrival_pct,
      blocked,
      elapsed,
    );
    const alternative = suffix.stops[0];
    return {
      failed_station_id: stop.station_id,
      alternative_station_id: alternative?.station_id ?? null,
      energy_feasible: suffix.battery_feasible === true,
      status: suffix.status,
      arrival_pct: suffix.arrival_pct,
      distance_m: suffix.battery_feasible ? suffix.distance_m : null,
      warnings: suffix.warnings,
    };
  });
  return plan;
}
export function recoverPlan(
  baseline: RoutePlan,
  stationId: string,
  nodes: RouteNode[],
  edges: RoadEdge[],
  model: JourneyModel,
  input: JourneyInput,
  limited: boolean,
): RoutePlan | null {
  const stop = baseline.stops.find((s) => s.station_id === stationId);
  if (!stop) return null;
  const index = baseline.legs.findIndex((e) => e.to === stop.node),
    prefix = baseline.legs.slice(0, index + 1);
  const before = baseline.stops.filter((s) =>
    prefix.slice(0, -1).some((e) => e.to === s.node),
  );
  const priorMinutes = before.every((s) => s.cost?.minutes != null)
    ? before.reduce((n, s) => n + Number(s.cost!.minutes), 0)
    : null;
  const driving = prefix.reduce((n, e) => n + e.duration_s, 0);
  const suffix = buildPlan(
    nodes,
    edges,
    model,
    input,
    "time",
    limited,
    stop.node,
    stop.arrival_pct,
    new Set([stop.node]),
    driving +
      (priorMinutes === null ? NaN : priorMinutes * 60) +
      before.length * 300,
  );
  const joinedStops = [...before, ...suffix.stops],
    allMinutes = joinedStops.every((s) => s.cost?.minutes != null)
      ? joinedStops.reduce((n, s) => n + Number(s.cost!.minutes), 0)
      : null;
  const sums = new Map<string, bigint>();
  for (const s of joinedStops)
    if (s.cost?.total != null && s.cost.currency) {
      const [a, b = ""] = s.cost.total.split(".");
      sums.set(
        s.cost.currency,
        (sums.get(s.cost.currency) ?? 0n) +
          BigInt(a) * 1000000n +
          BigInt(b.padEnd(6, "0")),
      );
    }
  const success = suffix.battery_feasible === true;
  return {
    ...suffix,
    id: "recovery",
    legs: [...prefix, ...(success ? suffix.legs : [])],
    stops: joinedStops,
    distance_m:
      prefix.reduce((n, e) => n + e.distance_m, 0) +
      (success ? suffix.distance_m : 0),
    driving_s: driving + (success ? suffix.driving_s : 0),
    energy_kwh: round(
      prefix.reduce((n, e) => n + (e.energy_kwh ?? 0), 0) +
        (success ? (suffix.energy_kwh ?? 0) : 0),
    ),
    min_battery_pct: Math.min(
      ...prefix.map((e) => e.arrival_pct ?? 100),
      suffix.min_battery_pct ?? 100,
    ),
    charging_minutes: allMinutes,
    elapsed_s:
      success && allMinutes !== null
        ? driving +
          suffix.driving_s +
          allMinutes * 60 +
          joinedStops.length * 300
        : null,
    charging_cost_complete:
      success && joinedStops.every((s) => s.cost?.complete),
    charging_costs: [...sums].map(([currency, n]) => ({
      currency,
      amount: `${n / 1000000n}.${(n % 1000000n).toString().padStart(6, "0")}`,
    })),
    detour_m: null,
    status: success ? "UNCERTAIN" : suffix.status,
    warnings: [
      ...new Set([
        ...baseline.warnings,
        ...suffix.warnings,
        "Failure simulation starts at the failed station with its predicted arrival battery. No energy is taken from the failed charger.",
      ]),
    ],
  };
}
