import type { CSSProperties, RefObject } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  BatteryCharging,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Info,
  MapPin,
  Plus,
  PlugZap,
  RefreshCw,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { VehicleImage } from "../../components/VehicleImage";
import { PageIntro } from "../../components/workspace/PageIntro";
import { operatorEnergyPrice } from "../../../shared/operator-feed";
import { equipmentLabel } from "../../../shared/station-facts";
import type { GarageVehicle } from "../../../shared/ev/contracts";
import type { Station } from "../../../shared/stations";
import type {
  ComparisonInput,
  ComparisonResult,
  ComparedStationInfo,
} from "../../../shared/truecost";
import "./comparisonStudio.css";

export type SavedComparison = {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
};
export type SavedComparisonDetail = SavedComparison & {
  input: ComparisonInput;
  snapshot: ComparisonResult;
};
export type ChargeField =
  "current" | "target" | "efficiency" | "power" | "parking";
export type ComparisonStudioProps = {
  vehicle: GarageVehicle | null;
  vehiclePending: boolean;
  vehicleError?: string;
  charge: Record<ChargeField, number> & {
    onChange(field: ChargeField, value: number): void;
  };
  directory: {
    query: string;
    stations: Station[];
    loading: boolean;
    error?: string;
    offset: number;
    nextOffset: number | null;
    onQuery(value: string): void;
    onSearch(): void;
    onPage(offset: number): void;
    onRetry(): void;
  };
  selection: {
    stations: Station[];
    connectors: Record<string, string>;
    onToggle(station: Station): void;
    onConnector(station: Station, connector: string): void;
  };
  estimate: {
    result: ComparisonResult | null;
    saved: SavedComparisonDetail | null;
    valid: boolean;
    calculating: boolean;
    busy: boolean;
    error?: string;
    onCalculate(): void;
    onRecalculate(): void;
    onReturn(): void;
  };
  saving: { name: string; onName(value: string): void; onSave(): void };
  history: {
    items: SavedComparison[];
    loading: boolean;
    error?: string;
    offset: number;
    nextOffset: number | null;
    deleting: string | null;
    onOpen(id: string): void;
    onDelete(id: string): void;
    onConfirmDelete(id: string): void;
    onCancelDelete(): void;
    onPage(offset: number): void;
    onRetry(): void;
  };
  notice: string;
  resultRef: RefObject<HTMLDivElement | null>;
};

const date = (value: string) => new Date(value).toLocaleString();
const ordinal = (value: number) => String(value).padStart(2, "0");
const notProvided = "Not provided by this source";

