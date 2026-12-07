// SYNTHETIC ENGINEERING FIXTURES ONLY. Never imported by production modules.
import { journeyInput } from "../../shared/saferoute";
import type {
  JourneyModel,
  RouteNode,
  RoadEdge,
  JourneyResult,
  JourneyInput,
} from "../../shared/saferoute";
import { buildPlan, attachBackups, recoverPlan } from "../../shared/saferoute";
import { calculateRow } from "../../shared/truecost";
import {
  costVehicle,
  costStation,
  currentCostTariff as costTariff,
} from "./truecost";
export const tripInput = journeyInput.parse({
  vehicle_id: costVehicle.id,
  start: { label: "TEST START", lat: 22, lon: 73 },
  destination: { label: "TEST DESTINATION", lat: 22, lon: 74.5 },
  current_pct: 35,
  reserve_pct: 10,
  consumption_margin_pct: 0,
  departure_at: new Date(Date.now() + 3600000).toISOString(),
  efficiency_pct: 100,
  average_power_pct: 100,
});
export const tripModel: JourneyModel = {
  usable_kwh: 50,
  consumption: 20,
  verified: true,
  source: "SYNTHETIC TEST ONLY",
  profile: "driving-car",
  profile_certain: true,
  vehicle_name: costVehicle.name,
  vehicle_id: costVehicle.id,
};
export function tripNodes(): RouteNode[] {
  return [
    { point: tripInput.start, ready: true, warnings: [] },
    ...[1, 2].map((i) => ({
      point: { label: `TEST STATION ${i}`, lon: 73.2 + i * 0.1, lat: 22 },
      station_id: costStation(i).id,
      connector_id: costStation(i).connectors[0].id,
      ready: false,
      warnings: ["TEST: operation unconfirmed"],
      price: (from: number, to: number, at: number) =>
        calculateRow(
          costVehicle,
          costStation(i),
          costStation(i).connectors[0],
          [costTariff(i)],
          {
            vehicle_id: costVehicle.id,
            stations: [],
            current_pct: from,
            target_pct: to,
            efficiency_pct: 100,
            average_power_pct: 100,
            extra_parking_minutes: 0,
          },
          at,
        ),
    })),
    { point: tripInput.destination, ready: true, warnings: [] },
  ];
}
export function tripEdges(): RoadEdge[] {
  const nodes = tripNodes();
  return [
    [0, 3, 200000],
    [0, 1, 50000],
    [0, 2, 60000],
    [1, 2, 10000],
    [2, 1, 10000],
    [1, 3, 150000],
    [2, 3, 140000],
  ].map(([from, to, distance_m]) => ({
    from,
    to,
    distance_m,
    duration_s: distance_m / 20,
    coordinates: [
      [nodes[from].point.lon, nodes[from].point.lat],
      [nodes[to].point.lon, nodes[to].point.lat],
    ],
    fetched_at: new Date().toISOString(),
    warnings: [],
  }));
}
export function tripResult(
  input: JourneyInput = tripInput,
  failure?: string,
): JourneyResult {
  const nodes = tripNodes(),
    edges = tripEdges();
  // Distinct test-only road alternatives: quicker road via 1, shorter road via 2.
  edges.find((e) => e.from === 0 && e.to === 1)!.distance_m = 55000;
  edges.find((e) => e.from === 0 && e.to === 1)!.duration_s = 1000;
  edges.find((e) => e.from === 1 && e.to === 3)!.duration_s = 3000;
  const routes = ["time", "distance"].map((s) =>
    attachBackups(
      buildPlan(nodes, edges, tripModel, input, s as "time" | "distance"),
      nodes,
      edges,
      tripModel,
      input,
      false,
    ),
  );
  return {
    engine_version: "saferoute-1",
    calculated_at: new Date().toISOString(),
    input,
    model: tripModel,
    routes: failure
      ? [
          recoverPlan(
            routes[0],
            failure,
            nodes,
            edges,
            tripModel,
            input,
            false,
          )!,
        ]
      : routes,
    nodes: nodes.map(({ price: _, ...n }) => n),
    source: {
      provider: "openrouteservice",
      attribution: "SYNTHETIC TEST ROAD DATA ONLY",
      profile: "driving-car",
      fetched_at: new Date().toISOString(),
    },
    assumptions: ["SYNTHETIC TEST MODEL. Not production routing."],
    search_limited: false,
    ...(failure
      ? {
          failed_simulation: { station_id: failure, baseline_route_id: "time" },
        }
      : {}),
  };
}
