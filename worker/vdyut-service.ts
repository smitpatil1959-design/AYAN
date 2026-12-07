import { createClient } from "@supabase/supabase-js";
import type { Env } from "./env";
import { boundedFetch } from "./bounded-fetch";
import { fetchVdyut } from "./providers/vdyut";

type State = {
  state: "updated" | "cached" | "unavailable";
  checked_at?: string;
  imported?: number;
};
const recent = new Map<string, { expires: number; value: State }>();
const pending = new Map<string, Promise<State>>();
/** Provider-wide lease is persisted in SQL so separate isolates cannot poll without limit. */
export async function refreshVdyut(
  env: Env["Bindings"],
): Promise<State | undefined> {
  if (
    env.VDYUT_FEED_ENABLED !== "true" ||
    !env.SUPABASE_URL ||
    !env.SUPABASE_SERVICE_ROLE_KEY
  )
    return;
  const key = env.SUPABASE_URL;
  const saved = recent.get(key);
  if (saved && saved.expires > Date.now()) return saved.value;
  if (pending.has(key)) return pending.get(key)!;
  const task = (async (): Promise<State> => {
    const db = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY!, {
      global: { fetch: boundedFetch(AbortSignal.timeout(18000), 6000) },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    try {
      const claim = await db.rpc("claim_vdyut_refresh");
      if (claim.error) throw Error("VDYUT_NOT_READY");
      if (!claim.data) {
        const result = await db
          .from("data_providers")
          .select("last_success_at,last_error_code")
          .eq("id", "vdyut")
          .maybeSingle();
        return !result.error &&
          result.data?.last_success_at &&
          !result.data.last_error_code
          ? { state: "cached", checked_at: result.data.last_success_at }
          : { state: "unavailable" };
      }
      const snapshot = await fetchVdyut();
      const result = await db.rpc("import_vdyut_feed", {
        p_snapshot: snapshot,
      });
      if (result.error) throw Error("VDYUT_IMPORT_FAILED");
      return {
        state: "updated",
        checked_at: snapshot.observed_at,
        imported: result.data ?? 0,
      };
    } catch {
      try {
        await db
          .from("data_providers")
          .update({ last_error_code: "FEED_UNAVAILABLE" })
          .eq("id", "vdyut");
      } catch {
        /* Keep the last observations and their original expiry. */
      }
      return { state: "unavailable" };
    }
  })();
  pending.set(key, task);
  try {
    const value = await task;
    recent.set(key, {
      value,
      expires: Date.now() + (value.state === "unavailable" ? 15000 : 60000),
    });
    if (recent.size > 16) recent.delete(recent.keys().next().value!);
    return value;
  } finally {
    pending.delete(key);
  }
}
