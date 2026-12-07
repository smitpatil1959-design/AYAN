import type { Station, StationPin } from "../../../shared/stations";
import type { StationPage } from "../stations/data";

export type RouteStationInfo = Pick<
  Station,
  | "id"
  | "name"
  | "latitude"
  | "longitude"
  | "operator_name"
  | "address"
  | "city"
  | "connectors"
  | "source_equipment"
  | "source_reported_status"
>;
type Progress = {
  checked: number;
  observed: StationPin[];
  details: RouteStationInfo[];
};
function pause(signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, 1000);
    signal.addEventListener("abort", finish, { once: true });
    if (signal.aborted) finish();
  });
}

/** Existing public geographic discovery endpoint; no private vehicle data sent. */
export async function loadRouteChargerCoverage(
  samples: { lat: number; lon: number }[],
  signal: AbortSignal,
  read: (path: string, signal: AbortSignal) => Promise<StationPage>,
  onProgress: (value: Progress) => void,
  wait = pause,
) {
  let failed = 0,
    limited = samples.length > 12,
    checked = 0;
  const observed: StationPin[] = [];
  const details = new Map<string, RouteStationInfo>();
  const areas = samples.slice(0, 12);
  const checkAbort = () => {
    if (signal.aborted) throw new DOMException("Route changed", "AbortError");
  };
  for (let i = 0; i < areas.length; i += 2) {
    checkAbort();
    const batch = await Promise.allSettled(
      areas.slice(i, i + 2).map((p) =>
        read(
          "/stations?" +
            new URLSearchParams({
              country: "IN",
              lat: String(p.lat),
              lon: String(p.lon),
              radius: "50",
              limit: "50",
            }),
          signal,
        ),
      ),
    );
    checkAbort();
    for (const item of batch) {
      checked++;
      if (item.status === "rejected") {
        failed++;
        continue;
      }
      const page = item.value;
      for (const station of page.stations)
        details.set(station.id, {
          id: station.id,
          name: station.name,
          latitude: station.latitude,
          longitude: station.longitude,
          operator_name: station.operator_name ?? null,
          address: station.address ?? null,
          city: station.city ?? null,
          connectors: (station.connectors ?? []).map((c) => ({
            id: c.id,
            interface_id: c.interface_id,
            mode: c.mode,
            power_kw: c.power_kw,
            status: c.status,
            observed_at: c.observed_at,
            live_authorized: c.live_authorized,
            status_ttl_seconds: c.status_ttl_seconds,
            capability: null,
          })),
          source_equipment: station.source_equipment?.map((c) => ({
            id: c.id,
            label: c.label,
            mode: c.mode,
            power_kw: c.power_kw,
            quantity: c.quantity,
            reported_status: c.reported_status,
          })),
          source_reported_status: station.source_reported_status,
        });
      if (["unavailable", "updating"].includes(page.coverage?.state ?? ""))
        failed++;
      if (
        page.coverage?.limited ||
        page.pagination.next_offset !== null ||
        page.pagination.scan_limited
      )
        limited = true;
      observed.push(
        ...page.stations.map(({ id, name, latitude, longitude }) => ({
          id,
          name,
          latitude,
          longitude,
        })),
      );
    }
    onProgress({
      checked,
      observed: [...observed],
      details: [...details.values()],
    });
    if (i + 2 < areas.length) await wait(signal);
  }
  checkAbort();
  return { failed, limited, checked, observed, details: [...details.values()] };
}
