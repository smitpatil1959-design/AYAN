import { Hono } from "hono";
import type { Env } from "../env";
import { requireAdministrator } from "../middleware/auth";
import { routingConfig } from "../routing-provider";
import { productionIssues } from "../configuration";
import { releaseReadiness } from "../release-readiness";

export const backendReadiness = new Hono<Env>();
backendReadiness.get("/", requireAdministrator, async (c) => {
  const datasets = [
    "ev_manufacturers",
    "ev_models",
    "ev_variants",
    "ev_charging_capabilities",
    "charging_stations",
    "evse_connectors",
    "charging_tariffs",
  ] as const;
  const data = await Promise.all(
    datasets.map(async (table) => {
      const { count, error } = await c
        .get("db")
        .from(table)
        .select("id", { count: "exact", head: true });
      return { table, count: error ? null : count, readable: !error };
    }),
  );
  const storage = await Promise.all(
    ["charging_comparisons", "journey_plans", "journeyproof_summaries"].map(
      async (table) => {
        const { error } = await c
          .get("db")
          .from(table)
          .select("calculation_verified_at,request_id,request_hash")
          .limit(0);
        return { table, migration_present: !error };
      },
    ),
  );
  let routingConfigured = false;
  try {
    routingConfig(c.env);
    routingConfigured = true;
  } catch {
    /* Presence check only. */
  }
  const db = c.get("db"),
    now = new Date().toISOString();
  const metrics = await Promise.all([
    db
      .from("ev_variants")
      .select("id", { count: "exact", head: true })
      .eq("published", true)
      .eq("verification_status", "verified")
      .lte("verified_at", now),
    db
      .from("evse_connectors")
      .select("id", { count: "exact", head: true })
      .is("retired_at", null)
      .not("spec_reviewed_at", "is", null)
      .lte("spec_reviewed_at", now)
      .not("reviewed_capability", "is", null),
    db
      .from("charging_tariffs")
      .select("id", { count: "exact", head: true })
      .is("retired_at", null)
      .eq("terms->>terms_complete", "true")
      .not("terms->>energy_per_kwh", "is", null)
      .not("terms->>session_fee", "is", null)
      .not("terms->>charging_per_minute", "is", null)
      .not("terms->>parking_per_minute", "is", null)
      .not("terms->>tax_percent", "is", null)
      .in("terms->>tax_mode", ["inclusive", "exclusive"])
      .lte("terms->>valid_from", now)
      .gt("terms->>valid_until", now)
      .gte(
        "terms->>verified_at",
        new Date(Date.now() - 30 * 86400000).toISOString(),
      )
      .lte("terms->>verified_at", now),
    db
      .from("station_access_information")
      .select("station_id", { count: "exact", head: true })
      .eq("operator_requirements_confirmed", true),
  ]);
  const counts = metrics.map((m) => (m.error ? null : m.count));
  const quality = {
    published_verified_variants: counts[0],
    reviewed_active_connectors: counts[1],
    current_complete_tariffs: counts[2],
    confirmed_access_records: counts[3],
  };
  const configured = {
    routing: routingConfigured,
    station_provider: !!c.env.OCM_API_KEY,
    secure_calculated_saving: !!c.env.SUPABASE_SERVICE_ROLE_KEY,
  };
  return c.json({
    data: {
      checked_at: new Date().toISOString(),
      scope:
        "Configuration and administrator-visible row counts only. This is not a live routing, freshness, compatibility or deployment certification.",
      configured: {
        supabase: !!(c.env.SUPABASE_URL && c.env.SUPABASE_PUBLISHABLE_KEY),
        secure_calculated_saving: !!c.env.SUPABASE_SERVICE_ROLE_KEY,
        station_provider: !!c.env.OCM_API_KEY,
        routing: routingConfigured,
        scheduled_station_refresh: c.env.STATION_SYNC_ENABLED === "true",
      },
      data,
      storage,
      quality,
      release: releaseReadiness(
        quality,
        storage,
        configured,
        productionIssues(c.env),
      ),
      production_issues: productionIssues(c.env),
    },
  });
});
