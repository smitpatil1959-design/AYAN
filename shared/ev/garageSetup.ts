import { z } from "zod";
import identities from "./vehicleModels.json" with { type: "json" };
import type { GarageVehicle, Variant } from "./contracts";
import { referencesForVehicle } from "./manufacturerSpecifications";

/** Identity only. Specification coverage is checked independently for every version. */
export const garageModels = identities;
export const setupSchema = z
  .object({
    nickname: z.string().trim().max(80).default(""),
    model_year: z.number().int().min(1900).max(2100),
    version_id: z.string().min(1).max(120),
  })
  .strict();
export const setupCreateSchema = setupSchema.extend({
  model_id: z.string().min(1).max(100),
});
const normalize = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const brandKey = (value: string) =>
  normalize(value.replace(/\b(?:motors?|company|limited|ltd|india)\b/gi, ""))
    .replace(/^mercedesbenz$/, "mercedes")
    .replace(/^atherenergy$/, "ather");
export function sameCatalogModel(
  identity: { manufacturer: string; model: string; category_id: string },
  variant: Variant,
) {
  const key = (model: string, make: string) => {
    let result = normalize(model);
    const prefix = [normalize(make), brandKey(make)].find(
      (prefix) => prefix && result.startsWith(prefix),
    );
    if (prefix) result = result.slice(prefix.length);
    return result.replace(/(electric|ev)$/, "");
  };
  return (
    brandKey(identity.manufacturer) === brandKey(variant.manufacturer) &&
    key(identity.model, identity.manufacturer) ===
      key(variant.model, variant.manufacturer) &&
    identity.category_id === variant.category_id
  );
}
export function validVariantYear(variant: Variant, year: number) {
  return (
    (variant.year_from == null || year >= variant.year_from) &&
    (variant.year_to == null || year <= variant.year_to)
  );
}
export function setupReference(
  identity: Pick<GarageVehicle, "manufacturer" | "model" | "category_id">,
  id: string,
) {
  return referencesForVehicle(identity).find((r) => `reference:${r.id}` === id);
}
