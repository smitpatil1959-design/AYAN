import { createClient } from "@supabase/supabase-js";
import type { Env } from "./env";
import { fetchOCM, ProviderError } from "./providers/ocm";
import { fail } from "./errors";
import { boundedFetch } from "./bounded-fetch";
import type { NationalCoveragePage } from "../shared/stations";
const memory = new Map<
  string,
  { expires: number; value: NationalCoveragePage }
>();
const pending = new Map<string, Promise<NationalCoveragePage>>();
/** Bounded public-source cache fill. No account records or client-supplied POIs. */
export async function nationalCoveragePage(
  env: Env["Bindings"],
  after: number,
): Promise<NationalCoveragePage> {
  if (!env.OCM_API_KEY || !env.SUPABASE_SERVICE_ROLE_KEY)
    fail(
      503,
      "COVERAGE_NOT_CONFIGURED",
      "Showing saved locations. Nationwide source updates are not configured yet.",
    );
  const key = env.SUPABASE_URL + ":" + after;
  const hit = memory.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  const running = pending.get(key);
  if (running) return running;
  if (pending.size >= 2)
    fail(
      429,
      "COVERAGE_BUSY",
      "Location updates are busy. Please try again shortly.",
    );
  const task = (async () => {
    const cache = typeof caches !== "undefined" ? caches.default : undefined;
    const request = new Request(
      `https://ayan-provider-cache.invalid/inventory/v1/IN/${encodeURIComponent(env.SUPABASE_URL)}/${after}`,
    );
    try {
      const stored = await cache?.match(request);
      if (stored) {
        const value = (await stored.json()) as NationalCoveragePage;
        if (Date.parse(value.checked_at) > Date.now() - 21600000) return value;
      }
    } catch {
      /* Public cache failure does not prevent a source check. */
    }
    const quota = await env.API_RATE_LIMITER.limit({
      key: "shared-national-coverage",
    });
    if (!quota.success)
      fail(
        429,
        "COVERAGE_BUSY",
        "Location updates are busy. Please try again shortly.",
      );
    const db = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY!, {
      global: { fetch: boundedFetch(AbortSignal.timeout(45000)) },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    const provider = await db
      .from("data_providers")
      .select("retry_after_at")
      .eq("id", "ocm")
      .maybeSingle();
    if (provider.error)
      fail(
        503,
        "COVERAGE_UNAVAILABLE",
        "Showing saved locations. New source information could not be checked.",
      );
    if (
      provider.data?.retry_after_at &&
      Date.parse(provider.data.retry_after_at) > Date.now()
    )
      fail(
        503,
        "COVERAGE_BUSY",
        "Showing saved locations while the source service pauses updates.",
      );
    let count = 0,
      last = after;
    try {
      const rows = await fetchOCM(
        env.OCM_API_KEY!,
        0,
        0,
        0,
        fetch,
        "IN",
        undefined,
        undefined,
        1,
        20000,
        {
          after,
          onPage: (size, id) => {
            count = size;
            last = id;
          },
        },
      );
      const allowed = rows.filter(
        (r) => !r.license_review_required && r.country_code === "IN",
      );
      const imported = allowed.length
        ? await db.rpc("import_ocm_stations_v2", { records: allowed })
        : { data: 0, error: null };
      if (imported.error) throw new Error("Import unavailable");
      const value: NationalCoveragePage = {
        imported: Number(imported.data ?? 0),
        next_after: count === 100 ? last : null,
        complete: count < 100,
        checked_at: new Date().toISOString(),
        message:
          "Open Charge Map source coverage. This is not a complete registry of every Indian charger or a live availability feed.",
      };
      try {
        await cache?.put(
          request,
          Response.json(value, {
            headers: { "Cache-Control": "public,max-age=21600" },
          }),
        );
      } catch {
        /* Memory cache remains available. */
      }
      return value;
    } catch (error) {
      if (error instanceof ProviderError && error.retryAfter > 0) {
        await db
          .from("data_providers")
          .update({
            retry_after_at: new Date(
              Date.now() + Math.min(error.retryAfter, 86400) * 1000,
            ).toISOString(),
            last_error_code: error.code,
          })
          .eq("id", "ocm");
      }
      fail(
        503,
        "COVERAGE_UNAVAILABLE",
        "Nationwide updates paused. Saved locations and city search remain available.",
      );
    }
  })();
  pending.set(key, task);
  try {
    const value = await task;
    memory.set(key, { expires: Date.now() + 21600000, value });
    if (memory.size > 256) memory.delete(memory.keys().next().value!);
    return value;
  } finally {
    pending.delete(key);
  }
}
