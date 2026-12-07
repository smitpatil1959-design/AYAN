import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import type { StationPin, Bounds } from "../../../shared/stations";
import {
  DEFAULT_MAP_STYLE,
  MAP_LABEL_FONT,
  prepareMapStyle,
} from "../../lib/mapStyle";
maplibregl.setWorkerUrl(workerUrl);
type Props = {
  stations: StationPin[];
  selectedId: string | null;
  visible: boolean;
  center: { lat: number; lon: number } | null;
  searchKey: string;
  national: boolean;
  onSelect(s: StationPin): void;
  onArea(b: Bounds): void;
};
export default function StationMap(props: Props) {
  const el = useRef<HTMLDivElement>(null),
    map = useRef<maplibregl.Map | null>(null),
    latest = useRef(props);
  latest.current = props;
  const [error, setError] = useState(""),
    [ready, setReady] = useState(false),
    [attempt, setAttempt] = useState(0);
  const fitted = useRef(false);
  // Use absolutePadding on every fit: the previous camera insets must be
  // replaced, rather than added again after a viewport or search change.
  const cameraPadding = () => {
    const width = el.current?.clientWidth || window.innerWidth;
    const height = el.current?.clientHeight || window.innerHeight;
    return width > 900
      ? {
          top: Math.min(100, height * 0.2),
          bottom: Math.min(55, height * 0.12),
          left: 470,
          right: 85,
        }
      : {
          top: Math.min(170, height * 0.3),
          bottom: Math.min(180, height * 0.28),
          left: 35,
          right: 45,
        };
  };
  const data = () => ({
    type: "FeatureCollection" as const,
    features: latest.current.stations.map((s) => ({
      type: "Feature" as const,
      geometry: {
        type: "Point" as const,
        coordinates: [s.longitude, s.latitude],
      },
      properties: { id: s.id },
    })),
  });
  useEffect(() => {
    let m: maplibregl.Map;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let alive = true;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    try {
      m = new maplibregl.Map({
        container: el.current!,
        style: import.meta.env.VITE_MAP_STYLE_URL || DEFAULT_MAP_STYLE,
        transformStyle: prepareMapStyle,
        center: latest.current.center
          ? [latest.current.center.lon, latest.current.center.lat]
          : [80, 22],
        zoom: latest.current.center ? 10 : 4,
        bounds: latest.current.national
          ? [
              [68, 6],
              [98, 37.5],
            ]
          : undefined,
        fitBoundsOptions: {
          padding: cameraPadding(),
          absolutePadding: true,
          duration: 0,
        },
        attributionControl: {},
        cooperativeGestures: false,
        renderWorldCopies: false,
        maxTileCacheSize: 64,
        fadeDuration: reduced ? 0 : 150,
      });
    } catch {
      setError(
        "Your browser could not start the interactive map. Use the station list.",
      );
      return;
    }
    map.current = m;
    fitted.current = false;
    setReady(false);
    setError("");
    m.addControl(
      new maplibregl.NavigationControl({ showCompass: false }),
      "top-right",
    );
    const report = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const b = m.getBounds();
        latest.current.onArea({
          west: Math.max(-180, b.getWest()),
          east: Math.min(180, b.getEast()),
          south: Math.max(-90, b.getSouth()),
          north: Math.min(90, b.getNorth()),
        });
      }, 300);
    };
    m.on("moveend", report);
    m.on("idle", () => {
      if (alive && m.getLayer("points")) setReady(true);
    });
    m.on("error", () => {
      if (alive)
        setError(
          "Some map tiles could not be loaded. Source records remain available in list view.",
        );
    });
    m.on("load", () => {
      if (!alive) return;
      m.addSource("stations", {
        type: "geojson",
        data: data(),
        cluster: true,
        clusterRadius: 45,
        clusterMaxZoom: 14,
      });
      m.addLayer({
        id: "clusters",
        type: "circle",
        source: "stations",
        filter: ["has", "point_count"],
        paint: {
          "circle-color": "#ffe014",
          "circle-radius": 23,
          "circle-stroke-width": 2,
          "circle-stroke-color": "#262a33",
        },
      });
      m.addLayer({
        id: "cluster-count",
        type: "symbol",
        source: "stations",
        filter: ["has", "point_count"],
        layout: {
          "text-field": ["get", "point_count_abbreviated"],
          "text-size": 12,
          "text-font": [...MAP_LABEL_FONT],
          "text-allow-overlap": true,
          "text-ignore-placement": true,
        },
        paint: { "text-color": "#262a33" },
      });
      m.addLayer({
        id: "points",
        type: "circle",
        source: "stations",
        filter: ["!", ["has", "point_count"]],
        paint: {
          "circle-color": "#ffe014",
          "circle-radius": 9,
          "circle-stroke-width": 3,
          "circle-stroke-color": "#262a33",
        },
      });
      m.addLayer({
        id: "selected-point",
        type: "circle",
        source: "stations",
        filter: ["==", ["get", "id"], latest.current.selectedId ?? ""],
        paint: {
          "circle-color": "#262a33",
          "circle-radius": 13,
          "circle-stroke-color": "#ffe014",
          "circle-stroke-width": 4,
        },
      });
      for (const layer of ["points", "clusters"]) {
        m.on("mouseenter", layer, () => {
          m.getCanvas().style.cursor = "pointer";
        });
        m.on("mouseleave", layer, () => {
          m.getCanvas().style.cursor = "";
        });
      }
      if (latest.current.national) {
        m.fitBounds(
          [
            [68, 6],
            [98, 37.5],
          ],
          { padding: cameraPadding(), absolutePadding: true, duration: 0 },
        );
        fitted.current = true;
      } else if (latest.current.stations.length) {
        const b = new maplibregl.LngLatBounds();
        latest.current.stations.forEach((s) =>
          b.extend([s.longitude, s.latitude]),
        );
        m.fitBounds(b, {
          padding: cameraPadding(),
          absolutePadding: true,
          maxZoom: 13,
          duration: reduced ? 0 : 500,
        });
        fitted.current = true;
      }
      report();
    });
    m.on("click", async (e) => {
      const layers = ["points", "clusters"].filter((id) => !!m.getLayer(id));
      if (!layers.length) return;
      const f = m.queryRenderedFeatures(e.point, { layers })[0];
      if (!f) return;
      if (f.properties?.cluster) {
        try {
          const zoom = await (
            m.getSource("stations") as maplibregl.GeoJSONSource
          ).getClusterExpansionZoom(Number(f.properties.cluster_id));
          if (alive)
            m.easeTo({
              center: (f.geometry as GeoJSON.Point).coordinates as [
                number,
                number,
              ],
              zoom,
              duration: reduced ? 0 : 350,
            });
        } catch {
          /* Cluster may have changed while a request was in flight. */
        }
        return;
      }
      const s = latest.current.stations.find((s) => s.id === f.properties?.id);
      if (s) latest.current.onSelect(s);
    });
    let previousSize = "";
    const resize = new ResizeObserver(() => {
      if (!alive || !el.current) return;
      const size = `${el.current?.clientWidth}:${el.current?.clientHeight}`;
      if (size === previousSize) return;
      previousSize = size;
      m.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
      m.resize();
      const padding = cameraPadding();
      m.setPadding(padding);
      if (latest.current.national) {
        m.fitBounds(
          [
            [68, 6],
            [98, 37.5],
          ],
          { padding, absolutePadding: true, duration: 0 },
        );
      } else if (latest.current.stations.length) {
        const bounds = new maplibregl.LngLatBounds();
        latest.current.stations.forEach((s) =>
          bounds.extend([s.longitude, s.latitude]),
        );
        m.fitBounds(bounds, {
          padding,
          absolutePadding: true,
          maxZoom: 13,
          duration: 0,
        });
      }
    });
    resize.observe(el.current!);
    return () => {
      alive = false;
      clearTimeout(timer);
      resize.disconnect();
      m.remove();
      map.current = null;
    };
  }, [attempt]);
  useEffect(() => {
    fitted.current = false;
  }, [props.searchKey]);
  useEffect(() => {
    const m = map.current;
    const source = m?.getSource("stations") as
      maplibregl.GeoJSONSource | undefined;
    source?.setData(data());
    if (source) setReady(false);
    if (m && source && !fitted.current && props.national) {
      m.fitBounds(
        [
          [68, 6],
          [98, 37.5],
        ],
        { padding: cameraPadding(), absolutePadding: true, duration: 0 },
      );
      fitted.current = true;
    } else if (m && source && !fitted.current && props.stations.length) {
      const b = new maplibregl.LngLatBounds();
      props.stations.forEach((s) => b.extend([s.longitude, s.latitude]));
      m.fitBounds(b, {
        padding: cameraPadding(),
        absolutePadding: true,
        maxZoom: 13,
        duration: 0,
      });
      fitted.current = true;
    }
  }, [props.stations, props.searchKey, props.national]);
  useEffect(() => {
    const m = map.current;
    if (!m?.getLayer("selected-point")) return;
    m.setFilter("selected-point", [
      "==",
      ["get", "id"],
      props.selectedId ?? "",
    ]);
    const s = props.stations.find((s) => s.id === props.selectedId);
    if (s)
      m.easeTo({
        center: [s.longitude, s.latitude],
        duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? 0
          : 350,
      });
  }, [props.selectedId, props.stations]);
  useEffect(() => {
    if (props.visible) map.current?.resize();
  }, [props.visible]);
  useEffect(() => {
    if (props.center)
      map.current?.easeTo({
        center: [props.center.lon, props.center.lat],
        zoom: 11,
        duration: 0,
      });
  }, [props.center]);
  return (
    <div className="cr-map-wrap">
      <div
        ref={el}
        className="cr-map"
        data-map-ready={ready}
        aria-busy={!ready && !error}
        aria-label="Charging location map. The station list provides keyboard accessible results."
        role="region"
      />
      {error && (
        <div className="cr-map-error" role="status">
          {error}
          <button
            className="uf-secondary"
            onClick={() => setAttempt((v) => v + 1)}
          >
            Retry map
          </button>
        </div>
      )}
      <p className="cr-map-caption">
        OpenFreeMap / OpenMapTiles / OpenStreetMap contributors.
      </p>
    </div>
  );
}
