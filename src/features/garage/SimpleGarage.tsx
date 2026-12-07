import { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowUpRight,
  BatteryCharging,
  CarFront,
  Check,
  Compass,
  Pencil,
  PlugZap,
  Route,
  Trash2,
} from "lucide-react";
import type { GarageVehicle, Variant } from "../../../shared/ev/contracts";
import { specsSchema } from "../../../shared/ev/contracts";
import { garageModels, validVariantYear } from "../../../shared/ev/garageSetup";
import {
  effectiveVehicleSpecs,
  matchingManufacturerSpecification,
  referencesForVehicle,
} from "../../../shared/ev/manufacturerSpecifications";
import { findReviewedVehicleVersions } from "./catalogMatches";
import { publicApi, useGarageAction, useVehicle } from "./data";
import { VehicleImage } from "../../components/VehicleImage";
import "./simpleGarage.css";

const yearNow = new Date().getFullYear();
const years = Array.from({ length: yearNow - 1989 }, (_, i) => yearNow + 1 - i);
const brands = [...new Set(garageModels.map((m) => m.manufacturer))].sort();
const label = (v: GarageVehicle) =>
  v.nickname || `${v.manufacturer} ${v.model}`;

function VehicleFacts({
  vehicle,
  referenceId,
  catalog,
}: {
  vehicle?: Pick<
    GarageVehicle,
    | "manufacturer"
    | "model"
    | "category_id"
    | "specs"
    | "catalog_variant_id"
    | "catalog"
  >;
  referenceId?: string;
  catalog?: Variant;
}) {
  catalog = catalog ?? vehicle?.catalog ?? undefined;
  const reference = referenceId
    ? referencesForVehicle(
        vehicle ?? catalog ?? { manufacturer: "", model: "", category_id: "" },
      ).find((r) => r.id === referenceId)
    : vehicle
      ? matchingManufacturerSpecification(vehicle)
      : undefined;
  const specs = vehicle ? effectiveVehicleSpecs(vehicle) : catalog?.specs;
  const battery = reference?.batteryKwh ?? specs?.battery_nominal_kwh;
  const range = reference?.rangeKm ?? specs?.range_km;
  const cycle = reference?.cycle ?? specs?.range_cycle;
  return (
    <div className="sg-facts">
      {(battery != null || range != null) && (
        <div className="sg-metrics">
          {battery != null && (
            <div>
              <BatteryCharging size={19} />
              <span>Battery capacity</span>
              <strong>
                {battery}
                <small> kWh</small>
              </strong>
            </div>
          )}
          {range != null && (
            <div>
              <Route size={19} />
              <span>{cycle ? `${cycle} range` : "Published range"}</span>
              <strong>
                {range}
                <small> km</small>
              </strong>
            </div>
          )}
        </div>
      )}
      {(reference?.charging || reference?.chargingTime) && (
        <div className="sg-charging">
          <PlugZap size={21} />
          <div>
            {reference.charging && <strong>{reference.charging}</strong>}
            {reference.chargingTime && <p>{reference.chargingTime}</p>}
          </div>
        </div>
      )}
      {reference ? (
        <details className="sg-source">
          <summary>Manufacturer details</summary>
          <p>{reference.applicability}</p>
          <a href={reference.url} target="_blank" rel="noopener noreferrer">
            {reference.publisher} specification <ArrowUpRight size={14} />
          </a>
          <p>
            Source checked {reference.checkedOn}. Published range varies with
            driving conditions.
          </p>
        </details>
      ) : (
        catalog?.sources && (
          <a
            className="sg-source"
            href={
              catalog.sources.reference.startsWith("https://")
                ? catalog.sources.reference
                : undefined
            }
            target="_blank"
            rel="noopener noreferrer"
          >
            {catalog.sources.publisher} specification <ArrowUpRight size={14} />
          </a>
        )
      )}
      {battery == null && range == null && (
        <div className="sg-empty-specs">
          <CarFront size={25} />
          <strong>Your EV is saved. Its version completes the picture.</strong>
          <p>
            {vehicle
              ? "Choose a listed version in Edit vehicle to add available manufacturer specifications."
              : "Choose your vehicle and version to see the details here."}
          </p>
        </div>
      )}
    </div>
  );
}

