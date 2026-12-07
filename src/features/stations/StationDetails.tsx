import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  Heart,
  X,
  RefreshCw,
  MapPin,
  PlugZap,
  Phone,
  ShieldCheck,
  ExternalLink,
  Clock,
} from "lucide-react";
import type { Station, readiness } from "../../../shared/stations";
import {
  equipmentFor,
  equipmentLabel,
  liveStationStatus,
  phoneLink,
  mergeSourceDetails,
} from "../../../shared/station-facts";
import { readStations, words, sourceDate } from "./data";
import "./stationDetails.css";
import { operatorEnergyPrice } from "../../../shared/operator-feed";

export function DiscoveryError({
  error,
  retry,
}: {
  error: Error;
  retry?(): void;
}) {
  return (
    <div className="cr-notice cr-error" role="alert">
      <strong>{error.message}</strong>
      {retry && (
        <button className="uf-secondary" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}
export default function StationDetails({
  id,
  vehicleId,
  assessmentAt,
  authenticated,
  userId,
  onClose,
  onSave,
  saving,
  saveError,
}: {
  id: string;
  vehicleId?: string;
  assessmentAt: string;
  authenticated: boolean;
  userId?: string;
  onClose(): void;
  onSave(id: string, remove: boolean): void;
  saving: boolean;
  saveError?: Error;
}) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const dialog = useRef<HTMLDialogElement>(null),
    close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    dialog.current?.showModal();
    close.current?.focus();
    return () => {
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  const station = useQuery({
    queryKey: ["station-detail", id, userId],
    queryFn: ({ signal }) =>
      readStations<Station>("/stations/" + id, authenticated, { signal }),
    refetchInterval: 60000,
    refetchIntervalInBackground: false,
  });
  const source = useQuery({
    queryKey: ["station-source", id, userId],
    queryFn: ({ signal }) =>
      readStations<Station>(`/stations/${id}/source`, authenticated, {
        signal,
      }),
    enabled: !!station.data,
    staleTime: 30000,
    refetchInterval: 60000,
    refetchIntervalInBackground: false,
    retry: false,
  });
  const dateAt =
    assessmentAt && Number.isFinite(new Date(assessmentAt).getTime())
      ? new Date(assessmentAt).toISOString()
      : null;
  const assessment = useQuery({
    queryKey: ["station-readiness", id, vehicleId, dateAt, userId],
    queryFn: ({ signal }) =>
      readStations<ReturnType<typeof readiness>>(
        `/stations/${id}/readiness?vehicle_id=${vehicleId}${dateAt ? "&at=" + encodeURIComponent(dateAt) : ""}`,
        authenticated,
        { signal },
      ),
    enabled: !!vehicleId && authenticated,
    refetchInterval: 60000,
    refetchIntervalInBackground: false,
  });
  const s = station.data
    ? mergeSourceDetails(station.data, source.data)
    : undefined;
  const equipment = s ? equipmentFor(s) : [];
  const status = s ? liveStationStatus(s, now) : null;
  const operatorFeed = s?.operator_feed;
  const liveFresh =
    operatorFeed &&
    now >= Date.parse(operatorFeed.snapshot_at) &&
    now - Date.parse(operatorFeed.snapshot_at) < 120000;
  const call = phoneLink(s?.source_contact_phone);
  const website = s?.operator_website || s?.source_related_url;
  const match = assessment.data;
  const incompatible =
    match?.technical_status === "INCOMPATIBLE" ||
    match?.category === "NOT_SUITABLE";
  const compatible = match?.technical_status === "COMPATIBLE";
  return (
    <dialog
      ref={dialog}
      className="cr-detail-sheet cr-station-details-v2"
      aria-labelledby="cr-station-title"
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <header className="cs-toolbar">
        <span>
          <PlugZap size={17} />
          CHARGING LOCATION
        </span>
        <div>
          <button
            type="button"
            aria-label="Refresh station information"
            title="Refresh station information"
            disabled={source.isFetching || station.isFetching}
            onClick={() => {
              void station.refetch();
              void source.refetch();
              if (vehicleId && authenticated) void assessment.refetch();
            }}
          >
            <RefreshCw
              size={17}
              className={source.isFetching ? "cs-refreshing" : ""}
            />
          </button>
          <button
            ref={close}
            type="button"
            onClick={onClose}
            aria-label="Close station details"
          >
            <X size={20} />
          </button>
        </div>
      </header>
      <div className="cs-body">
        {saveError && (
          <p className="form-error" role="alert">
            {saveError.message}
          </p>
        )}
        {station.isPending ? (
          <h2 id="cr-station-title" role="status">
            Loading station details…
          </h2>
        ) : station.error ? (
          <>
            <h2 id="cr-station-title">Station unavailable</h2>
            <DiscoveryError
              error={station.error}
              retry={() => void station.refetch()}
            />
          </>
        ) : (
          s && (
            <>
              <span className="cs-operator">
                {s.operator_name || "Charging location"}
              </span>
              <h2 id="cr-station-title">{s.name}</h2>
              <p className="cs-address">
                <MapPin size={15} />
                <span>
                  {[s.address, s.city, s.region, s.postal_code]
                    .filter(Boolean)
                    .join(", ") || "Use directions to locate this station."}
                </span>
              </p>
              <div className="cs-availability">
                <span className="cs-status-dot" data-live={status?.live} />
                <div>
                  <strong>{status?.label}</strong>
                  {s.source_reported_status && (
                    <small>
                      Directory lists this site as{" "}
                      {s.source_reported_status.toLowerCase()}. This is separate
                      from whether a connector is free.
                    </small>
                  )}
                </div>
              </div>
              <div className="cs-actions">
                <a
                  className="cs-primary"
                  target="_blank"
                  rel="noopener noreferrer"
                  href={`https://www.google.com/maps/dir/?api=1&destination=${s.latitude},${s.longitude}`}
                >
                  Directions
                  <ArrowUpRight size={15} />
                </a>
                {call && (
                  <a href={call}>
                    <Phone size={15} />
                    Call station
                  </a>
                )}
                {website && (
                  <a href={website} target="_blank" rel="noopener noreferrer">
                    {s.operator_website
                      ? "Operator website"
                      : "Station website"}
                    <ExternalLink size={14} />
                  </a>
                )}
                {authenticated ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => onSave(s.id, !!s.is_favorite)}
                  >
                    <Heart
                      size={15}
                      fill={s.is_favorite ? "currentColor" : "none"}
                    />
                    {s.is_favorite ? "Remove favorite" : "Save favorite"}
                  </button>
                ) : (
                  <Link to="/auth/sign-in">Sign in to save</Link>
                )}
              </div>
              {operatorFeed && (
                <section className="cs-equipment">
                  <h3>VDYUT operator feed</h3>
                  <p>
                    Snapshot checked {sourceDate(operatorFeed.snapshot_at)}.
                    Availability expires after two minutes without a fresh
                    snapshot.
                  </p>
                  {operatorFeed.statuses.map((item, index) => (
                    <p key={item.connector_id}>
                      Connector {index + 1}:{" "}
                      {liveFresh
                        ? words(item.status)
                        : "update expired — confirm with operator"}
                    </p>
                  ))}
                  {operatorFeed.prices.map((price, index) => {
                    const amount = operatorEnergyPrice(price, now);
                    return (
                      <p key={price.connector_id}>
                        Connector {index + 1}:{" "}
                        {amount
                          ? `₹${amount}/kWh including GST`
                          : "price update expired"}
                      </p>
                    );
                  })}
                  {!operatorFeed.prices.length && (
                    <p>
                      A supported current tariff is not available for these
                      connectors.
                    </p>
                  )}
                  <small>
                    Operator-reported energy prices. Actual charging speed,
                    access and availability on arrival require confirmation.
                    Shared charger power is not guaranteed per connector.
                  </small>
                </section>
              )}
              <p className="cs-freshness" role="status" hidden={!!operatorFeed}>
                <Clock size={12} />
                {source.isFetching
                  ? "Checking directory for updates…"
                  : source.isError || s.source_refresh_state === "unavailable"
                    ? "Source refresh unavailable. Showing saved information."
                    : s.source_checked_at
                      ? `Directory checked ${sourceDate(s.source_checked_at)}`
                      : "Saved directory information"}
              </p>
              <section className="cs-equipment">
                <div className="cs-section-title">
                  <h3>Charging equipment</h3>
                  {s.source_number_of_points != null && (
                    <span>
                      {s.source_number_of_points} listed charge points
                    </span>
                  )}
                </div>
                {equipment.length ? (
                  equipment.map((item) => (
                    <article key={item.id}>
                      <span className="cs-plug-icon">
                        <PlugZap size={20} />
                      </span>
                      <div>
                        <strong>{equipmentLabel(item)}</strong>
                        <small>
                          {[
                            item.mode,
                            item.quantity
                              ? `Listed quantity: ${item.quantity}`
                              : null,
                            item.reported_status
                              ? `Directory: ${item.reported_status}`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" · ") ||
                            "Specifications need confirmation with the operator."}
                        </small>
                      </div>
                    </article>
                  ))
                ) : (
                  <p>
                    Connector specifications have not been supplied. Confirm
                    your plug type with the operator before travelling.
                  </p>
                )}
              </section>
              <div className="cs-fact-grid">
                {(s.source_access_note ||
                  s.access !== "unknown" ||
                  s.instructions ||
                  s.opening_hours) && (
                  <section>
                    <h3>Access & hours</h3>
                    {s.source_access_note && (
                      <strong>{s.source_access_note}</strong>
                    )}
                    {s.opening_hours && <p>{s.opening_hours}</p>}
                    {s.instructions && <p>{s.instructions}</p>}
                    {!s.source_access_note && s.access !== "unknown" && (
                      <p>{words(s.access)} access</p>
                    )}
                    {s.source_membership_required === true && (
                      <small>
                        Membership required by the directory listing.
                      </small>
                    )}
                  </section>
                )}
                {(s.source_price_note ||
                  s.payment_methods?.length ||
                  s.required_app) && (
                  <section>
                    <h3>Pricing & payment</h3>
                    {s.source_price_note && <p>{s.source_price_note}</p>}
                    {s.payment_methods?.length ? (
                      <p>Payment: {s.payment_methods.join(", ")}</p>
                    ) : null}
                    {s.required_app && <p>App: {s.required_app}</p>}
                    <small>
                      Confirm the current tariff with the operator. Directory
                      notes are not a calculated charging quote.
                    </small>
                  </section>
                )}
              </div>
              <section
                className={`cs-match ${incompatible ? "cs-match-blocked" : ""}`}
              >
                <div>
                  <ShieldCheck size={21} />
                  <h3>
                    {incompatible
                      ? "This stop needs another option"
                      : compatible
                        ? "Your EV connector matches"
                        : "Check your EV match"}
                  </h3>
                </div>
                {!vehicleId ? (
                  <p>
                    Select your EV in <Link to="/app/garage">My Garage</Link> to
                    check compatibility.
                  </p>
                ) : assessment.isPending ? (
                  <p role="status">Checking your selected EV…</p>
                ) : assessment.error ? (
                  <DiscoveryError
                    error={assessment.error}
                    retry={() => void assessment.refetch()}
                  />
                ) : (
                  <p>
                    {incompatible
                      ? match?.next_action
                      : compatible
                        ? "Technical compatibility is documented. Confirm live availability and access before travelling."
                        : "The available specifications do not establish compatibility yet. Confirm your vehicle variant and the station connector."}
                  </p>
                )}
                {vehicleId && !compatible && (
                  <Link
                    to={vehicleId ? `/app/garage/${vehicleId}` : "/app/garage"}
                  >
                    Review vehicle details
                    <ArrowUpRight size={13} />
                  </Link>
                )}
                {match && (
                  <details>
                    <summary>Compatibility details & evidence</summary>
                    <p>{match.next_action}</p>
                    {match.missing_requirements.length > 0 && (
                      <ul>
                        {match.missing_requirements.map((text) => (
                          <li key={text}>{text}</li>
                        ))}
                      </ul>
                    )}
                    {match.technical.map((item) => (
                      <div key={item.connector_id}>
                        <strong>{words(item.technical.status)}</strong>
                        <p>{item.technical.explanation}</p>
                      </div>
                    ))}
                  </details>
                )}
              </section>
              <p className="cs-before-travel">
                Before you go: confirm opening hours, payment and connector
                availability in the operator’s service. Directions open an
                external map.
              </p>
              <details className="cs-sources">
                <summary>Data source & update history</summary>
                <p>{s.attribution}</p>
                {s.source_updated_at && (
                  <p>
                    {operatorFeed
                      ? "Operator record updated"
                      : "Directory record updated"}
                    : {sourceDate(s.source_updated_at)}
                  </p>
                )}
                {s.imported_at && (
                  <p>Saved in AYAN: {sourceDate(s.imported_at)}</p>
                )}
                {s.source_checked_at && (
                  <p>Source checked: {sourceDate(s.source_checked_at)}</p>
                )}
                {s.possible_duplicate && (
                  <p>
                    Possible nearby duplicate. Check the source before travel.
                  </p>
                )}
                {s.source_conflicts?.map((text) => (
                  <p key={text}>{text}</p>
                ))}
                {s.source_url && (
                  <a
                    href={s.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {operatorFeed
                      ? "View operator feed documentation"
                      : "View original directory record"}
                    <ArrowUpRight size={13} />
                  </a>
                )}
              </details>
            </>
          )
        )}
      </div>
    </dialog>
  );
}
