import { useEffect, useRef } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BatteryCharging,
  Clock,
  Pencil,
  PlugZap,
  Route,
  Save,
  Play,
} from "lucide-react";
import type { JourneyResult, RoutePlan } from "../../../shared/saferoute";
import { duration, km, placeName, statusLabel } from "./journeyPresentation";
import { Link } from "react-router-dom";

export function JourneyResultsHeader({
  result,
  plan,
  count,
  loading,
  busy,
  snapshot,
  onEdit,
  onSave,
  onChargers,
  onDetails,
  onStart,
  canStart = false,
}: {
  result: JourneyResult;
  plan: RoutePlan;
  count: number;
  loading: boolean;
  busy: boolean;
  snapshot: boolean;
  onEdit(): void;
  onSave(): void;
  onChargers(): void;
  onDetails?(): void;
  onStart?(): void;
  canStart?: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);
  return (
    <header className="jr-header">
      <div className="jr-heading-row">
        <div className="jr-heading">
          <span className="jr-eyebrow">AYAN / YOUR JOURNEY</span>
          <h1 ref={heading} tabIndex={-1}>
            Your road ahead.
          </h1>
          <span className="jr-readiness">
            <i aria-hidden="true" />
            {snapshot
              ? "Saved estimate · Replan before travel"
              : statusLabel[plan.status]}
          </span>
        </div>
        <div className="jr-endpoints" aria-label="Selected journey">
          <div title={result.input.start.label}>
            <span className="jr-endpoint-label">
              A <small>FROM</small>
            </span>
            <strong>{placeName(result.input.start.label)}</strong>
          </div>
          <ArrowRight size={22} aria-hidden="true" />
          <div title={result.input.destination.label}>
            <span className="jr-endpoint-label">
              B <small>TO</small>
            </span>
            <strong>{placeName(result.input.destination.label)}</strong>
          </div>
        </div>
        <div className="jr-actions">
          {onStart && (
            <button
              type="button"
              className="jr-save-action"
              onClick={onStart}
              disabled={busy || !canStart}
            >
              <Play size={15} />
              Start journey
            </button>
          )}
          <button type="button" onClick={onEdit} disabled={busy}>
            <Pencil size={15} />
            Edit trip
          </button>
          <button
            type="button"
            className="jr-save-action"
            onClick={onSave}
            disabled={busy}
          >
            <Save size={15} />
            Save trip
            <ArrowUpRight size={15} />
          </button>
        </div>
      </div>
      <div className="jr-summary" aria-label="Journey overview">
        <div>
          <Route size={19} aria-hidden="true" />
          <span>
            <small>
              <span className="jr-label-long">ROAD DISTANCE</span>
              <span className="jr-label-short">Distance</span>
            </small>
            <strong>{km(plan.distance_m)}</strong>
          </span>
        </div>
        <div>
          <Clock size={19} aria-hidden="true" />
          <span>
            <small>
              <span className="jr-label-long">
                {plan.elapsed_s === null ? "DRIVING TIME" : "TRAVEL + CHARGING"}
              </span>
              <span className="jr-label-short">
                {plan.elapsed_s === null ? "Driving time" : "Journey time"}
              </span>
            </small>
            <strong>{duration(plan.elapsed_s ?? plan.driving_s)}</strong>
            {plan.elapsed_s === null && (
              <em className="jr-metric-note">Charging time not included</em>
            )}
          </span>
        </div>
        {plan.arrival_pct !== null ? (
          <div>
            <BatteryCharging size={19} aria-hidden="true" />
            <span>
              <small>
                <span className="jr-label-long">ESTIMATED ARRIVAL BATTERY</span>
                <span className="jr-label-short">Arrival battery</span>
              </small>
              <strong>{`${plan.arrival_pct.toFixed(1)}%`}</strong>
            </span>
          </div>
        ) : !result.model.usable_kwh || !result.model.consumption ? (
          <Link
            className="jr-battery-setup"
            to={`/app/garage/${result.model.vehicle_id}`}
          >
            <BatteryCharging size={19} />
            <span>
              <small>BATTERY ESTIMATE</small>
              <strong>Complete EV specs</strong>
              <em className="jr-metric-note">
                Battery capacity & consumption needed
              </em>
            </span>
            <ArrowUpRight size={15} />
          </Link>
        ) : (
          <button
            type="button"
            className="jr-battery-setup"
            onClick={onDetails ?? onEdit}
          >
            <BatteryCharging size={19} />
            <span>
              <small>BATTERY ESTIMATE</small>
              <strong>Review trip plan</strong>
              <em className="jr-metric-note">
                No arrival estimate established
              </em>
            </span>
            <ArrowUpRight size={15} />
          </button>
        )}
        <button type="button" onClick={onChargers} className="jr-charger-total">
          <PlugZap size={21} aria-hidden="true" />
          <span>
            <small>
              <span className="jr-label-long">
                {loading ? "CHECKING CHARGERS" : "CHARGERS NEAR YOUR ROUTE"}
              </span>
              <span className="jr-label-short">
                {loading ? "Updating" : "Chargers"}
              </span>
            </small>
            <strong>
              {count}
              <em> locations</em>
            </strong>
          </span>
          <ArrowUpRight size={17} />
        </button>
      </div>
    </header>
  );
}

export function JourneyRouteChoices({
  result,
  selected,
  onSelect,
}: {
  result: JourneyResult;
  selected: number;
  onSelect(index: number): void;
}) {
  return (
    <div
      className="jr-route-choices"
      role="group"
      aria-label="Compare evaluated routes"
    >
      {result.routes.map((route, index) => (
        <button
          key={route.id}
          type="button"
          className="sr-route-option"
          aria-pressed={selected === index}
          onClick={() => onSelect(index)}
        >
          <span>
            {route.id === "recovery"
              ? "Recovery scenario"
              : route.strategy === "time"
                ? "Estimated time option"
                : "Distance option"}
          </span>
          <strong>{km(route.distance_m)}</strong>
          <small>
            {duration(route.elapsed_s ?? route.driving_s)}
            {route.elapsed_s === null ? " driving" : ""}
            <span aria-hidden="true"> · </span>
            {route.stops.length} planned{" "}
            {route.stops.length === 1 ? "stop" : "stops"}
          </small>
        </button>
      ))}
    </div>
  );
}
