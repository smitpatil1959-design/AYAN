import { Link } from "react-router-dom";
import { ArrowUpRight, ShieldCheck, Clock, MapPin } from "lucide-react";
import { VehicleImage } from "../../components/VehicleImage";
import { currencyDigits, fixed, money } from "../../../shared/truecost";
import type { GarageVehicle } from "../../../shared/ev/contracts";
import type { ProofSummary } from "../../../shared/journeyproof";
import { Battery } from "./ReadinessStudio";
export const time = (value: string | null) =>
  value && Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleString()
    : "Undated";
const percent = (value: number | null) =>
  value == null ? "Unknown" : `${value.toFixed(1)}%`;
export const duration = (seconds: number | null) => {
  if (seconds == null) return "Unknown";
  const minutes = Math.ceil(seconds / 60);
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
};
export const costs = (values: { currency: string; amount: string }[]) =>
  values
    .map(
      (c) =>
        `${c.currency} ${c.currency in currencyDigits && /^(0|[1-9]\d*)(\.\d{1,6})?$/.test(c.amount) ? money(fixed(c.amount), c.currency as keyof typeof currencyDigits) : c.amount}`,
    )
    .join(" + ");
const source = (url: string | null | undefined) =>
  url && /^https:\/\//i.test(url) ? (
    <a href={url} target="_blank" rel="noopener noreferrer">
      View source <ArrowUpRight size={13} />
    </a>
  ) : (
    <span>Source unavailable</span>
  );