export function SimpleVehicleForm({
  vehicle,
  onCancel,
}: {
  vehicle?: GarageVehicle;
  onCancel?(): void;
}) {
  const navigate = useNavigate(),
    action = useGarageAction(),
    fieldId = useId();
  const currentReference =
    vehicle && matchingManufacturerSpecification(vehicle);
  const [brand, setBrand] = useState(vehicle?.manufacturer ?? "");
  const [modelId, setModelId] = useState("");
  const [year, setYear] = useState(vehicle?.model_year?.toString() ?? "");
  const [nickname, setNickname] = useState(vehicle?.nickname ?? "");
  const [versionId, setVersionId] = useState(
    vehicle?.catalog_variant_id
      ? `catalog:${vehicle.catalog_variant_id}`
      : currentReference
        ? `reference:${currentReference.id}`
        : vehicle
          ? "saved"
          : "",
  );
  const [error, setError] = useState("");
  const selectedModel = garageModels.find((m) => m.id === modelId);
  const identity = vehicle ?? selectedModel;
  const references =
    identity && !vehicle?.catalog_variant_id
      ? referencesForVehicle(identity)
      : [];
  const reviewed = useQuery({
    queryKey: [
      "simple-garage-versions",
      identity?.manufacturer,
      identity?.model,
      identity?.category_id,
    ],
    queryFn: () => findReviewedVehicleVersions(identity!, publicApi),
    enabled: !!identity && !vehicle,
    staleTime: 300000,
    retry: false,
  });
  const catalogVersions = (reviewed.data ?? []).filter(
    (v) => !year || validVariantYear(v, Number(year)),
  );
  const selectedReference = references.find(
    (r) => `reference:${r.id}` === versionId,
  );
  const selectedCatalog =
    vehicle?.catalog ??
    catalogVersions.find((v) => `catalog:${v.id}` === versionId);
  const models = garageModels.filter((m) => m.manufacturer === brand);
  useEffect(() => {
    if (
      !vehicle &&
      versionId.startsWith("catalog:") &&
      reviewed.data &&
      !catalogVersions.some((v) => `catalog:${v.id}` === versionId)
    )
      setVersionId("");
  }, [year, reviewed.data, vehicle, versionId, catalogVersions]);
  function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if ((!vehicle && !selectedModel) || !year || !versionId) {
      setError("Choose your vehicle, year and version to continue.");
      return;
    }
    if (!vehicle && versionId.startsWith("catalog:") && !selectedCatalog) {
      setError("This version is no longer available. Choose another version.");
      return;
    }
    action.mutate(
      {
        id: vehicle?.id,
        action: vehicle ? "setup-edit" : "setup-create",
        body: {
          ...(!vehicle ? { model_id: modelId } : {}),
          model_year: Number(year),
          version_id: versionId,
          nickname,
        },
      },
      {
        onSuccess: ({ id }) =>
          vehicle ? onCancel?.() : navigate(`/app/garage/${id}`),
      },
    );
  }
  const previewVehicle =
    vehicle ?? (selectedModel ? { ...selectedModel, specs: {} } : undefined);
  const factsVehicle = identity
    ? {
        ...identity,
        specs: vehicle?.specs ?? specsSchema.parse({}),
        catalog_variant_id: null,
        catalog: selectedCatalog ?? null,
      }
    : undefined;
  return (
    <div className="sg-setup">
      <form className="sg-form" onSubmit={save}>
        <span className="eyebrow">YOUR EV. FIVE SIMPLE DETAILS.</span>
        <h2>{vehicle ? "Make it yours." : "Meet your electric."}</h2>
        <p>
          Choose your vehicle. AYAN takes care of its available specifications.
        </p>
        <fieldset disabled={action.isPending} className="sg-fields">
          <label htmlFor={`${fieldId}-brand`}>
            Brand
            <select
              id={`${fieldId}-brand`}
              required
              value={brand}
              disabled={!!vehicle}
              onChange={(e) => {
                setBrand(e.target.value);
                setModelId("");
                setVersionId("");
                setError("");
              }}
            >
              <option value="">Choose brand</option>
              {vehicle && !brands.includes(brand) && (
                <option value={brand}>{brand}</option>
              )}
              {brands.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          </label>
          <label htmlFor={`${fieldId}-model`}>
            Model
            {vehicle ? (
              <input id={`${fieldId}-model`} value={vehicle.model} readOnly />
            ) : (
              <select
                id={`${fieldId}-model`}
                required
                value={modelId}
                disabled={!brand}
                onChange={(e) => {
                  setModelId(e.target.value);
                  setVersionId("");
                  setError("");
                }}
              >
                <option value="">Choose model</option>
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.model}
                  </option>
                ))}
              </select>
            )}
          </label>
          <label htmlFor={`${fieldId}-year`}>
            Model year
            <select
              id={`${fieldId}-year`}
              required
              value={year}
              onChange={(e) => setYear(e.target.value)}
            >
              <option value="">Choose year</option>
              {vehicle?.model_year && !years.includes(vehicle.model_year) && (
                <option>{vehicle.model_year}</option>
              )}
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
          <label htmlFor={`${fieldId}-version`}>
            Version
            <select
              id={`${fieldId}-version`}
              required
              value={versionId}
              disabled={!identity || !!vehicle?.catalog_variant_id}
              onChange={(e) => {
                setVersionId(e.target.value);
                setError("");
              }}
            >
              <option value="">Choose your version</option>
              {vehicle?.catalog_variant_id && (
                <option value={`catalog:${vehicle.catalog_variant_id}`}>
                  {vehicle.catalog?.name ||
                    vehicle.variant ||
                    "Saved catalog version"}
                </option>
              )}
              {catalogVersions.map((v) => (
                <option key={v.id} value={`catalog:${v.id}`}>
                  {v.name} · {v.market}
                </option>
              ))}
              {references.map((r) => (
                <option key={r.id} value={`reference:${r.id}`}>
                  {r.version}
                </option>
              ))}
              {!vehicle?.catalog_variant_id && (
                <option value={vehicle ? "saved" : "unspecified"}>
                  {vehicle
                    ? "Keep my saved version"
                    : "I'm not sure / my version isn't listed"}
                </option>
              )}
            </select>
          </label>
          <label htmlFor={`${fieldId}-name`} className="sg-name">
            Nickname <small>Optional</small>
            <input
              id={`${fieldId}-name`}
              maxLength={80}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="e.g. My daily drive"
            />
          </label>
        </fieldset>
        {identity &&
          !references.length &&
          !catalogVersions.length &&
          !vehicle?.catalog &&
          !reviewed.isFetching && (
            <p className="sg-hint">
              You can save this vehicle now. Manufacturer specifications for
              this version are not available in AYAN yet.
            </p>
          )}
        {reviewed.isFetching && (
          <p role="status">Checking available versions…</p>
        )}
        {selectedReference && (
          <p className="sg-hint">
            <Check size={16} /> Battery, range and available charging details
            will be filled from {selectedReference.publisher}. Choose the
            version matching your vehicle documents.
          </p>
        )}
        {(error || action.error) && (
          <p className="sg-error" role="alert">
            {error || action.error?.message}
          </p>
        )}
        <div className="sg-form-actions">
          {onCancel && (
            <button
              type="button"
              className="uf-secondary"
              disabled={action.isPending}
              onClick={onCancel}
            >
              Cancel
            </button>
          )}
          <button
            className="uf-primary"
            disabled={action.isPending || !identity || !year || !versionId}
          >
            {action.isPending
              ? "Saving…"
              : vehicle
                ? "Save changes"
                : "Add to my garage"}
            <ArrowUpRight size={18} />
          </button>
        </div>
      </form>
      <aside className="sg-preview" aria-label="Vehicle preview">
        <span className="eyebrow">THE DETAILS, TAKEN CARE OF</span>
        <h2>
          {nickname ||
            (vehicle ? label(vehicle) : selectedModel?.name) ||
            "Your next chapter."}
        </h2>
        <VehicleImage
          vehicle={previewVehicle}
          referenceId={selectedModel?.id}
          size="detail"
        />
        <VehicleFacts
          vehicle={factsVehicle}
          referenceId={selectedReference?.id}
          catalog={selectedCatalog}
        />
      </aside>
    </div>
  );
}

