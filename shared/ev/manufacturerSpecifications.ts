import { specsSchema } from "./contracts";
import type { GarageVehicle, Specs } from "./contracts";
import { additionalManufacturerSpecifications } from "./manufacturerSpecificationsIndia";

/** Published reference data, not vehicle telemetry or reviewed electrical compatibility.
 * A model name never selects a battery version automatically. Owners must confirm it.
 * Dates describe our source check, not a manufacturer model-year guarantee.
 */
export interface ManufacturerSpecification {
  id: string;
  manufacturer: string;
  model: string;
  version: string;
  family: string;
  modelAliases?: string[];
  manufacturerAliases?: string[];
  categoryIds?: string[];
  batteryKwh: number;
  rangeKm: number;
  cycle: string;
  configuration: string;
  charging: string;
  chargingTime: string;
  publisher: string;
  url: string;
  checkedOn: string;
  applicability: string;
}
const tata =
  "https://ev.tatamotors.com/content/dam/tml/ev/products/nexon/year-2024/ev/promoting-vc/brochure/nexon-ev-mr-and-45-brochure.pdf";
const tvs =
  "https://www.tvsmotor.com/electric-scooters/tvs-iqube/variant-comparison";
export const manufacturerSpecifications: readonly ManufacturerSpecification[] =
  [
    {
      id: "tata-nexon-45-original-4608-brochure",
      manufacturer: "Tata",
      model: "Nexon EV",
      version: "45 · 46.08 kWh (earlier brochure)",
      family: "nexon",
      batteryKwh: 46.08,
      rangeKm: 489,
      cycle: "MIDC Part 1 + Part 2",
      configuration:
        "Nexon.ev 45 · original brochure · 46.08 kWh · liquid cooled",
      charging: "CCS2 · AC and DC charging",
      chargingTime: "40 min · 10–80% · 60 kW DC charger",
      publisher: "Tata Motors",
      url: "https://ev.tatamotors.com/content/dam/tml/ev/products/nexon/year-2023/ev/promoting-vc/brochure/nexon-ev-45-brochure.pdf",
      checkedOn: "2026-12-02",
      applicability:
        "India · earlier Nexon.ev 45 brochure explicitly listing a 46.08 kWh battery. Choose only if your vehicle documents use this specification, rather than the later MR & 45 brochure listing 45 kWh.",
    },
    ...(
      [
        ["30", 30, 275, "56 min · 10–80% · 50 kW DC charger"],
        ["45", 45, 489, "40 min · 10–80% · 60 kW DC charger"],
      ] as const
    ).map(([pack, batteryKwh, rangeKm, chargingTime]) => ({
      id: `tata-nexon-${pack}-mr45-brochure`,
      manufacturer: "Tata",
      model: "Nexon EV",
      version: pack === "30" ? "MR · 30 kWh" : "45 · 45 kWh",
      family: "nexon" as const,
      batteryKwh,
      rangeKm,
      cycle: "MIDC Part 1 + Part 2",
      configuration: `Nexon.ev ${pack} kWh · MR & 45 brochure · liquid cooled`,
      charging: "CCS2 · AC and DC charging",
      chargingTime,
      publisher: "Tata Motors",
      url: tata,
      checkedOn: "2026-12-02",
      applicability:
        "India · MR & 45 brochure specification. Earlier Nexon EV / Prime / Max / 40.5 kWh and documents quoting 46.08 kWh require their own reference. Confirm your vehicle document matches this battery specification.",
    })),
    ...(
      [
        ["23", "iQube 2.3 kWh", 2.3, 114, "2 h 25 min"],
        ["31", "iQube 3.1 kWh", 3.1, 123, "3 h 30 min"],
        ["35", "iQube 3.5 kWh", 3.5, 145, "3 h 45 min"],
        ["millionr", "iQube MillionR Edition", 3.5, 145, "3 h 45 min"],
        ["s47", "iQube S 4.7 kWh", 4.7, 175, "3 h 15 min"],
        ["st53", "iQube ST 5.3 kWh", 5.3, 212, "4 h"],
        ["st53-auto", "iQube ST (Android Auto) 5.3 kWh", 5.3, 212, "4 h"],
      ] as const
    ).map(([key, version, batteryKwh, rangeKm, time]) => ({
      id: `tvs-iqube-${key}-comparison`,
      manufacturer: "TVS",
      model: "iQube",
      version,
      family: "iqube" as const,
      batteryKwh,
      rangeKm,
      cycle: "IDC",
      configuration: `${version} · installed lithium-ion capacity`,
      charging: "TVS offboard portable charger",
      chargingTime: `${time} · 10–80% · manufacturer test conditions`,
      publisher: "TVS Motor",
      url: tvs,
      checkedOn: "2026-12-02",
      applicability:
        "India · listed comparison-page version. Earlier 2.2 kWh, S 3.5 kWh and ST 5.1 kWh versions require their own reference. Installed and certified capacity are distinct; neither is assumed to be usable capacity.",
    })),
    ...additionalManufacturerSpecifications,
  ];
