import { useId } from "react";
import type { Capability } from "../../../shared/ev/contracts";
import { capabilitySchema } from "../../../shared/ev/contracts";
import { interfaces } from "../../../shared/ev/knowledge";
export const blankCapability = () => capabilitySchema.parse({ mode: "AC" });
const numberValue = (value: string) => (value === "" ? null : Number(value));
export function CapabilityFields({
  value,
  onChange,
  equipment = false,
}: {
  value: Capability;
  onChange(v: Capability): void;
  equipment?: boolean;
}) {
  const interfaceListId = useId();
  const update = <K extends keyof Capability>(key: K, next: Capability[K]) =>
    onChange({ ...value, [key]: next });
  return (
    <fieldset className="uf-cap-fields">
      <legend>
        {equipment ? "Equipment capability record" : "Vehicle charging path"}{" "}
        <span>User supplied</span>
      </legend>
      <div className="uf-form-grid">
        <label>
          Charging method
          <select
            value={value.mode}
            onChange={(e) =>
              update("mode", e.target.value as Capability["mode"])
            }
          >
            {["AC", "DC", "PORTABLE", "REMOVABLE", "SWAP"].map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <label>
          Connection type
          <select
            value={value.interface_kind ?? ""}
            onChange={(e) =>
              update(
                "interface_kind",
                (e.target.value || null) as Capability["interface_kind"],
              )
            }
          >
            <option value="">Unknown</option>
            <option value="vehicle_inlet">Vehicle inlet / matching plug</option>
            <option value="outlet">Supply outlet</option>
            <option value="portable_equipment">
              Portable / manufacturer equipment
            </option>
            <option value="swap_ecosystem">Swapping ecosystem</option>
          </select>
        </label>
      </div>
      <label>
        Exact interface identifier
        <input
          value={value.interface_id ?? ""}
          onChange={(e) => update("interface_id", e.target.value || null)}
          placeholder="e.g. type2 or an exact OEM identifier"
          maxLength={100}
          list={interfaceListId}
        />
      </label>
      <datalist id={interfaceListId}>
        {interfaces.map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </datalist>
      <small>
        A standard label alone is not an interchangeable inlet. Never infer
        adapter approval.
      </small>
      <div className="uf-form-grid">
        {(
          [
            "voltage_min",
            "voltage_max",
            "current_min",
            "current_max",
            "power_max_kw",
          ] as const
        ).map((field) => (
          <label key={field}>
            {
              {
                voltage_min: "Minimum voltage (V)",
                voltage_max: "Maximum voltage (V)",
                current_min: "Minimum current (A)",
                current_max: "Maximum current (A)",
                power_max_kw: "Maximum power (kW)",
              }[field]
            }
            <input
              type="number"
              min={field === "current_min" ? 0 : 0.01}
              max={field.startsWith("voltage") ? 5000 : 10000}
              step="any"
              value={value[field] ?? ""}
              onChange={(e) => update(field, numberValue(e.target.value))}
              placeholder="Unknown"
            />
          </label>
        ))}
        <label>
          AC frequency (Hz)
          <input
            type="number"
            min="1"
            max="100"
            step="any"
            value={value.frequency_hz ?? ""}
            onChange={(e) =>
              update("frequency_hz", numberValue(e.target.value))
            }
            placeholder="Unknown"
          />
        </label>
        <label>
          Supported AC phases
          <select
            value={value.phases?.join(",") ?? ""}
            onChange={(e) =>
              update(
                "phases",
                e.target.value
                  ? (e.target.value.split(",").map(Number) as (1 | 3)[])
                  : null,
              )
            }
          >
            <option value="">Unknown</option>
            <option value="1">Single phase</option>
            <option value="3">Three phase</option>
            <option value="1,3">Single and three phase</option>
          </select>
        </label>
      </div>
      <label>
        Communication protocols
        <input
          value={value.protocols?.join(", ") ?? ""}
          onChange={(e) =>
            update(
              "protocols",
              e.target.value
                ? e.target.value
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean)
                : null,
            )
          }
          placeholder="Unknown; enter exact IDs separated by commas"
          maxLength={500}
        />
      </label>
      <label className="uf-check">
        <input
          type="checkbox"
          checked={value.protocols?.length === 0}
          onChange={(e) => update("protocols", e.target.checked ? [] : null)}
        />{" "}
        Documentation explicitly states no protocol is required
      </label>
      <label>
        Swapping ecosystem identifier
        <input
          value={value.ecosystem ?? ""}
          onChange={(e) => update("ecosystem", e.target.value || null)}
          maxLength={100}
          placeholder="Unknown / not applicable"
        />
      </label>
      <label>
        {equipment
          ? "Available approved equipment IDs"
          : "Required manufacturer-approved equipment IDs"}
        <input
          value={
            (equipment
              ? value.available_equipment
              : value.required_equipment
            )?.join(", ") ?? ""
          }
          onChange={(e) =>
            update(
              equipment ? "available_equipment" : "required_equipment",
              e.target.value
                ? e.target.value
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean)
                : null,
            )
          }
          placeholder="Exact IDs, separated by commas"
          maxLength={500}
        />
      </label>
      <label className="uf-check">
        <input
          type="checkbox"
          checked={
            (equipment ? value.available_equipment : value.required_equipment)
              ?.length === 0
          }
          onChange={(e) =>
            update(
              equipment ? "available_equipment" : "required_equipment",
              e.target.checked ? [] : null,
            )
          }
        />{" "}
        Explicitly documented as none
      </label>
      <label>
        Documented power/current control
        <select
          value={
            value.power_negotiation === null
              ? ""
              : String(value.power_negotiation)
          }
          onChange={(e) =>
            update(
              "power_negotiation",
              e.target.value === "" ? null : e.target.value === "true",
            )
          }
        >
          <option value="">Unknown</option>
          <option value="true">Documented as supported</option>
          <option value="false">Not supported</option>
        </select>
      </label>
      <label>
        {equipment
          ? "Equipment-side prerequisites / access IDs"
          : "Available approved accessories / access IDs"}
        <input
          value={
            (equipment
              ? value.required_equipment
              : value.available_equipment
            )?.join(", ") ?? ""
          }
          onChange={(e) =>
            update(
              equipment ? "required_equipment" : "available_equipment",
              e.target.value
                ? e.target.value
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean)
                : null,
            )
          }
          maxLength={500}
          placeholder="Exact documented IDs; blank means unknown"
        />
      </label>
      <label className="uf-check">
        <input
          type="checkbox"
          checked={
            (equipment ? value.required_equipment : value.available_equipment)
              ?.length === 0
          }
          onChange={(e) =>
            update(
              equipment ? "required_equipment" : "available_equipment",
              e.target.checked ? [] : null,
            )
          }
        />{" "}
        No additional prerequisites / accessories are documented
      </label>
      <label>
        Manufacturer, equipment and access restrictions
        <select
          value={
            value.restrictions_confirmed === null
              ? ""
              : String(value.restrictions_confirmed)
          }
          onChange={(e) =>
            update(
              "restrictions_confirmed",
              e.target.value === "" ? null : e.target.value === "true",
            )
          }
        >
          <option value="">Not checked / unknown</option>
          <option value="true">I checked the applicable documentation</option>
          <option value="false">Requirements not met</option>
        </select>
      </label>
      <small>
        These entries remain user supplied. Checking documentation here does not
        independently verify the record.
      </small>
      <div className="uf-form-grid">
        <label>
          Source publisher (optional)
          <input
            value={value.source_references[0]?.publisher ?? ""}
            maxLength={150}
            onChange={(e) => {
              const reference = value.source_references[0]?.reference ?? "";
              update(
                "source_references",
                e.target.value || reference
                  ? [
                      {
                        publisher: e.target.value,
                        reference,
                        verified_at: null,
                      },
                    ]
                  : [],
              );
            }}
          />
        </label>
        <label>
          Source URL or document reference (optional)
          <input
            value={value.source_references[0]?.reference ?? ""}
            maxLength={2048}
            onChange={(e) => {
              const publisher = value.source_references[0]?.publisher ?? "";
              update(
                "source_references",
                e.target.value || publisher
                  ? [
                      {
                        publisher,
                        reference: e.target.value,
                        verified_at: null,
                      },
                    ]
                  : [],
              );
            }}
          />
        </label>
      </div>
    </fieldset>
  );
}
