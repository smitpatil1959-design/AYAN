# AYAN backend completion - 20 November 2026

**Overall: BLOCKED for hosted end-to-end sign-off.** The core calculation-integrity issue has been fixed and reproduced successfully against local migrations. A new integrated Hono-to-database workflow passed. Missing hosted access/configuration and interrupted final checks prevent a complete website PASS.

No hosted migration, deployment, station import, signup or production-record modification was performed by the agent.

**User setup update:** after the user added the server secret and reported applying the migration, read-only zero-row hosted requests returned HTTP 200 for `id,calculation_verified_at` on all three calculated-document tables. This verifies server-secret authorization and column visibility, without reading private record contents. Full grants/policies, Worker environment reload and real signed-in saving remain unverified. Evidence: `backend-credential-migration-verification.json`.

## Implemented

- Secure storage for calculated comparisons, journeys and JourneyProof. Ordinary users cannot insert these documents or overwrite inputs, snapshots, summaries or calculation attestations directly through the Data API.
- Worker calculations still authenticate the caller and read through caller RLS. Only the calculated-document write uses a separate server-only Supabase client, with explicit owner filters and database relationship checks.
- Database triggers reject vehicle/journey references belonging to another user, including privileged server writes.
- Historical calculated results remain unattested. Existing shared links stop exposing those results until a trusted recalculation. The underlying redacted recipient projection is no longer directly executable by authenticated clients.
- Verified owner reads, renaming, deletion, recipient-only sharing, revocation, expiry and redaction remain supported.
- Legacy comparisons and journeys are recalculated when opened through the frontend. Legacy JourneyProof list entries lead to generation of a fresh summary. Viewing/exporting/new sharing of an unattested result returns `409 RECALCULATION_REQUIRED`.
- Missing secure-storage credentials produce a clear `503 TRUSTED_STORAGE_NOT_CONFIGURED` before making expensive provider/calculation requests.
- Provider endpoint 404 responses are classified as service/configuration failures rather than blaming the user's route input. Documented ORS no-route error codes still remain no-route results.
- Administrator-only `GET /api/admin/readiness` reports configuration presence, visible data counts and secure-storage column checks, without credentials or private record contents. This is not a live readiness certification.
- Repeatable isolated workflow/security tests and read-only live diagnostics commands were added.

## Database change and rollout

New additive migration: `supabase/migrations/20261120160000_trusted_calculated_storage.sql`.

It adds `calculation_verified_at` to `charging_comparisons`, `journey_plans` and `journeyproof_summaries`, removes ordinary INSERT/general UPDATE permissions, retains owner-scoped name/timestamp updates and deletes, adds relationship guards, and restricts sharing of historical results. Existing records are not deleted. Previous shares for historical unverified summaries deliberately stop returning results.

**Hosted update:** the user reports applying the migration, and all three attestation columns are now visible through successful read-only requests. The complete hosted grant/policy inventory is still unverified. Keep the migration and matching API changes together in a coordinated rollout. The earlier audit's statement that a service-role key was optional described the previous implementation; trusted calculation saving now requires that server credential. Do not roll back by restoring arbitrary owner writes to calculated results.

## Actual verification

| Check | Result | Scope |
| --- | --- | --- |
| Earlier baseline automated suite | PASS, 163 tests | Before this implementation; not a final regression claim |
| Affected API/database suite | PASS, 17 tests | Completed after trusted writes, grants and existing lifecycle fixture updates |
| New adversarial migration test | PASS | Applies seven old migrations, creates legacy records/shares, applies hardening, checks forgery denial, historical share withdrawal, owner relationships and recipient redaction |
| New secure-storage API checks | PASS, 2 tests at completed run | Missing server key fails before calculation; historical reads/export/sharing are blocked while deletion remains possible |
| Integrated Hono/database workflow | PASS at completed run | Actual migrated PGlite SQL, RLS, RPCs and stored records; controlled identity/road responses |
| Repeatable original exploit audit | PASS | All eight migrations apply; owner status forgery denied; shared status unchanged; private/anonymous isolation retained |
| Frontend + Worker typecheck | PASS at earlier checkpoint | Includes trusted-storage/frontend recovery changes; subsequent final rerun was blocked, so latest entire tree is UNVERIFIED |
| Final expanded full suite | UNVERIFIED / interrupted | Automatic approval review rejected execution over separate Visual Studio telemetry with unknown payload/destination; no final aggregate result |
| Final live diagnostic refresh | UNVERIFIED / interrupted | Same automatic-review block; no completed new live-readiness JSON report |
| Browser workflow / fresh production build | UNVERIFIED | Earlier automatic-review blocks remain; neither was retried through a workaround |
| Hosted migration, signed-in CRUD and two-account hosted RLS | UNVERIFIED | Connected management account lacks access to AYAN's configured Supabase project; no hosted writes were attempted |

