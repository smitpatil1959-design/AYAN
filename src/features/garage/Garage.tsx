import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  CarFront,
  Check,
  ChevronDown,
  Plus,
  X,
  Compass,
  Route,
} from "lucide-react";
import { useGarage, useGarageAction, useActiveVehicle } from "./data";
import { VehicleImage } from "../../components/VehicleImage";
import type { GarageVehicle } from "../../../shared/ev/contracts";
import "./garage.css";

import {
  effectiveVehicleSpecs,
  matchingManufacturerSpecification,
} from "../../../shared/ev/manufacturerSpecifications";
import { PageIntro } from "../../components/workspace/PageIntro";

function ErrorState({ message, retry }: { message: string; retry?(): void }) {
  return (
    <div className="uf-notice uf-error" role="alert">
      <strong>We couldn’t complete that step.</strong>
      <p>{message}</p>
      {retry && (
        <button className="uf-secondary" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}
function Badge({ children }: { children: React.ReactNode }) {
  return <span className="uf-badge">{children}</span>;
}
const title = (v: GarageVehicle) =>
  v.nickname || `${v.manufacturer} ${v.model}`;
function FieldValue({
  value,
  unit = "",
  label,
  origin,
}: {
  value: number | null | undefined;
  unit?: string;
  label: string;
  origin?: string;
}) {
  return (
    <div>
      <span>{label}</span>
      <strong>{value == null ? "Add details" : `${value} ${unit}`}</strong>
      {origin && value != null && (
        <small className="uf-field-origin">{origin}</small>
      )}
    </div>
  );
}
export function ActiveVehicleSelector() {
  const garage = useGarage();
  const active = useActiveVehicle();
  const action = useGarageAction();
  if (!garage.data?.vehicles.length) return null;
  return (
    <div className="uf-active-selector" aria-busy={action.isPending}>
      <span className="uf-active-selector__visual" aria-hidden="true">
        {active.vehicle ? (
          <VehicleImage vehicle={active.vehicle} size="small" decorative />
        ) : (
          <CarFront size={24} strokeWidth={1.7} />
        )}
      </span>
      <label className="uf-active-selector__label">
        <span className="uf-active-selector__eyebrow">
          <span className="uf-active-selector__status" />
          YOUR ACTIVE EV
        </span>
        <span className="uf-active-selector__field">
          <select
            aria-label="Active EV"
            value={garage.data.active_vehicle_id ?? ""}
            disabled={action.isPending}
            onChange={(e) =>
              action.mutate({ id: e.target.value, action: "active" })
            }
          >
            <option value="" disabled>
              Select your EV
            </option>
            {active.vehicle &&
              !garage.data.vehicles.some((v) => v.id === active.vehicle!.id) && (
                <option value={active.vehicle.id}>{title(active.vehicle)}</option>
              )}
            {garage.data.vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {title(v)}
              </option>
            ))}
          </select>
          <ChevronDown size={16} aria-hidden="true" />
        </span>
      </label>
      {action.error && (
        <span className="uf-active-selector__error" role="alert">
          {action.error.message}
        </span>
      )}
    </div>
  );
}
export function GaragePage() {
  const garage = useGarage();
  const active = useActiveVehicle();
  const action = useGarageAction();
  const [deleting, setDeleting] = useState<GarageVehicle | null>(null);
  return (
    <section className="uf-page">
      <PageIntro
        eyebrow="YOUR VEHICLES / UNIVERSALFIT"
        title="My EV Garage."
        description="Your vehicles and charging details. Choose an EV to use throughout AYAN."
        icon={<CarFront size={14} />}
        actions={
          <>
            <Link to="/app/garage/new" className="uf-primary">
              <Plus size={17} />
              Add a vehicle
            </Link>
          </>
        }
      />
      {garage.isPending ? (
        <div className="uf-loading" role="status">
          Opening your garage…
        </div>
      ) : garage.isError ? (
        <ErrorState
          message={garage.error.message}
          retry={() => garage.refetch()}
        />
      ) : garage.data.vehicles.length === 0 ? (
        <div className="uf-empty">
          <div className="uf-empty-icon">
            <CarFront size={55} strokeWidth={1} />
          </div>
          <span className="eyebrow">THE FIRST OF MANY JOURNEYS</span>
          <h2>
            A space for your
            <br />
            kind of electric.
          </h2>
          <p>
            Choose your EV and its battery version to keep documented range and
            charging details together.
          </p>
          <Link className="uf-primary" to="/app/garage/new">
            Add your first EV
            <ArrowUpRight size={18} />
          </Link>
        </div>
      ) : (
        <>
          <div className="uf-garage-summary">
            <span>
              {garage.data.vehicles.length}{" "}
              {garage.hasNextPage ? "loaded" : "saved"}{" "}
              {garage.data.vehicles.length === 1 ? "vehicle" : "vehicles"}
            </span>
            <span>
              {active.vehicle
                ? `Active: ${title(active.vehicle)}`
                : "Choose an active EV to use in future AYAN tools."}
            </span>
          </div>
          <div className="uf-vehicle-grid">
            {garage.data.vehicles.map((v) => {
              const reference = matchingManufacturerSpecification(v);
              const displaySpecs = effectiveVehicleSpecs(v);
              const hasPublishedSpecs =
                displaySpecs.battery_nominal_kwh != null &&
                displaySpecs.range_km != null;
              return (
                <article
                  key={v.id}
                  className={`uf-vehicle-card ${v.is_active ? "uf-is-active" : ""}`}
                  aria-labelledby={`garage-vehicle-${v.id}`}
                  aria-describedby={v.is_active ? `garage-active-${v.id}` : undefined}
                >
                  <div className="uf-card-top">
                    <span>{v.category_id.replaceAll("_", " ")}</span>
                    <div>
                      {v.is_default && <Badge>Default</Badge>}
                      {v.is_active && (
                        <span className="uf-active-badge">
                          <span className="uf-active-badge-icon" aria-hidden="true">
                            <Check size={13} strokeWidth={3} />
                          </span>
                          Active EV
                        </span>
                      )}
                    </div>
                  </div>
                  <VehicleImage vehicle={v} size="card" />
                  <h2 id={`garage-vehicle-${v.id}`}>
                    <Link to={`/app/garage/${v.id}`}>{title(v)}</Link>
                  </h2>
                  <p>
                    {reference
                      ? `${reference.manufacturer} · ${reference.version}`
                      : `${v.manufacturer} · ${v.model} ${v.variant}`}
                  </p>
                  {v.is_active && (
                    <p className="uf-active-context" id={`garage-active-${v.id}`}>
                      Your selected EV for charger matching and trip planning.
                    </p>
                  )}
                  <div className="uf-card-specs">
                    <FieldValue
                      value={displaySpecs.battery_nominal_kwh}
                      unit="kWh"
                      label="Published / supplied battery"
                      origin={
                        reference
                          ? "Matches manufacturer reference"
                          : v.specs.battery_nominal_kwh != null
                            ? "Personal specification"
                            : "Reviewed catalog"
                      }
                    />
                    <FieldValue
                      value={displaySpecs.range_km}
                      unit="km"
                      label={
                        displaySpecs.range_cycle
                          ? `Range · ${displaySpecs.range_cycle}`
                          : "Published / supplied range"
                      }
                      origin={
                        reference
                          ? "Published range; actual range varies"
                          : v.specs.range_km != null
                            ? "Personal specification"
                            : "Published catalog range"
                      }
                    />
                  </div>
                  {reference && (
                    <a
                      className="uf-card-source"
                      href={reference.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {reference.publisher} specification{" "}
                      <ArrowUpRight size={13} />
                    </a>
                  )}
                  {!hasPublishedSpecs && (
                    <Link
                      className="uf-card-complete"
                      to={`/app/garage/${v.id}#specifications`}
                    >
                      Complete battery & range <ArrowUpRight size={16} />
                    </Link>
                  )}
                  <div className="uf-card-provenance">
                    <Badge>
                      {reference
                        ? "Manufacturer specifications"
                        : v.catalog
                          ? "Catalog specifications"
                          : v.catalog_variant_id
                            ? "Catalog currently unavailable"
                            : "Saved vehicle"}
                    </Badge>
                    <span>
                      {(v.has_custom_capabilities || v.capabilities.length
                        ? v.capabilities
                        : (v.catalog?.capabilities ?? [])
                      )
                        .map((c) => c.mode)
                        .join(" / ") ||
                        reference?.charging ||
                        "Choose your version for charging details"}
                    </span>
                  </div>
                  <div className="uf-card-actions">
                    <Link to={`/app/garage/${v.id}`}>
                      View details
                      <ArrowUpRight size={15} />
                    </Link>
                    {v.is_active ? (
                      <span className="uf-active-selected">
                        <Check size={14} aria-hidden="true" /> Selected
                      </span>
                    ) : (
                      <button
                        disabled={action.isPending}
                        onClick={() => action.mutate({ id: v.id, action: "active" })}
                      >
                        Make active
                      </button>
                    )}
                    <button
                      aria-label={`Delete ${title(v)}`}
                      onClick={() => setDeleting(v)}
                    >
                      <X size={16} />
                    </button>
                  </div>
                  {v.is_active && (
                    <div className="uf-active-tools">
                      <Link to="/app/chargers">
                        <Compass size={13} />
                        Find charging
                      </Link>
                      <Link to="/app/journeys">
                        <Route size={13} />
                        Plan a trip
                      </Link>
                    </div>
                  )}
                </article>
              );
            })}
            <Link className="uf-add-card" to="/app/garage/new">
              <span>
                <Plus size={24} strokeWidth={1.4} />
              </span>
              <strong>Add another EV</strong>
              <p>Different wheels. The same personal space.</p>
              <ArrowUpRight size={18} />
            </Link>
          </div>
          {garage.hasNextPage && (
            <button
              className="uf-secondary"
              disabled={garage.isFetchingNextPage}
              onClick={() => garage.fetchNextPage()}
            >
              {garage.isFetchingNextPage ? "Loading…" : "Load more vehicles"}
            </button>
          )}
        </>
      )}
      {action.error && <ErrorState message={action.error.message} />}
      <p className="uf-footnote">
        Published range is not a guarantee of real-world range. UniversalFit
        does not connect to live charging networks in this phase.
      </p>
      {deleting && (
        <DeleteDialog vehicle={deleting} onClose={() => setDeleting(null)} />
      )}
    </section>
  );
}
function DeleteDialog({
  vehicle,
  onClose,
}: {
  vehicle: GarageVehicle;
  onClose(): void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const action = useGarageAction();
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="uf-dialog"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      aria-labelledby="uf-delete-title"
    >
      <h2 id="uf-delete-title">Remove this EV?</h2>
      <p>
        {title(vehicle)} and its private custom specifications will be removed
        from your garage. Catalog records remain available.
      </p>
      {action.error && <ErrorState message={action.error.message} />}
      <div className="uf-dialog-actions">
        <button
          className="uf-secondary"
          autoFocus
          onClick={onClose}
          disabled={action.isPending}
        >
          Keep vehicle
        </button>
        <button
          className="uf-danger"
          disabled={action.isPending}
          onClick={() =>
            action.mutate(
              { id: vehicle.id, action: "delete" },
              { onSuccess: onClose },
            )
          }
        >
          {action.isPending ? "Removing…" : "Remove vehicle"}
        </button>
      </div>
    </dialog>
  );
}

export {
  SimpleAddVehiclePage as AddVehiclePage,
  SimpleVehicleDetailPage as VehicleDetailPage,
} from "./SimpleGarage";
