import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { useGarage, checkCompatibility } from "./data";
import { CapabilityFields, blankCapability } from "./CapabilityFields";
import { capabilitySchema } from "../../../shared/ev/contracts";
import { reasonDescriptions } from "../../../shared/ev/knowledge";
import "./garage.css";

export function CompatibilityCheck() {
  const garage = useGarage();
  const [vehicleId, setVehicleId] = useState("");
  const [manualVehicle, setManualVehicle] = useState(false);
  const [vehicle, setVehicle] = useState(blankCapability);
  const [equipment, setEquipment] = useState(blankCapability);
  const [error, setError] = useState("");
  const check = useMutation({ mutationFn: checkCompatibility });
  return (
    <section className="uf-page">
      <Link className="uf-back" to="/app/garage">
        <ArrowLeft size={16} /> My Garage
      </Link>
      <div className="uf-heading">
        <div>
          <span className="eyebrow">UNIVERSALFIT / UNDERSTAND THE MATCH</span>
          <h1>
            More than
            <br />
            <span>a matching plug.</span>
          </h1>
          <p>Explore the requirements behind a charging connection.</p>
        </div>
      </div>
      <div className="uf-notice">
        <strong>Manual capability check · no live station data</strong>
        <p>
          Equipment details entered here are unverified. The result explains
          matches, conflicts, and missing information; it does not certify a
          safe connection or guarantee charging. Always follow the
          manufacturer’s guidance.
        </p>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setError("");
          const parsed = capabilitySchema.safeParse(equipment);
          const v = capabilitySchema.safeParse(vehicle);
          if (!parsed.success || (manualVehicle && !v.success)) {
            setError(
              (!parsed.success
                ? parsed.error.issues[0]
                : !v.success
                  ? v.error.issues[0]
                  : null
              )?.message ?? "Check the capability inputs.",
            );
            return;
          }
          const selectedId = vehicleId || garage.data?.active_vehicle_id;
          if (!manualVehicle && !selectedId) {
            setError(
              "Choose a saved vehicle or enter vehicle capabilities manually.",
            );
            return;
          }
          check.mutate({
            ...(manualVehicle
              ? { vehicle_capabilities: [v.data] }
              : { vehicle_id: selectedId }),
            equipment: parsed.data,
          });
        }}
      >
        <div className="uf-detail-grid">
          <div className="uf-editor">
            <h2>01 / Your vehicle</h2>
            <label className="uf-check">
              <input
                type="checkbox"
                checked={manualVehicle}
                onChange={(e) => {
                  setManualVehicle(e.target.checked);
                  check.reset();
                }}
              />{" "}
              Enter a vehicle charging path manually
            </label>
            {manualVehicle ? (
              <CapabilityFields
                value={vehicle}
                onChange={(v) => {
                  setVehicle(v);
                  check.reset();
                }}
              />
            ) : (
              <>
                <label>
                  Saved EV
                  <select
                    value={vehicleId || garage.data?.active_vehicle_id || ""}
                    onChange={(e) => {
                      setVehicleId(e.target.value);
                      check.reset();
                    }}
                  >
                    <option value="">Choose a vehicle</option>
                    {garage.data?.vehicles.map((v) => (
                      <option value={v.id} key={v.id}>
                        {v.nickname || `${v.manufacturer} ${v.model}`}
                      </option>
                    ))}
                  </select>
                </label>
                {garage.isPending && <p role="status">Loading your EVs…</p>}
                {garage.error && (
                  <p className="uf-error" role="alert">
                    {garage.error.message}
                  </p>
                )}
                <p>
                  Custom charging paths take precedence over catalog
                  capabilities and remain user supplied.
                </p>
                <Link to="/app/garage/new" className="uf-source">
                  Add a vehicle
                  <ArrowUpRight size={15} />
                </Link>
              </>
            )}
          </div>
          <div className="uf-editor">
            <h2>02 / Charging equipment</h2>
            <CapabilityFields
              value={equipment}
              equipment
              onChange={(v) => {
                setEquipment(v);
                check.reset();
              }}
            />
          </div>
        </div>
        {(error || check.error) && (
          <p className="uf-notice uf-error" role="alert">
            {error || check.error?.message}
          </p>
        )}
        <button className="uf-primary" disabled={check.isPending}>
          {check.isPending
            ? "Evaluating requirements…"
            : "Explain this connection"}
          <ArrowUpRight size={17} />
        </button>
      </form>
      {check.data && (
        <div
          className={`uf-result uf-result-${check.data.status}`}
          role="status"
          aria-live="polite"
        >
          <span className="eyebrow">UNIVERSALFIT RESULT</span>
          <h2>{check.data.status.replaceAll("_", " ")}</h2>
          <p>{check.data.explanation}</p>
          <div className="uf-detail-grid">
            {[
              {
                title: "Matched requirements",
                values: check.data.matched_requirements,
              },
              {
                title: "Conflicting requirements",
                values: check.data.conflicting_requirements,
              },
              {
                title: "Missing information",
                values: check.data.missing_information,
              },
              { title: "Important cautions", values: check.data.cautions },
            ].map((section) => (
              <div key={section.title}>
                <h3>{section.title}</h3>
                {section.values.length ? (
                  <ul>
                    {section.values.map((v, i) => (
                      <li key={i}>{v}</li>
                    ))}
                  </ul>
                ) : (
                  <p>None identified in this evaluation.</p>
                )}
              </div>
            ))}
          </div>
          <h3>Power constraints</h3>
          <p>
            {check.data.effective_power_constraints.max_kw === null
              ? "Not determinable"
              : `${check.data.effective_power_constraints.max_kw} kW upper bound from the supplied limits`}
            . This is not a charging-time or delivered-power prediction.
          </p>
          <details>
            <summary>Evaluation reason codes</summary>
            <dl className="uf-data-list">
              {check.data.reason_codes.map((code) => (
                <div key={code}>
                  <dt>{code}</dt>
                  <dd>{reasonDescriptions[code] ?? code}</dd>
                </div>
              ))}
            </dl>
          </details>
          {check.data.source_references.length > 0 && (
            <details>
              <summary>Supplied references</summary>
              <ul>
                {check.data.source_references.map((s, i) => (
                  <li key={i}>
                    {s.publisher}: {s.reference}{" "}
                    {s.verified_at
                      ? "(reviewed catalog reference)"
                      : "(unverified reference)"}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
