import { test } from "node:test";
import assert from "node:assert/strict";
import { releaseReadiness } from "../worker/release-readiness";
const counts = {
  published_verified_variants: 1,
  reviewed_active_connectors: 1,
  current_complete_tariffs: 1,
  confirmed_access_records: 1,
};
const config = {
  routing: true,
  station_provider: true,
  secure_calculated_saving: true,
};
test("Positive configured data cannot certify untested live production", () => {
  const result = releaseReadiness(
    counts,
    [{ table: "journey_plans", migration_present: true }],
    config,
    [],
  );
  assert.equal(result.status, "LIVE_VERIFICATION_REQUIRED");
  assert.equal(result.production_certified, false);
  assert.deepEqual(result.blockers, []);
});
test("Unknown counts, empty datasets, missing schema, secrets and unsafe origins remain explicit blockers", () => {
  const result = releaseReadiness(
    {
      ...counts,
      published_verified_variants: 0,
      current_complete_tariffs: null,
    },
    [{ table: "journey_plans", migration_present: false }],
    { ...config, routing: false },
    ["ALLOWED_ORIGINS"],
  );
  assert.equal(result.status, "CONFIGURATION_OR_DATA_BLOCKED");
  for (const code of [
    "MISSING_PUBLISHED_VERIFIED_VARIANTS",
    "UNVERIFIED_CURRENT_COMPLETE_TARIFFS",
    "MIGRATION_JOURNEY_PLANS",
    "CONFIGURATION_ROUTING",
    "PRODUCTION_ALLOWED_ORIGINS",
  ])
    assert.ok(result.blockers.includes(code));
});
