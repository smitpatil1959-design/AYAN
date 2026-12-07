import type { SupabaseClient } from "@supabase/supabase-js";
import { fail } from "./errors";
import {
  indiaStationReference,
  networkCoverageSchema,
} from "../shared/network-coverage";

/** Counts use public inventory only. No service credential or user records. */
export async function networkCoverage(db: SupabaseClient) {
  const unavailable = () =>
    fail(
      503,
      "COVERAGE_UNAVAILABLE",
      "Data coverage could not be checked. Please try again.",
    );
  const siteCount = () =>
    db
      .from("charging_stations")
      .select("id", { count: "exact", head: true })
      .eq("country_code", "IN")
      .is("archived_at", null);
  const snapshot = () =>
    db
      .from("data_providers")
      .select("last_success_at")
      .eq("id", "vdyut")
      .maybeSingle();
  const [inventory, direct, provider] = await Promise.all([
    siteCount(),
    siteCount().eq("source_metadata->operator_feed->>provider", "vdyut"),
    snapshot(),
  ]);
  if (
    inventory.error ||
    direct.error ||
    provider.error ||
    inventory.count === null ||
    direct.count === null
  )
    return unavailable();
  const started = Date.now();
  const at = provider.data?.last_success_at as string | undefined;
  const age = started - Date.parse(at ?? "");
  let reporting = 0,
    available = 0;
  // Directory records never qualify. VDYUT's atomic snapshot is valid for 120s.
  const fresh = !!at && Number.isFinite(age) && age >= 0 && age < 120000;
  if (fresh) {
    const connectors = () =>
      db
        .from("evse_connectors")
        .select("id,station_evses!inner(charging_stations!inner(id))", {
          count: "exact",
          head: true,
        })
        .eq("live_authorized", true)
        .eq("status_ttl_seconds", 120)
        .eq("station_evses.logical_aggregate", false)
        .is("retired_at", null)
        .is("station_evses.charging_stations.archived_at", null)
        .eq("station_evses.charging_stations.country_code", "IN")
        .eq(
          "station_evses.charging_stations.source_metadata->operator_feed->>provider",
          "vdyut",
        )
        .eq("observed_at", at);
    const [known, free] = await Promise.all([
      connectors().in("status", ["AVAILABLE", "UNAVAILABLE"]),
      connectors().eq("status", "AVAILABLE"),
    ]);
    if (
      known.error ||
      free.error ||
      known.count === null ||
      free.count === null
    )
      return unavailable();
    // A feed update between the count queries invalidates their shared snapshot.
    const after = await snapshot();
    if (
      after.error ||
      after.data?.last_success_at !== at ||
      free.count > known.count
    )
      return unavailable();
    if (Date.now() < Date.parse(at) + 120000) {
      reporting = known.count;
      available = free.count;
    }
  }
  const parsed = networkCoverageSchema.safeParse({
    country: "IN",
    checked_at: new Date().toISOString(),
    imported_location_records: inventory.count,
    direct_operator_location_records: direct.count,
    reference: indiaStationReference,
    availability: {
      provider: "VDYUT",
      reporting_connectors: reporting,
      available_connectors: available,
      snapshot_at: fresh ? at : null,
      expires_at: fresh
        ? new Date(Date.parse(at!) + 120000).toISOString()
        : null,
    },
  });
  if (!parsed.success) return unavailable();
  return parsed.data;
}
