import { vehicleDatabase } from "./vehicleImages";
import type { EVVehicleEntry } from "./vehicleImages";

/** Display identity only. Never supplies battery or charging specifications. */
export type VehiclePhotoIdentity = {
  manufacturer?: string | null;
  model?: string | null;
  category_id?: string | null;
  catalog?: {
    manufacturer?: string | null;
    model?: string | null;
    category_id?: string | null;
  } | null;
};

function words(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(?:19|20)\d{2}\b/g, " ")
    .replace(/\d+(?:\.\d+)?\s*(?:kwh|kw|wh|ah|km)\b/g, " ")
    .replace(/kwh\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}
const compact = (value: string) =>
  words(value)
    .replace(/\b(?:electric|ev)\b/g, "")
    .replace(/\s+/g, "")
    .replace(/(?:electric|ev)$/, "");
const brandAliases: Record<string, string[]> = {
  Tata: ["Tata Motors"],
  MG: ["MG Motor", "Morris Garages"],
  Mercedes: ["Mercedes Benz"],
  Ather: ["Ather Energy"],
  "Hero Electric": ["Hero", "Hero Lectro", "Vida"],
  "Euler Motors": ["Euler"],
  "Switch Mobility": ["Switch"],
  "Harley-Davidson": ["Harley Davidson", "LiveWire"],
};
const brands = [...new Set(vehicleDatabase.map((v) => v.manufacturer))];
const brandKey = (value: string) =>
  compact(value).replace(/(?:(?:motors?|limited|ltd|company|india))+$/g, "");
function identifyBrand(value: string) {
  const key = brandKey(value);
  return brands.find((brand) =>
    [brand, ...(brandAliases[brand] ?? [])].some(
      (alias) => brandKey(alias) === key,
    ),
  );
}
function modelKey(value: string, brand: string) {
  let key = compact(value);
  const prefixes = [brand, ...(brandAliases[brand] ?? [])]
    .map(compact)
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  // Previous picker versions could repeat the manufacturer in the saved model.
  for (let i = 0; i < 3; i++) {
    const prefix = prefixes.find((prefix) => key.startsWith(prefix));
    if (!prefix) break;
    key = key.slice(prefix.length);
  }
  return key;
}
const aliases: Record<string, string[]> = {
  "tata-nexon-ev": ["Nexon", "Nexon EV Max", "Nexon EV Prime"],
  "tvs-iqube": ["iQube"],
  "tvs-iqube-st": ["iQube ST"],
  "mahindra-be-6e": ["BE 6", "BE 6e"],
  "ather-rizta": ["Rizta Z"],
  "mini-cooper-se": ["Cooper SE"],
};
const familyForCategory: Record<string, string> = {
  bicycle: "two_wheeler",
  scooter: "two_wheeler",
  motorcycle: "two_wheeler",
  rickshaw: "three_wheeler",
  passenger_auto: "three_wheeler",
  cargo_three_wheeler: "three_wheeler",
  hatchback: "four_wheeler",
  sedan: "four_wheeler",
  suv: "four_wheeler",
  mpv: "four_wheeler",
  taxi: "four_wheeler",
  bus: "commercial",
  truck: "commercial",
  van: "commercial",
  delivery_van: "commercial",
  other_commercial: "commercial",
};

function matchIdentity(
  identity: VehiclePhotoIdentity,
): EVVehicleEntry | undefined {
  if (!identity.model?.trim()) return undefined;
  const brand = identifyBrand(identity.manufacturer ?? "");
  const manufacturer = words(identity.manufacturer ?? "");
  if (
    !brand &&
    manufacturer &&
    !/^(unknown|other|others|custom|user supplied)$/.test(manufacturer)
  )
    return undefined;
  const family = familyForCategory[identity.category_id ?? ""];
  const matches = vehicleDatabase.filter((entry) => {
    if (!entry.imageUrl || (brand && brand !== entry.manufacturer))
      return false;
    if (
      family &&
      identity.category_id !== entry.category &&
      family !== entry.family
    )
      return false;
    const key = modelKey(identity.model!, entry.manufacturer);
    if (
      !brand &&
      key.length < 4 &&
      !compact(identity.model!).startsWith(compact(entry.manufacturer))
    )
      return false;
    return [entry.name, ...(aliases[entry.id] ?? [])].some(
      (name) => modelKey(name, entry.manufacturer) === key,
    );
  });
  // Ambiguity stays unknown. Never substitute the first car in a category.
  return matches.length === 1 ? matches[0] : undefined;
}

export function resolveVehiclePhoto(
  vehicle: VehiclePhotoIdentity | null | undefined,
): EVVehicleEntry | undefined {
  if (!vehicle) return undefined;
  const direct = matchIdentity(vehicle);
  if (direct) return direct;
  // A linked reviewed variant has its own model identity, independent of nicknames.
  if (vehicle.catalog) return matchIdentity(vehicle.catalog);
  return undefined;
}
