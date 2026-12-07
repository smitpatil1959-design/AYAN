import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Bell,
  LocateFixed,
  Pause,
  Play,
  Flag,
  PlugZap,
} from "lucide-react";
import type { JourneyResult, RoutePlan } from "../../../shared/saferoute";
import type { StationPin } from "../../../shared/stations";
import { duration, km, placeName } from "./journeyPresentation";
import { journeyProgress, claimStopAlert, usableFix } from "./journeyTracking";
import type { JourneyFix } from "./journeyTracking";
import "./activeJourney.css";

export default function ActiveJourney({
  result,
  plan,
  locations,
  onPosition,
  onEnd,
  onStation,
}: {
  result: JourneyResult;
  plan: RoutePlan;
  locations: StationPin[];
  onPosition(fix: JourneyFix | null): void;
  onEnd(): void;
  onStation(id: string): void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);
  const [paused, setPaused] = useState(false),
    [fix, setFix] = useState<JourneyFix | null>(null),
    [now, setNow] = useState(Date.now());
  const [error, setError] = useState(""),
    [attempt, setAttempt] = useState(0),
    [notice, setNotice] = useState(""),
    [systemAlerts, setSystemAlerts] = useState(false);
  const [selected, setSelected] = useState<string[]>([
    ...new Set(plan.stops.map((s) => s.station_id)),
  ]);
  const [completed, setCompleted] = useState<string[]>([]),
    [charging, setCharging] = useState(false),
    [arrived, setArrived] = useState(false);
  const notified = useRef(new Set<string>()),
    registration = useRef<ServiceWorkerRegistration | null>(null);
  const positionHandler = useRef(onPosition);
  positionHandler.current = onPosition;
  const fixes = useRef<JourneyFix | null>(null);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (paused || charging || arrived) {
      positionHandler.current(null);
      return;
    }
    if (!window.isSecureContext || !navigator.geolocation) {
      setError(
        "Location tracking needs HTTPS and a browser with location support.",
      );
      return;
    }
    let watch: number | undefined;
    let alive = true,
      generation = 0;
    const stop = () => {
      generation++;
      if (watch !== undefined) navigator.geolocation.clearWatch(watch);
      watch = undefined;
    };
    const start = () => {
      stop();
      fixes.current = null;
      setFix(null);
      positionHandler.current(null);
      if (document.visibilityState !== "visible") return;
      setError("");
      const token = generation;
      watch = navigator.geolocation.watchPosition(
        (position) => {
          if (
            !alive ||
            token !== generation ||
            document.visibilityState !== "visible"
          )
            return;
          const next = {
            lat: position.coords.latitude,
            lon: position.coords.longitude,
            accuracy: position.coords.accuracy,
            heading: position.coords.heading,
            timestamp: position.timestamp,
          };
          if (!usableFix(next)) {
            fixes.current = null;
            setFix(null);
            positionHandler.current(null);
            setError(
              "GPS is imprecise. Move to an open area; alerts wait for a fresh, accurate position.",
            );
            return;
          }
          fixes.current = next;
          setFix(next);
          setError("");
          positionHandler.current(next);
        },
        (failure) => {
          if (
            !alive ||
            token !== generation ||
            document.visibilityState !== "visible"
          )
            return;
          fixes.current = null;
          setFix(null);
          positionHandler.current(null);
          setError(
            failure.code === 1
              ? "Location access was denied. Allow location in your browser settings, then retry."
              : "GPS is unavailable. Your route is retained; retry when location returns.",
          );
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
      );
    };
    const visibility = () => {
      if (document.visibilityState === "visible") start();
      else {
        stop();
        fixes.current = null;
        setFix(null);
        positionHandler.current(null);
      }
    };
    start();
    document.addEventListener("visibilitychange", visibility);
    return () => {
      alive = false;
      stop();
      document.removeEventListener("visibilitychange", visibility);
      positionHandler.current(null);
    };
  }, [paused, charging, arrived, attempt]);
  const valid =
    !!fix && usableFix(fix, now) && !paused && !charging && !arrived;
  useEffect(() => {
    if (!valid) positionHandler.current(null);
  }, [valid]);
  const progress = useMemo(
    () => (valid && fix ? journeyProgress(plan, fix) : null),
    [valid, fix, plan],
  );
  const offRoute =
    !!progress &&
    progress.distanceFromRoadKm >
      Math.max(0.15, ((fix?.accuracy ?? 0) / 1000) * 2);
  const sites = new Map(locations.map((p) => [p.id, p]));
  for (const stop of plan.stops) {
    const point = result.nodes[stop.node]?.point;
    if (point)
      sites.set(stop.station_id, {
        id: stop.station_id,
        name: stop.name,
        latitude: point.lat,
        longitude: point.lon,
      });
  }
  const next = selected
    .filter((id) => !completed.includes(id))
    .map((id) => sites.get(id))
    .find(Boolean);
  useEffect(() => {
    if (!valid || !fix) return;
    const alerts = next
      ? [
          {
            id: next.id,
            label: next.name,
            point: { lat: next.latitude, lon: next.longitude },
            radius: 1000,
          },
        ]
      : [];
    alerts.push({
      id: "destination",
      label: result.input.destination.label,
      point: result.input.destination,
      radius: 100,
    });
    for (const alert of alerts) {
      if (
        !claimStopAlert(
          notified.current,
          alert.id,
          fix,
          alert.point,
          alert.radius,
          now,
        )
      )
        continue;
      setNotice(
        alert.id === "destination"
          ? "You are near your destination. Confirm arrival when safely parked."
          : `Charging location nearby: ${alert.label}. Check the entrance, access and availability before stopping.`,
      );
      if (systemAlerts && registration.current?.active)
        void registration.current
          .showNotification("AYAN journey alert", {
            body: "A selected stop or your destination is nearby. Open AYAN for details.",
            tag: `ayan-stop-${alert.id}`,
          })
          .catch(() =>
            setNotice(
              "The stop is nearby. System notification could not be delivered; use the in-page alert.",
            ),
          );
    }
  }, [
    fix,
    now,
    valid,
    offRoute,
    next?.id,
    result.input.destination,
    systemAlerts,
  ]);
  async function enableAlerts() {
    try {
      if (!("Notification" in window) || !("serviceWorker" in navigator))
        throw new Error("Use in-page alerts on this browser.");
      const permission = await Notification.requestPermission();
      if (permission !== "granted")
        throw new Error(
          "System alerts are not enabled. In-page alerts remain available.",
        );
      const reg = await navigator.serviceWorker.register(
        "/journey-alerts-sw.js",
        { scope: "/app/journeys" },
      );
      if (!reg.active) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          await Promise.race([
            navigator.serviceWorker.ready,
            new Promise((_, reject) => {
              timer = setTimeout(
                () =>
                  reject(
                    new Error(
                      "Alert service did not activate. In-page alerts remain available.",
                    ),
                  ),
                8000,
              );
            }),
          ]);
        } finally {
          clearTimeout(timer);
        }
      }
      registration.current = reg;
      setSystemAlerts(true);
      setNotice(
        "System alerts enabled. Keep AYAN visible for GPS-based alerts.",
      );
    } catch (failure) {
      setNotice(
        failure instanceof Error
          ? failure.message
          : "Use in-page alerts on this browser.",
      );
    }
  }
  function markDone() {
    if (next)
      setCompleted((values) =>
        values.includes(next.id) ? values : [...values, next.id],
      );
    setCharging(false);
    setNotice(
      "Stop completed. Battery estimates have not been updated from vehicle telemetry; replan if your battery or route changed.",
    );
  }
  return (
    <div className="aj-overlay" aria-label="Active journey">
      <header className="aj-top">
        <div>
          <span>AYAN / JOURNEY IN PROGRESS</span>
          <h1 ref={heading} tabIndex={-1}>
            {placeName(result.input.destination.label)}
          </h1>
          <p>
            {paused
              ? "Journey paused"
              : charging
                ? "Charging stop"
                : arrived
                  ? "Journey completed"
                  : valid
                    ? "GPS tracking active"
                    : "Waiting for location"}
          </p>
        </div>
        <button onClick={onEnd}>
          <ArrowLeft size={16} />
          End journey
        </button>
      </header>
      <section className="aj-status" aria-live="polite">
        {error && (
          <p role="alert">
            {error}
            <button onClick={() => setAttempt((v) => v + 1)}>Retry GPS</button>
          </p>
        )}
        {!error && fix && !valid && !paused && !charging && !arrived && (
          <p>Location is outdated. Tracking and alerts are waiting for GPS.</p>
        )}
        {offRoute && (
          <p>
            You appear away from the planned route. Stop safely and replan;
            automatic rerouting is not active.
          </p>
        )}
        {notice && (
          <p className="aj-alert" role="status">
            {notice}
            <button
              aria-label="Dismiss journey alert"
              onClick={() => setNotice("")}
            >
              Dismiss
            </button>
          </p>
        )}
      </section>
      <section className="aj-bottom">
        <div className="aj-metrics">
          <div>
            <small>REMAINING ROAD</small>
            <strong>
              {arrived
                ? "Arrived"
                : paused
                  ? "Paused"
                  : charging
                    ? "At charger"
                    : progress && !offRoute
                      ? km(progress.remainingM)
                      : "Waiting for GPS"}
            </strong>
          </div>
          <div>
            <small>DRIVING ESTIMATE</small>
            <strong>
              {arrived
                ? "Completed"
                : progress && !offRoute
                  ? duration(progress.remainingDrivingS)
                  : "—"}
            </strong>
          </div>
          <div>
            <small>STOP ALERTS</small>
            <strong>{selected.length - completed.length} remaining</strong>
          </div>
        </div>
        {next ? (
          <div className="aj-next">
            <PlugZap size={22} />
            <div>
              <small>NEXT SELECTED CHARGER</small>
              <strong>{next.name}</strong>
              <span>
                Proximity alert at approximately 1 km; road access and live
                availability need confirmation.
              </span>
            </div>
            <button onClick={() => onStation(next.id)}>Details</button>
          </div>
        ) : (
          <p>
            {arrived
              ? "Your journey has ended. Location tracking is stopped."
              : "No charging stop selected. Add a charger alert below; the map alone does not establish a battery-feasible trip."}
          </p>
        )}
        {!arrived && (
          <>
            <label className="aj-add">
              Add charger alert
              <select
                aria-label="Add charger alert"
                value=""
                onChange={(event) => {
                  if (event.target.value)
                    setSelected((values) => [...values, event.target.value]);
                }}
              >
                <option value="">Choose a location on this route</option>
                {[...sites.values()]
                  .filter((site) => !selected.includes(site.id))
                  .slice(0, 200)
                  .map((site) => (
                    <option key={site.id} value={site.id}>
                      {site.name}
                    </option>
                  ))}
              </select>
            </label>
            <div className="aj-controls">
              <button
                onClick={() => {
                  if (systemAlerts) setSystemAlerts(false);
                  else void enableAlerts();
                }}
              >
                <Bell size={15} />
                {systemAlerts ? "Mute system alerts" : "Enable system alerts"}
              </button>
              <button disabled={charging} onClick={() => setPaused(!paused)}>
                {paused ? <Play size={15} /> : <Pause size={15} />}
                {paused ? "Resume" : "Pause"}
              </button>
              <button
                onClick={() => {
                  const current = fixes.current;
                  if (valid && current && usableFix(current))
                    positionHandler.current({ ...current });
                }}
              >
                <LocateFixed size={15} />
                Recenter
              </button>
              {next && (
                <>
                  <button
                    disabled={charging}
                    onClick={() => {
                      setCharging(true);
                      setNotice(
                        "GPS tracking paused while charging. Confirm completion when ready to continue.",
                      );
                    }}
                  >
                    Reached charger
                  </button>
                  <button onClick={markDone}>
                    {charging ? "Charging completed" : "Skip stop"}
                  </button>
                </>
              )}
              <button
                onClick={() => {
                  setArrived(true);
                  setNotice("Arrival confirmed. GPS tracking stopped.");
                }}
              >
                <Flag size={15} />
                Arrived
              </button>
            </div>
          </>
        )}
        <p className="aj-note">
          Keep AYAN open and visible. Leaving or reloading ends tracking. AYAN
          does not store GPS history. Distance/time are route-progress
          estimates, exclude charging and live traffic, and depend on GPS
          accuracy. This is route following, without turn-by-turn directions or
          background tracking.
        </p>
      </section>
    </div>
  );
}