function StationInformation({
  info,
  selectedConnectorId,
}: {
  info: ComparedStationInfo;
  selectedConnectorId: string;
}) {
  if (!info) {
    return (
      <details className="tcs-station-information">
        <summary>
          <span>Station and charger information</span>
          <small>
            Refresh this saved comparison to capture current details
          </small>
          <Plus size={14} />
        </summary>
        <div className="tcs-station-information-body">
          <p>Station details were not included in this older saved snapshot.</p>
        </div>
      </details>
    );
  }
  const address = [info.address, info.city, info.region, info.postal_code]
    .filter(Boolean)
    .join(", ");
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const hours = info.opening_schedule?.weekly.length
    ? info.opening_schedule.weekly
        .map((slot) => `${weekday[slot.day]} ${slot.start}–${slot.end}`)
        .join(" · ")
    : info.opening_hours || notProvided;
  const now = Date.now();
  const feed = info.operator_feed;
  const feedFresh =
    !!feed &&
    now >= Date.parse(feed.snapshot_at) &&
    now - Date.parse(feed.snapshot_at) < 120_000;
  const facts: [string, string][] = [
    ["Operator", info.operator_name || notProvided],
    [
      "Access",
      info.access === "unknown"
        ? "Unknown"
        : `${info.access[0].toUpperCase()}${info.access.slice(1)}`,
    ],
    [
      "Open now",
      info.access_open_now === true
        ? "Reported open"
        : info.access_open_now === false
          ? "Reported closed"
          : "Unknown",
    ],
    ["Hours", hours],
    [
      "Listed charge points",
      info.source_number_of_points == null
        ? "Unknown"
        : String(info.source_number_of_points),
    ],
    [
      "Payment",
      info.payment_methods?.length
        ? info.payment_methods.join(", ")
        : notProvided,
    ],
    ["Required app", info.required_app || notProvided],
    [
      "Account needed",
      info.required_account == null
        ? "Unknown"
        : info.required_account
          ? "Yes"
          : "No",
    ],
    [
      "Membership",
      info.source_membership_required == null
        ? "Unknown"
        : info.source_membership_required
          ? "Required"
          : "Not required",
    ],
    ["Location type", info.location_type || notProvided],
    [
      "Facilities",
      info.facilities?.length ? info.facilities.join(", ") : notProvided,
    ],
    ["Contact", info.source_contact_phone || notProvided],
    [
      "Coordinates",
      `${info.latitude.toFixed(5)}, ${info.longitude.toFixed(5)}`,
    ],
  ];

  return (
    <details className="tcs-station-information">
      <summary>
        <span>Station and charger information</span>
        <small>All details supplied for this listing</small>
        <Plus size={14} />
      </summary>
      <div className="tcs-station-information-body">
        <p className="tcs-station-address">
          <MapPin size={14} />{" "}
          {address || "Address not provided by this source"}
          <a
            href={`https://www.google.com/maps/dir/?api=1&destination=${info.latitude},${info.longitude}`}
            target="_blank"
            rel="noreferrer"
          >
            Directions <ArrowUpRight size={12} />
          </a>
        </p>
        <dl className="tcs-station-facts">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>

        <section className="tcs-station-info-section">
          <h4>Equipment listed</h4>
          {info.source_equipment?.length ? (
            <ul>
              {info.source_equipment.map((item) => (
                <li key={item.id}>
                  <strong>{equipmentLabel(item)}</strong>
                  <span>
                    {[
                      item.quantity ? `Quantity ${item.quantity}` : null,
                      item.reported_status,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "No additional equipment detail provided"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p>{notProvided}</p>
          )}
        </section>

        <section className="tcs-station-info-section">
          <h4>Connector records</h4>
          {info.connector_inventory.length ? (
            <ul>
              {info.connector_inventory.map((item) => {
                const observedAt = item.observed_at
                  ? Date.parse(item.observed_at)
                  : NaN;
                const live =
                  item.live_authorized &&
                  Number.isFinite(observedAt) &&
                  now >= observedAt &&
                  now - observedAt <= (item.status_ttl_seconds ?? 0) * 1000;
                const connectorName = item.interface_id
                  ?.replaceAll("_", " ")
                  .toUpperCase();
                return (
                  <li key={item.id}>
                    <strong>
                      {connectorName || "Connector type unknown"}
                      {item.id === selectedConnectorId ? " · selected" : ""}
                    </strong>
                    <span>
                      {[
                        item.mode,
                        item.power_kw != null ? `${item.power_kw} kW` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "Mode and power not provided"}
                      {" · "}
                      {live
                        ? `Live status: ${item.status.toLowerCase()}`
                        : item.status !== "UNKNOWN"
                          ? `Recorded status: ${item.status.toLowerCase()} (not live)`
                          : "Live status unknown"}
                      {item.observed_at
                        ? ` · checked ${date(item.observed_at)}`
                        : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p>{notProvided}</p>
          )}
          {(info.source_equipment?.some((item) => item.power_kw == null) ||
            info.connector_inventory.some((item) => item.power_kw == null)) && (
            <small>
              Some charger power ratings are missing from the source record.
            </small>
          )}
        </section>

        <section className="tcs-station-info-section">
          <h4>Price and payment information</h4>
          {info.source_price_note && <p>{info.source_price_note}</p>}
          {feed ? (
            <>
              <p>
                VDYUT operator feed · checked {date(feed.snapshot_at)} ·{" "}
                {feedFresh
                  ? "current snapshot"
                  : "snapshot expired; confirm with operator"}
              </p>
              {feed.prices.length ? (
                <ul>
                  {feed.prices.map((price, index) => {
                    const amount = operatorEnergyPrice(price, now);
                    return (
                      <li key={price.connector_id}>
                        <strong>
                          Connector {index + 1}
                          {price.connector_id === selectedConnectorId
                            ? " · selected"
                            : ""}
                          :{" "}
                          {amount
                            ? `₹${amount}/kWh including GST`
                            : "Current price unavailable"}
                        </strong>
                        <span>
                          Price is a source quote only; other session, parking
                          or access fees may apply.
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p>
                  No supported current tariff was supplied for these connectors.
                </p>
              )}
              {!!feed.statuses.length && (
                <ul>
                  {feed.statuses.map((status, index) => (
                    <li key={status.connector_id}>
                      <strong>
                        Connector {index + 1}
                        {status.connector_id === selectedConnectorId
                          ? " · selected"
                          : ""}
                        :{" "}
                        {feedFresh
                          ? status.status.toLowerCase()
                          : "status update expired"}
                      </strong>
                      <span>
                        {feedFresh
                          ? `Operator status checked ${date(feed.snapshot_at)}`
                          : "Do not rely on this saved status; confirm in the operator app."}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <p>
              {info.source_price_note ||
                "Current tariff not provided. Contact the operator before charging."}
            </p>
          )}
        </section>

        {(info.source_access_note ||
          info.instructions ||
          info.source_reported_status) && (
          <section className="tcs-station-info-section">
            <h4>Access notes</h4>
            {info.source_access_note && <p>{info.source_access_note}</p>}
            {info.instructions && <p>{info.instructions}</p>}
            {info.source_reported_status && (
              <p>Directory-listed status: {info.source_reported_status}</p>
            )}
          </section>
        )}

        <div className="tcs-station-sources">
          <p>
            Source checked:{" "}
            {info.source_checked_at
              ? date(info.source_checked_at)
              : "Not recorded"}
            {info.source_updated_at
              ? ` · listing updated ${date(info.source_updated_at)}`
              : ""}
            {info.source_refresh_state === "unavailable"
              ? " · latest refresh unavailable; saved record shown"
              : ""}
          </p>
          {info.access_observed_at && (
            <p>Access checked: {date(info.access_observed_at)}</p>
          )}
          <p>{info.attribution}</p>
          {info.source_url?.startsWith("https://") && (
            <a href={info.source_url} target="_blank" rel="noreferrer">
              Open listing source <ArrowUpRight size={13} />
            </a>
          )}
          {info.operator_website?.startsWith("https://") && (
            <a href={info.operator_website} target="_blank" rel="noreferrer">
              Operator website <ArrowUpRight size={13} />
            </a>
          )}
          {!info.operator_website &&
            info.source_related_url?.startsWith("https://") && (
              <a
                href={info.source_related_url}
                target="_blank"
                rel="noreferrer"
              >
                Station website <ArrowUpRight size={13} />
              </a>
            )}
          {info.access_source_url?.startsWith("https://") && (
            <a href={info.access_source_url} target="_blank" rel="noreferrer">
              Access information source <ArrowUpRight size={13} />
            </a>
          )}
          {info.source_contact_phone && (
            <a href={`tel:${info.source_contact_phone}`}>
              Call station <ArrowUpRight size={13} />
            </a>
          )}
        </div>
        <p className="tcs-station-info-caveat">
          AYAN shows information received from the listing and operator feeds. A
          missing value means the source did not supply it; prices, opening,
          access and availability can change. Confirm critical details with the
          operator.
        </p>
      </div>
    </details>
  );
}

function PanelTitle({
  eyebrow,
  title,
  count,
}: {
  eyebrow: string;
  title: string;
  count?: string;
}) {
  return (
    <div className="tcs-panel-heading">
      <div>
        <span className="tcs-eyebrow">{eyebrow}</span>
        <h2>{title}</h2>
      </div>
      {count && <span className="tcs-count">{count}</span>}
    </div>
  );
}

export function ComparisonStudio(props: ComparisonStudioProps) {
  const { vehicle, charge, directory, selection, estimate, saving, history } =
    props;
  const reduced = useReducedMotion();
  const selected = selection.stations;
  const increase = Math.max(0, charge.target - charge.current);
  const vehicleName = vehicle
    ? vehicle.nickname || `${vehicle.manufacturer} ${vehicle.model}`
    : props.vehiclePending
      ? "Loading your EV…"
      : "Choose your EV";

  return (
    <motion.section
      className="workspace-content tc-page tc-studio"
      initial={reduced ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <PageIntro
        eyebrow="PRICE COMPARISON / TRUECOST 360°"
        title="Compare charging costs."
        description="Same EV. Same battery target. A clearer view of what each charging stop could cost."
        icon={<BatteryCharging size={14} />}
        actions={
          <Link className="button button-outline" to="/app/chargers">
            Explore chargers <ArrowUpRight size={16} />
          </Link>
        }
      />
      <div className="tcs-quick-nav">
        <a className="tcs-saved-link" href="#saved-comparisons">
          <Bookmark size={16} /> Saved comparisons <ArrowDown size={14} />
        </a>
      </div>
      {props.vehicleError && (
        <p role="alert" className="tcs-alert tcs-alert--error">
          {props.vehicleError}
        </p>
      )}

      <div className="tcs-workbench">
        <aside
          className="tcs-charge-brief"
          aria-label="Your charging requirements"
        >
          <div className="tcs-brief-top">
            <span className="tcs-eyebrow">THE SAME TARGET. EVERY STOP.</span>
            <BatteryCharging size={22} />
          </div>
          <h2>Your charge brief.</h2>
          <div className="tc-vehicle tcs-vehicle">
            <div>
              <small>{vehicle ? "YOUR ACTIVE EV" : "YOUR VEHICLE"}</small>
              <strong>{vehicleName}</strong>
              <Link to="/app/garage">
                {vehicle ? "Change EV" : "Open your Garage"}{" "}
                <ArrowUpRight size={12} />
              </Link>
            </div>
            <VehicleImage vehicle={vehicle} />
          </div>
          <div className="tcs-charge-window">
            <div>
              <span>Battery to add</span>
              <strong>
                {charge.target > charge.current ? `+${increase}` : "—"}
                <small> percentage points</small>
              </strong>
            </div>
            <span className="tcs-window-target">
              {charge.current}
              <ArrowRight size={13} />
              {charge.target}%
            </span>
            <div className="tcs-battery-track" aria-hidden="true">
              <span style={{ width: charge.current + "%" }} />
              <i
                style={{ left: charge.current + "%", width: increase + "%" }}
              />
            </div>
            <div className="tcs-battery-scale">
              <span>0%</span>
              <span>100%</span>
            </div>
          </div>
          <div className="tcs-charge-controls">
            {(
              [
                {
                  field: "current",
                  label: "Current battery (%)",
                  title: "Starting at",
                  min: 0,
                  max: 99,
                },
                {
                  field: "target",
                  label: "Target battery (%)",
                  title: "Charge to",
                  min: 1,
                  max: 100,
                },
              ] as const
            ).map((item) => (
              <label key={item.field}>
                <span>{item.title}</span>
                <strong>
                  {charge[item.field]}
                  <small>%</small>
                </strong>
                <input
                  type="range"
                  aria-label={item.label}
                  aria-valuetext={`${charge[item.field]} percent`}
                  min={item.min}
                  max={item.max}
                  step={1}
                  value={charge[item.field]}
                  style={
                    {
                      "--tcs-progress": charge[item.field] + "%",
                    } as CSSProperties
                  }
                  onChange={(e) =>
                    charge.onChange(item.field, Number(e.target.value))
                  }
                />
              </label>
            ))}
          </div>
          <div className="tcs-quick-targets">
            <span>Quick target</span>
            {[60, 80, 100].map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={charge.target === value}
                onClick={() => charge.onChange("target", value)}
              >
                {value}%
              </button>
            ))}
          </div>
          {charge.target <= charge.current && (
            <p className="tcs-brief-validation" role="status">
              Choose a target above your starting battery.
            </p>
          )}
          <details className="tcs-tuning">
            <summary>
              <SlidersHorizontal size={15} /> Calculation assumptions{" "}
              <Plus size={14} />
            </summary>
            <div className="tcs-assumption-fields">
              {(
                [
                  {
                    field: "efficiency",
                    label: "Charging efficiency (%)",
                    min: 50,
                    max: 100,
                  },
                  {
                    field: "power",
                    label: "Average power (% of limit)",
                    min: 10,
                    max: 100,
                  },
                  {
                    field: "parking",
                    label: "Extra parking minutes",
                    min: 0,
                    max: 1440,
                  },
                ] as const
              ).map((item) => (
                <label key={item.field}>
                  {item.label}
                  <input
                    type="number"
                    min={item.min}
                    max={item.max}
                    step={1}
                    value={charge[item.field]}
                    onChange={(e) =>
                      charge.onChange(item.field, Number(e.target.value))
                    }
                  />
                </label>
              ))}
            </div>
            <p>
              Editable modelling assumptions, rather than measured vehicle or
              charger performance.
            </p>
          </details>
          <div className="tcs-compare-action">
            <div>
              <span>
                {selected.length} {selected.length === 1 ? "stop" : "stops"} in
                your shortlist
              </span>
              <span>2–5 required</span>
            </div>
            <button
              className="tcs-primary-button"
              disabled={!estimate.valid || !vehicle || estimate.calculating}
              aria-busy={estimate.calculating}
              onClick={estimate.onCalculate}
            >
              {estimate.calculating ? (
                <>
                  <RefreshCw size={16} className="tcs-spin" /> Comparing your
                  stops…
                </>
              ) : (
                <>
                  Compare charging costs <ArrowUpRight size={18} />
                </>
              )}
            </button>
            <p>
              {!vehicle
                ? "Select an EV in your Garage to begin."
                : selected.length < 2
                  ? "Add at least two stops, then choose their equipment."
                  : !estimate.valid
                    ? "Check the equipment, battery target and assumptions."
                    : "Estimates use the same inputs for every selected stop."}
            </p>
          </div>
        </aside>

        <section
          className="tcs-directory"
          aria-label="Find stations to compare"
        >
          <PanelTitle
            eyebrow="01 / EXPLORE YOUR OPTIONS"
            title="Find your stops."
          />
          <p className="tcs-panel-copy">
            Search the directory and add places you’d consider charging.
          </p>
          <form
            className="tcs-search"
            onSubmit={(e) => {
              e.preventDefault();
              directory.onSearch();
            }}
          >
            <Search size={18} aria-hidden="true" />
            <input
              type="search"
              aria-label="Search comparison stations"
              placeholder="City or station name"
              maxLength={80}
              value={directory.query}
              onChange={(e) => directory.onQuery(e.target.value)}
            />
            <button type="submit" aria-label="Search stations">
              <ArrowRight size={18} />
            </button>
          </form>
          <div className="tcs-directory-caption">
            <span>STATION DIRECTORY</span>
            <span>
              {selected.length >= 5 ? "Shortlist full" : "Select to add"}
            </span>
          </div>
          {directory.loading ? (
            <div className="tcs-empty-state" role="status">
              <RefreshCw className="tcs-spin" size={25} />
              <strong>Finding charging locations…</strong>
              <p>Loading sourced station records.</p>
            </div>
          ) : directory.error ? (
            <div className="tcs-empty-state" role="alert">
              <Info size={26} />
              <strong>Stations couldn’t be loaded.</strong>
              <p>{directory.error}</p>
              <button
                className="tcs-outline-button"
                onClick={directory.onRetry}
              >
                Try again
              </button>
            </div>
          ) : !directory.stations.length ? (
            <div className="tcs-empty-state">
              <Search size={28} />
              <strong>No matches this time.</strong>
              <p>
                Try another city or station name, or explore the charging map.
              </p>
              <Link to="/app/chargers">
                Explore chargers <ArrowUpRight size={15} />
              </Link>
            </div>
          ) : (
            <div className="tc-options tcs-directory-list">
              {directory.stations.map((station) => {
                const checked = selected.some((item) => item.id === station.id);
                return (
                  <button
                    className="tcs-station-option"
                    type="button"
                    key={station.id}
                    aria-pressed={checked}
                    disabled={!checked && selected.length >= 5}
                    onClick={() => selection.onToggle(station)}
                  >
                    <span className="tcs-station-icon">
                      <PlugZap size={19} />
                    </span>
                    <span className="tcs-station-copy">
                      <strong>{station.name}</strong>
                      <small>
                        <MapPin size={12} />
                        {station.city ??
                          station.address ??
                          "Location details unknown"}
                      </small>
                      {station.operator_name && (
                        <span className="tcs-network-name">
                          {station.operator_name}
                        </span>
                      )}
                    </span>
                    <span className="tcs-station-check">
                      {checked ? <Check size={15} /> : <Plus size={15} />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          <div className="tcs-directory-footer">
            <button
              className="tcs-page-button"
              aria-label="Previous stations"
              disabled={!directory.offset}
              onClick={() =>
                directory.onPage(Math.max(0, directory.offset - 20))
              }
            >
              <ChevronLeft size={17} />
            </button>
            <span>Page {Math.floor(directory.offset / 20) + 1}</span>
            <button
              className="tcs-page-button"
              aria-label="More stations"
              disabled={directory.nextOffset == null}
              onClick={() => directory.onPage(directory.nextOffset!)}
            >
              <ChevronRight size={17} />
            </button>
          </div>
          <p className="tcs-directory-note">
            <Info size={13} /> Listed locations do not establish live
            availability.
          </p>
        </section>

        <section className="tcs-shortlist" aria-label="Selected charging stops">
          <PanelTitle
            eyebrow="02 / MAKE IT YOURS"
            title="Your shortlist."
            count={`${selected.length} / 5 selected`}
          />
          <p className="tcs-panel-copy">
            Choose the equipment you’d use at each stop.
          </p>
          <div className="tcs-shortlist-progress" aria-hidden="true">
            {Array.from({ length: 5 }, (_, index) => (
              <span key={index} data-filled={index < selected.length} />
            ))}
          </div>
          <div className="tcs-shortlist-scroll">
            {selected.map((station, index) => (
              <article className="tcs-selected-stop" key={station.id}>
                <div className="tcs-selected-heading">
                  <span className="tcs-stop-number">{ordinal(index + 1)}</span>
                  <div>
                    <h3>{station.name}</h3>
                    <p>{station.city ?? "Selected charging location"}</p>
                  </div>
                  <button
                    type="button"
                    className="tcs-remove-stop"
                    aria-label={`Remove ${station.name}`}
                    onClick={() => selection.onToggle(station)}
                  >
                    <X size={16} />
                  </button>
                </div>
                <label>
                  Charging equipment
                  <select
                    aria-label={"Connector for " + station.name}
                    value={
                      selection.connectors[station.id] ??
                      station.connectors.find(
                        (item) => item.mode === "AC" || item.mode === "DC",
                      )?.id ??
                      ""
                    }
                    onChange={(e) =>
                      selection.onConnector(station, e.target.value)
                    }
                  >
                    <option value="">Choose equipment</option>
                    {station.connectors.map((connector) => (
                      <option value={connector.id} key={connector.id}>
                        {connector.interface_id ?? "Unknown connector"} ·{" "}
                        {connector.mode ?? "Unknown mode"} ·{" "}
                        {connector.power_kw ?? "?"} kW
                      </option>
                    ))}
                  </select>
                </label>
              </article>
            ))}
            {Array.from({ length: 5 - selected.length }, (_, index) => (
              <div className="tcs-open-slot" key={index}>
                <span>{ordinal(selected.length + index + 1)}</span>
                <div>
                  <strong>
                    {index === 0 && selected.length < 2
                      ? selected.length
                        ? "One more to compare"
                        : "Your first charging stop"
                      : "Open comparison slot"}
                  </strong>
                  <small>
                    {index === 0
                      ? "Add a location from the directory"
                      : "Room for another option"}
                  </small>
                </div>
                <Plus size={15} aria-hidden="true" />
              </div>
            ))}
          </div>
          <div className="tcs-shortlist-note">
            <span>
              <Check size={14} />
            </span>
            <p>
              Same EV. Same battery target.
              <br />
              <strong>A fairer side-by-side estimate.</strong>
            </p>
          </div>
        </section>
      </div>

      {estimate.error && (
        <p role="alert" className="tcs-alert tcs-alert--error">
          {estimate.error}
        </p>
      )}
      {props.notice && (
        <p role="status" className="tcs-alert">
          <Check size={17} />
          {props.notice}
        </p>
      )}
      {estimate.saved && (
        <div className="tc-snapshot tcs-snapshot">
          <div>
            <span className="tcs-eyebrow">FROM YOUR SAVED COMPARISONS</span>
            <strong>Saved snapshot: {estimate.saved.name}</strong>
            <p>
              Inputs and sources retained from{" "}
              {date(estimate.saved.snapshot.calculated_at)}. Prices may have
              changed.
            </p>
          </div>
          <div>
            <button
              className="tcs-outline-button"
              disabled={estimate.busy}
              onClick={estimate.onRecalculate}
            >
              <RefreshCw size={15} /> Recalculate saved comparison
            </button>
            <button className="tcs-text-button" onClick={estimate.onReturn}>
              Return to current inputs
            </button>
          </div>
        </div>
      )}
      {estimate.result && (
        <div
          ref={props.resultRef}
          className="ws-result-anchor tcs-result-anchor"
        >
          <p className="tcs-result-timestamp">
            <Clock3 size={14} /> Estimate calculated{" "}
            {date(estimate.result.calculated_at)}. Recalculate to check current
            records.
          </p>
          <ComparisonDisplay value={estimate.result} />
          {!estimate.saved && (
            <div className="tcs-save-panel">
              <span className="tcs-save-icon">
                <Bookmark size={22} />
              </span>
              <div>
                <h3>Keep this comparison.</h3>
                <p>Save a snapshot to revisit and recalculate later.</p>
              </div>
              <label>
                Comparison name
                <input
                  value={saving.name}
                  maxLength={100}
                  onChange={(e) => saving.onName(e.target.value)}
                />
              </label>
              <button
                className="tcs-dark-button"
                disabled={!saving.name.trim() || estimate.busy}
                onClick={saving.onSave}
              >
                <Save size={16} /> Save comparison
              </button>
            </div>
          )}
        </div>
      )}

      <section className="tcs-history" id="saved-comparisons">
        <div className="tcs-history-heading">
          <div>
            <span className="tcs-eyebrow">GOOD OPTIONS, KEPT CLOSE</span>
            <h2>Your saved comparisons</h2>
          </div>
          <Bookmark size={23} />
        </div>
        {history.error ? (
          <div className="tcs-alert tcs-alert--error" role="alert">
            {history.error}
            <button className="tcs-text-button" onClick={history.onRetry}>
              Try again
            </button>
          </div>
        ) : history.loading ? (
          <p role="status" className="tcs-history-empty">
            Loading saved comparisons…
          </p>
        ) : !history.items.length ? (
          <div className="tcs-history-empty">
            <Bookmark size={22} />
            <div>
              <strong>No saved comparisons yet.</strong>
              <p>Your saved charging estimates will live here.</p>
            </div>
          </div>
        ) : (
          <div className="tcs-history-grid">
            {history.items.map((item) => (
              <article className="tcs-history-card" key={item.id}>
                <span className="tcs-history-card-icon">
                  <SlidersHorizontal size={18} />
                </span>
                <div>
                  <h3>{item.name}</h3>
                  <small>Updated {date(item.updated_at)}</small>
                </div>
                <div className="tcs-history-actions">
                  <button
                    className="tcs-text-button"
                    disabled={estimate.busy}
                    onClick={() => history.onOpen(item.id)}
                  >
                    View snapshot <ArrowUpRight size={14} />
                  </button>
                  <button
                    className="tcs-remove-stop"
                    aria-label={"Delete " + item.name}
                    onClick={() => history.onDelete(item.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
                {history.deleting === item.id && (
                  <div className="tcs-delete-confirm">
                    <strong>Delete this saved comparison?</strong>
                    <div>
                      <button
                        className="tcs-outline-button"
                        disabled={estimate.busy}
                        onClick={() => history.onConfirmDelete(item.id)}
                      >
                        Confirm delete
                      </button>
                      <button
                        className="tcs-text-button"
                        onClick={history.onCancelDelete}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
        {(history.offset > 0 || history.nextOffset != null) && (
          <div className="tcs-history-pagination">
            <button
              className="tcs-outline-button"
              disabled={!history.offset}
              onClick={() => history.onPage(Math.max(0, history.offset - 20))}
            >
              Previous saved
            </button>
            <button
              className="tcs-outline-button"
              disabled={history.nextOffset == null}
              onClick={() => history.onPage(history.nextOffset!)}
            >
              More saved
            </button>
          </div>
        )}
      </section>
    </motion.section>
  );
}

export function ComparisonDisplay({ value }: { value: ComparisonResult }) {
  const priced = value.rows.filter((row) => row.total !== null).length;
  const currencies = [
    ...new Set(
      value.rows.flatMap((row) => (row.currency ? [row.currency] : [])),
    ),
  ];
  return (
    <div className="tc-results tcs-results" aria-live="polite">
      <div className="tcs-results-heading">
        <div>
          <span className="tcs-eyebrow">03 / THE CLEARER PICTURE</span>
          <h2>
            Your options, <span>side by side.</span>
          </h2>
          <p>
            {value.vehicle.name} · {value.input.current_pct}% →{" "}
            {value.input.target_pct}% · {value.vehicle.usable_kwh ?? "Unknown"}{" "}
            kWh usable capacity
          </p>
        </div>
        <div className="tcs-result-summary">
          <strong>
            {priced}
            <span> / {value.rows.length}</span>
          </strong>
          <span>estimates available</span>
        </div>
      </div>
      <p
        className={`tcs-recommendation${value.cheapest_station_ids.length ? " has-best" : ""}`}
      >
        <Info size={18} />
        {value.recommendation}
      </p>
      <div className="tc-cards tcs-result-cards">
        {value.rows.map((row, index) => {
          const best = value.cheapest_station_ids.includes(row.station_id);
          return (
            <article
              className={`tc-card tcs-result-card${best ? " tcs-result-card--best" : ""}`}
              key={row.station_id}
            >
              <div className="tcs-result-card-heading">
                <span className="tcs-stop-number">{ordinal(index + 1)}</span>
                <span
                  className="tcs-compatibility"
                  data-compatibility={row.compatibility.status}
                >
                  {row.compatibility.status.replaceAll("_", " ")}
                </span>
                {best && (
                  <span className="tcs-best-badge">
                    <Check size={13} />
                    Lowest estimate
                    {value.cheapest_station_ids.length > 1 ? " · tied" : ""}
                  </span>
                )}
              </div>
              <h3>{row.name}</h3>
              <div
                className={`tc-price tcs-price${row.total === null ? " tcs-price--unknown" : ""}`}
              >
                {row.total !== null ? (
                  <>
                    <small>{row.currency}</small>
                    <strong>{row.total}</strong>
                  </>
                ) : (
                  <strong>Total unavailable</strong>
                )}
              </div>
              <p className="tcs-price-caption">
                {row.total !== null
                  ? "Estimated total for this charge"
                  : "Missing information is not a zero price."}
              </p>
              <div className="tcs-result-metrics">
                <div>
                  <BatteryCharging size={16} />
                  <span>
                    Energy from charger
                    <strong>
                      {row.billed_kwh !== null
                        ? `${Number(row.billed_kwh).toFixed(3)} kWh`
                        : "Unknown"}
                    </strong>
                  </span>
                </div>
                <div>
                  <Clock3 size={16} />
                  <span>
                    Estimated duration
                    <strong>
                      {row.minutes !== null
                        ? `${Math.ceil(Number(row.minutes))} min`
                        : "Unknown"}
                    </strong>
                  </span>
                </div>
              </div>
              <dl className="tc-breakdown tcs-breakdown">
                {row.lines.map((line) => (
                  <div key={line.label}>
                    <dt>{line.label}</dt>
                    <dd>
                      {line.amount === null
                        ? "Unknown"
                        : `${row.currency} ${line.amount}`}
                    </dd>
                  </div>
                ))}
              </dl>
              {row.effective_kw && (
                <p className="tcs-fineprint">
                  Vehicle/charger limit: {Number(row.effective_kw).toFixed(2)}{" "}
                  kW before average-power adjustment.
                </p>
              )}
              {row.warnings.length > 0 && (
                <ul className="tcs-warnings">
                  {row.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              )}
              <StationInformation
                info={row.station_info}
                selectedConnectorId={row.connector_id}
              />
              {row.tariff && (
                <details className="tcs-source">
                  <summary>
                    Tariff source & validity <Plus size={13} />
                  </summary>
                  <a
                    href={
                      row.tariff.source_url.startsWith("https://")
                        ? row.tariff.source_url
                        : undefined
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    {row.tariff.publisher}
                    <ArrowUpRight size={13} />
                  </a>
                  <small>
                    Verified {date(row.tariff.verified_at)}
                    <br />
                    Valid {date(row.tariff.valid_from)} –{" "}
                    {date(row.tariff.valid_until)}
                    <br />
                    Billing step: {row.tariff.billing_step_minutes} min · Tax{" "}
                    {row.tariff.tax_mode}
                    {row.tariff.tax_percent !== null
                      ? ` (${row.tariff.tax_percent}%)`
                      : ""}
                  </small>
                </details>
              )}
              <Link
                className="tcs-evidence-link"
                to={"/app/chargers?station=" + row.station_id}
              >
                View ChargeReady evidence <ArrowUpRight size={15} />
              </Link>
            </article>
          );
        })}
      </div>
      <div className="tcs-charts">
        {currencies.map((currency) => {
          const rows = value.rows.filter(
            (row) => row.currency === currency && row.total !== null,
          );
          if (!rows.length) return null;
          const max = Math.max(...rows.map((row) => Number(row.total)), 1);
          return (
            <figure
              className="tc-chart tcs-chart"
              key={currency}
              aria-label={`Estimated charging cost chart in ${currency}`}
            >
              <figcaption>
                <span className="tcs-eyebrow">THE COST AT A GLANCE</span>
                <strong>
                  Estimated totals <span> / {currency}</span>
                </strong>
              </figcaption>
              {rows.map((row) => (
                <div className="tc-bar-row tcs-bar-row" key={row.station_id}>
                  <span>{row.name}</span>
                  <strong>
                    {currency} {row.total}
                  </strong>
                  <div className="tc-bar-track tcs-bar-track">
                    <div
                      data-best={value.cheapest_station_ids.includes(
                        row.station_id,
                      )}
                      style={{
                        width:
                          Math.max(1, (Number(row.total) / max) * 100) + "%",
                      }}
                    />
                  </div>
                </div>
              ))}
              <small>
                Each currency has its own scale. Unknown totals are excluded.
              </small>
            </figure>
          );
        })}
      </div>
      <details className="tcs-method">
        <summary>
          <span>
            <Info size={16} /> How this estimate works
          </span>
          <Plus size={16} />
        </summary>
        <p className="tcs-fineprint">
          {value.vehicle.capacity_source} · Engine {value.engine_version}
        </p>
        <ul>
          {value.assumptions.map((assumption) => (
            <li key={assumption}>{assumption}</li>
          ))}
        </ul>
        <p>
          Duration is approximate. Charging curves, temperature and battery
          condition can change time and time-based fees. Compatibility does not
          establish availability or access.
        </p>
      </details>
    </div>
  );
}
