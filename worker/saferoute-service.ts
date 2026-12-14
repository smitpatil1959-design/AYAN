import type { Context } from "hono";
import type { Env } from "./env";
import { getGarage } from "./routes/ev";
import { authorizedVehicle, normalizeStation } from "./station-service";
import { RoutingProvider } from "./routing-provider";
import { fail } from "./errors";
import { ensureStationCoverage } from "./station-coverage";
import { stationQuery } from "../shared/stations";
import {
  loadJourneyCorridor,
  selectJourneySites,
  journeyRoadPairs,
} from "./journey-corridor";
import { readiness, operationalStatus, openAt } from "../shared/stations";
import type { Station } from "../shared/stations";
import { evaluateCompatibility } from "../shared/ev/compatibility";
import { calculateRow, tariffSchema } from "../shared/truecost";
import type { Tariff, CostVehicle } from "../shared/truecost";
import {
  selectProfile,
  buildPlan,
  attachBackups,
  recoverPlan,
} from "../shared/saferoute";
import type {
  JourneyInput,
  JourneyModel,
  JourneyResult,
  RouteNode,
  RoadEdge,
} from "../shared/saferoute";

function positive(v: unknown, max: number) {
  return typeof v === "number" && Number.isFinite(v) && v > 0 && v <= max
    ? v
    : null;
}
export async function planJourney(
  c: Context<Env>,
  raw: JourneyInput,
  failedStation?: string,
): Promise<JourneyResult> {
  // Missing provider is an explicit blocker, before discovery, pricing or synthetic route generation.
  const signal = AbortSignal.any([
    c.req.raw.signal,
    AbortSignal.timeout(75000),
  ]);
  const provider = new RoutingProvider(c.env, signal),
    db = c.get("db"),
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
  if (!vehicle)
    fail(404, "VEHICLE_NOT_FOUND", "Your selected EV could not be found.");
  const input = { ...raw, vehicle_id: vehicleId },
    verified = await authorizedVehicle(db, user.id, vehicleId),
    selected = selectProfile(verified.category);
  if (selected.heavy && !input.heavy)
    fail(
      400,
      "HEAVY_RESTRICTIONS_REQUIRED",
      "Enter vehicle height, width, length, operating weight and axle load for commercial routing.",
    );
  const catalog = vehicle.applicability_warning ? null : vehicle.catalog;
  const capacity = positive(
    vehicle.specs.battery_usable_kwh ?? catalog?.specs.battery_usable_kwh,
    5000,
  );
  const consumption = positive(
    input.consumption_kwh_per_100km ??
      vehicle.specs.energy_kwh_per_100km ??
      catalog?.specs.energy_kwh_per_100km,
    1000,
  );
  const sourceDate = Date.parse(catalog?.verified_at ?? "");
  const model: JourneyModel = {
    usable_kwh: capacity,
    consumption,
    verified:
      !!catalog &&
      catalog.verification_status === "verified" &&
      Number.isFinite(sourceDate) &&
      sourceDate <= Date.now() &&
      input.consumption_kwh_per_100km === undefined &&
      vehicle.specs.battery_usable_kwh == null &&
      vehicle.specs.energy_kwh_per_100km == null,
    source:
      input.consumption_kwh_per_100km !== undefined
        ? "Explicit journey consumption assumption"
        : vehicle.specs.energy_kwh_per_100km != null ||
            vehicle.specs.battery_usable_kwh != null
          ? "Personal Garage specifications"
          : (catalog?.sources?.reference ?? "Vehicle evidence unavailable"),
    profile: selected.profile,
    profile_certain: selected.certain,
    vehicle_name:
      vehicle.nickname || `${vehicle.manufacturer} ${vehicle.model}`,
    vehicle_id: vehicleId,
  };
  const vehicleType = selected.heavy
    ? verified.category === "bus"
      ? "bus"
      : ["van", "delivery_van"].includes(verified.category)
        ? "delivery"
        : "hgv"
    : selected.certain
      ? "car"
      : "limited";
  const direct = await provider.road(
    0,
    1,
    input.start,
    input.destination,
    selected.profile,
    input,
    vehicleType,
  );
  if (!direct)
    fail(
      400,
      "ROAD_ROUTE_NOT_FOUND",
      "No road route was returned between these places. For a broad region such as Jammu and Kashmir, choose a specific city such as Jammu or Srinagar. If you already chose a city, review optional route restrictions. No straight-line substitute is used.",
    );
  const shortest = await provider.road(
    0,
    1,
    input.start,
    input.destination,
    selected.profile,
    input,
    vehicleType,
    "shortest",
  );
  const roads =
    shortest &&
    JSON.stringify(shortest.coordinates) !== JSON.stringify(direct.coordinates)
      ? [direct, shortest]
      : [direct];
  const coverageSignal = AbortSignal.any([signal, AbortSignal.timeout(25000)]);
  const directSufficient =
    capacity !== null &&
    consumption !== null &&
    roads.every(
      (road) =>
        (((road.distance_m / 1000) * consumption) / 100) *
          (1 + input.consumption_margin_pct / 100) <=
        (capacity * (input.current_pct - input.reserve_pct)) / 100,
    );
  const corridor = directSufficient
    ? { stations: [], limited: false, warnings: [], areas: 0 }
    : await loadJourneyCorridor(
        roads,
        async (point) =>
          coverageSignal.aborted
            ? {
                state: "unavailable",
                message:
                  "Source refresh reached its time budget; stored records retained.",
              }
            : ensureStationCoverage(
                c.env,
                stationQuery.parse({ country: "IN", ...point, radius: 49 }),
                coverageSignal,
              ),
        async (point) => {
          const { data, error } = await db
            .rpc("discover_charging_stations", {
              p_query: {
                country: "IN",
                ...point,
                radius: 50,
                offset: 0,
                limit: 100,
              },
            })
            .abortSignal(signal);
          if (error)
            fail(
              503,
              "DISCOVERY_NOT_READY",
              "Charging stations could not be loaded for this road corridor.",
            );
          return (Array.isArray(data) ? data : [])
            .map(normalizeStation)
            .filter((s): s is Station => !!s);
        },
        signal,
      );
  const eligible: {
    station: Station;
    connector: Station["connectors"][number];
    near: number;
    progress: number;
    warnings: string[];
    ready: boolean;
  }[] = [];
  let limited = corridor.limited;
  for (const { station, near, progress } of corridor.stations) {
    const assessment = readiness(
      verified.paths,
      station,
      Date.parse(input.departure_at),
      verified.category,
    );
    if (assessment.technical_status === "INSUFFICIENT_INFORMATION")
      limited = true;
    if (assessment.category === "NOT_SUITABLE") continue;
    // Only positively compatible wired equipment can become a charging stop. Swapping energy/time models are not invented.
    const connectors = station.connectors.filter(
      (connector) =>
        connector.mode !== "SWAP" &&
        evaluateCompatibility(verified.paths, connector.capability).status ===
          "COMPATIBLE" &&
        operationalStatus(connector, Date.now()) !== "UNAVAILABLE",
    );
    const connector = connectors.sort(
      (a, b) =>
        (b.power_kw ?? 0) - (a.power_kw ?? 0) || a.id.localeCompare(b.id),
    )[0];
    if (!connector) continue;
    eligible.push({
      station,
      connector,
      near,
      progress,
      ready: false,
      warnings: [
        ...assessment.warnings,
        ...assessment.missing_requirements,
        "Station approach is road-snapped within 350 m. Confirm the drivable site entrance.",
        "Future charger operation, queues and access must be confirmed before travel.",
      ],
    });
  }
  const picked = selectJourneySites(eligible);
  if (eligible.length > picked.length) limited = true;
  const tariffs: Tariff[] = [];
  const malformed = new Set<string>();
  if (picked.length) {
    const { data, error } = await db
      .from("charging_tariffs")
      .select("id,connector_id,terms")
      .in(
        "connector_id",
        picked.map((s) => s.connector.id),
      )
      .is("retired_at", null)
      .limit(251);
    if (error)
      fail(
        503,
        "TARIFFS_NOT_READY",
        "Apply the Phase 04 TrueCost migration before calculating charging stops.",
      );
    if ((data?.length ?? 0) > 250)
      fail(503, "TARIFF_LIMIT", "Too many active tariffs to evaluate safely.");
    for (const row of data ?? []) {
      const p = tariffSchema.safeParse(row.terms);
      if (p.success && p.data.connector_id === row.connector_id)
        tariffs.push({ ...p.data, id: row.id });
      else malformed.add(row.connector_id);
    }
  }
  const costVehicle: CostVehicle = {
    id: vehicleId,
    name: model.vehicle_name,
    usable_kwh: capacity?.toFixed(6) ?? null,
    capacity_source: model.source,
    paths: verified.paths,
  };
  const nodes: RouteNode[] = [
    { point: input.start, ready: true, warnings: [] },
    ...picked.map((s) => ({
      point: {
        label: s.station.name,
        lon: s.station.longitude,
        lat: s.station.latitude,
      },
      station_id: s.station.id,
      connector_id: s.connector.id,
      station_source: {
        url: s.station.source_url,
        updated_at: s.station.source_updated_at,
        attribution: s.station.attribution,
      },
      ready: s.ready,
      warnings: s.warnings,
      availableAt: (at: number) =>
        !Number.isFinite(at) ||
        openAt(s.station.opening_schedule, at) !== false,
      price: (from: number, to: number, at: number) => {
        const row = calculateRow(
          costVehicle,
          s.station,
          s.connector,
          malformed.has(s.connector.id) ? [] : tariffs,
          {
            vehicle_id: vehicleId,
            stations: [],
            current_pct: from,
            target_pct: to,
            efficiency_pct: input.efficiency_pct,
            average_power_pct: input.average_power_pct,
            extra_parking_minutes: 0,
          },
          Number.isFinite(at) ? at : Date.parse(input.departure_at),
        );
        return Number.isFinite(at)
          ? row
          : {
              ...row,
              total: null,
              complete: false,
              warnings: [
                ...row.warnings,
                "Arrival time is unknown, so tariff validity at arrival cannot be confirmed.",
              ],
            };
      },
    })),
    { point: input.destination, ready: true, warnings: [] },
  ];
  const dest = nodes.length - 1,
    edges: RoadEdge[] = [{ ...direct, to: dest }];
  if (shortest && roads.length > 1) edges.push({ ...shortest, to: dest });
  const pairs = journeyRoadPairs(picked.length);
  for (let i = 0; i < pairs.length; i += 3) {
    const batch = await Promise.all(
      pairs
        .slice(i, i + 3)
        .map((p) =>
          provider.road(
            p.from,
            p.to,
            nodes[p.from].point,
            nodes[p.to].point,
            selected.profile,
            input,
            vehicleType,
          ),
        ),
    );
    for (const edge of batch) if (edge) edges.push(edge);
  }
  const routes = ["time", "distance"].map((strategy) =>
    attachBackups(
      buildPlan(
        nodes,
        edges,
        model,
        input,
        strategy as "time" | "distance",
        limited,
      ),
      nodes,
      edges,
      model,
      input,
      limited,
    ),
  );
  const distinct = routes.filter(
    (r, i) =>
      !i ||
      JSON.stringify(r.legs.map((e) => [e.from, e.to, e.coordinates])) !==
        JSON.stringify(
          routes[0].legs.map((e) => [e.from, e.to, e.coordinates]),
        ),
  );
  let simulation: JourneyResult["failed_simulation"];
  if (failedStation) {
    const baseline = distinct.find((r) =>
      r.stops.some((s) => s.station_id === failedStation),
    );
    if (!baseline)
      fail(
        400,
        "FAILED_STOP_NOT_PLANNED",
        "This station is not a charging stop in the current baseline plan. Recalculate before simulating failure.",
      );
    const recovery = recoverPlan(
      baseline,
      failedStation,
      nodes,
      edges,
      model,
      input,
      limited,
    )!;
    distinct.splice(0, distinct.length, recovery);
    simulation = { station_id: failedStation, baseline_route_id: baseline.id };
  }
  return {
    engine_version: "saferoute-1",
    calculated_at: new Date().toISOString(),
    input,
    model,
    routes: distinct,
    nodes: nodes.map(({ price: _, availableAt: __, ...node }) => node),
    source: {
      provider: "openrouteservice",
      profile: selected.profile,
      attribution:
        "Routing © openrouteservice / HeiGIT; road data © OpenStreetMap contributors",
      fetched_at: edges.map((e) => e.fetched_at).sort()[0],
    },
    search_limited: limited,
    assumptions: [
      `Consumption ${consumption ?? "unknown"} kWh/100 km with ${input.consumption_margin_pct}% margin; usable battery ${capacity ?? "unknown"} kWh. No nominal-capacity substitution.`,
      `Reserve ${input.reserve_pct}% enforced at every routed leg; charging target ${input.charge_to_pct}%.`,
      `Consumption is constant at the selected rate plus margin. Weather, elevation, speed, HVAC, payload and battery degradation are not measured. Catalog usable capacity is not a battery health test.`,
      `TrueCost assumes ${input.efficiency_pct}% charging efficiency and ${input.average_power_pct}% of the compatible power limit; no measured charging curve.`,
      `Charging uses conservative whole-percent SOC bounds for fees/time and a five-minute stop overhead.`,
      ...corridor.warnings,
      `When charging may be needed, source areas are refreshed before candidate selection. Up to 12 areas with 100 records each, ten compatible wired sites and 23 road requests are evaluated. Larger graphs use forward/skip-one roads; other alternatives may exist.`,
      `Road legs use provider distances, not geographic proximity. First/last 350 m may require site-entrance verification.`,
      `Road durations are provider profile estimates without live traffic prediction. Separate station records do not prove independent electricity supply or access.`,
      `Only verified compatible wired charging is modeled. Battery swapping needs ecosystem-specific energy and service-time evidence and is not planned automatically.`,
      `Only charging expenses are estimated. Tolls, initial battery energy, accommodation and other journey expenses are unknown; total journey cost is unavailable.`,
      `Mixed currencies are kept separate. Missing tariffs never become zero. Backups are conditional road-and-battery scenarios, never live availability promises.`,
    ],
    ...(simulation ? { failed_simulation: simulation } : {}),
  };
}
