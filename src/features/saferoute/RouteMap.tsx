import { useEffect, useMemo, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import {
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Navigation,
  PlugZap,
} from "lucide-react";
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
import { journeyProgress, nearbyAlert } from "./journeyTracking";
import type { JourneyFix } from "./journeyTracking";
import { MAP_LABEL_FONT } from "../../lib/mapStyle";
maplibregl.setWorkerUrl(workerUrl);

function gpsBearing(from: JourneyFix, to: JourneyFix) {
  const lat1 = (from.lat * Math.PI) / 180;
  const lat2 = (to.lat * Math.PI) / 180;
  const deltaLon = ((to.lon - from.lon) * Math.PI) / 180;
  if (Math.abs(to.lat - from.lat) + Math.abs(to.lon - from.lon) < 0.00004)
    return null;
  const y = Math.sin(deltaLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(deltaLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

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
  activeJourney = false,
  recenterVersion = 0,
  chargersLoading = false,
  chargersLimited = false,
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
  activeJourney?: boolean;
  recenterVersion?: number;
  chargersLoading?: boolean;
  chargersLimited?: boolean;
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
  const currentActive = useRef(activeJourney);
  currentActive.current = activeJourney;
  const latestPosition = useRef(userPosition ?? null);
  latestPosition.current = userPosition ?? null;
  const latestMapPosition = useRef<{ lat: number; lon: number } | null>(null);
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
  const nearbyChargerData = useMemo(
    () => ({
      type: "FeatureCollection" as const,
      features:
        activeJourney && userPosition
          ? chargers
              .filter((station) =>
                nearbyAlert(
                  userPosition,
                  { lat: station.latitude, lon: station.longitude },
                  500,
                ),
              )
              .map((station) => ({
                type: "Feature" as const,
                properties: { id: station.id, name: station.name },
                geometry: {
                  type: "Point" as const,
                  coordinates: [station.longitude, station.latitude],
                },
              }))
          : [],
    }),
    [activeJourney, chargers, userPosition],
  );
  const latestChargers = useRef(chargerData);
  latestChargers.current = chargerData;
  const latestNearbyChargers = useRef(nearbyChargerData);
  latestNearbyChargers.current = nearbyChargerData;
  const [error, setError] = useState(""),
    [ready, setReady] = useState(false),
    [attempt, setAttempt] = useState(0);
  const [cameraMode, setCameraMode] = useState<
    "overview" | "follow" | "manual"
  >("overview");
  const [mapExpanded, setMapExpanded] = useState(false);
  const cameraModeRef = useRef(cameraMode);
  cameraModeRef.current = cameraMode;
  const lastPosition = useRef<JourneyFix | null>(null);
  const course = useRef<number | null>(null);
  const padding = () => {
    const width = container.current?.clientWidth || window.innerWidth;
    const height = container.current?.clientHeight || window.innerHeight;
    if (currentActive.current) {
      if (width > 720)
        return {
          top: 24,
          bottom: 48,
          left: Math.min(740, width * 0.43),
          right: 48,
        };
      return {
        top: Math.min(130, height * 0.2),
        bottom: Math.min(360, height * 0.44),
        left: 16,
        right: 16,
      };
    }
    return tripMapPadding(width, height, currentLayout.current);
  };
  const fit = () => {
    const map = instance.current;
    if (!map) return;
    const points: [number, number][] = [
      ...latest.current.positions,
      ...latestChargers.current.features.map(
        (feature) => feature.geometry.coordinates as [number, number],
      ),
      ...(latestPosition.current
        ? [
            [latestPosition.current.lon, latestPosition.current.lat] as [
              number,
              number,
            ],
          ]
        : []),
    ];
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
  function focusVehicle(duration = 600) {
    const map = instance.current;
    const position = latestPosition.current;
    if (!map || !position) return;
    const target = latestMapPosition.current ?? position;
    map.setPadding(padding());
    map.easeTo({
      center: [target.lon, target.lat],
      zoom: Math.max(15.5, Math.min(16.5, map.getZoom())),
      bearing: course.current ?? map.getBearing(),
      duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? 0
        : duration,
    });
  }
  function showRouteOverview() {
    const map = instance.current;
    if (!map) return;
    setCameraMode("overview");
    map.setBearing(0);
    map.setPitch(0);
    fit();
  }
  async function toggleMapSize() {
    const workspace =
      container.current?.closest<HTMLElement>(".sr-trip-explorer");
    if (!workspace) return;
    if (workspace.dataset.mapExpanded === "true") {
      delete workspace.dataset.mapExpanded;
      setMapExpanded(false);
      requestAnimationFrame(() => instance.current?.resize());
      return;
    }
    if (document.fullscreenElement === workspace) {
      await document.exitFullscreen();
      return;
    }
    const useNativeFullscreen =
      !window.matchMedia("(max-width: 600px)").matches;
    if (useNativeFullscreen && workspace.requestFullscreen) {
      try {
        await workspace.requestFullscreen();
        return;
      } catch {
        // Embedded previews can block the Fullscreen API.
      }
    }
    workspace.dataset.mapExpanded = "true";
    setMapExpanded(true);
    requestAnimationFrame(() => instance.current?.resize());
  }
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
            "line-width": 14,
            "line-opacity": 0.96,
          },
          layout: { "line-cap": "round", "line-join": "round" },
        });
        map.addLayer({
          id: "journey-glow",
          type: "line",
          source: "journey",
          paint: {
            "line-color": "#ffe014",
            "line-width": 10,
            "line-opacity": 0.6,
            "line-blur": 1.5,
          },
          layout: { "line-cap": "round", "line-join": "round" },
        });
        map.addLayer({
          id: "journey-road",
          type: "line",
          source: "journey",
          paint: { "line-color": "#ffe014", "line-width": 6 },
          layout: { "line-cap": "round", "line-join": "round" },
        });
        map.addLayer({
          id: "journey-direction",
          type: "symbol",
          source: "journey",
          layout: {
            "symbol-placement": "line",
            "symbol-spacing": 180,
            "text-field": "›",
            "text-font": [...MAP_LABEL_FONT],
            "text-size": 25,
            "text-keep-upright": false,
            "text-allow-overlap": true,
            "text-ignore-placement": true,
          },
          paint: {
            "text-color": "#262a33",
            "text-halo-color": "#ffe014",
            "text-halo-width": 2.5,
          },
        });
        map.addSource("route-locations", {
          type: "geojson",
          data: latestChargers.current,
          cluster: true,
          clusterRadius: 35,
          clusterMaxZoom: 13,
        });
        map.addSource("nearby-route-chargers", {
          type: "geojson",
          data: latestNearbyChargers.current,
        });
        map.addLayer({
          id: "route-location-clusters",
          type: "circle",
          source: "route-locations",
          filter: ["has", "point_count"],
          paint: {
            "circle-color": "#262a33",
            "circle-radius": 21,
            "circle-stroke-width": 2,
            "circle-stroke-color": "#ffe014",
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
          paint: { "text-color": "#ffe014" },
        });
        map.addLayer({
          id: "route-location-points",
          type: "circle",
          source: "route-locations",
          filter: ["!", ["has", "point_count"]],
          paint: {
            "circle-color": "#ffe014",
            "circle-radius": 11,
            "circle-stroke-color": "#262a33",
            "circle-stroke-width": 2.5,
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
        map.addLayer({
          id: "route-charger-nearby-halo",
          type: "circle",
          source: "nearby-route-chargers",
          paint: {
            "circle-color": "#ffe014",
            "circle-opacity": 0.28,
            "circle-radius": 25,
          },
        });
        map.addLayer({
          id: "route-charger-nearby-ring",
          type: "circle",
          source: "nearby-route-chargers",
          paint: {
            "circle-color": "rgba(255,224,20,.2)",
            "circle-radius": 17,
            "circle-stroke-color": "#262a33",
            "circle-stroke-width": 3,
          },
        });
        map.on("click", "route-location-points", (event) => {
          const id = event.features?.[0]?.properties?.id;
          if (typeof id === "string") {
            if (currentActive.current) setCameraMode("manual");
            selectCharger.current?.(id);
          }
        });
        map.on("click", "route-location-clusters", async (event) => {
          try {
            const feature = event.features?.[0];
            if (!feature || !map) return;
            const zoom = await (
              map.getSource("route-locations") as maplibregl.GeoJSONSource
            ).getClusterExpansionZoom(Number(feature.properties?.cluster_id));
            if (alive) {
              if (currentActive.current) setCameraMode("manual");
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
            }
          } catch {
            /* Source can change while a cluster expands. */
          }
        });
        map.on("dragstart", () => {
          if (currentActive.current) setCameraMode("manual");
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
    } catch (error) {
      map?.remove();
      instance.current = null;
      console.error("SafeRoute map initialization failed", error);
      setError(
        error instanceof Error && /webgl/i.test(error.message)
          ? "This browser could not create the map's WebGL context. Enable hardware acceleration or try an updated browser, then retry the map."
          : "The map could not initialize. Check the browser console for details, then retry. Trip inputs and route details remain available in the panel.",
      );
    }
    const resize = new ResizeObserver(() => {
      if (!alive || !map) return;
      map.resize();
      if (
        currentActive.current &&
        cameraModeRef.current === "follow" &&
        latestPosition.current
      ) {
        focusVehicle(0);
      } else fit();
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
    const syncMapSize = () => {
      const workspace =
        container.current?.closest<HTMLElement>(".sr-trip-explorer");
      setMapExpanded(
        !!workspace &&
          (document.fullscreenElement === workspace ||
            workspace.dataset.mapExpanded === "true"),
      );
      requestAnimationFrame(() => instance.current?.resize());
    };
    document.addEventListener("fullscreenchange", syncMapSize);
    return () => document.removeEventListener("fullscreenchange", syncMapSize);
  }, []);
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
    (
      instance.current?.getSource("nearby-route-chargers") as
        maplibregl.GeoJSONSource | undefined
    )?.setData(nearbyChargerData);
  }, [nearbyChargerData]);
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
    if (point) {
      if (currentActive.current) setCameraMode("manual");
      map.easeTo({
        center: point as [number, number],
        zoom: Math.max(13.5, map.getZoom()),
        duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? 0
          : 250,
      });
    }
  }, [selectedChargerId]);
  const gpsMarker = useRef<maplibregl.Marker | null>(null);
  const movementFrame = useRef<number | null>(null);
  const lastMarkerTarget = useRef<{ lat: number; lon: number } | null>(null);
  useEffect(() => {
    lastPosition.current = null;
    course.current = null;
    setCameraMode("overview");
  }, [activeJourney]);
  useEffect(() => {
    const map = instance.current;
    if (!map || !userPosition) {
      if (movementFrame.current !== null)
        cancelAnimationFrame(movementFrame.current);
      movementFrame.current = null;
      gpsMarker.current?.remove();
      gpsMarker.current = null;
      latestMapPosition.current = null;
      lastMarkerTarget.current = null;
      lastPosition.current = null;
      course.current = null;
      return;
    }
    const hasNewFix =
      lastPosition.current?.timestamp !== userPosition.timestamp;
    if (hasNewFix) {
      if (
        typeof userPosition.heading === "number" &&
        Number.isFinite(userPosition.heading) &&
        userPosition.heading >= 0 &&
        userPosition.heading <= 360
      )
        course.current = userPosition.heading;
      else if (lastPosition.current) {
        course.current =
          gpsBearing(lastPosition.current, userPosition) ?? course.current;
      }
      lastPosition.current = userPosition;
    }
    const matched = plan ? journeyProgress(plan, userPosition) : null;
    const snapLimitKm = Math.max(0.15, (userPosition.accuracy / 1000) * 2);
    const mapPosition =
      matched?.snappedPosition && matched.distanceFromRoadKm <= snapLimitKm
        ? matched.snappedPosition
        : { lat: userPosition.lat, lon: userPosition.lon };
    latestMapPosition.current = mapPosition;
    const target = new maplibregl.LngLat(mapPosition.lon, mapPosition.lat);
    if (!gpsMarker.current) {
      const vehicle = document.createElement("div");
      vehicle.className = "aj-vehicle-marker";
      vehicle.setAttribute("aria-label", "Your live vehicle position");
      const arrow = document.createElement("span");
      arrow.className = "aj-vehicle-marker__arrow";
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 32 32");
      svg.setAttribute("aria-hidden", "true");
      const path = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "path",
      );
      path.setAttribute("d", "M16 2 29 29 16 22 3 29 16 2Z");
      path.setAttribute("fill", "currentColor");
      path.setAttribute("stroke", "#fffdf7");
      path.setAttribute("stroke-width", "2");
      path.setAttribute("stroke-linejoin", "round");
      svg.append(path);
      arrow.append(svg);
      vehicle.append(arrow);
      gpsMarker.current = new maplibregl.Marker({
        element: vehicle,
        anchor: "center",
      })
        .setLngLat(target)
        .addTo(map);
      lastMarkerTarget.current = mapPosition;
    } else {
      const previousTarget = lastMarkerTarget.current;
      const changed =
        !previousTarget ||
        map
          .project([previousTarget.lon, previousTarget.lat])
          .dist(map.project(target)) > 1;
      if (changed && (hasNewFix || previousTarget)) {
        if (movementFrame.current !== null)
          cancelAnimationFrame(movementFrame.current);
        movementFrame.current = null;
        const marker = gpsMarker.current;
        const from = marker.getLngLat();
        const distance = from.distanceTo(target);
        if (hasNewFix && distance >= 8 && distance <= 1200) {
          const startedAt = performance.now();
          const animate = (time: number) => {
            if (gpsMarker.current !== marker) return;
            const progress = Math.min(1, (time - startedAt) / 450);
            const eased = 1 - (1 - progress) ** 3;
            marker.setLngLat([
              from.lng + (target.lng - from.lng) * eased,
              from.lat + (target.lat - from.lat) * eased,
            ]);
            if (progress < 1)
              movementFrame.current = requestAnimationFrame(animate);
            else movementFrame.current = null;
          };
          movementFrame.current = requestAnimationFrame(animate);
        } else marker.setLngLat(target);
        lastMarkerTarget.current = mapPosition;
      }
    }
    const arrow = gpsMarker.current
      .getElement()
      .querySelector<HTMLElement>(".aj-vehicle-marker__arrow");
    if (arrow) {
      const bearing =
        cameraMode === "follow" ? 0 : (course.current ?? 0) - map.getBearing();
      arrow.style.transform = `rotate(${bearing}deg)`;
    }
    if (activeJourney && cameraMode === "follow") focusVehicle(ready ? 600 : 0);
  }, [userPosition, ready, activeJourney, cameraMode, plan]);
  useEffect(() => {
    if (recenterVersion > 0 && activeJourney) {
      setCameraMode("follow");
      focusVehicle();
    }
  }, [recenterVersion, activeJourney]);
  useEffect(
    () => () => {
      if (movementFrame.current !== null)
        cancelAnimationFrame(movementFrame.current);
      movementFrame.current = null;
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
      {activeJourney && (
        <div
          className="aj-map-tools"
          role="group"
          aria-label="Journey map view"
        >
          <span className="aj-map-count" aria-live="polite">
            <PlugZap size={15} aria-hidden="true" />
            <strong>{chargers.length}</strong>
            <span>
              {chargers.length === 1 ? "route charger" : "route chargers"}
              {chargersLoading ? " · updating" : ""}
              {chargersLimited ? " · partial coverage" : ""}
            </span>
          </span>
          <button
            type="button"
            aria-pressed={cameraMode === "overview"}
            aria-label="Route overview"
            onClick={showRouteOverview}
            title="Show the full route and its charger locations"
          >
            <MapIcon size={15} aria-hidden="true" />
            <span>Route overview</span>
          </button>
          <button
            type="button"
            aria-pressed={cameraMode === "follow"}
            aria-label="Follow vehicle"
            onClick={() => {
              setCameraMode("follow");
              focusVehicle();
            }}
            title="Follow your live vehicle position"
          >
            <Navigation size={15} aria-hidden="true" />
            <span>Follow vehicle</span>
          </button>
          <button
            type="button"
            aria-label={mapExpanded ? "Minimize live map" : "Maximize live map"}
            aria-expanded={mapExpanded}
            onClick={toggleMapSize}
            title={mapExpanded ? "Minimize live map" : "Maximize live map"}
          >
            {mapExpanded ? (
              <Minimize2 size={15} aria-hidden="true" />
            ) : (
              <Maximize2 size={15} aria-hidden="true" />
            )}
            <span>{mapExpanded ? "Minimize map" : "Maximize map"}</span>
          </button>
        </div>
      )}
      {data.omittedLegs > 0 && (
        <p className="sr-map-notice" role="status">
          Some road geometry is invalid and has been omitted. No substitute
          route has been drawn.
        </p>
      )}
      {result && plan && !data.roads.features.length && !data.omittedLegs && (
        <p className="sr-map-notice" role="status">
          The routing service returned no road path to draw. Recalculate the
          route before starting navigation.
        </p>
      )}
      <div className="sr-map-legend">
        <span>
          <i className="tp-key-location" />
          {activeJourney
            ? "Route-area charger · confirm access"
            : "Nearby location · check EV match"}
        </span>
        {activeJourney && nearbyChargerData.features.length > 0 && (
          <span>
            <i className="tp-key-charge" /> Charger within 500 m
          </span>
        )}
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
