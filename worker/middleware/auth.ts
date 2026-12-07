import { createClient } from "@supabase/supabase-js";
import { createMiddleware } from "hono/factory";
import type { Env } from "../env";
import { fail } from "../errors";
import { boundedFetch } from "../bounded-fetch";
import type { Role } from "../../shared/contracts";

export const authenticate = createMiddleware<Env>(async (c, next) => {
  const match = /^Bearer (\S+)$/i.exec(c.req.header("Authorization") ?? "");
  if (!match) fail(401, "UNAUTHORIZED", "Sign in to continue.");
  if (!c.env.SUPABASE_URL || !c.env.SUPABASE_PUBLISHABLE_KEY)
    fail(503, "NOT_CONFIGURED", "The account service is not configured.");
  const token = match[1];
  // Ordinary data access retains the caller's JWT and RLS. Calculated-document
  // writes use the separately scoped trusted-storage path after ownership checks.
  const db = createClient(c.env.SUPABASE_URL, c.env.SUPABASE_PUBLISHABLE_KEY, {
    global: {
      headers: { Authorization: `Bearer ${token}` },
      fetch: boundedFetch(c.req.raw.signal),
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  let response;
  try {
    response = await db.auth.getUser(token);
  } catch {
    fail(
      503,
      "AUTH_UNAVAILABLE",
      "The account service is temporarily unavailable.",
    );
  }
  if (
    response.error &&
    (!response.error.status ||
      response.error.status === 429 ||
      response.error.status >= 500)
  )
    fail(
      503,
      "AUTH_UNAVAILABLE",
      "The account service is temporarily unavailable. Your session has not been rejected.",
    );
  if (response.error || !response.data.user)
    fail(401, "UNAUTHORIZED", "Your session has expired. Sign in again.");
  c.set("user", response.data.user);
  c.set("db", db);
  await next();
});

export async function readRoles(
  db: Env["Variables"]["db"],
  id: string,
): Promise<Role[]> {
  const { data, error } = await db
    .from("account_roles")
    .select("role")
    .eq("user_id", id);
  if (error)
    fail(
      503,
      "ROLES_UNAVAILABLE",
      "Account permissions could not be verified.",
    );
  return (data ?? []).map((row) => row.role as Role);
}
// Future administrator routes must mount this after authenticate.
export const requireAdministrator = createMiddleware<Env>(async (c, next) => {
  const roles = await readRoles(c.get("db"), c.get("user").id);
  if (!roles.includes("platform_administrator"))
    fail(403, "FORBIDDEN", "Administrator access is required.");
  await next();
});
