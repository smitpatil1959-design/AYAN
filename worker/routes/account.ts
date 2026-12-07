import { Hono } from "hono";
import type { ZodType, output } from "zod";
import type { Env } from "../env";
import { profilePatch, preferencesPatch } from "../../shared/contracts";
import { readRoles } from "../middleware/auth";
import { fail } from "../errors";
import { z } from "zod";
import { deleteOwnAccount } from "../account-deletion";

export async function parseBody<T extends ZodType>(
  request: Request,
  schema: T,
): Promise<output<T>> {
  // Bound the streamed body, including chunked requests with no Content-Length.
  const reader = request.body?.getReader();
  if (!reader) fail(400, "INVALID_JSON", "A JSON body is required.");
  let bytes = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > 8192) {
      await reader.cancel();
      fail(413, "BODY_TOO_LARGE", "The request is too large.");
    }
    chunks.push(value);
  }
  const buffer = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    buffer.set(chunk, offset);
    offset += chunk.length;
  }
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(buffer));
  } catch {
    fail(400, "INVALID_JSON", "Provide valid JSON.");
  }
  const result = schema.safeParse(json);
  if (!result.success)
    fail(400, "VALIDATION_ERROR", "Check the submitted fields and try again.");
  return result.data;
}

export const account = new Hono<Env>();
account.delete("/account", async (c) => {
  await parseBody(
    c.req.raw,
    z.object({ confirmation: z.literal("DELETE MY ACCOUNT") }).strict(),
  );
  return c.json({ data: await deleteOwnAccount(c) });
});
account.post("/account/repair", async (c) => {
  await parseBody(c.req.raw, z.object({}).strict());
  const { error } = await c.get("db").rpc("repair_own_account");
  if (error?.code === "PGRST202")
    fail(
      503,
      "ACCOUNT_REPAIR_NOT_READY",
      "Account recovery is awaiting the database migration. Contact the platform administrator.",
    );
  if (error?.code === "42501")
    fail(
      403,
      "ACCOUNT_REPAIR_FORBIDDEN",
      "This account could not be recovered.",
    );
  if (error)
    fail(
      503,
      "ACCOUNT_REPAIR_UNAVAILABLE",
      "Account recovery is temporarily unavailable. Try again.",
    );
  return c.json({ data: { repaired: true } });
});
account.get("/auth/me", async (c) => {
  const user = c.get("user");
  return c.json({
    data: {
      id: user.id,
      email: user.email,
      roles: await readRoles(c.get("db"), user.id),
    },
  });
});
for (const resource of ["profile", "preferences"] as const) {
  const table = resource === "profile" ? "profiles" : "user_preferences";
  const owner = resource === "profile" ? "id" : "user_id";
  const fields =
    resource === "profile"
      ? "id,full_name,avatar_url,country_code,preferred_language,created_at,updated_at"
      : "user_id,preferred_currency,preferred_distance_unit,preferred_energy_unit,notification_preferences";
  account.get(`/${resource}`, async (c) => {
    const { data, error } = await c
      .get("db")
      .from(table)
      .select(fields)
      .eq(owner, c.get("user").id)
      .maybeSingle();
    if (error)
      fail(503, "DATABASE_UNAVAILABLE", "Account data could not be loaded.");
    if (!data)
      fail(
        404,
        "ACCOUNT_NOT_PROVISIONED",
        "Your account has not been provisioned. Contact the platform administrator.",
      );
    return c.json({ data });
  });
  account.patch(`/${resource}`, async (c) => {
    if (!c.req.header("Content-Type")?.includes("application/json"))
      fail(400, "INVALID_CONTENT_TYPE", "Use application/json.");
    const patch = await parseBody(
      c.req.raw,
      resource === "profile" ? profilePatch : preferencesPatch,
    );
    const { data, error } = await c
      .get("db")
      .from(table)
      .update(patch)
      .eq(owner, c.get("user").id)
      .select(fields)
      .maybeSingle();
    if (error)
      fail(
        503,
        "DATABASE_UNAVAILABLE",
        "Changes could not be saved. Try again.",
      );
    if (!data)
      fail(
        404,
        "ACCOUNT_NOT_PROVISIONED",
        "Your account has not been provisioned.",
      );
    return c.json({ data });
  });
}
