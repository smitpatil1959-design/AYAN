import { useEffect, useId, useState } from "react";
import {
  ArrowUpRight,
  BatteryCharging,
  BookOpen,
  Check,
  PlugZap,
} from "lucide-react";
import type { GarageVehicle } from "../../../shared/ev/contracts";
import type { ManufacturerSpecification } from "../../../shared/ev/manufacturerSpecifications";
import {
  matchingManufacturerSpecification,
  referencesForVehicle,
} from "../../../shared/ev/manufacturerSpecifications";
import { useGarageAction } from "./data";
import "./manufacturerSpecifications.css";

export function ManufacturerReferenceFacts({
  reference: r,
}: {
  reference: ManufacturerSpecification;
}) {
  return (
    <div className="uf-manufacturer-facts">
      <div className="uf-manufacturer-metrics">
        <div>
          <BatteryCharging size={19} />
          <span>Published battery</span>
          <strong>
            {r.batteryKwh} <small>kWh</small>
          </strong>
        </div>
        <div>
          <span>Certified range · {r.cycle}</span>
          <strong>
            {r.rangeKm} <small>km</small>
          </strong>
          <small>Test-cycle figure; actual range varies.</small>
        </div>
      </div>
      <div className="uf-manufacturer-charging">
        <PlugZap size={20} />
        <div>
          <strong>{r.charging}</strong>
          <p>{r.chargingTime}</p>
        </div>
      </div>
      <details>
        <summary>Source & applicability</summary>
        <p>{r.applicability}</p>
        <a href={r.url} target="_blank" rel="noopener noreferrer">
          {r.publisher} · official specification <ArrowUpRight size={14} />
        </a>
        <p>
          Source checked {r.checkedOn}. These are published specifications, not
          live vehicle data.
        </p>
      </details>
    </div>
  );
}

export function ManufacturerSpecificationChoice({
  vehicle,
  value,
  onChange,
  disabled = false,
}: {
  vehicle: Pick<GarageVehicle, "manufacturer" | "model" | "category_id">;
  value: string;
  onChange(value: string): void;
  disabled?: boolean;
}) {
  const options = referencesForVehicle(vehicle),
    inputId = useId();
  if (!options.length) return null;
  const selected = options.find((r) => r.id === value);
  return (
    <div className="uf-manufacturer-choice">
      <label htmlFor={inputId}>Your exact battery version</label>
      <select
        id={inputId}
        value={selected?.id ?? ""}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
      >
        <option value="">Choose the version on your vehicle documents</option>
        {options.map((r) => (
          <option key={r.id} value={r.id}>
            {r.version} · {r.rangeKm} km ({r.cycle})
          </option>
        ))}
      </select>
      {selected ? (
        <ManufacturerReferenceFacts reference={selected} />
      ) : (
        <p>
          Check your invoice or owner's manual. If your battery version isn't
          listed, enter its documented details below.
        </p>
      )}
    </div>
  );
}

export function ManufacturerSpecifications({
  vehicle,
}: {
  vehicle: GarageVehicle;
}) {
  const current = matchingManufacturerSpecification(vehicle);
  const [choice, setChoice] = useState(current?.id ?? "");
  const [confirmed, setConfirmed] = useState(false),
    [saved, setSaved] = useState(false);
  const action = useGarageAction();
  useEffect(() => {
    setChoice(current?.id ?? "");
    setConfirmed(false);
    setSaved(false);
  }, [vehicle.id, vehicle.updated_at, current?.id]);
  if (vehicle.catalog_variant_id) return null;
  const options = referencesForVehicle(vehicle);
  if (!options.length)
    return (
      <section className="uf-manufacturer-panel" id="specifications">
        <BookOpen size={22} />
        <div>
          <h2>Your vehicle specifications</h2>
          <p>
            A manufacturer reference for this model is not available here yet.
            Use Edit vehicle to add values from your owner's manual, with the
            source in your notes.
          </p>
        </div>
      </section>
    );
  const selected = options.find((r) => r.id === choice);
  return (
    <section
      className="uf-manufacturer-panel"
      id="specifications"
      aria-labelledby="uf-manufacturer-heading"
    >
      <div className="uf-manufacturer-heading">
        <BookOpen size={23} />
        <div>
          <span className="eyebrow">FROM THE MANUFACTURER</span>
          <h2 id="uf-manufacturer-heading">Know your electric.</h2>
          <p>
            Choose your version once. Keep its published specifications in your
            garage.
          </p>
        </div>
      </div>
      <ManufacturerSpecificationChoice
        vehicle={vehicle}
        value={choice}
        disabled={action.isPending}
        onChange={(id) => {
          setChoice(id);
          setConfirmed(false);
          setSaved(false);
          action.reset();
        }}
      />
      {selected && (
        <>
          {current?.id === choice ? (
            <p className="uf-manufacturer-saved">
              <Check size={17} /> Your saved battery and range match this
              manufacturer reference.
            </p>
          ) : (
            <>
              <label className="uf-manufacturer-confirm">
                <input
                  type="checkbox"
                  checked={confirmed}
                  disabled={action.isPending}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />{" "}
                This is the exact battery version on my vehicle documents.
              </label>
              <p>
                Saving replaces published battery, range and battery
                description. Changing the battery size also clears personal
                usable-capacity and consumption estimates. Charging paths stay
                separate.
              </p>
              <button
                className="uf-primary"
                disabled={!confirmed || action.isPending}
                onClick={() =>
                  action.mutate(
                    {
                      id: vehicle.id,
                      action: "specifications",
                      body: {
                        reference_id: selected.id,
                        confirmed_variant: true,
                      },
                    },
                    { onSuccess: () => setSaved(true) },
                  )
                }
              >
                {action.isPending
                  ? "Saving specifications…"
                  : "Save manufacturer specifications"}
                <ArrowUpRight size={16} />
              </button>
            </>
          )}
          {saved && (
            <p role="status">
              Manufacturer specifications saved to your garage.
            </p>
          )}
        </>
      )}
      {action.error && (
        <p className="uf-error" role="alert">
          {action.error.message}
        </p>
      )}
    </section>
  );
}
