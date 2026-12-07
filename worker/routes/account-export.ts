import { Hono } from "hono";
import { z } from "zod";
import type { Env } from "../env";
import { fail } from "../errors";
import { accountExportResource } from "../../shared/accountExport";
import type { AccountExportResource } from "../../shared/accountExport";

const resources: Record<
  AccountExportResource,
  { table: string; owner: string; key: string; select?: string }
> = {
  profile: { table: "profiles", owner: "id", key: "id" },
  preferences: { table: "user_preferences", owner: "user_id", key: "user_id" },
  roles: { table: "account_roles", owner: "user_id", key: "role" },
  garage: { table: "user_vehicles", owner: "user_id", key: "id" },
  garage_settings: {
    table: "ev_garage_settings",
    owner: "user_id",
    key: "user_id",
  },
  charging_paths: {
    table: "user_custom_charging_capabilities",
    owner: "user_vehicles.user_id",
    key: "id",
    select: "*,user_vehicles!inner(user_id)",
  },
  favorites: {
    table: "user_favorite_stations",
    owner: "user_id",
    key: "station_id",
  },
  comparisons: { table: "charging_comparisons", owner: "user_id", key: "id" },
  journeys: { table: "journey_plans", owner: "user_id", key: "id" },
  proofs: { table: "journeyproof_summaries", owner: "user_id", key: "id" },
  shares: { table: "journeyproof_shares", owner: "owner_id", key: "id" },
};
export const accountExport = new Hono<Env>();
accountExport.get("/account/export", async (c) => {
  const parsed = z
    .object({
      resource: accountExportResource.default("profile"),
      after: z
        .union([z.uuid(), z.enum(["driver", "platform_administrator"])])
        .optional(),
    })
    .strict()
    .safeParse(c.req.query());
  if (!parsed.success)
    fail(400, "INVALID_EXPORT_CURSOR", "Use a valid account export cursor.");
  const { resource, after } = parsed.data,
    config = resources[resource];
  if (
    after &&
    (resource === "roles"
      ? !["driver", "platform_administrator"].includes(after)
      : !z.uuid().safeParse(after).success)
  )
    fail(400, "INVALID_EXPORT_CURSOR", "Use a valid account export cursor.");
  let query = c
    .get("db")
    .from(config.table)
    .select(config.select ?? "*")
    .eq(config.owner, c.get("user").id)
    .order(config.key)
    .limit(26);
  if (after) query = query.gt(config.key, after);
  const { data, error } = await query;
  if (error)
    fail(
      503,
      "ACCOUNT_EXPORT_UNAVAILABLE",
      "Your complete account export could not be read. No partial download was created. Try again.",
    );
  const rows = (data ?? []) as unknown as Record<string, unknown>[];
  const page = rows.slice(0, 25);
  const nextResource =
    accountExportResource.options[
      accountExportResource.options.indexOf(resource) + 1
    ];
  const next =
    rows.length > 25
      ? { resource, after: String(page.at(-1)![config.key]) }
      : nextResource
        ? { resource: nextResource }
        : null;
  return c.json({
    data: {
      format_version: 1,
      account_id: c.get("user").id,
      generated_at: new Date().toISOString(),
      resource,
      records: page.map((row) => {
        const { user_vehicles: _ownerJoin, ...record } = row;
        return record;
      }),
      next,
    },
  });
});