type Identity = Pick<GarageVehicle, "manufacturer" | "model" | "category_id">;
const normalized = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
export function referencesForVehicle(vehicle: Identity) {
  const make = normalized(vehicle.manufacturer),
    model = normalized(vehicle.model);
  // Older personal entries sometimes put a year in the manufacturer field.
  const legacyYear = /^(19|20)\d{2}$/.test(make);
  return manufacturerSpecifications.filter((r) =>
    r.family === "nexon"
      ? (make === "tata" || make === "tatamotors") &&
        /^(tata)?nexon(ev)?$/.test(model) &&
        ["suv", "taxi"].includes(vehicle.category_id)
      : r.family === "iqube"
        ? (make === "tvs" || make === "tvsmotor" || legacyYear) &&
          /^(tvs)?iqube(st|s)?(kwh)?$/.test(model) &&
          vehicle.category_id === "scooter" &&
          (!/iqubest/.test(model) || r.version.startsWith("iQube ST")) &&
          (!/iqubes(?!t)/.test(model) || r.version.startsWith("iQube S "))
        : [r.manufacturer, ...(r.manufacturerAliases ?? [])].some(
            (alias) => make === normalized(alias),
          ) &&
          [r.model, ...(r.modelAliases ?? [])].some(
            (alias) => normalized(alias) === model,
          ) &&
          !!r.categoryIds?.includes(vehicle.category_id),
  );
}
export function effectiveVehicleSpecs(
  vehicle: Pick<GarageVehicle, "specs" | "catalog">,
): Specs {
  const fallback = vehicle.catalog?.specs;
  const personal = vehicle.specs;
  // Personal pack changes must not inherit measurements for a different catalog pack.
  if (
    personal.battery_nominal_kwh != null &&
    fallback?.battery_nominal_kwh != null &&
    personal.battery_nominal_kwh !== fallback.battery_nominal_kwh
  )
    return specsSchema.parse(personal);
  const merged = Object.fromEntries(
    Object.keys(specsSchema.parse({})).map((key) => {
      const k = key as keyof Specs;
      return [k, vehicle.specs[k] ?? fallback?.[k] ?? null];
    }),
  );
  if (
    personal.battery_usable_kwh != null &&
    merged.battery_nominal_kwh != null &&
    personal.battery_usable_kwh > Number(merged.battery_nominal_kwh)
  )
    merged.battery_nominal_kwh = null;
  if (personal.range_km != null) merged.range_cycle = personal.range_cycle;
  return specsSchema.parse(merged);
}
/** A value match is deliberately labelled a match, never proof of provenance/ownership. */
export function matchingManufacturerSpecification(
  vehicle: Identity & Pick<GarageVehicle, "specs" | "catalog_variant_id">,
) {
  if (vehicle.catalog_variant_id) return undefined;
  return referencesForVehicle(vehicle).find(
    (r) =>
      vehicle.specs.battery_nominal_kwh === r.batteryKwh &&
      vehicle.specs.range_km === r.rangeKm &&
      vehicle.specs.range_cycle === r.cycle &&
      vehicle.specs.battery_configuration === r.configuration,
  );
}
export function applyManufacturerSpecification(
  current: Specs,
  reference: ManufacturerSpecification,
): Specs {
  const packChanged = current.battery_nominal_kwh !== reference.batteryKwh;
  return specsSchema.parse({
    ...current,
    battery_nominal_kwh: reference.batteryKwh,
    range_km: reference.rangeKm,
    range_cycle: reference.cycle,
    battery_configuration: reference.configuration,
    // Never infer a usable pack or consumption from installed capacity / test-cycle range.
    ...(packChanged
      ? {
          battery_usable_kwh: null,
          energy_kwh_per_100km: null,
          removable: null,
          swappable: null,
        }
      : {}),
  });
}
