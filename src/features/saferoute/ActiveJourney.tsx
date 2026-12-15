import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Bell,
  LocateFixed,
  Pause,
  Play,
  Flag,
  PlugZap,
  Navigation,
} from "lucide-react";
import type { JourneyResult, RoutePlan } from "../../../shared/saferoute";
import type { RouteCharger } from "../../../shared/route-corridor";
import { duration, km, placeName } from "./journeyPresentation";
import {
  journeyProgress,
  claimStopAlert,
  nextJourneyInstruction,
  usableFix,
  MAX_JOURNEY_GPS_ACCURACY_M,
} from "./journeyTracking";
import type { JourneyFix } from "./journeyTracking";
import "./activeJourney.css";

type ScreenWakeLockSentinel = {
  released: boolean;
  release(): Promise<void>;
};
type ScreenWakeLockApi = {
  request(type: "screen"): Promise<ScreenWakeLockSentinel>;
};

function turnDistance(metres: number) {
  if (metres <= 20) return "Now";
  if (metres < 1000) return `${Math.round(metres / 10) * 10} m`;
  return `${(metres / 1000).toFixed(1)} km`;
}

function turnRotation(type: number) {
  return (
    (
      {
        0: -90,
        1: 90,
        2: -135,
        3: 135,
        4: -45,
        5: 45,
        7: 90,
        8: 90,
        9: 180,
        12: -25,
        13: 25,
      } as Record<number, number>
    )[type] ?? 0
  );
}

