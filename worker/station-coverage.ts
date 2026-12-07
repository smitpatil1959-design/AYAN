import { createClient } from "@supabase/supabase-js";
import type { Env } from "./env";
import type { StationQuery } from "../shared/stations";
import { fetchOCM, ProviderError } from "./providers/ocm";
import { synchronizeRegion } from "./providers/sync";

export type Coverage = {
  state: "updated" | "cached" | "unavailable" | "updating";
  message: string;
  imported?: number;
  checked_at?: string;
  limited?: boolean;
};
const inFlight = new Map<string, Promise<Coverage>>();
const recent = new Map<string, { expires: number; value: Coverage }>();

/** Public source cache only. Never writes private user tables or trusts a client role. */
export async function ensureStationCoverage(
  env: Env["Bindings"],
  query: StationQuery,
  signal?: AbortSignal,
): Promise<Coverage | undefined> {
  if (
    query.country !== "IN" ||
    query.offset !== 0 ||
    query.favorites === "true"
  )
    return;
  const point =
    query.lat !== undefined
      ? { lat: query.lat, lon: query.lon! }
      : query.west !== undefined && query.east! > query.west
        ? {
            lat: (query.south! + query.north!) / 2,
            lon: (query.west + query.east!) / 2,
          }
        : null;
  if (
    !point ||
    point.lat < 6 ||
    point.lat > 38 ||
    point.lon < 68 ||
    point.lon > 98
  )
    return;
  if (!env.OCM_API_KEY || !env.SUPABASE_SERVICE_ROLE_KEY)
    return {
      state: "unavailable",
      message:
        "Showing saved locations. The charging-data service is not configured for updates yet.",
    };
  // A coarse source-cache area has no account/device identity or search history.
  const requestedRadius =
    query.west !== undefined
      ? Math.max(
          query.radius,
          Math.hypot(
            (query.north! - query.south!) * 55.6,
            (query.east! - query.west) *
              55.6 *
              Math.cos((point.lat * Math.PI) / 180),
          ),
        )
      : query.radius;
  const lat = Number(point.lat.toFixed(2)),
    lon = Number(point.lon.toFixed(2)),
    radius = Math.min(50, Math.ceil(requestedRadius) + 1);
  const key = `discovery IN ${lat},${lon}/${radius}`;
  const cached = recent.get(key);
  if (cached && cached.expires > Date.now())
    return {
      ...cached.value,
      state: cached.value.state === "updated" ? "cached" : cached.value.state,
    };
  const pending = inFlight.get(key);
  if (pending) return pending;
  if (inFlight.size >= 4)
    return {
      state: "unavailable",
      message:
        "The charging-data service is busy. Showing saved locations; please try again shortly.",
    };
  const task = (async (): Promise<Coverage> => {
    const db = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY!, {
      global: signal
        ? {
            // Allow bounded bookkeeping to record failures after source cancellation.
            fetch: (input, init) =>
              fetch(input, {
                ...init,
                signal: init?.signal
                  ? AbortSignal.any([AbortSignal.timeout(5000), init.signal])
                  : AbortSignal.timeout(5000),
              }),
          }
        : undefined,
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    try {
      let { data: region, error } = await db
        .from("charging_sync_regions")
        .select("*")
        .eq("name", key)
        .maybeSingle();
      if (error) throw new ProviderError("SYNC_NOT_READY");
      if (!region) {
        const inserted = await db.from("charging_sync_regions").upsert(
          {
            name: key,
            latitude: lat,
            longitude: lon,
            radius_km: radius,
            enabled: false,
            refresh_seconds: 21600,
          },
          { onConflict: "name", ignoreDuplicates: true },
        );
        if (inserted.error) throw new ProviderError("SYNC_NOT_READY");
        const read = await db
          .from("charging_sync_regions")
          .select("*")
          .eq("name", key)
          .single();
        if (read.error || !read.data) throw new ProviderError("SYNC_NOT_READY");
        region = read.data;
      }
      if (
        region.last_success_at &&
        Date.parse(region.last_success_at) > Date.now() - 21600000
      )
        return {
          state: "cached",
          checked_at: region.last_success_at,
          message:
            "Locations from Open Charge Map. Availability and prices need operator confirmation.",
          limited: requestedRadius > 49,
        };
      // A transient transport failure can retry after one minute. Successful
      // areas retain the six-hour cache; explicit provider backoff is still honored.
      if (
        region.last_attempt_at &&
        Date.parse(region.last_attempt_at) < Date.now() - 60000 &&
        [
          "PROVIDER_TIMEOUT",
          "PROVIDER_CONNECTION_FAILED",
          "PROVIDER_DNS_ERROR",
        ].includes(region.last_error_code)
      ) {
        await db
          .from("charging_sync_regions")
          .update({ last_attempt_at: null })
          .eq("id", region.id)
          .eq("last_attempt_at", region.last_attempt_at);
      }
      const result = await synchronizeRegion(
        db,
        env,
        region,
        (key, lat, lon, radius, fetcher, country, pause, modifiedSince) =>
          fetchOCM(
            key,
            lat,
            lon,
            radius,
            signal
              ? (input, init) =>
                  (fetcher ?? fetch)(input, {
                    ...init,
                    signal: init?.signal
                      ? AbortSignal.any([signal, init.signal])
                      : signal,
                  })
              : fetcher,
            country,
            pause,
            modifiedSince,
            1,
            20000,
          ),
      );
      return {
        state: "updated",
        imported: result.imported ?? 0,
        checked_at: new Date().toISOString(),
        limited: result.truncated || requestedRadius > 49,
        message:
          "Locations updated from Open Charge Map. Live availability is not confirmed.",
      };
    } catch (error) {
      const code =
        error instanceof ProviderError ? error.code : "SOURCE_UNAVAILABLE";
      return code === "SYNC_COOLDOWN"
        ? {
            state: "updating",
            message:
              "Charging locations are being updated. Showing saved results; search again shortly.",
          }
        : {
            state: "unavailable",
            message:
              "New charging locations could not be checked right now. Showing saved results; please try again.",
          };
    }
  })();
  inFlight.set(key, task);
  try {
    const value = await task;
    recent.set(key, {
      expires:
        Date.now() +
        (["cached", "updated"].includes(value.state) ? 21600000 : 60000),
      value,
    });
    if (recent.size > 128) recent.delete(recent.keys().next().value!);
    return value;
  } finally {
    inFlight.delete(key);
  }
}
