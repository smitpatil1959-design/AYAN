import { createClient } from "@supabase/supabase-js";
import type { Context } from "hono";
import type { Env } from "./env";
import { boundedFetch } from "./bounded-fetch";
import { fail } from "./errors";
import { readRoles } from "./middleware/auth";

/** Additional freshness check only. authenticate/getUser MUST validate this token first.
 * Refreshing an old session's token is not a new password/OAuth authentication.
 */
export function recentlyAuthenticated(
  token: string,
  userId: string,
  now = Date.now(),
) {
  try {
    const part = token.split(".")[1];
    if (!part || part.length > 20000) return false;
    const claims = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")));
    return (
      claims.sub === userId &&
      claims.is_anonymous !== true &&
      typeof claims.session_id === "string" &&
      Array.isArray(claims.amr) &&
      claims.amr.some(
        (entry: { method?: unknown; timestamp?: unknown }) =>
          ["password", "oauth", "otp"].includes(String(entry?.method)) &&
          typeof entry?.timestamp === "number" &&
          Number.isFinite(entry.timestamp) &&
          now / 1000 - entry.timestamp >= -30 &&
          now / 1000 - entry.timestamp <= 300,
      )
    );
  } catch {
    return false;
  }
}
export async function deleteOwnAccount(c: Context<Env>) {
  const user = c.get("user"),
    token = c.req.header("Authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (user.is_anonymous || !recentlyAuthenticated(token, user.id))
    fail(
      403,
      "FRESH_AUTH_REQUIRED",
      "Sign out and sign in again before deleting your account. Then confirm deletion in Settings within five minutes.",
    );
  if (
    (await readRoles(c.get("db"), user.id)).includes("platform_administrator")
  )
    fail(
      409,
      "ADMIN_TRANSFER_REQUIRED",
      "Administrator accounts require an ownership review before deletion. No data was deleted.",
    );
  if (!c.env.SUPABASE_SERVICE_ROLE_KEY)
    fail(
      503,
      "ACCOUNT_DELETION_NOT_CONFIGURED",
      "Account deletion is awaiting secure server configuration.",
    );
  const admin = createClient(
    c.env.SUPABASE_URL,
    c.env.SUPABASE_SERVICE_ROLE_KEY,
    {
      global: { fetch: boundedFetch(c.req.raw.signal) },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );
  // Stop refresh sessions first. Access JWTs remain finite-lived, so the normal
  // backend also checks getUser on every request; owned rows cascade on hard delete.
  const signedOut = await admin.auth.admin.signOut(token, "global");
  if (signedOut.error)
    fail(
      503,
      "ACCOUNT_DELETION_UNAVAILABLE",
      "Your sessions could not be revoked. No account deletion was requested.",
    );
  const deleted = await admin.auth.admin.deleteUser(user.id, false);
  if (deleted.error)
    fail(
      503,
      "ACCOUNT_DELETION_UNAVAILABLE",
      "Your account could not be deleted. Sign in again and retry or contact AYAN support.",
    );
  return { deleted: true };
}