export function SimpleAddVehiclePage() {
  return (
    <section className="uf-page sg-page">
      <Link className="uf-back" to="/app/garage">
        <ArrowLeft size={16} /> My Garage
      </Link>
      <header className="sg-page-heading">
        <span className="eyebrow">YOUR EVERYDAY ELECTRIC</span>
        <h1>Add your EV.</h1>
        <p>A few familiar choices. Everything in one place.</p>
      </header>
      <SimpleVehicleForm />
    </section>
  );
}

export function SimpleVehicleDetailPage() {
  const { id } = useParams(),
    query = useVehicle(id),
    action = useGarageAction(),
    navigate = useNavigate();
  const location = useLocation();
  const [editing, setEditing] = useState(location.hash === "#specifications"),
    [deleting, setDeleting] = useState(false);
  useEffect(() => {
    setEditing(location.hash === "#specifications");
    setDeleting(false);
  }, [id, location.hash]);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (deleting) dialog.current?.showModal();
  }, [deleting]);
  if (query.isPending)
    return (
      <section className="uf-page">
        <p role="status">Opening your EV…</p>
      </section>
    );
  if (query.error || !query.data)
    return (
      <section className="uf-page">
        <p role="alert">
          {query.error?.message ?? "This vehicle is not available."}
        </p>
        <button className="uf-secondary" onClick={() => query.refetch()}>
          Try again
        </button>
        <Link to="/app/garage">My Garage</Link>
      </section>
    );
  const vehicle = query.data,
    reference = matchingManufacturerSpecification(vehicle),
    specs = effectiveVehicleSpecs(vehicle);
  const hasFacts = specs.battery_nominal_kwh != null || specs.range_km != null;
  return (
    <section className="uf-page sg-page">
      <Link className="uf-back" to="/app/garage">
        <ArrowLeft size={16} /> My Garage
      </Link>
      <header className="sg-page-heading">
        <div>
          <span className="eyebrow">YOUR ELECTRIC, EVERY DAY</span>
          <h1>{label(vehicle)}</h1>
          <p>
            {reference
              ? `${reference.manufacturer} ${reference.model} · ${reference.version}`
              : `${vehicle.manufacturer} ${vehicle.model} ${vehicle.variant}`}{" "}
            {vehicle.model_year ? `· ${vehicle.model_year}` : ""}
          </p>
        </div>
        {!editing && (
          <button className="uf-secondary" onClick={() => setEditing(true)}>
            <Pencil size={16} />
            Edit vehicle
          </button>
        )}
      </header>
      {editing ? (
        <SimpleVehicleForm
          key={vehicle.id}
          vehicle={vehicle}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          <div className="sg-detail">
            <div className="sg-showcase">
              <span className="sg-selected">
                <Check size={14} />
                {vehicle.is_active ? "Active EV" : "In your garage"}
              </span>
              <VehicleImage vehicle={vehicle} size="detail" />
              <h2>{reference?.version || vehicle.variant || "Your EV"}</h2>
              <p>
                {vehicle.model_year || "Saved vehicle"} ·{" "}
                {vehicle.category_id.replaceAll("_", " ")}
              </p>
              <div className="sg-tools">
                <Link to="/app/chargers">
                  <Compass size={18} /> Find chargers <ArrowUpRight size={16} />
                </Link>
                <Link to="/app/journeys">
                  <Route size={18} /> Plan a trip <ArrowUpRight size={16} />
                </Link>
              </div>
            </div>
            <div className="sg-details">
              <span className="eyebrow">YOUR VEHICLE AT A GLANCE</span>
              <h2>Ready for the road.</h2>
              <VehicleFacts vehicle={vehicle} />
              {!hasFacts && (
                <button className="uf-primary" onClick={() => setEditing(true)}>
                  Choose my version <ArrowUpRight size={16} />
                </button>
              )}
              {vehicle.applicability_warning && (
                <p className="sg-hint">{vehicle.applicability_warning}</p>
              )}
            </div>
          </div>
          <div className="sg-bottom-actions">
            <button
              className="uf-secondary"
              disabled={vehicle.is_active || action.isPending}
              onClick={() => action.mutate({ id, action: "active" })}
            >
              {vehicle.is_active ? "Active EV" : "Use this EV"}
            </button>
            <button
              className="uf-secondary"
              disabled={vehicle.is_default || action.isPending}
              onClick={() => action.mutate({ id, action: "default" })}
            >
              {vehicle.is_default ? "Default EV" : "Make default"}
            </button>
            <button className="sg-remove" onClick={() => setDeleting(true)}>
              <Trash2 size={16} /> Remove vehicle
            </button>
          </div>
          {vehicle.notes && (
            <details className="sg-source">
              <summary>Your saved notes</summary>
              <p>{vehicle.notes}</p>
            </details>
          )}
        </>
      )}
      {action.error && (
        <p className="sg-error" role="alert">
          {action.error.message}
        </p>
      )}
      {deleting && (
        <dialog
          ref={dialog}
          className="uf-dialog"
          onCancel={() => setDeleting(false)}
          aria-labelledby="sg-delete-title"
        >
          <h2 id="sg-delete-title">Remove {label(vehicle)}?</h2>
          <p>
            This removes it from your garage and clears its active or default
            selection.
          </p>
          {action.error && (
            <p className="sg-error" role="alert">
              {action.error.message}
            </p>
          )}
          <div className="uf-dialog-actions">
            <button
              autoFocus
              className="uf-secondary"
              onClick={() => setDeleting(false)}
              disabled={action.isPending}
            >
              Keep EV
            </button>
            <button
              className="uf-primary"
              disabled={action.isPending}
              onClick={() =>
                action.mutate(
                  { id, action: "delete" },
                  { onSuccess: () => navigate("/app/garage") },
                )
              }
            >
              Remove EV
            </button>
          </div>
        </dialog>
      )}
    </section>
  );
}
