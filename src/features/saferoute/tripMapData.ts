import type {
  JourneyPoint,
  JourneyResult,
  RoutePlan,
} from "../../../shared/saferoute";
export function validMapPoint(
  point?: JourneyPoint | null,
): point is JourneyPoint {
  return (
    !!point &&
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lon) &&
    Math.abs(point.lat) <= 85 &&
    Math.abs(point.lon) <= 180
  );
}
export function tripMapPadding(
  width: number,
  height: number,
  layout: "planner" | "results" = "planner",
) {
  if (layout === "results")
    return {
      top: Math.min(64, height * 0.15),
      bottom: Math.min(70, height * 0.18),
      left: Math.min(60, width * 0.12),
      right: Math.min(80, width * 0.14),
    };
  return width > 900
    ? {
        top: Math.min(100, height * 0.18),
        bottom: Math.min(80, height * 0.14),
        left: 495,
        right: 85,
      }
    : {
        top: Math.min(125, height * 0.22),
        bottom: Math.min(155, height * 0.28),
        left: 35,
        right: 45,
      };
}
export type TripMapMarker = {
  id: string;
  point: JourneyPoint;
  kind: "endpoint" | "charging" | "backup";
  label: string;
  detail: string;
  station_id?: string;
};
/** Only provider road coordinates become lines. Draft endpoints never imply a road. */
export function tripMapData(
  result: JourneyResult | null,
  plan: RoutePlan | null,
  start: JourneyPoint,
  destination: JourneyPoint,
) {
  const markers: TripMapMarker[] = [];
  const features: {
    type: "Feature";
    properties: Record<string, string>;
    geometry: { type: "LineString"; coordinates: [number, number][] };
  }[] = [];
  let omittedLegs = 0;
  if (result && plan) {
    for (const leg of plan.legs) {
      if (
        leg.coordinates.length < 2 ||
        leg.coordinates.some(
          ([lon, lat]) => !validMapPoint({ label: "", lon, lat }),
        )
      ) {
        omittedLegs++;
        continue;
      }
      features.push({
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates: leg.coordinates },
      });
    }
    const backups = new Set<string>(
      plan.backups.flatMap((b) =>
        b.energy_feasible && b.alternative_station_id
          ? [b.alternative_station_id]
          : [],
      ),
    );
    result.nodes.forEach((node, i) => {
      if (!validMapPoint(node.point)) return;
      const endpoint = i === 0 || i === result.nodes.length - 1,
        stop = plan.stops.find((s) => s.node === i);
      if (
        !endpoint &&
        !stop &&
        (!node.station_id || !backups.has(node.station_id))
      )
        return;
      const kind = endpoint ? "endpoint" : stop ? "charging" : "backup";
      markers.push({
        id: `${kind}:${i}`,
        point: node.point,
        station_id: node.station_id,
        kind,
        label: endpoint
          ? i === 0
            ? "A"
            : "B"
          : stop
            ? String(plan.stops.indexOf(stop) + 1)
            : "+",
        detail: `${node.point.label}${stop ? ` - predicted arrival ${stop.arrival_pct.toFixed(1)}% - live operation unconfirmed` : kind === "backup" ? " - conditional battery-model backup; live operation unconfirmed" : ""}`,
      });
    });
  } else {
    for (const [i, point] of [start, destination].entries()) {
      if (validMapPoint(point))
        markers.push({
          id: `draft:${i}`,
          point,
          kind: "endpoint",
          label: i === 0 ? "A" : "B",
          detail: `${point.label} - road route not yet calculated`,
        });
    }
  }
  const roads = { type: "FeatureCollection" as const, features };
  const positions: [number, number][] = [
    ...features.flatMap((f) => f.geometry.coordinates),
    ...markers.map((m) => [m.point.lon, m.point.lat] as [number, number]),
  ];
  return {
    roads,
    markers,
    positions,
    omittedLegs,
    key: JSON.stringify({ roads, markers }),
  };
}
