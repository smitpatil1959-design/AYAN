import type { SupabaseClient } from "@supabase/supabase-js";
import type { Env } from "../env";
import { fetchOCM, ProviderError } from "./ocm";
import { boundedFetch } from "../bounded-fetch";
type ProviderRows = Awaited<ReturnType<typeof fetchOCM>>;
export interface Region {
  id: string;
  latitude: number;
  longitude: number;
  radius_km: number;
  source_cursor_at?: string | null;
}
type CacheStore = {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
};
export async function cachedOCM(
  key: string,
  r: Region,
  cache: CacheStore | undefined,
  loader = fetchOCM,
  signal?: AbortSignal,
): Promise<{ records: ProviderRows; cached: boolean; checkpoint: string }> {
  signal?.throwIfAborted();
  const request = new Request(
    "https://ayan-provider-cache.invalid/ocm/v3/" +
      r.id +
      "/" +
      r.latitude +
      "/" +
      r.longitude +
      "/" +
      r.radius_km +
      "/" +
      encodeURIComponent(r.source_cursor_at ?? "full"),
  );
  try {
    const hit = await cache?.match(request);
    if (hit) {
      const body = (await hit.json()) as {
        expires: number;
        records: ProviderRows;
        checkpoint: string;
      };
      if (body.expires > Date.now() && Array.isArray(body.records))
        return {
          records: body.records,
          cached: true,
          checkpoint: body.checkpoint,
        };
    }
  } catch {
    /* Cache failure must not prevent a provider refresh. */
  }
  const checkpoint = new Date().toISOString();
  const records = await loader(
    key,
    r.latitude,
    r.longitude,
    r.radius_km,
    signal ? boundedFetch(signal) : fetch,
    "IN",
    undefined,
    r.source_cursor_at ?? undefined,
  );
  if (cache)
    try {
      await cache.put(
        request,
        new Response(
          JSON.stringify({
            expires: Date.now() + 21600000,
            records,
            checkpoint,
          }),
          {
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": "public,max-age=21600000",
            },
          },
        ),
      );
    } catch {
      /* Database import still succeeds without the cache. */
    }
  return { records, cached: false, checkpoint };
}
export async function synchronizeRegion(
  db: SupabaseClient,
  env: Env["Bindings"],
  r: Region,
  loader = fetchOCM,
  signal?: AbortSignal,
) {
  if (!env.OCM_API_KEY) throw new ProviderError("PROVIDER_NOT_CONFIGURED");
  const provider = await db
    .from("data_providers")
    .select("retry_after_at")
    .eq("id", "ocm")
    .maybeSingle();
  if (provider.error) throw new ProviderError("SYNC_NOT_READY");
  if (
    provider.data?.retry_after_at &&
    Date.parse(provider.data.retry_after_at) > Date.now()
  )
    throw new ProviderError(
      "PROVIDER_RATE_LIMITED",
      Math.ceil((Date.parse(provider.data.retry_after_at) - Date.now()) / 1000),
    );
  const claim = await db.rpc("claim_charging_sync", { p_id: r.id });
  if (claim.error) throw new ProviderError("SYNC_NOT_READY");
  if (!claim.data) throw new ProviderError("SYNC_COOLDOWN", 900);
  try {
    const cache = typeof caches !== "undefined" ? caches.default : undefined;
    const { records, cached, checkpoint } = await cachedOCM(
      env.OCM_API_KEY,
      r,
      cache,
      loader,
      signal,
    );
    const allowed = records.filter((row) => !row.license_review_required);
    const { data, error } = await db.rpc("import_ocm_stations_v2", {
      records: allowed,
    });
    if (error) throw new ProviderError("IMPORT_FAILED");
    const updated = await db
      .from("charging_sync_regions")
      .update({
        last_success_at: new Date().toISOString(),
        source_cursor_at:
          records.length >= 100 ? (r.source_cursor_at ?? null) : checkpoint,
        last_error_code: null,
      })
      .eq("id", r.id);
    if (updated.error) throw new ProviderError("SYNC_TRACKING_FAILED");
    return {
      imported: data,
      withheld_for_license_review: records.length - allowed.length,
      cached,
      bounded_batch: true,
      truncated: records.length >= 100,
    };
  } catch (error) {
    const code =
      error instanceof ProviderError ? error.code : "PROVIDER_UNAVAILABLE";
    await db
      .from("charging_sync_regions")
      .update({ last_error_code: code })
      .eq("id", r.id);
    await db
      .from("data_providers")
      .update({
        last_error_code: code,
        ...(error instanceof ProviderError && error.retryAfter
          ? {
              retry_after_at: new Date(
                Date.now() + error.retryAfter * 1000,
              ).toISOString(),
            }
          : {}),
      })
      .eq("id", "ocm");
    throw error;
  }
}
