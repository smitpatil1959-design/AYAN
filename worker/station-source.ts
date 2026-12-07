import type { Env } from "./env";
import type { Station } from "../shared/stations";
import { readSourceFacts } from "../shared/station-facts";
import { fetchOCM } from "./providers/ocm";

type Row = ReturnType<typeof import("./providers/ocm").normalizeOCM>[number];
type Entry = {
  expires: number;
  checked: string | null;
  row: Row | null;
  unavailable?: boolean;
};
const cache = new Map<string, Entry>();
const pending = new Map<string, Promise<Entry>>();

/** Read-only directory enrichment. It never creates live observations or reviewed specs. */
export async function stationSourceDetails(
  env: Env["Bindings"],
  station: Station,
): Promise<Station> {
  if (station.operator_feed)
    return {
      ...station,
      source_checked_at: station.operator_feed.snapshot_at,
      source_refresh_state:
        Date.now() - Date.parse(station.operator_feed.snapshot_at) < 120000
          ? "cached"
          : "unavailable",
    };
  const match =
    /^https:\/\/openchargemap\.org\/site\/poi\/details\/(\d{1,16})$/.exec(
      station.source_url,
    );
  if (!match || !env.OCM_API_KEY)
    return { ...station, source_refresh_state: "not_connected" };
  const sourceId = Number(match[1]);
  if (!Number.isSafeInteger(sourceId) || sourceId <= 0)
    return { ...station, source_refresh_state: "unavailable" };
  const key = `${env.SUPABASE_URL}:${sourceId}`;
  let entry = cache.get(key);
  const cached = !!entry && entry.expires > Date.now();
  if (!cached) {
    let task = pending.get(key);
    if (!task && pending.size >= 4)
      return { ...station, source_refresh_state: "unavailable" };
    if (!task) {
      const previous = entry;
      task = (async (): Promise<Entry> => {
        try {
          const quota = await env.API_RATE_LIMITER.limit({
            key: "shared-station-source-details",
          });
          if (!quota.success) throw new Error("Source busy");
          const rows = await fetchOCM(
            env.OCM_API_KEY!,
            station.latitude,
            station.longitude,
            1,
            fetch,
            station.country_code,
            undefined,
            undefined,
            1,
            6000,
            undefined,
            sourceId,
          );
          const row = rows.find(
            (value) => value.provider_station_id === String(sourceId),
          );
          if (
            !row ||
            row.license_review_required ||
            row.country_code !== station.country_code ||
            Math.hypot(
              row.latitude - station.latitude,
              row.longitude - station.longitude,
            ) > 0.02
          )
            throw new Error("Source identity or licence not established");
          return {
            row,
            checked: new Date().toISOString(),
            expires: Date.now() + 300000,
          };
        } catch {
          return {
            row: previous?.row ?? null,
            checked: previous?.checked ?? null,
            expires: Date.now() + 30000,
            unavailable: true,
          };
        }
      })();
      pending.set(key, task);
    }
    try {
      entry = await task;
      cache.set(key, entry);
      if (cache.size > 256) cache.delete(cache.keys().next().value!);
    } finally {
      if (pending.get(key) === task) pending.delete(key);
    }
  }
  if (
    !entry?.row ||
    entry.row.country_code !== station.country_code ||
    Math.hypot(
      entry.row.latitude - station.latitude,
      entry.row.longitude - station.longitude,
    ) > 0.02
  )
    return { ...station, source_refresh_state: "unavailable" };
  const row = entry.row;
  const facts = readSourceFacts(row.source_metadata);
  return {
    ...station,
    operator_name: row.operator_name ?? station.operator_name,
    operator_website: row.operator_website ?? station.operator_website,
    address: row.address ?? station.address,
    city: row.city ?? station.city,
    region: row.region ?? station.region,
    postal_code: row.postal_code ?? station.postal_code,
    source_contact_phone: facts.contact_phone,
    source_related_url: facts.related_url,
    source_reported_status: facts.reported_status,
    source_number_of_points: facts.number_of_points,
    source_membership_required: facts.membership_required,
    source_equipment: facts.connection_details,
    source_price_note: row.source_metadata.price_note,
    source_access_note: row.source_metadata.access_note,
    instructions: row.instructions ?? station.instructions,
    source_updated_at: row.source_updated_at ?? station.source_updated_at,
    source_checked_at: entry.checked,
    source_refresh_state: entry.unavailable
      ? "unavailable"
      : cached
        ? "cached"
        : "updated",
  };
}
