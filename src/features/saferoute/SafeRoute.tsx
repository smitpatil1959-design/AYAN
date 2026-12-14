import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowUpRight,
  BatteryCharging,
  Clock,
  Route,
  ShieldCheck,
  Save,
  Trash2,
  RefreshCw,
  Map as MapIcon,
  ChevronDown,
  Maximize2,
  ArrowDownUp,
  ArrowLeft,
  PlugZap,
} from "lucide-react";
import { api, openCalculated } from "../../lib/api";
import { useDraftState } from "../../lib/workspaceDraft";
import { useAuth } from "../../auth/AuthProvider";
import { useActiveVehicle } from "../garage/data";
import { VehicleImage } from "../../components/VehicleImage";
import { useRouteChargers } from "./useRouteChargers";
import { LocationField } from "./LocationField";
import ActiveJourney from "./ActiveJourney";
import type { JourneyFix } from "./journeyTracking";
import {
  RouteChargingLocations,
  RouteChargerDetails,
} from "./RouteChargingLocations";
import { journeyInput, selectProfile } from "../../../shared/saferoute";
import {
  duration,
  km,
  placeName,
  price,
  statusLabel,
} from "./journeyPresentation";
import type { JourneyResultsTab } from "./journeyPresentation";
import {
  JourneyResultsHeader,
  JourneyRouteChoices,
} from "./JourneyResultsHeader";
import type {
  JourneyInput,
  JourneyPoint,
  JourneyResult,
  RoutePlan,
} from "../../../shared/saferoute";
import "../garage/garage.css";
import "./saferoute.css";
import "./tripExplorer.css";
import "./journeyResults.css";
const RouteMap = lazy(() => import("./RouteMap"));
type Saved = {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
};
type Detail = Saved & { input: JourneyInput; snapshot: JourneyResult };
function localDateTime(value: string | number) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
const formKeyOf = (value: unknown) =>
  JSON.stringify(value, (_key, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  );
function BatteryChart({ plan, reserve }: { plan: RoutePlan; reserve: number }) {
  const values = [
    plan.legs[0]?.departure_pct,
    ...plan.legs.flatMap((e) => [
      e.arrival_pct,
      plan.stops.find((s) => s.node === e.to)?.departure_pct,
    ]),
  ].filter((v): v is number => v != null);
  if (!values.length)
    return <p>Battery prediction needs usable capacity and consumption.</p>;
  const path = values
    .map(
      (v, i) => `${(i / Math.max(1, values.length - 1)) * 560 + 20},${125 - v}`,
    )
    .join(" ");
  return (
    <figure className="sr-battery-chart">
      <figcaption>
        <BatteryCharging size={16} />
        Predicted battery across the journey <span>Reserve {reserve}%</span>
      </figcaption>
      <svg
        viewBox="0 0 600 150"
        role="img"
        aria-label={`Battery profile, minimum ${plan.min_battery_pct?.toFixed(1)} percent, reserve ${reserve} percent`}
      >
        <line
          x1="20"
          x2="580"
          y1={125 - reserve}
          y2={125 - reserve}
          stroke="#b55b41"
          strokeDasharray="5 4"
        />
        <polyline points={path} fill="none" stroke="#78834c" strokeWidth="3" />
        {values.map((v, i) => (
          <circle
            key={i}
            cx={(i / Math.max(1, values.length - 1)) * 560 + 20}
            cy={125 - v}
            r="4"
            fill="#272b33"
          >
            <title>{v.toFixed(1)}%</title>
          </circle>
        ))}
        <text x="20" y="146">
          Start
        </text>
        <text x="510" y="146">
          Arrival
        </text>
      </svg>
      <small>
        Distance-based model; weather, speed, elevation and payload may change
        consumption.
      </small>
    </figure>
  );
}
export default function SafeRoute() {
  const panelScroller = useRef<HTMLDivElement>(null),
    plannerAnchor = useRef<HTMLFormElement>(null);
  const [panelExpanded, setPanelExpanded] = useState(true),
    [editing, setEditing] = useState(false),
    [resultTab, setResultTab] = useState<JourneyResultsTab>("chargers"),
    [panelSection, setPanelSection] = useState<"plan" | "routes" | "saved">(
      "plan",
    ),
    [fitVersion, setFitVersion] = useState(0);
  const [searchParams] = useSearchParams(),
    loadedJourney = useRef("");
  const linkedJourney = searchParams.get("journey");
  const { session } = useAuth(),
    active = useActiveVehicle(),
    client = useQueryClient(),
    reduce = useReducedMotion();
  const [start, setStart] = useDraftState<JourneyPoint>("saferoute", "start", {
      label: "",
      lat: NaN,
      lon: NaN,
    }),
    [destination, setDestination] = useDraftState<JourneyPoint>(
      "saferoute",
      "destination",
      {
        label: "",
        lat: NaN,
        lon: NaN,
      },
    );
  const [current, setCurrent] = useDraftState("saferoute", "current", 80),
    [reserve, setReserve] = useDraftState("saferoute", "reserve", 15),
    [target, setTarget] = useDraftState("saferoute", "target", 90),
    [consumption, setConsumption] = useDraftState(
      "saferoute",
      "consumption",
      "",
    ),
    [margin, setMargin] = useDraftState("saferoute", "margin", 15),
    [efficiency, setEfficiency] = useDraftState("saferoute", "efficiency", 90),
    [power, setPower] = useDraftState("saferoute", "power", 80),
    [avoid, setAvoid] = useDraftState("saferoute", "avoid", false);
  const [departure, setDeparture] = useDraftState(
      "saferoute",
      "departure",
      localDateTime(Date.now() + 600000),
    ),
    [heavy, setHeavy] = useDraftState("saferoute", "heavy", {
      height: "",
      width: "",
      length: "",
      weight: "",
      axleload: "",
    });
  const [result, setResult] = useDraftState<JourneyResult | null>(
      "saferoute",
      "result",
      null,
    ),
    [fingerprint, setFingerprint] = useDraftState(
      "saferoute",
      "fingerprint",
      "",
    ),
    [selected, setSelected] = useDraftState("saferoute", "selected", 0),
    [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [name, setName] = useDraftState("saferoute", "name", ""),
    [savedId, setSavedId] = useDraftState<string | null>(
      "saferoute",
      "savedId",
      null,
    ),
    [snapshot, setSnapshot] = useDraftState("saferoute", "snapshot", false),
    [offset, setOffset] = useState(0),
    [formKey, setFormKey] = useState(0);
  const [checkedAt, setCheckedAt] = useState(Date.now());
  const [chargerDetail, setChargerDetail] = useState<string | null>(null);
  const [journeyActive, setJourneyActive] = useState(false);
  const [journeyPosition, setJourneyPosition] = useState<JourneyFix | null>(
    null,
  );
  const [journeyMapRecenterVersion, setJourneyMapRecenterVersion] =
    useState(0);
  useEffect(() => {
    const timer = setInterval(() => setCheckedAt(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const profile = selectProfile(active.vehicle?.category_id ?? "unknown");
  const raw = {
    vehicle_id: active.vehicle?.id,
    start,
    destination,
    current_pct: current,
    reserve_pct: reserve,
    charge_to_pct: target,
    ...(consumption !== ""
      ? { consumption_kwh_per_100km: Number(consumption) }
      : {}),
    consumption_margin_pct: margin,
    efficiency_pct: efficiency,
    average_power_pct: power,
    departure_at: departure ? new Date(departure).toISOString() : "",
    avoid_highways: avoid,
    ...(profile.heavy
      ? {
          heavy: Object.fromEntries(
            Object.entries(heavy).map(([k, v]) => [k, Number(v)]),
          ),
        }
      : {}),
  };
  const rawFingerprint = formKeyOf(raw),
    fresh =
      result &&
      !snapshot &&
      checkedAt - Date.parse(result.calculated_at) < 900000 &&
      checkedAt - Date.parse(result.calculated_at) >= -60000 &&
      fingerprint === rawFingerprint &&
      result.model.vehicle_id === active.vehicle?.id;
  const config = useQuery({
    queryKey: ["saferoute-config", session?.user.id],
    queryFn: () => api<{ configured: boolean }>("/saferoute/config"),
  });
  const saved = useQuery({
    queryKey: ["journeys", session?.user.id, offset],
    queryFn: () =>
      api<{ journeys: Saved[]; next_offset: number | null }>(
        `/saferoute/journeys?offset=${offset}`,
      ),
  });
  function jumpSection(section: "plan" | "routes" | "saved" | "chargers") {
    setPanelExpanded(true);
    setPanelSection(section === "chargers" ? "routes" : section);
    if (section === "routes" || section === "chargers") {
      setEditing(false);
      setResultTab("chargers");
    } else if (section === "plan") setEditing(true);
    else setResultTab("saved");
    requestAnimationFrame(() => {
      panelScroller.current?.scrollTo({ top: 0, behavior: "instant" });
      if (section === "plan")
        plannerAnchor.current
          ?.querySelector<HTMLInputElement>('[aria-label="Start place name"]')
          ?.focus({ preventScroll: true });
    });
  }

  function updateResult(
    next: JourneyResult,
    tab: JourneyResultsTab = "chargers",
  ) {
    setResult(next);
    setFingerprint(rawFingerprint);
    setSelected(0);
    setSnapshot(false);
    jumpSection("routes");
    setResultTab(tab);
    if (!name.trim())
      setName(
        `${placeName(next.input.start.label)} to ${placeName(next.input.destination.label)}`.slice(
          0,
          100,
        ),
      );
  }
  async function perform(action: string, fn: () => Promise<void>) {
    if (busy) return;
    setBusy(action);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
      setPanelExpanded(true);
      panelScroller.current?.scrollTo({ top: 0, behavior: "instant" });
    } finally {
      setBusy("");
    }
  }
  function input() {
    if (!active.vehicle) throw new Error("Select an EV in your Garage first.");
    if (
      ![start.lat, start.lon, destination.lat, destination.lon].every(
        Number.isFinite,
      )
    )
      throw new Error(
        "Choose a search result for your start and destination before planning.",
      );
    const p = journeyInput.safeParse(raw);
    if (!p.success)
      throw new Error(
        p.error.issues
          .map((i) => `${i.path.join(".")}: ${i.message}`)
          .join("; "),
      );
    return p.data;
  }
  async function plan() {
    await perform("Planning", async () => {
      const next = await api<JourneyResult>("/saferoute/plan", {
        method: "POST",
        body: JSON.stringify(input()),
      });
      updateResult(next);
      setNotice("Calculated from current vehicle, station and road data.");
    });
  }
  function populate(row: Detail) {
    const i = row.input;
    setStart(i.start);
    setDestination(i.destination);
    setCurrent(i.current_pct);
    setReserve(i.reserve_pct);
    setTarget(i.charge_to_pct);
    setConsumption(i.consumption_kwh_per_100km?.toString() ?? "");
    setMargin(i.consumption_margin_pct);
    setEfficiency(i.efficiency_pct);
    setPower(i.average_power_pct);
    setAvoid(i.avoid_highways);
    setDeparture(localDateTime(i.departure_at));
    setHeavy(
      i.heavy
        ? (Object.fromEntries(
            Object.entries(i.heavy).map(([k, v]) => [k, String(v)]),
          ) as typeof heavy)
        : { height: "", width: "", length: "", weight: "", axleload: "" },
    );
    setName(row.name);
    setSavedId(row.id);
    setResult(row.snapshot);
    setSelected(0);
    setSnapshot(true);
    setFingerprint(
      formKeyOf({
        ...i,
        vehicle_id: active.vehicle?.id,
        departure_at: new Date(
          Math.floor(Date.parse(i.departure_at) / 60000) * 60000,
        ).toISOString(),
        heavy: profile.heavy
          ? (i.heavy ??
            Object.fromEntries(Object.keys(heavy).map((k) => [k, 0])))
          : undefined,
      }),
    );
    setFormKey((v) => v + 1);
    setNotice("Saved snapshot opened. Edit inputs and replan before travel.");
    jumpSection("routes");
  }
  const visible =
      fresh ||
      (snapshot && fingerprint === rawFingerprint) ||
      (journeyActive &&
        fingerprint === rawFingerprint &&
        result?.model.vehicle_id === active.vehicle?.id)
        ? result
        : null,
    route = visible?.routes[selected] ?? visible?.routes[0];
  const resultsMode = !!visible && !!route && !editing;
  useEffect(() => {
    setJourneyActive(false);
    setJourneyPosition(null);
  }, [visible?.calculated_at, route?.id, editing]);
  function showResultTab(tab: JourneyResultsTab) {
    setResultTab(tab);
    setPanelExpanded(true);
  }
  useEffect(() => {
    panelScroller.current?.scrollTo({ top: 0, behavior: "instant" });
  }, [resultsMode, resultTab, panelSection]);
  const routeChargers = useRouteChargers(visible, route ?? null);
  useEffect(() => setChargerDetail(null), [visible?.calculated_at, route?.id]);
  useEffect(() => {
    if (!linkedJourney || active.isPending) return;
    const key = `${session?.user.id}:${linkedJourney}`;
    if (loadedJourney.current === key) return;
    let disposed = false;
    setBusy("Opening");
    setError("");
    openCalculated<Detail>(
      `/saferoute/journeys/${encodeURIComponent(linkedJourney)}`,
    )
      .then((row) => {
        if (!disposed) {
          populate(row);
          loadedJourney.current = key;
        }
      })
      .catch((e) => {
        if (!disposed) setError((e as Error).message);
      })
      .finally(() => {
        if (!disposed) setBusy("");
      });
    return () => {
      disposed = true;
    };
  }, [linkedJourney, session?.user.id, active.isPending]);
  return (
    <section
      className="sr-trip-explorer"
      data-expanded={panelExpanded}
      data-view={resultsMode ? "results" : "planner"}
      data-result-tab={resultTab}
      data-active-journey={journeyActive && resultsMode}
      aria-label="EV trip planner"
    >
      <div className="tp-map-stage">
        <Suspense
          fallback={
            <div className="tp-map-loading" role="status">
              <Route size={30} /> Opening your journey map...
            </div>
          }
        >
          <RouteMap
            result={visible}
            plan={route ?? null}
            start={start}
            destination={destination}
            fitVersion={fitVersion}
            layout={resultsMode ? "results" : "planner"}
            chargers={routeChargers.locations}
            selectedChargerId={chargerDetail}
            onSelectCharger={setChargerDetail}
            userPosition={journeyPosition}
            activeJourney={journeyActive && resultsMode}
            recenterVersion={journeyMapRecenterVersion}
            chargersLoading={routeChargers.loading}
            chargersLimited={routeChargers.limited}
          />
        </Suspense>
        <button
          className="tp-fit-map"
          type="button"
          onClick={() => setFitVersion((v) => v + 1)}
          aria-label="Fit journey on map"
          title="Fit journey on map"
        >
          <Maximize2 size={19} />
        </button>
      </div>
      {resultsMode && visible && route && (
        <JourneyResultsHeader
          result={visible}
          plan={route}
          count={routeChargers.locations.length}
          loading={routeChargers.loading}
          busy={!!busy}
          snapshot={snapshot}
          onEdit={() => jumpSection("plan")}
          onSave={() => showResultTab("save")}
          onChargers={() => showResultTab("chargers")}
          onDetails={() => showResultTab("details")}
          onStart={() => {
            setJourneyActive(true);
            setPanelExpanded(false);
          }}
          canStart={!!fresh && !snapshot && !!route.legs.length}
        />
      )}
      <div className="tp-map-heading" hidden={resultsMode}>
        <span className="tp-eyebrow">
          <i /> AYAN / SAFEROUTE
        </span>
        <h2>
          {visible
            ? `${visible.input.start.label} to ${visible.input.destination.label}`
            : "A new journey starts here."}
        </h2>
        <p>
          {visible && route
            ? statusLabel[route.status]
            : "Choose two places. See the road ahead."}
        </p>
        {visible && route && (
          <button
            type="button"
            className="tp-route-charger-count"
            onClick={() => jumpSection("chargers")}
          >
            <strong>{routeChargers.locations.length}</strong>
            charging locations along this route
            {routeChargers.loading && <small>Updating...</small>}
          </button>
        )}
        {visible && route && (
          <div className="tp-map-summary">
            <span>
              <Route size={14} />
              <strong>{km(route.distance_m)}</strong>
              <small>Road distance</small>
            </span>
            <span>
              <Clock size={14} />
              <strong>{duration(route.elapsed_s)}</strong>
              <small>Travel + charging</small>
            </span>
            <span>
              <BatteryCharging size={14} />
              <strong>
                {route.arrival_pct === null
                  ? "Unknown"
                  : `${route.arrival_pct.toFixed(1)}%`}
              </strong>
              <small>Arrival estimate</small>
            </span>
          </div>
        )}
      </div>
      <aside
        className="tp-panel"
        aria-label={
          resultsMode ? "Journey results" : "Journey inputs and route details"
        }
      >
        {resultsMode && visible && (
          <div className="jr-panel-top">
            <div className="jr-panel-title">
              <span className="tp-eyebrow">CHOOSE YOUR ROUTE</span>
              <div
                className="jr-result-vehicle"
                title={`Estimate for ${visible.model.vehicle_name}`}
              >
                {visible.model.vehicle_id === active.vehicle?.id && (
                  <VehicleImage vehicle={active.vehicle} />
                )}
                <strong>{visible.model.vehicle_name}</strong>
              </div>
            </div>
            <JourneyRouteChoices
              result={visible}
              selected={selected}
              onSelect={setSelected}
            />
          </div>
        )}
        {resultsMode && resultTab === "chargers" && (
          <div className="jr-list-intro">
            <div className="jr-list-title">
              <strong>Chargers on your route</strong>
              <small>
                {routeChargers.locations.length} directory locations
              </small>
            </div>
            <div
              className="jr-list-vehicle"
              title={visible?.model.vehicle_name}
            >
              {visible?.model.vehicle_id === active.vehicle?.id && (
                <VehicleImage vehicle={active.vehicle} />
              )}
              <span>{visible?.model.vehicle_name}</span>
            </div>
          </div>
        )}
        <header className="tp-panel-heading" hidden={resultsMode}>
          <div>
            <span className="tp-eyebrow">YOUR NEXT CHAPTER</span>
            <h1>Plan your next trip.</h1>
            <p>Your EV. Your stops. Your way.</p>
            {visible && (
              <button
                className="jr-return"
                type="button"
                onClick={() => jumpSection("routes")}
              >
                <ArrowLeft size={14} />
                Back to trip
              </button>
            )}
          </div>
          <button
            type="button"
            className="tp-panel-toggle"
            aria-label={panelExpanded ? "Show more map" : "Show trip details"}
            aria-expanded={panelExpanded}
            aria-controls="trip-panel-content"
            onClick={() => setPanelExpanded(!panelExpanded)}
          >
            {panelExpanded ? <MapIcon size={20} /> : <ChevronDown size={20} />}
          </button>
        </header>
        <nav
          className="tp-section-nav"
          aria-label="Trip planner sections"
          hidden={resultsMode}
        >
          {(
            [
              ["plan", "Journey", Route],
              ["saved", "Saved", Save],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              type="button"
              key={id}
              aria-pressed={panelSection === id}
              onClick={() => jumpSection(id)}
            >
              <Icon size={15} />
              {label}
            </button>
          ))}
        </nav>
        {resultsMode && (
          <nav className="jr-tabs" aria-label="Journey results" role="tablist">
            {(
              [
                ["chargers", "Chargers", PlugZap],
                ["details", "Trip plan", Route],
                ["save", "Save", Save],
                ["saved", "Saved", Clock],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                id={`journey-tab-${id}`}
                role="tab"
                aria-selected={resultTab === id}
                aria-controls="trip-panel-content"
                tabIndex={resultTab === id ? 0 : -1}
                onClick={() => showResultTab(id)}
                onKeyDown={(event) => {
                  const tabs: JourneyResultsTab[] = [
                    "chargers",
                    "details",
                    "save",
                    "saved",
                  ];
                  const index = tabs.indexOf(id);
                  const next =
                    event.key === "ArrowRight"
                      ? tabs[(index + 1) % tabs.length]
                      : event.key === "ArrowLeft"
                        ? tabs[(index + tabs.length - 1) % tabs.length]
                        : event.key === "Home"
                          ? tabs[0]
                          : event.key === "End"
                            ? tabs[tabs.length - 1]
                            : null;
                  if (next) {
                    event.preventDefault();
                    showResultTab(next);
                    document.getElementById(`journey-tab-${next}`)?.focus();
                  }
                }}
              >
                <Icon size={15} />
                {label}
                {id === "chargers" && (
                  <span>{routeChargers.locations.length}</span>
                )}
              </button>
            ))}
          </nav>
        )}

        <div className="tp-feedback">
          {error && (
            <div role="alert" className="form-error">
              {error}
            </div>
          )}
          {notice && (
            <p role="status" className="sr-notice">
              {notice}
            </p>
          )}
          {result &&
            !fresh &&
            (!snapshot || fingerprint !== rawFingerprint) && (
              <p className="sr-alert" role="status">
                Inputs or selected EV changed. Replan to update the map and
                predictions.
              </p>
            )}
        </div>
        <div
          className="tp-panel-scroll"
          ref={panelScroller}
          role={resultsMode ? "tabpanel" : undefined}
          id="trip-panel-content"
          tabIndex={resultsMode ? 0 : undefined}
          aria-labelledby={resultsMode ? `journey-tab-${resultTab}` : undefined}
        >
          {config.data?.configured === false && (
            <div className="sr-alert" role="status">
              <strong>Routing setup required</strong>
              <p>
                Road routing is not available yet. You can keep your trip
                details here; no road route will be invented while the service
                is unavailable.
              </p>
            </div>
          )}
          {active.error && (
            <div className="form-error" role="alert">
              {active.error.message}
            </div>
          )}
          {!active.isPending && !active.vehicle && (
            <p>
              Select a vehicle in <Link to="/app/garage">My EV Garage</Link> to
              plan a journey.
            </p>
          )}
          {resultsMode && resultTab === "chargers" && route && (
            <RouteChargingLocations
              data={routeChargers}
              plan={route}
              onSelect={setChargerDetail}
              selectedId={chargerDetail}
              compact
            />
          )}
          <div
            className="sr-layout"
            hidden={resultsMode && resultTab === "chargers"}
          >
            <form
              hidden={resultsMode || panelSection === "saved"}
              className="sr-panel sr-planner"
              ref={plannerAnchor}
              onSubmit={(e) => {
                e.preventDefault();
                void plan();
              }}
            >
              <div className="sr-panel-title">
                <span className="sr-step">01</span>
                <h2>Your journey</h2>
              </div>
              <div className="sr-selected-ev">
                <VehicleImage vehicle={active.vehicle} />
                <div>
                  <small>UNIVERSALFIT · SELECTED EV</small>
                  <strong>
                    {active.vehicle
                      ? active.vehicle.nickname ||
                        `${active.vehicle.manufacturer} ${active.vehicle.model}`
                      : active.isPending
                        ? "Loading your Garage…"
                        : "No EV selected"}
                  </strong>
                  <Link to="/app/garage">
                    Change in Garage <ArrowUpRight size={12} />
                  </Link>
                </div>
              </div>
              <LocationField
                key={`a${formKey}`}
                title="Start"
                point={start}
                onChange={setStart}
              />
              <button
                type="button"
                className="tp-swap"
                aria-label="Swap start and destination"
                disabled={!!busy}
                onClick={() => {
                  setStart(destination);
                  setDestination(start);
                  setFormKey((v) => v + 1);
                  setError("");
                }}
              >
                <ArrowDownUp size={15} />
                <span>Swap places</span>
              </button>
              <LocationField
                key={`b${formKey}`}
                title="Destination"
                point={destination}
                onChange={setDestination}
              />
              <div className="sr-slider">
                <label htmlFor="sr-current">
                  Starting battery <strong>{current}%</strong>
                </label>
                <input
                  id="sr-current"
                  aria-label="Starting battery"
                  aria-valuetext={`${current}%`}
                  type="range"
                  min="0"
                  max="100"
                  value={current}
                  onChange={(e) => setCurrent(Number(e.target.value))}
                />
              </div>
              <div className="sr-slider">
                <label htmlFor="sr-reserve">
                  Minimum arrival reserve <strong>{reserve}%</strong>
                </label>
                <input
                  id="sr-reserve"
                  aria-label="Minimum arrival reserve"
                  aria-valuetext={`${reserve}%`}
                  type="range"
                  min="1"
                  max="50"
                  value={reserve}
                  onChange={(e) => setReserve(Number(e.target.value))}
                />
              </div>
              <label className="sr-field">
                Departure ({Intl.DateTimeFormat().resolvedOptions().timeZone})
                <input
                  type="datetime-local"
                  value={departure}
                  onChange={(e) => setDeparture(e.target.value)}
                  required
                />
              </label>
              <label className="sr-checkbox">
                <input
                  type="checkbox"
                  checked={avoid}
                  onChange={(e) => setAvoid(e.target.checked)}
                />
                Avoid highways
              </label>
              <details className="sr-assumption-controls">
                <summary>Battery and charging assumptions</summary>
                <label className="sr-field">
                  Consumption override (kWh/100 km)
                  <input
                    type="number"
                    min="0.01"
                    max="1000"
                    step="any"
                    value={consumption}
                    onChange={(e) => setConsumption(e.target.value)}
                    placeholder="Use vehicle data when available"
                  />
                </label>
                <small>
                  Personal assumptions keep readiness uncertain. Published range
                  is never converted into invented consumption.
                </small>
                {[
                  ["Consumption margin (%)", margin, setMargin, 0, 100],
                  ["Charging target (%)", target, setTarget, 51, 100],
                  [
                    "Charging efficiency (%)",
                    efficiency,
                    setEfficiency,
                    50,
                    100,
                  ],
                  ["Average compatible power (%)", power, setPower, 10, 100],
                ].map(([label, value, set, min, max]) => (
                  <label className="sr-field" key={String(label)}>
                    {String(label)}
                    <input
                      type="number"
                      min={Number(min)}
                      max={Number(max)}
                      value={Number(value)}
                      onChange={(e) =>
                        (set as (v: number) => void)(Number(e.target.value))
                      }
                    />
                  </label>
                ))}
              </details>
              {profile.heavy && (
                <fieldset className="sr-heavy">
                  <legend>Commercial vehicle restrictions</legend>
                  {Object.entries(heavy).map(([k, v]) => (
                    <label key={k}>
                      {k} (
                      {["weight", "axleload"].includes(k) ? "tonnes" : "metres"}
                      )
                      <input
                        type="number"
                        min="0.01"
                        step="any"
                        required
                        value={v}
                        onChange={(e) =>
                          setHeavy({ ...heavy, [k]: e.target.value })
                        }
                      />
                    </label>
                  ))}
                  <small>
                    Use actual operating weight including payload. Provider and
                    OSM restrictions may be incomplete.
                  </small>
                </fieldset>
              )}
              <button
                className="button button-yellow sr-plan-button"
                disabled={
                  !!busy || !active.vehicle || config.data?.configured === false
                }
                type="submit"
              >
                <Route size={17} />
                {busy === "Planning"
                  ? "Finding road routes…"
                  : "Plan my journey"}
                <ArrowUpRight size={18} />
              </button>
              <small>
                Battery feasibility is a scenario estimate, never a guarantee of
                a safe trip.
              </small>
            </form>
            <div
              className="sr-results ws-result-anchor"
              hidden={!resultsMode && panelSection !== "saved"}
            >
              {visible && route ? (
                <motion.div
                  hidden={resultTab === "saved"}
                  initial={reduce ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                >
                  <div
                    hidden={resultTab !== "details"}
                    className="jr-trip-details"
                  >
                    <div className="sr-results-title">
                      <span className="sr-step">02</span>
                      <h2>
                        {visible.failed_simulation
                          ? "Charger failure scenario"
                          : "Trip details"}
                      </h2>
                      {snapshot && (
                        <span className="sr-status">
                          Saved snapshot · replan required
                        </span>
                      )}
                    </div>
                    {visible.routes.length === 1 && (
                      <small className="sr-only-option">
                        One distinct evaluated route. No additional route is
                        fabricated for comparison.
                      </small>
                    )}
                    {snapshot && (
                      <p className="sr-source">
                        Snapshot vehicle: {visible.model.vehicle_name}.{" "}
                        {visible.model.vehicle_id !== active.vehicle?.id
                          ? "Your active EV is different; replanning uses the active EV shown in the Garage selector."
                          : "Replan to refresh this saved estimate."}
                      </p>
                    )}
                    <div className="sr-metrics">
                      <div>
                        <Route size={17} />
                        <small>ROAD DISTANCE</small>
                        <strong>{km(route.distance_m)}</strong>
                        <span>
                          {route.detour_m === null
                            ? "Detour unknown"
                            : `${km(route.detour_m)} extra vs direct fastest road`}
                        </span>
                      </div>
                      <div>
                        <Clock size={17} />
                        <small>TRAVEL + CHARGING</small>
                        <strong>{duration(route.elapsed_s)}</strong>
                        <span>
                          {duration(route.driving_s)} driving ·{" "}
                          {route.charging_minutes === null
                            ? "Unknown charging time"
                            : `${Math.ceil(route.charging_minutes)}m charging`}
                        </span>
                      </div>
                      <div>
                        <BatteryCharging size={17} />
                        <small>PREDICTED ARRIVAL</small>
                        <strong>
                          {route.arrival_pct === null
                            ? "Unknown"
                            : `${route.arrival_pct.toFixed(1)}%`}
                        </strong>
                        <span>
                          {route.energy_kwh === null
                            ? "Energy unknown"
                            : `${route.energy_kwh.toFixed(2)} kWh consumed`}
                        </span>
                        {route.arrival_pct !== null &&
                          visible.model.usable_kwh &&
                          visible.model.consumption && (
                            <span>
                              About{" "}
                              {(
                                (((route.arrival_pct / 100) *
                                  visible.model.usable_kwh) /
                                  (visible.model.consumption *
                                    (1 +
                                      visible.input.consumption_margin_pct /
                                        100))) *
                                100
                              ).toFixed(0)}{" "}
                              km remaining at the assumed consumption
                            </span>
                          )}
                      </div>
                    </div>
                    <BatteryChart
                      plan={route}
                      reserve={visible.input.reserve_pct}
                    />
                    <div className="sr-cost-panel">
                      <div>
                        <small>CHARGING EXPENSES · TRUECOST 360°</small>
                        <h3>{price(route)}</h3>
                        <p>
                          {route.charging_cost_complete
                            ? "Documented charging costs for this scenario."
                            : "Partial or unknown pricing. Do not treat this subtotal as a complete budget."}
                        </p>
                      </div>
                      <span>Total journey cost: unavailable</span>
                    </div>
                    <div className="sr-panel sr-stop-list">
                      <h2>
                        {route.stops.length
                          ? "Charging plan"
                          : "Charging stops"}
                      </h2>
                      {!route.stops.length && (
                        <p>
                          {route.battery_feasible
                            ? "No charging stop is required by this battery scenario."
                            : "No suitable reserve-respecting stop sequence was established."}
                        </p>
                      )}
                      {route.stops.map((stop, i) => {
                        const backup = route.backups.find(
                            (b) => b.failed_station_id === stop.station_id,
                          ),
                          alternative = visible.nodes.find(
                            (n) =>
                              n.station_id === backup?.alternative_station_id,
                          );
                        return (
                          <article key={stop.station_id} className="sr-stop">
                            <div className="sr-stop-heading">
                              <span className="sr-step">{i + 1}</span>
                              <div>
                                <h3>{stop.name}</h3>
                                <small>
                                  Positively compatible equipment · future
                                  operation unconfirmed
                                </small>
                              </div>
                            </div>
                            <div className="sr-stop-numbers">
                              <span>
                                {stop.arrival_pct.toFixed(1)}% →{" "}
                                {stop.departure_pct.toFixed(1)}%
                              </span>
                              <span>
                                +{stop.charge_kwh.toFixed(2)} kWh battery
                              </span>
                              <span>
                                {stop.cost?.minutes
                                  ? `${Math.ceil(Number(stop.cost.minutes))} min`
                                  : "Duration unknown"}
                              </span>
                              <span>
                                {stop.cost?.total
                                  ? `${stop.cost.currency} ${stop.cost.total}`
                                  : "Price unknown"}
                              </span>
                            </div>
                            {stop.cost && (
                              <details>
                                <summary>Tariff breakdown and evidence</summary>
                                {stop.cost.lines.map((line) => (
                                  <p key={line.label}>
                                    {line.label}:{" "}
                                    {line.amount === null
                                      ? "Unknown"
                                      : `${stop.cost?.currency} ${line.amount}`}
                                  </p>
                                ))}
                                {stop.cost.tariff && (
                                  <p>
                                    <a
                                      href={stop.cost.tariff.source_url}
                                      target="_blank"
                                      rel="noreferrer"
                                    >
                                      {stop.cost.tariff.publisher} ↗
                                    </a>
                                    <br />
                                    Verified{" "}
                                    {new Date(
                                      stop.cost.tariff.verified_at,
                                    ).toLocaleString()}
                                    <br />
                                    Valid until{" "}
                                    {new Date(
                                      stop.cost.tariff.valid_until,
                                    ).toLocaleString()}
                                  </p>
                                )}
                                {stop.cost.warnings.map((w) => (
                                  <p key={w}>{w}</p>
                                ))}
                              </details>
                            )}
                            {visible.nodes[stop.node].station_source && (
                              <p className="sr-source">
                                <a
                                  href={
                                    visible.nodes[stop.node].station_source!.url
                                  }
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  Station source ↗
                                </a>{" "}
                                ·{" "}
                                {
                                  visible.nodes[stop.node].station_source!
                                    .attribution
                                }
                                <br />
                                Updated:{" "}
                                {visible.nodes[stop.node].station_source!
                                  .updated_at ?? "Unknown"}{" "}
                                ·{" "}
                                <Link
                                  to={`/app/chargers?station=${stop.station_id}`}
                                >
                                  Review in ChargeReady
                                </Link>
                              </p>
                            )}
                            <div className="sr-backup">
                              <ShieldCheck size={16} />
                              <p>
                                {backup?.energy_feasible
                                  ? alternative
                                    ? `Conditional backup: ${alternative.point.label}. Reachable from this failed stop within the battery model.`
                                    : "Destination reachable without charging here in the recovery model."
                                  : "No reserve-respecting backup established in the evaluated road graph."}
                              </p>
                            </div>
                            <button
                              type="button"
                              className="button button-outline"
                              disabled={!!busy || snapshot}
                              onClick={() =>
                                void perform("Simulating", async () => {
                                  updateResult(
                                    await api<JourneyResult>(
                                      "/saferoute/simulate",
                                      {
                                        method: "POST",
                                        body: JSON.stringify({
                                          input: visible.input,
                                          failed_station_id: stop.station_id,
                                        }),
                                      },
                                    ),
                                    "details",
                                  );
                                  setNotice(
                                    "Recalculated from the failed stop’s arrival battery.",
                                  );
                                })
                              }
                            >
                              Simulate failure at {stop.name}
                            </button>
                          </article>
                        );
                      })}
                    </div>
                    <div className="sr-panel sr-warnings">
                      <h2>
                        <ShieldCheck size={19} />
                        Journey readiness
                      </h2>
                      <strong
                        className={`sr-status ${route.status.toLowerCase()}`}
                      >
                        {statusLabel[route.status]}
                      </strong>
                      <p>{route.scope}</p>
                      <ul>
                        {route.warnings.map((w) => (
                          <li key={w}>{w}</li>
                        ))}
                      </ul>
                      <details>
                        <summary>Assumptions, source and timestamps</summary>
                        <ul>
                          {visible.assumptions.map((a) => (
                            <li key={a}>{a}</li>
                          ))}
                        </ul>
                        <p>Vehicle evidence: {visible.model.source}</p>
                        <p>
                          {visible.source.attribution}
                          <br />
                          Profile: {visible.source.profile}
                          <br />
                          Oldest road fetch:{" "}
                          {new Date(visible.source.fetched_at).toLocaleString()}
                          <br />
                          Calculated:{" "}
                          {new Date(visible.calculated_at).toLocaleString()}
                        </p>
                      </details>
                    </div>
                  </div>
                  <div
                    className="sr-panel sr-save"
                    hidden={resultTab !== "save"}
                  >
                    <h2>
                      <Save size={18} />
                      {savedId ? "Edit saved journey" : "Keep this journey"}
                    </h2>
                    <label>
                      Journey name
                      <input
                        maxLength={100}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Give this journey a name"
                      />
                    </label>
                    <button
                      className="button button-yellow"
                      disabled={
                        !!busy ||
                        !name.trim() ||
                        !fresh ||
                        !!visible.failed_simulation
                      }
                      onClick={() =>
                        void perform("Saving", async () => {
                          const saved = await api<{ id: string }>(
                            `/saferoute/journeys${savedId ? `/${savedId}` : ""}`,
                            {
                              method: savedId ? "PATCH" : "POST",
                              body: JSON.stringify({ name, input: input() }),
                            },
                          );
                          setSavedId(saved.id);
                          await client.invalidateQueries({
                            queryKey: ["journeys"],
                          });
                          setNotice(
                            "Journey saved. Recalculate before travel.",
                          );
                        })
                      }
                    >
                      <Save size={16} />
                      {savedId ? "Update saved journey" : "Save journey"}
                    </button>
                    {savedId && (
                      <Link
                        className="button button-outline"
                        to={`/app/journeyproof?journey=${savedId}&route=${route?.strategy ?? "time"}`}
                      >
                        <ShieldCheck size={16} />
                        Create JourneyProof <ArrowUpRight size={16} />
                      </Link>
                    )}
                    <small>
                      Saving recomputes current road and charging data. Failure
                      scenarios must be replanned before saving.
                    </small>
                  </div>
                </motion.div>
              ) : null}
              <div
                className="sr-panel sr-saved"
                id="your-saved-journeys"
                hidden={
                  resultsMode ? resultTab !== "saved" : panelSection !== "saved"
                }
              >
                <h2>Your saved journeys</h2>
                {saved.isPending ? (
                  <p role="status">Loading saved journeys…</p>
                ) : saved.isError ? (
                  <div role="alert">
                    <p>{saved.error.message}</p>
                    <button
                      className="button button-outline"
                      onClick={() => saved.refetch()}
                    >
                      Retry saved journeys
                    </button>
                  </div>
                ) : (
                  <>
                    {!saved.data.journeys.length && (
                      <p>No saved journeys on this page.</p>
                    )}
                    {saved.data.journeys.map((j) => (
                      <article key={j.id}>
                        <div>
                          <strong>{j.name}</strong>
                          <small>
                            Updated {new Date(j.updated_at).toLocaleString()}
                          </small>
                        </div>
                        <div>
                          <button
                            className="button button-outline"
                            disabled={!!busy}
                            onClick={() =>
                              void perform("Opening", async () =>
                                populate(
                                  await openCalculated<Detail>(
                                    `/saferoute/journeys/${j.id}`,
                                  ),
                                ),
                              )
                            }
                          >
                            Open {j.name}
                          </button>
                          <button
                            className="button button-outline"
                            disabled={!!busy}
                            aria-label={`Recalculate ${j.name}`}
                            onClick={() =>
                              void perform("Recalculating", async () => {
                                const next = await api<JourneyResult>(
                                  `/saferoute/journeys/${j.id}/recalculate`,
                                  { method: "POST" },
                                );
                                populate({
                                  ...j,
                                  input: next.input,
                                  snapshot: next,
                                });
                                setNotice(
                                  "Saved journey recalculated; snapshot uses its saved vehicle. Select that EV to edit and save.",
                                );
                                await saved.refetch();
                              })
                            }
                          >
                            <RefreshCw size={16} />
                          </button>
                          <button
                            className="button button-outline"
                            disabled={!!busy}
                            aria-label={`Delete ${j.name}`}
                            onClick={() =>
                              void perform("Deleting", async () => {
                                await api(`/saferoute/journeys/${j.id}`, {
                                  method: "DELETE",
                                });
                                if (savedId === j.id) setSavedId(null);
                                await saved.refetch();
                                setNotice("Saved journey deleted.");
                              })
                            }
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </article>
                    ))}
                    <div className="sr-pagination">
                      <button
                        disabled={!!busy || offset === 0}
                        onClick={() => setOffset(Math.max(0, offset - 20))}
                      >
                        Previous
                      </button>
                      <button
                        disabled={!!busy || saved.data.next_offset === null}
                        onClick={() => setOffset(saved.data.next_offset!)}
                      >
                        Next
                      </button>
                    </div>
                  </>
                )}
                {savedId && (
                  <button
                    className="button button-outline"
                    onClick={() => {
                      setSavedId(null);
                      setName("");
                      setNotice("Next save creates a new journey.");
                    }}
                  >
                    Save as a new journey
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
        {resultsMode && (
          <button
            type="button"
            className="jr-mobile-map-toggle"
            onClick={() => {
              setPanelExpanded(!panelExpanded);
              setFitVersion((v) => v + 1);
            }}
            aria-expanded={panelExpanded}
            aria-controls="trip-panel-content"
          >
            <MapIcon size={15} />
            {panelExpanded ? "Show full map" : "Show charger list"}
            <ChevronDown size={15} />
          </button>
        )}
      </aside>
      {journeyActive && resultsMode && visible && route && (
        <ActiveJourney
          key={`${visible.calculated_at}:${route.id}`}
          result={visible}
          plan={route}
          locations={routeChargers.locations}
          locationsLoading={routeChargers.loading}
          locationsLimited={routeChargers.limited}
          onPosition={setJourneyPosition}
          onRecenter={() => setJourneyMapRecenterVersion((v) => v + 1)}
          onEnd={() => {
            setJourneyActive(false);
            setJourneyPosition(null);
            setPanelExpanded(true);
            setFitVersion((v) => v + 1);
          }}
          onStation={setChargerDetail}
        />
      )}
      {chargerDetail && (
        <RouteChargerDetails
          id={chargerDetail}
          vehicleId={visible?.model.vehicle_id ?? active.vehicle?.id}
          userId={session?.user.id}
          departure={departure}
          onClose={() => {
            setChargerDetail(null);
            setFitVersion((version) => version + 1);
          }}
        />
      )}
    </section>
  );
}
