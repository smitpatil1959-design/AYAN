import type { Variant } from "../../../shared/ev/contracts";

type Reader = <T>(path: string) => Promise<T>;
type Identity = { manufacturer: string; model: string; category_id: string };
const normalize = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
function manufacturerKey(value: string) {
  return normalize(value)
    .replace(/\b(?:motors?|company|limited|ltd|india)\b/g, "")
    .replace(/\s+/g, "")
    .replace(/^mercedesbenz$/, "mercedes")
    .replace(/^atherenergy$/, "ather");
}
function modelKey(model: string, manufacturer: string) {
  let normalized = normalize(model).replace(/\s+/g, "");
  const prefixes = [
    normalize(manufacturer).replace(/\s+/g, ""),
    manufacturerKey(manufacturer),
  ];
  const prefix = prefixes.find(
    (prefix) => prefix && normalized.startsWith(prefix),
  );
  if (prefix) normalized = normalized.slice(prefix.length);
  return normalized.replace(/(?:electric|ev)$/, "");
}

/** Find options for explicit user review; never auto-select charging specifications.
 * Only the existing published catalogue APIs are read. Image aliases are not used.
 */
export async function findReviewedVehicleVersions(
  identity: Identity,
  read: Reader,
): Promise<Variant[]> {
  const brand = manufacturerKey(identity.manufacturer);
  const model = modelKey(identity.model, identity.manufacturer);
  if (!brand || !model || !identity.category_id) return [];
  const query = normalize(identity.manufacturer).split(" ")[0].slice(0, 80);
  const manufacturers = await read<{ id: string; name: string }[]>(
    `/catalog/manufacturers?${new URLSearchParams({ q: query, limit: "50" })}`,
  );
  const matchingBrands = manufacturers
    .filter((row) => manufacturerKey(row.name) === brand)
    .slice(0, 5);
  const modelGroups = await Promise.all(
    matchingBrands.map(async (row) => ({
      manufacturer: row.name,
      models: await read<{ id: string; name: string }[]>(
        `/catalog/models?${new URLSearchParams({ manufacturer_id: row.id, category_id: identity.category_id, limit: "50" })}`,
      ),
    })),
  );
  const matchingModels = modelGroups
    .flatMap((group) =>
      group.models.filter(
        (row) => modelKey(row.name, group.manufacturer) === model,
      ),
    )
    .slice(0, 10);
  const groups = await Promise.all(
    matchingModels.map((row) =>
      read<Variant[]>(
        `/catalog/variants?${new URLSearchParams({ model_id: row.id, limit: "50" })}`,
      ),
    ),
  );
  return [
    ...new Map(
      groups
        .flat()
        .filter(
          (row) =>
            row.verification_status === "verified" &&
            row.verified_at &&
            row.sources?.verified_at &&
            row.category_id === identity.category_id &&
            manufacturerKey(row.manufacturer) === brand &&
            modelKey(row.model, row.manufacturer) === model,
        )
        .map((row) => [row.id, row]),
    ).values(),
  ];
}
