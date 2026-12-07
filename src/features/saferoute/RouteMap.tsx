import { useEffect, useMemo, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import type {
  JourneyPoint,
  JourneyResult,
  RoutePlan,
} from "../../../shared/saferoute";
import { DEFAULT_MAP_STYLE, prepareMapStyle } from "../../lib/mapStyle";
import { tripMapData, tripMapPadding } from "./tripMapData";
import type { StationPin } from "../../../shared/stations";
import type { JourneyFix } from "./journeyTracking";
import { MAP_LABEL_FONT } from "../../lib/mapStyle";
maplibregl.setWorkerUrl(workerUrl);
export default function RouteMap({
  result,
  plan,
  start,
  destination,
  fitVersion = 0,
  layout = "planner",
  chargers = [],
  selectedChargerId,
  onSelectCharger,
  userPosition,
}: {
  result: JourneyResult | null;
  plan: RoutePlan | null;
  start: JourneyPoint;
  destination: JourneyPoint;
  fitVersion?: number;
  layout?: "planner" | "results";
  chargers?: StationPin[];
  selectedChargerId?: string | null;
  onSelectCharger?(id: string): void;
  userPosition?: JourneyFix | null;
}) {
  const container = useRef<HTMLDivElement>(null),
    instance = useRef<maplibregl.Map | null>(null),
    pins = useRef<maplibregl.Marker[]>([]);
  const data = useMemo(
    () => tripMapData(result, plan, start, destination),
    [result, plan, start, destination],
  );
  const latest = useRef(data);
  latest.current = data;
  const selectCharger = useRef(onSelectCharger);
  selectCharger.current = onSelectCharger;
  const selectedId = useRef(selectedChargerId);
  selectedId.current = selectedChargerId;
  const currentLayout = useRef(layout);
  currentLayout.current = layout;
  const chargerData = useMemo(() => {
    const modeled = new Set([
      ...(plan?.stops.map((s) => s.station_id) ?? []),
      ...(plan?.backups
        .filter((b) => b.energy_feasible)
        .map((b) => b.alternative_station_id) ?? []),
    ]);
    return {
      type: "FeatureCollection" as const,
      features:
        result && plan
          ? chargers
              .filter(
                (p) =>
                  !modeled.has(p.id) &&
                  Number.isFinite(p.latitude) &&
                  Number.isFinite(p.longitude),
              )
              .map((p) => ({
                type: "Feature" as const,
                properties: { id: p.id, name: p.name },
                geometry: {
                  type: "Point" as const,
                  coordinates: [p.longitude, p.latitude],
                },
              }))
          : [],
    };
  }, [chargers, result, plan]);
  const latestChargers = useRef(chargerData);
  latestChargers.current = chargerData;
  const [error, setError] = useState(""),
    [ready, setReady] = useState(false),
    [attempt, setAttempt] = useState(0);
  const padding = () =>
    tripMapPadding(
      container.current?.clientWidth || window.innerWidth,
      container.current?.clientHeight || window.innerHeight,
      currentLayout.current,
    );
  const fit = () => {
    const map = instance.current;
    if (!map) return;
    const points = latest.current.positions;
    if (!points.length)
      map.fitBounds(
        [
          [68, 6],
          [98, 37.5],
        ],
        { padding: padding(), duration: 0 },
      );
    else {
      const bounds = new maplibregl.LngLatBounds();
      points.forEach((p) => bounds.extend(p));
      map.fitBounds(bounds, {
        padding: padding(),
        maxZoom: points.length === 1 ? 10 : 13,
        duration: 0,
      });
    }
  };
  const update = () => {
    const map = instance.current,
      source = map?.getSource("journey") as
        maplibregl.GeoJSONSource | undefined;
    if (!map || !source) return;
    setReady(false);
    source.setData(latest.current.roads);
    pins.current.forEach((m) => m.remove());
    pins.current = latest.current.markers.map((marker) => {
      const element = document.createElement("button");
      element.type = "button";
      element.className = `sr-marker ${marker.kind}`;
      element.textContent = marker.label;
      element.setAttribute(
        "aria-label",
        `${marker.kind === "endpoint" ? "Endpoint" : marker.kind === "charging" ? "Charging stop" : "Conditional backup"}: ${marker.point.label}`,
      );
      const detail = document.createElement("div");
      detail.textContent = marker.detail;
      if (marker.station_id) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = "View station details";
        button.addEventListener("click", () =>
          selectCharger.current?.(marker.station_id!),
        );
        detail.appendChild(button);
      }
      return new maplibregl.Marker({ element })
        .setLngLat([marker.point.lon, marker.point.lat])
        .setPopup(new maplibregl.Popup({ offset: 22 }).setDOMContent(detail))
        .addTo(map);
    });
    fit();
    map.once("render", () => {
      if (instance.current === map && map.isSourceLoaded("journey"))
        setReady(true);
    });
    map.triggerRepaint();
  };
  useEffect(() => {
    if (!container.current) return;
    let map: maplibregl.Map | undefined,
      alive = true;
    setReady(false);
    setError("");
    try {
      map = new maplibregl.Map({
        container: container.current,
        style: import.meta.env.VITE_MAP_STYLE_URL || DEFAULT_MAP_STYLE,
        transformStyle: prepareMapStyle,
        bounds: [
          [68, 6],
          [98, 37.5],
        ],
        fitBoundsOptions: { padding: padding(), duration: 0 },
        attributionControl: { compact: true },
        maxTileCacheSize: 64,
        renderWorldCopies: false,
        cooperativeGestures: false,
        fadeDuration: window.matchMedia("(prefers-reduced-motion: reduce)")
          .matches
          ? 0
          : 150,
      });
      instance.current = map;
      map.addControl(
        new maplibregl.NavigationControl({ showCompass: false }),
        "top-right",
      );
      map.on("error", () => {
        if (alive)
          setError(
            "Some map tiles could not load. Your trip inputs and route details remain available in the panel.",
          );
      });
      // Route readiness follows its own rendered GeoJSON, independently of
      // unrelated basemap tiles or ongoing camera animations.
      map.on("sourcedata", (event) => {
        if (!alive || event.sourceId !== "journey" || !event.isSourceLoaded)
          return;
        map?.once("render", () => {
          if (
            alive &&
            map &&
            instance.current === map &&
            map.isSourceLoaded("journey")
          )
            setReady(true);
        });
      });
      map.on("load", () => {
        if (!map || !alive) return;
        map.addSource("journey", {
          type: "geojson",
          data: latest.current.roads,
        });
        map.addLayer({
          id: "journey-outline",
          type: "line",
          source: "journey",
          paint: {
            "line-color": "#262a33",
            "line-width": 9,
            "line-opacity": 0.8,
          },
          layout: { "line-cap": "round", "line-join": "round" },
        });
        map.addLayer({
          id: "journey-road",
          type: "line",
          source: "journey",
          paint: { "line-color": "#ffe014", "line-width": 4 },
          layout: { "line-cap": "round", "line-join": "round" },
        });
        map.addSource("route-locations", {
          type: "geojson",
          data: latestChargers.current,
          cluster: true,
          clusterRadius: 35,
          clusterMaxZoom: 13,
        });
        map.addLayer({
          id: "route-location-clusters",
          type: "circle",
          source: "route-locations",
          filter: ["has", "point_count"],
          paint: {
            "circle-color": "#cfc8bc",
            "circle-radius": 20,
            "circle-stroke-width": 2,
            "circle-stroke-color": "#262a33",
          },
        });
        map.addLayer({
          id: "route-location-count",
          type: "symbol",
          source: "route-locations",
          filter: ["has", "point_count"],
          layout: {
            "text-field": ["get", "point_count_abbreviated"],
            "text-size": 12,
            "text-font": [...MAP_LABEL_FONT],
          },
          paint: { "text-color": "#262a33" },
        });
        map.addLayer({
          id: "route-location-points",
          type: "circle",
          source: "route-locations",
          filter: ["!", ["has", "point_count"]],
          paint: {
            "circle-color": "#fffdf7",
            "circle-radius": 10,
            "circle-stroke-color": "#777c6b",
            "circle-stroke-width": 2,
          },
        });
        map.addLayer({
          id: "route-location-label",
          type: "symbol",
          source: "route-locations",
          filter: ["!", ["has", "point_count"]],
          layout: {
            "text-field": "EV",
            "text-size": 8,
            "text-font": [...MAP_LABEL_FONT],
            "text-allow-overlap": true,
          },
          paint: { "text-color": "#262a33" },
        });
        map.addLayer({
          id: "route-location-selected",
          type: "circle",
          source: "route-locations",
          filter: ["==", ["get", "id"], selectedId.current ?? ""],
          paint: {
            "circle-color": "rgba(255,224,20,.35)",
            "circle-radius": 15,
            "circle-stroke-width": 2,
            "circle-stroke-color": "#262a33",
          },
        });
        map.on("click", "route-location-points", (event) => {
          const id = event.features?.[0]?.properties?.id;
          if (typeof id === "string") selectCharger.current?.(id);
        });
        map.on("click", "route-location-clusters", async (event) => {
          try {
            const feature = event.features?.[0];
            if (!feature || !map) return;
            const zoom = await (
              map.getSource("route-locations") as maplibregl.GeoJSONSource
            ).getClusterExpansionZoom(Number(feature.properties?.cluster_id));
            if (alive)
              map.easeTo({
                center: (feature.geometry as GeoJSON.Point).coordinates as [
                  number,
                  number,
                ],
                zoom,
                duration: window.matchMedia("(prefers-reduced-motion: reduce)")
                  .matches
                  ? 0
                  : 250,
              });
          } catch {
            /* Source can change while a cluster expands. */
          }
        });
        for (const layer of [
          "route-location-points",
          "route-location-clusters",
        ]) {
          map.on("mouseenter", layer, () => {
            if (map) map.getCanvas().style.cursor = "pointer";
          });
          map.on("mouseleave", layer, () => {
            if (map) map.getCanvas().style.cursor = "";
          });
        }
        update();
      });
    } catch {
      setError(
        "The interactive map could not start. Trip inputs and route details remain available in the panel.",
      );
    }
    const resize = new ResizeObserver(() => {
      if (!alive || !map) return;
      map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
      map.resize();
      fit();
    });
    resize.observe(container.current);
    return () => {
      alive = false;
      resize.disconnect();
      pins.current.forEach((m) => m.remove());
      pins.current = [];
      map?.remove();
      instance.current = null;
    };
  }, [attempt]);
  useEffect(() => {
    update();
  }, [data.key]);
  useEffect(() => {
    instance.current?.resize();
    fit();
  }, [fitVersion, layout]);
  useEffect(() => {
    (
      instance.current?.getSource("route-locations") as
        maplibregl.GeoJSONSource | undefined
    )?.setData(chargerData);
  }, [chargerData]);
  useEffect(() => {
    const map = instance.current;
    if (!map?.getLayer("route-location-selected")) return;
    map.setFilter("route-location-selected", [
      "==",
      ["get", "id"],
      selectedChargerId ?? "",
    ]);
    const point = latestChargers.current.features.find(
      (f) => f.properties.id === selectedChargerId,
    )?.geometry.coordinates;
    if (point)
      map.easeTo({
        center: point as [number, number],
        zoom: Math.max(13.5, map.getZoom()),
        duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? 0
          : 250,
      });
  }, [selectedChargerId]);
  const gpsMarker = useRef<maplibregl.Marker | null>(null);
  useEffect(() => {
    const map = instance.current;
    if (!map || !userPosition) {
      gpsMarker.current?.remove();
      gpsMarker.current = null;
      return;
    }
    if (!gpsMarker.current) {
      const dot = document.createElement("div");
      dot.className = "aj-gps-marker";
      dot.setAttribute("aria-label", "Your GPS location");
      gpsMarker.current = new maplibregl.Marker({ element: dot })
        .setLngLat([userPosition.lon, userPosition.lat])
        .addTo(map);
    } else gpsMarker.current.setLngLat([userPosition.lon, userPosition.lat]);
    map.easeTo({
      center: [userPosition.lon, userPosition.lat],
      zoom: Math.max(14, map.getZoom()),
      duration: 0,
    });
  }, [userPosition, ready]);
  useEffect(
    () => () => {
      gpsMarker.current?.remove();
      gpsMarker.current = null;
    },
    [],
  );
  return (
    <div className="sr-map-wrap">
      <div
        className="sr-map"
        data-route-ready={ready}
        data-road-segments={data.roads.features.length}
        data-nearby-locations={chargerData.features.length}
        ref={container}
        role="region"
        aria-label="Journey map. Route and charging details are available in the trip panel."
      />
      {error && (
        <div role="status" className="sr-map-notice">
          {error}
          <button type="button" onClick={() => setAttempt((v) => v + 1)}>
            Retry map
          </button>
        </div>
      )}
      {data.omittedLegs > 0 && (
        <p className="sr-map-notice" role="status">
          Some road geometry is invalid and has been omitted. No substitute
          route has been drawn.
        </p>
      )}
      <div className="sr-map-legend">
        <span>
          <i className="tp-key-location" /> Nearby location · check EV match
        </span>
        <span>
          <i className="tp-key-endpoint" /> Start / destination
        </span>
        <span>
          <i className="tp-key-charge" /> Charging stop
        </span>
        <span>
          <i className="tp-key-backup" /> Conditional backup
        </span>
      </div>
      {result && plan && (
        <p className="sr-routing-attribution">{result.source.attribution}</p>
      )}
    </div>
  );
}
