import { z } from "zod";
import { interfaces } from "./ev/knowledge";
import { operationalStatus } from "./stations";
import type { Station } from "./stations";

const text = z.string().trim().min(1).max(300).nullish().catch(null);
export const equipmentFact = z.object({
  id: z.string().min(1).max(80),
  label: text,
  mode: z.enum(["AC", "DC", "SWAP"]).nullable().catch(null),
  power_kw: z.number().finite().positive().max(10000).nullable().catch(null),
  quantity: z.number().int().positive().max(10000).nullable().catch(null),
  reported_status: text,
});
export type EquipmentFact = z.infer<typeof equipmentFact>;
/** Directory updates cannot replace live observations, reviewed equipment or favorites. */
export function mergeSourceDetails(
  base: Station,
  source?: Station | null,
): Station {
  if (!source || source.id !== base.id) return base;
  const fields = [
    "operator_name",
    "operator_website",
    "address",
    "city",
    "region",
    "postal_code",
    "instructions",
    "source_contact_phone",
    "source_related_url",
    "source_reported_status",
    "source_number_of_points",
    "source_membership_required",
    "source_equipment",
    "source_price_note",
    "source_access_note",
    "source_updated_at",
    "source_checked_at",
    "source_refresh_state",
  ] as const;
  return {
    ...base,
    ...Object.fromEntries(
      fields
        .filter((key) => Object.hasOwn(source, key))
        .map((key) => [key, source[key]]),
    ),
  };
}
export const sourceFacts = z.object({
  contact_phone: text,
  related_url: text,
  reported_status: text,
  number_of_points: z
    .number()
    .int()
    .positive()
    .max(10000)
    .nullish()
    .catch(null),
  membership_required: z.boolean().nullish().catch(null),
  connection_details: z.array(equipmentFact).max(100).catch([]).default([]),
});
export function readSourceFacts(metadata: unknown) {
  const parsed = sourceFacts.parse(
    metadata && typeof metadata === "object" && !Array.isArray(metadata)
      ? metadata
      : {},
  );
  return {
    ...parsed,
    connection_details: [
      ...new Map(
        parsed.connection_details.map((item) => [item.id, item]),
      ).values(),
    ],
  };
}
export function equipmentFor(
  station: Pick<Station, "source_equipment" | "connectors">,
): EquipmentFact[] {
  if (station.source_equipment?.length) return station.source_equipment;
  return (station.connectors ?? []).map((connector) => ({
    id: connector.id,
    label:
      interfaces.find(([id]) => id === connector.interface_id)?.[1] ??
      connector.interface_id,
    mode: connector.mode,
    power_kw: connector.power_kw,
    quantity: null,
    reported_status: null,
  }));
}
export function equipmentLabel(item: EquipmentFact) {
  return [
    item.label ||
      (item.mode ? `${item.mode} connector` : "Connector details pending"),
    item.power_kw ? `${item.power_kw} kW` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
export function phoneLink(value?: string | null) {
  if (!value || !/^\+?[\d\s().-]{7,30}$/.test(value)) return null;
  const digits = value.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  return `tel:${value.startsWith("+") ? "+" : ""}${digits}`;
}
export function liveStationStatus(
  station: Pick<Station, "connectors">,
  now = Date.now(),
) {
  const connectors = station.connectors ?? [];
  const states = connectors.map((connector) =>
    operationalStatus(connector, now),
  );
  if (states.includes("AVAILABLE"))
    return { live: true, label: "Live availability reported" };
  if (states.length && states.every((value) => value === "UNAVAILABLE"))
    return { live: true, label: "Live feed reports unavailable" };
  return {
    live: false,
    label: connectors.some((connector) => connector.live_authorized)
      ? "Live update unavailable or expired"
      : "Live availability not connected",
  };
}
