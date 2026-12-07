import type { Capability, CompatibilityResult } from "./contracts";
import { standardOnlyIds } from "./knowledge";

const reviewed = (c: Capability) =>
  c.provenance === "verified" &&
  c.source_references.some((s) =>
    Boolean(s.publisher && s.reference && s.verified_at),
  );
export function evaluatePair(
  vehicle: Capability,
  equipment: Capability,
): CompatibilityResult {
  const matched: string[] = [],
    conflicts: string[] = [],
    missing: string[] = [],
    codes: string[] = [];
  const reliable = reviewed(vehicle) && reviewed(equipment);
  let overlap: [number, number] | null = null;
  const match = (code: string, detail: string) => {
    codes.push(code);
    matched.push(detail);
  };
  const conflict = (code: string, detail: string) => {
    codes.push(code);
    conflicts.push(detail);
  };
  const need = (field: string) => missing.push(field);
  // Step 1: method. A record describes a single actual path, never a vehicle category.
  if (vehicle.mode !== equipment.mode)
    conflict(
      "METHOD_MISMATCH",
      `${vehicle.mode} vehicle path cannot use ${equipment.mode} equipment directly.`,
    );
  else match("METHOD_MATCH", `${vehicle.mode} charging method matches.`);
  // Step 2: physical connection, with no inferred CCS-to-Type2/adapter relationship.
  if (vehicle.mode !== "SWAP" && equipment.mode !== "SWAP") {
    if (
      !vehicle.interface_id ||
      !equipment.interface_id ||
      !vehicle.interface_kind ||
      !equipment.interface_kind
    )
      need("Explicit physical interface IDs and interface types on both sides");
    else if (
      standardOnlyIds.has(vehicle.interface_id) ||
      standardOnlyIds.has(equipment.interface_id)
    )
      need(
        "Exact physical interface; a broad standard/equipment label is insufficient",
      );
    else if (
      vehicle.interface_id !== equipment.interface_id ||
      vehicle.interface_kind !== equipment.interface_kind
    )
      conflict(
        "INTERFACE_MISMATCH",
        "The explicit interface IDs or connection types differ. No adapter compatibility is inferred.",
      );
    else
      match(
        "INTERFACE_MATCH",
        `Interface ${vehicle.interface_id} (${vehicle.interface_kind}) matches.`,
      );
    // Step 3: protocols. [] explicitly means none required, null means unknown.
    if (vehicle.protocols === null || equipment.protocols === null)
      need(
        "Explicit protocol requirements/support (empty list only if documented as unnecessary)",
      );
    else if (
      vehicle.protocols.length &&
      !vehicle.protocols.some((p) => equipment.protocols!.includes(p))
    )
      conflict(
        "PROTOCOL_MISMATCH",
        "The vehicle has no documented protocol in common with this equipment.",
      );
    else match("PROTOCOL_MATCH", "The explicit protocol requirements are met.");
    // Step 4: electrical limits. Overlapping DC ranges require documented negotiation.
    if (
      [
        vehicle.voltage_min,
        vehicle.voltage_max,
        equipment.voltage_min,
        equipment.voltage_max,
      ].some((v) => v === null)
    )
      need("Vehicle and equipment operating voltage ranges");
    else {
      const low = Math.max(vehicle.voltage_min!, equipment.voltage_min!),
        high = Math.min(vehicle.voltage_max!, equipment.voltage_max!);
      if (low > high)
        conflict(
          "VOLTAGE_MISMATCH",
          "The documented operating voltage ranges do not overlap.",
        );
      else {
        overlap = [low, high];
        if (
          vehicle.mode !== "DC" &&
          (equipment.voltage_min! < vehicle.voltage_min! ||
            equipment.voltage_max! > vehicle.voltage_max!)
        )
          need(
            "Confirmation that the AC/portable supply voltage stays inside the vehicle input range",
          );
        else
          match(
            "VOLTAGE_MATCH",
            `Operating voltage overlap: ${low}–${high} V.`,
          );
      }
    }
    if (vehicle.current_max === null || equipment.current_max === null)
      need("Maximum supported input/output current");
    if (vehicle.current_min === null || equipment.current_min === null)
      need("Minimum supported input/output current");
    else if (
      vehicle.current_max !== null &&
      equipment.current_max !== null &&
      Math.max(vehicle.current_min, equipment.current_min) >
        Math.min(vehicle.current_max, equipment.current_max)
    )
      conflict(
        "CURRENT_MISMATCH",
        "The documented current ranges do not overlap.",
      );
    if (vehicle.power_max_kw === null || equipment.power_max_kw === null)
      need("Maximum input/output power");
    if (
      vehicle.power_negotiation !== true ||
      equipment.power_negotiation !== true
    )
      need(
        "Documented power/current control on both sides; higher rated power alone is not a mismatch",
      );
    if (vehicle.mode === "AC" || vehicle.mode === "PORTABLE") {
      if (!vehicle.phases || !equipment.phases) need("Supported AC phases");
      else if (!vehicle.phases.some((p) => equipment.phases!.includes(p)))
        conflict(
          "PHASE_MISMATCH",
          "There is no documented common phase capability.",
        );
      if (vehicle.frequency_hz === null || equipment.frequency_hz === null)
        need("AC supply frequency");
      else if (vehicle.frequency_hz !== equipment.frequency_hz)
        conflict("FREQUENCY_MISMATCH", "The documented AC frequencies differ.");
    }
  }
  // Step 5: authorized equipment and swapping ecosystem restrictions.
  if (vehicle.mode === "SWAP" && equipment.mode === "SWAP") {
    if (!vehicle.ecosystem || !equipment.ecosystem)
      need("Authorized swapping ecosystem on both sides");
    else if (vehicle.ecosystem !== equipment.ecosystem)
      conflict(
        "ECOSYSTEM_MISMATCH",
        "The documented swapping ecosystems differ.",
      );
    else
      match("SWAP_MATCH", `Authorized ecosystem ${vehicle.ecosystem} matches.`);
  }
  if (
    vehicle.required_equipment === null ||
    equipment.available_equipment === null
  )
    need("Manufacturer-approved required and available equipment lists");
  else {
    const absent = vehicle.required_equipment.filter(
      (x) => !equipment.available_equipment!.includes(x),
    );
    if (absent.length)
      conflict(
        "APPROVED_EQUIPMENT_MISSING",
        `Required approved equipment absent: ${absent.join(", ")}.`,
      );
    else
      match(
        "REQUIREMENTS_MATCH",
        "The explicit required-equipment list is satisfied.",
      );
  }
  if (
    equipment.required_equipment === null ||
    vehicle.available_equipment === null
  )
    need(
      "Equipment-side access/accessory requirements and vehicle-side available equipment",
    );
  else {
    const absent = equipment.required_equipment.filter(
      (x) => !vehicle.available_equipment!.includes(x),
    );
    if (absent.length)
      conflict(
        "EQUIPMENT_ACCESS_MISSING",
        `Equipment-side prerequisites absent: ${absent.join(", ")}.`,
      );
  }
  if (
    vehicle.restrictions_confirmed === false ||
    equipment.restrictions_confirmed === false
  )
    conflict(
      "MANUFACTURER_RESTRICTION",
      "A documented manufacturer, equipment or access restriction is not met.",
    );
  else if (
    vehicle.restrictions_confirmed === null ||
    equipment.restrictions_confirmed === null
  )
    need(
      "Confirmation of manufacturer/access/ecosystem restrictions on both sides",
    );
  if (vehicle.mode === "REMOVABLE")
    need(
      "A documented authorized battery-to-charger path; removability alone does not establish a charging connection",
    );
  // Step 6: never promote an unreviewed/manual record into a verified conclusion.
  if (!reliable) {
    codes.push("UNVERIFIED_INPUT");
    need(
      "Reviewed source references and verification dates for both capability records",
    );
  }
  if (missing.length) codes.push("SAFETY_DATA_MISSING");
  const maxKw =
    !conflicts.length &&
    vehicle.mode !== "SWAP" &&
    vehicle.power_max_kw !== null &&
    equipment.power_max_kw !== null
      ? Math.min(vehicle.power_max_kw, equipment.power_max_kw)
      : null;
  if (maxKw !== null) codes.push("POWER_LIMITED");
  const status =
    reliable && conflicts.length
      ? "INCOMPATIBLE"
      : missing.length || conflicts.length
        ? "INSUFFICIENT_INFORMATION"
        : "COMPATIBLE";
  return {
    status,
    explanation:
      status === "COMPATIBLE"
        ? "The documented requirements for this charging path match. This does not guarantee a successful charging session."
        : status === "INCOMPATIBLE"
          ? "Reviewed capability records contain a confirmed conflict for this charging path."
          : "Compatibility cannot be established from the available reliable information.",
    reason_codes: [...new Set(codes)],
    matched_requirements: matched,
    conflicting_requirements: conflicts,
    missing_information: [...new Set(missing)],
    source_references: [
      ...vehicle.source_references,
      ...equipment.source_references,
    ],
    effective_power_constraints: {
      max_kw: maxKw,
      max_current_a:
        vehicle.current_max !== null && equipment.current_max !== null
          ? Math.min(vehicle.current_max, equipment.current_max)
          : null,
      voltage_overlap: overlap,
    },
    cautions: [
      "Follow manufacturer instructions. Do not use unapproved adapters.",
      "Power figures are upper bounds, not guaranteed charging speeds.",
      "No live station availability, condition, or network integration is evaluated.",
      ...(!reliable
        ? ["Manual/user-supplied values have not been independently verified."]
        : []),
    ],
  };
}
export function evaluateCompatibility(
  vehiclePaths: Capability[],
  equipment: Capability | null,
): CompatibilityResult {
  if (!equipment)
    return {
      status: "INSUFFICIENT_INFORMATION",
      explanation: "Equipment charging mode or capabilities are unknown.",
      reason_codes: ["EQUIPMENT_DATA_MISSING"],
      matched_requirements: [],
      conflicting_requirements: [],
      missing_information: [
        "Documented equipment charging mode and capabilities",
      ],
      source_references: [],
      effective_power_constraints: {
        max_kw: null,
        max_current_a: null,
        voltage_overlap: null,
      },
      cautions: ["Do not infer electrical compatibility from connector shape."],
    };
  if (!vehiclePaths.length)
    return {
      status: "INSUFFICIENT_INFORMATION",
      explanation: "No charging capabilities are documented for this vehicle.",
      reason_codes: ["NO_CAPABILITIES"],
      matched_requirements: [],
      conflicting_requirements: [],
      missing_information: ["Documented vehicle charging path"],
      source_references: [],
      effective_power_constraints: {
        max_kw: null,
        max_current_a: null,
        voltage_overlap: null,
      },
      cautions: [
        "No compatibility decision can be made from a category or model name alone.",
      ],
    };
  const results = vehiclePaths.map((v) => evaluatePair(v, equipment));
  // One valid path suffices; incompatibility requires every possible path to be verified-incompatible.
  return (
    results.find((r) => r.status === "COMPATIBLE") ??
    results.find((r) => r.status === "INSUFFICIENT_INFORMATION") ??
    results[0]
  );
}
