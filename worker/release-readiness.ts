export type QualityCounts = {
  published_verified_variants: number | null;
  reviewed_active_connectors: number | null;
  current_complete_tariffs: number | null;
  confirmed_access_records: number | null;
};
/** Positive counts are prerequisites, never live availability or production certification. */
export function releaseReadiness(
  counts: QualityCounts,
  storage: { table: string; migration_present: boolean }[],
  configured: {
    routing: boolean;
    station_provider: boolean;
    secure_calculated_saving: boolean;
  },
  productionIssues: string[],
) {
  const blockers: string[] = [
    ...productionIssues.map((i) => `PRODUCTION_${i}`),
  ];
  for (const [name, count] of Object.entries(counts)) {
    if (count === null) blockers.push(`UNVERIFIED_${name.toUpperCase()}`);
    else if (count === 0) blockers.push(`MISSING_${name.toUpperCase()}`);
  }
  for (const table of storage)
    if (!table.migration_present)
      blockers.push(`MIGRATION_${table.table.toUpperCase()}`);
  for (const [name, value] of Object.entries(configured))
    if (!value) blockers.push(`CONFIGURATION_${name.toUpperCase()}`);
  return {
    status: blockers.length
      ? "CONFIGURATION_OR_DATA_BLOCKED"
      : "LIVE_VERIFICATION_REQUIRED",
    production_certified: false,
    blockers,
    required_live_checks: [
      "real_auth_and_email",
      "two_account_hosted_rls",
      "provider_routes_and_charger_evidence",
      "tariff_comparison",
      "save_reopen_recalculate",
      "proof_export_share_revoke",
      "responsive_browser",
      "production_smoke_and_restore",
    ],
  };
}