export function ProofDetails({
  summary: s,
  vehicle,
}: {
  summary: ProofSummary;
  vehicle?: GarageVehicle;
}) {
  return (
    <>
      <div className="jp-overview">
        <section className="jp-panel jps-plan-vehicle">
          <VehicleImage vehicle={vehicle} size="detail" />
          <span className="ws-kicker">
            UNIVERSALFIT / SELECTED FOR THIS PLAN
          </span>
          <h2>{s.vehicle.name}</h2>
          <p>
            {s.vehicle.usable_kwh ?? "Unknown"} kWh usable ·{" "}
            {s.vehicle.consumption_kwh_per_100km ?? "Unknown"} kWh / 100 km
          </p>
          <small>
            {s.vehicle.verified
              ? "Verified catalogue model used"
              : "Personal / incomplete vehicle evidence"}
          </small>
          <p className="jp-muted">{s.vehicle.evidence}</p>
          <p className="jp-muted">
            Battery evidence reviewed {time(s.vehicle.reviewed_at)} · Garage
            updated {time(s.vehicle.garage_updated_at)}
          </p>
          <Link className="ws-subtle-link" to={`/app/garage/${s.vehicle.id}`}>
            Review vehicle <ArrowUpRight size={14} />
          </Link>
        </section>
        <section className="jp-panel jp-road">
          <span className="ws-kicker">SAFEROUTE / ROAD JOURNEY</span>
          <h2>
            {(s.route.distance_m / 1000).toFixed(1)} <small>km</small>
          </h2>
          <div className="jp-endpoints">
            <span>
              <MapPin size={14} />
              {s.start.label}
            </span>
            <span>
              <MapPin size={14} />
              {s.destination.label}
            </span>
          </div>
          <p>Departure {time(s.departure_at)}</p>
          <small>
            {duration(s.route.driving_s)} driving ·{" "}
            {duration(s.route.elapsed_s)} including estimated charging
          </small>
        </section>
      </div>
      <Battery value={s.battery} />
      <div className="jp-section-heading">
        <div>
          <span className="ws-kicker">CHARGEREADY + TRUECOST 360°</span>
          <h2>Your charging checklist</h2>
        </div>
        <span>
          {s.stops.length} planned {s.stops.length === 1 ? "stop" : "stops"}
        </span>
      </div>
      {!s.stops.length && (
        <section className="jp-panel">
          <h3>
            {s.status === "NOT_FEASIBLE"
              ? "No feasible charging plan was found"
              : "No charging stops in this returned plan"}
          </h3>
          <p>
            Review the battery model and readiness warnings. An empty stop list
            is not proof that a journey is feasible.
          </p>
        </section>
      )}
      <div className="jp-stop-grid">
        {s.stops.map((stop, i) => (
          <article
            className="jp-panel jp-stop"
            key={`${stop.station_id}:${stop.connector_id}`}
          >
            <header>
              <span className="jp-stop-number">
                {String(i + 1).padStart(2, "0")}
              </span>
              <div>
                <small>CHARGING STOP</small>
                <h3>{stop.name}</h3>
              </div>
              <Link
                to={`/app/chargers?station=${stop.station_id}`}
                aria-label={`Review ${stop.name}`}
              >
                <ArrowUpRight size={20} />
              </Link>
            </header>
            <div className="jp-stop-charge">
              <strong>
                {percent(stop.arrival_pct)} <span>→</span>{" "}
                {percent(stop.departure_pct)}
              </strong>
              <span>{stop.charge_kwh.toFixed(2)} kWh added</span>
            </div>
            <dl className="jp-facts">
              <div>
                <dt>Equipment match</dt>
                <dd>{stop.compatibility.status.replaceAll("_", " ")}</dd>
              </div>
              <div>
                <dt>Current operation</dt>
                <dd>
                  {stop.availability} · {time(stop.observed_at)}
                </dd>
              </div>
              <div>
                <dt>Access</dt>
                <dd>{stop.access}</dd>
              </div>
              <div>
                <dt>Payment</dt>
                <dd>
                  {stop.payment_methods?.length
                    ? stop.payment_methods.join(", ")
                    : "Unknown — confirm with operator"}
                </dd>
              </div>
              <div>
                <dt>App / account</dt>
                <dd>
                  {stop.required_app ?? "App not documented"} ·{" "}
                  {stop.required_account === null
                    ? "Account requirement unknown"
                    : stop.required_account
                      ? "Account required"
                      : "No account required by recorded evidence"}
                </dd>
              </div>
              <div>
                <dt>Requirements evidence</dt>
                <dd>
                  {stop.requirements_confirmed
                    ? "Recorded as confirmed; check its date"
                    : "Not confirmed"}
                </dd>
              </div>
              <div>
                <dt>Opening hours</dt>
                <dd>{stop.opening_hours ?? "Unknown"}</dd>
              </div>
              <div>
                <dt>Charging estimate</dt>
                <dd>
                  {stop.cost?.total != null
                    ? `${stop.cost.currency} ${stop.cost.total}`
                    : "Total unavailable"}{" "}
                  ·{" "}
                  {stop.cost?.minutes
                    ? `${Math.ceil(Number(stop.cost.minutes))} min`
                    : "Duration unknown"}
                </dd>
              </div>
            </dl>
            <details>
              <summary>Price breakdown, sources and warnings</summary>
              <p>{stop.compatibility.explanation}</p>
              {stop.instructions && <p>{stop.instructions}</p>}
              {stop.cost?.lines.length ? (
                <dl className="jp-facts">
                  {stop.cost.lines.map((line) => (
                    <div key={line.label}>
                      <dt>{line.label}</dt>
                      <dd>
                        {line.amount == null
                          ? "Unknown"
                          : `${stop.cost?.currency} ${line.amount}`}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p>No complete tariff breakdown available.</p>
              )}
              <div className="jp-evidence">
                {source(stop.source_url)}
                <span>Site updated {time(stop.source_updated_at)}</span>
                {source(stop.access_source_url)}
                <span>Access checked {time(stop.access_observed_at)}</span>
                {stop.cost?.tariff && (
                  <>
                    {source(stop.cost.tariff.source_url)}
                    <span>
                      Tariff verified {time(stop.cost.tariff.verified_at)} ·
                      Valid until {time(stop.cost.tariff.valid_until)}
                    </span>
                  </>
                )}
              </div>
              <ul>
                {stop.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </details>
          </article>
        ))}
      </div>
      <div className="jp-overview">
        <section className="jp-panel jp-cost">
          <span className="ws-kicker">TRUECOST / CHARGING EXPENSES</span>
          <h2>
            {s.charging_costs.length
              ? costs(s.charging_costs)
              : s.stops.length ||
                  s.status === "NOT_FEASIBLE" ||
                  !s.charging_cost_complete
                ? "Unknown"
                : "No charging stops in this model"}
          </h2>
          <p>
            {s.charging_cost_complete
              ? "Documented charging subtotal under the stated assumptions."
              : "Incomplete subtotal. Missing fees are not zero."}
          </p>
          <small>
            Full journey cost: unavailable. Currencies are kept separate; no
            exchange rate is invented.
          </small>
          <Link className="ws-subtle-link" to="/app/compare">
            Compare other chargers <ArrowUpRight size={14} />
          </Link>
        </section>
        <section className="jp-panel">
          <span className="ws-kicker">SAFEROUTE / BACKUP OPTIONS</span>
          <h2>A second option, where feasible.</h2>
          {s.backups.length ? (
            <ul className="jp-backups">
              {s.backups.map((b, i) => (
                <li key={`${b.failed_station_id}:${i}`}>
                  <ShieldCheck size={17} />
                  <div>
                    <strong>
                      {b.name ??
                        (b.alternative_station_id
                          ? "Alternative identified"
                          : "No feasible backup found")}
                    </strong>
                    <p>
                      {b.energy_feasible
                        ? "Battery-feasible in the evaluated road graph"
                        : "Battery feasibility unconfirmed"}{" "}
                      · {b.status.replaceAll("_", " ")}
                    </p>
                    <small>
                      Future operation is unconfirmed. Replan to simulate a
                      failure.
                    </small>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p>No backup charging stops are part of this plan.</p>
          )}
        </section>
      </div>
      <section className="jp-panel jp-evidence-panel">
        <div className="jp-panel-title">
          <Clock size={19} />
          <h2>Evidence, assumptions & things to check</h2>
        </div>
        <p>
          {s.route.source.attribution} · {s.route.source.profile} · Roads
          fetched {time(s.route.source.fetched_at)}
        </p>
        <ul>
          {s.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
        <details>
          <summary>Battery and charging assumptions</summary>
          <ul>
            {s.assumptions.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </details>
      </section>
    </>
  );
}