export default function ActiveJourney({
  result,
  plan,
  locations,
  locationsLoading,
  locationsLimited,
  onPosition,
  onRecenter,
  onEnd,
  onStation,
}: {
  result: JourneyResult;
  plan: RoutePlan;
  locations: RouteCharger[];
  locationsLoading: boolean;
  locationsLimited: boolean;
  onPosition(fix: JourneyFix | null): void;
  onRecenter(): void;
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
  const [selected] = useState<string[]>([
    ...new Set(plan.stops.map((s) => s.station_id)),
  ]);
  const [alertMode, setAlertMode] = useState<"all" | "custom">("all");
  const [customAlerts, setCustomAlerts] = useState<string[]>([]);
  const [alertedIds, setAlertedIds] = useState<string[]>([]);
  const [completed, setCompleted] = useState<string[]>([]),
    [charging, setCharging] = useState(false),
    [arrived, setArrived] = useState(false);
  const notified = useRef(new Set<string>()),
    registration = useRef<ServiceWorkerRegistration | null>(null);
  const lastStationAlertAt = useRef(0);
  const positionHandler = useRef(onPosition);
  positionHandler.current = onPosition;
  const fixes = useRef<JourneyFix | null>(null);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (paused || charging || arrived) return;
    const wakeLock = (navigator as Navigator & { wakeLock?: ScreenWakeLockApi })
      .wakeLock;
    if (!wakeLock) return;
    let active = true,
      acquiring = false,
      lock: ScreenWakeLockSentinel | null = null;
    const release = () => {
      const current = lock;
      lock = null;
      if (current && !current.released) void current.release().catch(() => {});
    };
    const acquire = async () => {
      if (
        !active ||
        acquiring ||
        lock ||
        document.visibilityState !== "visible"
      )
        return;
      acquiring = true;
      try {
        const next = await wakeLock.request("screen");
        if (!active || document.visibilityState !== "visible")
          await next.release().catch(() => {});
        else lock = next;
      } catch {
        // Tracking remains available when this browser does not allow a wake lock.
      } finally {
        acquiring = false;
      }
    };
    const visibility = () => {
      if (document.visibilityState === "visible") void acquire();
      else release();
    };
    void acquire();
    document.addEventListener("visibilitychange", visibility);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", visibility);
      release();
    };
  }, [paused, charging, arrived]);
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
              `GPS is still finding a reliable position. Accuracy must be within ${MAX_JOURNEY_GPS_ACCURACY_M} m; move outdoors and keep AYAN open for charger alerts.`,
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
        { enableHighAccuracy: true, maximumAge: 1000, timeout: 30000 },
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
  const hasRouteInstructions = plan.legs.some((leg) => leg.steps?.length);
  const nextInstruction =
    valid && progress
      ? nextJourneyInstruction(plan, progress.distanceAlongRouteM)
      : null;
  const sites = useMemo(() => {
    const available = new Map<string, RouteCharger>(
      locations.map((site) => [site.id, site]),
    );
    for (const stop of plan.stops) {
      const point = result.nodes[stop.node]?.point;
      if (point && !available.has(stop.station_id))
        available.set(stop.station_id, {
          id: stop.station_id,
          name: stop.name,
          latitude: point.lat,
          longitude: point.lon,
          corridor_distance_km: 0,
          progress: stop.node / Math.max(1, result.nodes.length - 1),
        });
    }
    return available;
  }, [locations, plan.stops, result.nodes]);
  const orderedSites = useMemo(
    () =>
      [...sites.values()]
        .sort((a, b) => a.progress - b.progress || a.id.localeCompare(b.id))
        .slice(0, 200),
    [sites],
  );
  const planStopIds = new Set(plan.stops.map((stop) => stop.station_id));
  const alertIds =
    alertMode === "all" ? orderedSites.map((site) => site.id) : customAlerts;
  const alertIdSet = new Set(alertIds);
  const alertSites = orderedSites.filter((site) => alertIdSet.has(site.id));
  const routeProgress = progress?.fraction ?? 0;
  const pendingAlerts = alertSites.filter(
    (site) =>
      !alertedIds.includes(site.id) && site.progress >= routeProgress - 0.001,
  );
  const nextAlert = pendingAlerts[0];
  const next = selected
    .filter((id) => !completed.includes(id))
    .map((id) => sites.get(id))
    .find(Boolean);
  useEffect(() => {
    if (!valid || !fix || !progress || offRoute) return;
    const alerts = nextAlert
      ? [
          {
            id: nextAlert.id,
            label: nextAlert.name,
            point: { lat: nextAlert.latitude, lon: nextAlert.longitude },
            radius: nextAlert.corridor_distance_km * 1000 + 1500,
            corridorDistanceKm: nextAlert.corridor_distance_km,
          },
        ]
      : [];
    alerts.push({
      id: "destination",
      label: result.input.destination.label,
      point: result.input.destination,
      radius: 500,
      corridorDistanceKm: 0,
    });
    for (const alert of alerts) {
      if (
        alert.id !== "destination" &&
        now - lastStationAlertAt.current < 15000
      )
        continue;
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
      if (alert.id !== "destination") {
        lastStationAlertAt.current = now;
        setAlertedIds((ids) =>
          ids.includes(alert.id) ? ids : [...ids, alert.id],
        );
      }
      setNotice(
        alert.id === "destination"
          ? "You are near your destination. Confirm arrival when safely parked."
          : `Charger ahead: ${alert.label}. The listing is about ${alert.corridorDistanceKm.toFixed(1)} km from the road line; confirm the detour, site access and availability.`,
      );
      if (systemAlerts && registration.current?.active)
        void registration.current
          .showNotification(
            alert.id === "destination"
              ? "AYAN · Destination nearby"
              : "AYAN · Charger ahead",
            {
              body:
                alert.id === "destination"
                  ? "You are near your destination. Confirm arrival when safely parked."
                  : `${alert.label} is about ${alert.corridorDistanceKm.toFixed(1)} km from the road line. Confirm the detour, access and availability before stopping.`,
              tag: `ayan-stop-${alert.id}`,
            },
          )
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
    progress?.fraction,
    nextAlert?.id,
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
      let activeReg = reg;
      if (!reg.active) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          activeReg = await Promise.race<ServiceWorkerRegistration>([
            navigator.serviceWorker.ready,
            new Promise<ServiceWorkerRegistration>((_, reject) => {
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
      if (!activeReg.active)
        throw new Error(
          "Alert service did not activate. In-page alerts remain available.",
        );
      registration.current = activeReg;
      setSystemAlerts(true);
      setNotice(
        "System alerts enabled. Keep AYAN visible while journey tracking is active.",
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
  function toggleAlert(siteId: string) {
    const current =
      alertMode === "all" ? orderedSites.map((site) => site.id) : customAlerts;
    const selectedNow = alertIdSet.has(siteId);
    setAlertMode("custom");
    setCustomAlerts(
      selectedNow
        ? current.filter((id) => id !== siteId)
        : [...current, siteId],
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
        {nextInstruction && !arrived && (
          <div className="aj-guidance" aria-live="off">
            <span className="aj-guidance-icon" aria-hidden="true">
              <Navigation
                size={25}
                style={{
                  transform: `rotate(${turnRotation(nextInstruction.type)}deg)`,
                }}
              />
            </span>
            <span className="aj-guidance-copy">
              <small>
                {offRoute
                  ? `AFTER REJOINING · ${turnDistance(nextInstruction.distance_to_m)}`
                  : `${turnDistance(nextInstruction.distance_to_m)} · NEXT DIRECTION`}
              </small>
              <strong>{nextInstruction.instruction}</strong>
              {nextInstruction.name && nextInstruction.name !== "-" && (
                <span>{nextInstruction.name}</span>
              )}
            </span>
          </div>
        )}
        {valid && !arrived && hasRouteInstructions && !nextInstruction && (
          <div className="aj-guidance" aria-live="off">
            <span className="aj-guidance-icon" aria-hidden="true">
              <Navigation size={25} />
            </span>
            <span className="aj-guidance-copy">
              <small>ROUTE GUIDANCE</small>
              <strong>
                {offRoute
                  ? "Rejoin the planned route for turn guidance"
                  : "Continue to your destination"}
              </strong>
              {progress && <span>{km(progress.remainingM)} remaining</span>}
            </span>
          </div>
        )}
        {valid && !arrived && !hasRouteInstructions && (
          <p className="aj-guidance-unavailable" role="status">
            Turn instructions are not available in this saved route. Recalculate
            the route to load live guidance.
          </p>
        )}
        {error && (
          <p role="alert">
            {error}
            <button onClick={() => setAttempt((v) => v + 1)}>Retry GPS</button>
          </p>
        )}
        {!error && fix && !valid && !paused && !charging && !arrived && (
          <p>
            Location is outdated. Tracking and alerts are waiting for GPS.
            <button onClick={() => setAttempt((value) => value + 1)}>
              Retry GPS
            </button>
          </p>
        )}
        {offRoute && (
          <p>
            You appear away from the planned route. Turn guidance is for the
            planned route after rejoining; automatic rerouting is not active.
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
                    : !progress
                      ? "Waiting for GPS"
                      : !progress.snappedPosition
                        ? "Route unavailable"
                        : offRoute
                          ? "Off route"
                          : km(progress.remainingM)}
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
            <small>CHARGER ALERTS</small>
            <strong>{pendingAlerts.length} ahead</strong>
          </div>
        </div>
        {nextAlert ? (
          <div className="aj-next">
            <PlugZap size={22} />
            <div>
              <small>NEXT CHARGER REMINDER</small>
              <strong>{nextAlert.name}</strong>
              <span>
                The route passes about{" "}
                {nextAlert.corridor_distance_km.toFixed(1)} km from this
                listing. Confirm the detour, EV compatibility and live
                availability before stopping.
              </span>
              {planStopIds.has(nextAlert.id) && (
                <small className="aj-plan-badge">
                  Included in the battery plan
                </small>
              )}
            </div>
            <button onClick={() => onStation(nextAlert.id)}>Details</button>
          </div>
        ) : (
          <p className="aj-reminder-empty">
            {alertSites.length
              ? "All selected charger reminders are complete or behind you."
              : "No charger reminders selected. Choose a station below."}
          </p>
        )}
        {next && (
          <p className="aj-planned-reference">
            Battery-plan stop: <strong>{next.name}</strong>
          </p>
        )}
        {!arrived && (
          <>
            <details className="aj-reminders">
              <summary>
                Edit charger reminders · {alertSites.length} of{" "}
                {orderedSites.length} selected
              </summary>
              <div className="aj-reminder-actions">
                <button type="button" onClick={() => setAlertMode("all")}>
                  All route chargers
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAlertMode("custom");
                    setCustomAlerts([...planStopIds]);
                  }}
                >
                  Battery plan only
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAlertMode("custom");
                    setCustomAlerts([]);
                  }}
                >
                  Clear all
                </button>
              </div>
              <p className="aj-reminder-help">
                All includes sourced listings within the route corridor (up to
                20 km from the road line). Reminders trigger near a selected
                site. These choices change reminders only; the battery plan
                stays separate. Confirm access, EV compatibility and live
                availability before leaving the route.
              </p>
              {locationsLimited && (
                <p className="aj-reminder-help" role="status">
                  Charger coverage is partial; this alert list includes only
                  locations currently available from the sources.
                </p>
              )}
              {locationsLoading && (
                <p className="aj-reminder-help" role="status">
                  Loading more chargers along this route…
                </p>
              )}
              {!orderedSites.length && !locationsLoading && (
                <p className="aj-reminder-help">
                  No sourced charger locations are available for this route yet.
                </p>
              )}
              <ol className="aj-reminder-list">
                {orderedSites.map((site, index) => {
                  const passed =
                    !!progress &&
                    !offRoute &&
                    site.progress < progress.fraction - 0.003;
                  const checked = alertIdSet.has(site.id);
                  return (
                    <li key={site.id} data-passed={passed}>
                      <label>
                        <input
                          type="checkbox"
                          aria-label={`Alert at ${site.name}`}
                          checked={checked}
                          disabled={passed}
                          onChange={() => toggleAlert(site.id)}
                        />
                        <span>
                          <strong>
                            {index + 1}. {site.name}
                          </strong>
                          <small>
                            {passed
                              ? "Already passed"
                              : planStopIds.has(site.id)
                                ? `Battery-plan stop · ${site.corridor_distance_km.toFixed(1)} km from road`
                                : `${km(site.progress * plan.distance_m)} along route · ${site.corridor_distance_km.toFixed(1)} km from road`}
                          </small>
                        </span>
                      </label>
                      <button
                        type="button"
                        disabled={passed}
                        aria-label={`Only remind me at ${site.name}`}
                        onClick={() => {
                          setAlertMode("custom");
                          setCustomAlerts([site.id]);
                        }}
                      >
                        Only this
                      </button>
                    </li>
                  );
                })}
              </ol>
            </details>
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
              <button disabled={!valid} onClick={onRecenter}>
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
                    Reached planned stop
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
          Keep AYAN visible during the drive. The screen stays awake where the
          browser supports it. GPS history is not stored. Turn guidance follows
          the planned route; live-traffic rerouting and background tracking are
          not active.
        </p>
      </section>
    </div>
  );
}
