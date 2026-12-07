import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, MapPin, PlugZap, Search } from "lucide-react";
import { normalizePlaceText } from "../../../shared/places";
import {
  equipmentFor,
  equipmentLabel,
  liveStationStatus,
} from "../../../shared/station-facts";
import type { RoutePlan } from "../../../shared/saferoute";
import type { useRouteChargers } from "./useRouteChargers";
import { api } from "../../lib/api";
import StationDetails from "../stations/StationDetails";
import "../stations/stations.css";

export function RouteChargingLocations({
  data,
  plan,
  onSelect,
  selectedId,
  compact = false,
}: {
  data: ReturnType<typeof useRouteChargers>;
  plan: RoutePlan;
  onSelect(id: string): void;
  selectedId?: string | null;
  compact?: boolean;
}) {
  const [limit, setLimit] = useState(20);
  const [query, setQuery] = useState("");
  useEffect(() => {
    setLimit(20);
    setQuery("");
  }, [plan]);
  const locations = data.locations.filter((site) =>
    normalizePlaceText(site.name).includes(normalizePlaceText(query)),
  );
  const stops = new Set(plan.stops.map((s) => s.station_id));
  const backups = new Set(
    plan.backups
      .filter((b) => b.energy_feasible)
      .map((b) => b.alternative_station_id),
  );
  return (
    <section
      id="route-charging-locations"
      className={`sr-panel tp-corridor ${compact ? "jr-charger-browser" : ""}`}
      aria-label="Charging locations along the selected route"
    >
      <header>
        <span className="tp-corridor-icon">
          <PlugZap size={21} />
        </span>
        <div>
          <h2>Chargers along this route</h2>
          <p>
            {data.locations.length} sourced locations
            {data.loading ? " · updating" : ""}
          </p>
        </div>
      </header>
      {compact && (
        <label className="jr-charger-search">
          <Search size={16} aria-hidden="true" />
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setLimit(20);
            }}
            placeholder="Search these chargers"
            aria-label="Search chargers on this route"
            type="search"
          />
        </label>
      )}
      <p className="tp-corridor-explanation">
        {compact
          ? "Directory locations near your route. Live availability needs an operator feed."
          : "Nearby locations are within 20 km of the road line. Check your EV match, access and live status before choosing a stop."}
      </p>
      {data.checkingSource && (
        <p role="status" className="tp-corridor-progress">
          Checking source coverage: {data.progress} / {data.totalAreas} areas.
        </p>
      )}
      {data.error && (
        <p role="alert">
          Charging locations could not finish loading.{" "}
          <button type="button" onClick={data.retry}>
            Try again
          </button>
        </p>
      )}
      {!data.locations.length && (
        <p className="tp-corridor-empty">
          {data.loading
            ? "Loading real charging locations along your road route..."
            : "No source locations were found in this corridor. This does not mean the road has no chargers."}
        </p>
      )}
      <div
        className="tp-corridor-list"
        tabIndex={compact ? 0 : undefined}
        aria-label={compact ? "Route charger list" : undefined}
        role={compact ? "region" : undefined}
      >
        {!!data.locations.length && !locations.length && (
          <p className="tp-corridor-empty">
            No chargers match this name.{" "}
            <button type="button" onClick={() => setQuery("")}>
              Clear search
            </button>
          </p>
        )}
        {locations.slice(0, limit).map((site) => {
          const detail = data.details?.get(site.id);
          const equipment = detail ? equipmentFor(detail) : [];
          const hardware = [...new Set(equipment.map(equipmentLabel))]
            .slice(0, 2)
            .join(" / ");
          const live = detail ? liveStationStatus(detail) : null;
          return (
            <button
              key={site.id}
              type="button"
              className="tp-corridor-site"
              data-kind={
                stops.has(site.id)
                  ? "planned"
                  : backups.has(site.id)
                    ? "backup"
                    : "nearby"
              }
              aria-pressed={selectedId === site.id}
              onClick={() => onSelect(site.id)}
            >
              <MapPin size={16} />
              <span>
                <strong>{site.name}</strong>
                {detail?.operator_name && (
                  <span className="jr-site-operator">
                    {detail.operator_name}
                  </span>
                )}
                {hardware && (
                  <span className="jr-site-equipment">{hardware}</span>
                )}
                <small>
                  {stops.has(site.id)
                    ? "Planned charging stop"
                    : backups.has(site.id)
                      ? "Conditional backup"
                      : detail?.address ||
                        detail?.city ||
                        "View station details"}
                  {live?.live && (
                    <span className="jr-site-live"> · {live.label}</span>
                  )}
                </small>
              </span>
              <ArrowUpRight size={14} />
            </button>
          );
        })}
      </div>
      {locations.length > limit && (
        <button
          className="button button-outline"
          type="button"
          onClick={() => setLimit((n) => n + 20)}
        >
          Show more locations ({locations.length - limit} remaining)
        </button>
      )}
      {data.limited && (
        <p className="tp-corridor-footnote">
          Source coverage is partial or an update could not complete. More
          chargers may exist.{" "}
          <button type="button" disabled={data.loading} onClick={data.retry}>
            Refresh locations
          </button>
        </p>
      )}
      <details>
        <summary>What these pins mean</summary>
        <p>
          Locations near the selected route are shown even when plug
          compatibility or battery information is missing. Only positively
          compatible equipment can enter the calculated charging plan.
          Geographic closeness does not confirm a drivable detour, site access
          or reachability at your battery level.
        </p>
      </details>
    </section>
  );
}

export function RouteChargerDetails({
  id,
  vehicleId,
  userId,
  departure,
  onClose,
}: {
  id: string;
  vehicleId?: string;
  userId?: string;
  departure: string;
  onClose(): void;
}) {
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: ({
      stationId,
      remove,
    }: {
      stationId: string;
      remove: boolean;
    }) =>
      api("/favorites/stations" + (remove ? "/" + stationId : ""), {
        method: remove ? "DELETE" : "POST",
        ...(!remove ? { body: JSON.stringify({ station_id: stationId }) } : {}),
      }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ["station-detail"] }),
        client.invalidateQueries({ queryKey: ["stations"] }),
        client.invalidateQueries({ queryKey: ["station-pins"] }),
        client.invalidateQueries({ queryKey: ["station-favorites"] }),
      ]),
  });
  return (
    <StationDetails
      id={id}
      vehicleId={vehicleId}
      authenticated={!!userId}
      userId={userId}
      assessmentAt={departure}
      onClose={onClose}
      onSave={(stationId, remove) => save.mutate({ stationId, remove })}
      saving={save.isPending}
      saveError={save.error ?? undefined}
    />
  );
}
