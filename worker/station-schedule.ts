import { createClient } from "@supabase/supabase-js";
import type { Env } from "./env";
import { synchronizeRegion } from "./providers/sync";
import { boundedFetch } from "./bounded-fetch";
export async function runStationSchedule(env: Env["Bindings"]) {
  if (
    env.STATION_SYNC_ENABLED !== "true" ||
    !env.SUPABASE_URL ||
    !env.OCM_API_KEY ||
    !env.SUPABASE_SERVICE_ROLE_KEY
  )
    return { skipped: true, reason: "SCHEDULE_NOT_CONFIGURED" };
  const signal = AbortSignal.timeout(55000);
  const db = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    global: { fetch: boundedFetch(signal) },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await db.rpc("due_charging_sync_regions", {
    p_limit: 4,
  });
  if (error) throw new Error("SYNC_CONFIGURATION_UNAVAILABLE");
  let refreshed = 0,
    failed = 0;
  for (const region of data ?? []) {
    if (signal.aborted) break;
    try {
      await synchronizeRegion(db, env, region, undefined, signal);
      refreshed++;
    } catch {
      failed++;
      console.warn(
        JSON.stringify({ event: "station_sync_failed", region_id: region.id }),
      );
    }
  }
  console.info(
    JSON.stringify({
      event: "station_schedule_completed",
      selected: data?.length ?? 0,
      refreshed,
      failed,
      deadline_reached: signal.aborted,
    }),
  );
  return {
    skipped: false,
    refreshed,
    failed,
    deadline_reached: signal.aborted,
  };
}
