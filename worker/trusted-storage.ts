import { createClient } from "@supabase/supabase-js";
import type { Context } from "hono";
import type { Env } from "./env";
import { fail } from "./errors";
import { boundedFetch } from "./bounded-fetch";

/** Only calculated-document writes use this client. Reads and ordinary CRUD retain user RLS. */
export function trustedStorage(c: Context<Env>) {
  if (!c.env.SUPABASE_SERVICE_ROLE_KEY)
    fail(
      503,
      "TRUSTED_STORAGE_NOT_CONFIGURED",
      "Secure saving is not configured. The server administrator must configure the server-only Supabase secret and apply the calculated-storage migration.",
    );
  // Never copy the request Authorization header: it would override the server role.
  return createClient(c.env.SUPABASE_URL, c.env.SUPABASE_SERVICE_ROLE_KEY, {
    global: { fetch: boundedFetch(c.req.raw.signal) },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export function requireVerifiedCalculation(row: {
  calculation_verified_at?: string | null;
}) {
  if (!row.calculation_verified_at)
    fail(
      409,
      "RECALCULATION_REQUIRED",
      "This result predates secure calculation storage. Recalculate the comparison or journey, or generate a new JourneyProof before viewing, exporting or sharing it.",
    );
}