The completed integrated test covers profile changes, creating/selecting/updating a Garage EV, actual SQL-backed station discovery/favorites, cost calculations and persistence/recalculation, road-plan persistence/edit/recalculation, charging stops/backups/failure simulation, JourneyProof generation/export/rename/share, recipient reads and foreign-owner denial, share revocation, reopening stored results and deletion. SQL persistence is real within the disposable database; Supabase identity and road responses are explicitly synthetic. This is **not** a browser, real-provider or hosted login PASS.

Additional insufficient-battery, missing-tariff and readiness-endpoint cases were added to the final expanded run. That run did not complete with a verified aggregate result; those latest additions are not claimed as passing.

## Required account/configuration work

1. **Hosted column setup is verified; full management access remains pending.** The intended configured project is `fgrqdkqbtkzlyblynlth`. Use the project owner account; the current connector does not have permission. Do not apply anything to another listed project.
2. **Server credential setup is verified for direct hosted reads.** The key is now configured locally; confirm that the running Worker was restarted. For future deployment: In the intended project's API Keys settings, obtain a secret API key or legacy `service_role` key. Put it in local `.dev.vars` as `SUPABASE_SERVICE_ROLE_KEY`, and later in the intended Cloudflare Worker's secret settings. Never place it in a `VITE_*` variable, commit it, or paste it into chat. Restart the local API after configuration.
3. **Restore provider access.** The previously completed real routing/geocoding probes returned HTTP 404. The configured current HeiGIT URL matches the official migration paths, so no deprecated/demo fallback was introduced. A successful provider response from the intended runtime is still required; a 404 does not establish whether the key is valid.
4. **Enable Google OAuth.** The previously completed hosted Auth settings check reported Google disabled. Configure the Google client ID/secret inside Supabase Auth, Google's authorized redirect URI and AYAN's callback allowlist. Verify email confirmation/recovery delivery too.
5. **Populate reviewed evidence.** Previous real public reads found zero reviewed vehicle models/variants/capabilities and two station records with inadequate fresh equipment/access/payment evidence. Import and review legally usable records. Add actual sourced tariffs; their hosted presence remains unverified. Photos do not establish battery specifications, compatibility or prices.
6. **Finish production origins/URLs.** The checked production CORS origin is blank and split-hosting API URL is unset. Use the actual frontend/Worker origins, then verify deployed secrets, routing, migration state and authenticated workflows in a designated test/staging environment. Do not invent deployment URLs.

Reference documentation:

- Supabase API keys: https://supabase.com/docs/guides/getting-started/api-keys
- Supabase Google OAuth: https://supabase.com/docs/guides/auth/social-sign-in/auth-google
- HeiGIT endpoint migration: https://ask.openrouteservice.org/t/deprecating-api-openrouteservice-org-in-favour-of-api-heigit-org/7912/

## Repeatable checks

```powershell
npm run test:workflow
npm test
npm run typecheck
npm run check:backend
npm run check:production
```

`test:workflow` is isolated; it does not contact hosted providers. `check:backend` makes read-only actual HTTP requests using local configuration and writes a sanitized diagnostic report only if it completes. It never signs up accounts, imports stations or applies migrations. Run the interrupted commands only in an approved execution environment without the blocked telemetry path; do not bypass the automatic-review rejection.

After account/configuration work, verify the real flow with two designated test accounts: login, add/select EV, discover chargers, compare documented tariffs, plan a real road journey, simulate a failure, save/edit/reopen, generate/export/share JourneyProof, check recipient restrictions and revocation, then delete test records. Browser/responsive, expired-session, network-failure and production smoke checks still require completion. No full hosted workflow PASS is claimed.

## Changed file groups

- `worker/trusted-storage.ts`, calculation route modules and `worker/errors.ts`: secure persistence and legacy-result handling.
- `supabase/migrations/20261120160000_trusted_calculated_storage.sql`: privilege/attestation/sharing hardening.
- `worker/routes/readiness.ts`, `worker/index.ts`: administrator diagnostics.
- `worker/routing-provider.ts`: missing-endpoint classification.
- `src/lib/api.ts`, TrueCost/SafeRoute/JourneyProof components, `shared/journeyproof.ts`: legacy recovery and shared types.
- `tests/fixtures/postgrest-db.ts`, `tests/workflow-database.test.ts`, trusted-storage tests and affected API/database tests: SQL-backed integration and regression coverage.
- `scripts/backend-audit-db.ts`, `scripts/check-backend.mjs`, `scripts/check-production.mjs`, `package.json`: repeatable checks and configuration visibility.
- `.dev.vars.example`, `README.md`, this report: current setup and verification limits.
