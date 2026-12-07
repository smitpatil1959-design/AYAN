// Recognition vocabulary, not a table of implied electrical interoperability.
// Standard names and physical inlets are deliberately separate concepts.
export const interfaces = [
  ["type1", "Type 1 AC", "vehicle_inlet"],
  ["type2", "Type 2 AC", "vehicle_inlet"],
  ["ccs1", "CCS1", "vehicle_inlet"],
  ["ccs2", "CCS2", "vehicle_inlet"],
  ["chademo", "CHAdeMO", "vehicle_inlet"],
  ["gbt_ac", "GB/T AC", "vehicle_inlet"],
  ["gbt_dc", "GB/T DC", "vehicle_inlet"],
  ["bharat_ac001", "Bharat AC-001 outlet / equipment standard", "outlet"],
  ["bharat_dc001", "Bharat DC-001 equipment standard", "portable_equipment"],
  ["lev_ac", "LEV AC (exact interface required)", "portable_equipment"],
  ["lev_dc", "LEV DC (exact interface required)", "portable_equipment"],
  ["leccs", "LECCS (exact interface required)", "vehicle_inlet"],
  [
    "oem",
    "Manufacturer-specific (exact equipment ID required)",
    "portable_equipment",
  ],
  [
    "portable",
    "Portable equipment (exact supply interface required)",
    "portable_equipment",
  ],
  ["swap", "Battery swapping (ecosystem ID required)", "swap_ecosystem"],
] as const;
export const standardOnlyIds = new Set([
  "bharat_ac001",
  "bharat_dc001",
  "lev_ac",
  "lev_dc",
  "leccs",
  "oem",
  "portable",
  "swap",
]);
export const reasonDescriptions: Record<string, string> = {
  EQUIPMENT_DATA_MISSING:
    "The equipment charging mode or valid capability record is missing.",
  CURRENT_MISMATCH: "The documented current ranges do not overlap.",
  EQUIPMENT_ACCESS_MISSING:
    "An equipment-side access or accessory requirement is not satisfied.",
  MANUFACTURER_RESTRICTION:
    "A documented manufacturer or access restriction is not met.",
  METHOD_MISMATCH: "Charging methods differ.",
  INTERFACE_MISMATCH: "Documented interfaces differ; no adapter is assumed.",
  PROTOCOL_MISMATCH: "No documented common communication protocol.",
  VOLTAGE_MISMATCH: "Documented voltage ranges do not overlap.",
  PHASE_MISMATCH: "No common AC phase capability.",
  FREQUENCY_MISMATCH: "AC frequencies differ.",
  ECOSYSTEM_MISMATCH: "Authorized swapping ecosystems differ.",
  APPROVED_EQUIPMENT_MISSING:
    "Required approved equipment is explicitly absent.",
  UNVERIFIED_INPUT:
    "One or both records lack reviewed, sourced specifications.",
  METHOD_MATCH: "Charging methods match.",
  INTERFACE_MATCH: "Explicit interfaces and interface types match.",
  PROTOCOL_MATCH: "Protocol requirements are satisfied.",
  VOLTAGE_MATCH: "Documented voltage requirements are satisfied.",
  POWER_LIMITED:
    "Power is capped by both sides; this is not a charging-speed prediction.",
  SWAP_MATCH: "Documented authorized ecosystem matches.",
  REQUIREMENTS_MATCH: "Approved-equipment requirements are satisfied.",
  NO_CAPABILITIES: "No vehicle charging capabilities are documented.",
  SAFETY_DATA_MISSING: "Safety-critical details are missing.",
};
