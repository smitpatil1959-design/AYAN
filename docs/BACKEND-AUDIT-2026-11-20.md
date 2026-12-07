# AYAN backend audit — 20 November 2026

**Overall result: FAIL / not ready for production.** The existing 163 tests pass, but the additional adversarial database checks expose a calculated-document integrity issue. Live configuration and data-readiness blockers also remain.

This audit did not deploy code, apply hosted migrations, create hosted accounts, import stations, change tariffs, or write production user records. Test writes occurred only in disposable PGlite databases. No credential values are included in this report.

## What was actually tested

| Area | Result | Evidence and limits |
| --- | --- | --- |
| Frontend and Worker TypeScript | PASS | Fresh `npm run typecheck` |
| Existing automated suite | PASS | Fresh `npm test`: 163 passed, zero failed/skipped |
| Local database migrations | PASS | All seven SQL migrations executed against disposable PostgreSQL-compatible PGlite databases |
| Public application-table RLS | PASS locally | All 28 migrated public tables have RLS enabled; this is not a hosted policy inventory |
| Existing ownership/CRUD/security tests | PASS locally | Accounts, Garage, favorites, comparisons, journeys, proofs, recipient redaction/revocation/expiry, foreign-owner denial and anonymous isolation |
| Additional integrity audit | **FAIL** | Direct authenticated-owner modification of a calculated JourneyProof status succeeds, and the altered status reaches the intended recipient |
| Running Worker public API to hosted database | PASS | Real HTTP 200 responses from health, vehicle categories, reviewed-catalog reads, station discovery and filters on port 8788 |
| Development frontend API proxy | PASS | Port 5173 forwards `/api/health` to the working API |
| Running Worker authentication boundary | PASS | Eight private GET endpoints reject unauthenticated requests with 401; an invalid JWT is rejected |
| Running Worker validation/CORS | PASS | Invalid station pagination returns 400; an unapproved origin returns 403; the allowed local origin receives the expected CORS header |
| Hosted Supabase anonymous-access checks | PASS for checked objects | Eleven protected tables reject anonymous reads with permission-denied responses; public reads return only intended catalog/station information |
| Open Charge Map credential | PASS locally | Native fetch with the application-style headers returned HTTP 200; no import/write was performed |
| Real road routing and geocoding | **FAIL from this environment** | Both configured HeiGIT endpoints returned HTTP 404; the routing key's validity was not established |
| Google sign-in provider | **FAIL / not configured** | The real Supabase Auth settings endpoint returns `external.google = false` |
| Dependency advisory audit | PASS | Fresh `npm audit --json`: zero reported vulnerabilities across production/development dependencies; this is not proof of absence of vulnerabilities |
| Production configuration | **FAIL** | Production CORS origins are blank and the split-hosting frontend API URL is unset |
| Fresh production build / Worker deployment | UNVERIFIED | No new build or deployment was performed; the existing bundle scan is only evidence about the existing artifact |
| Real signed-in hosted CRUD / two-account hosted RLS | UNVERIFIED | No real test-user sessions or hosted writes were used; API fixture tests and local SQL tests are explicitly separate from this |
| Hosted migration history, indexes and full RLS inventory | UNVERIFIED | The connected Supabase management account cannot access AYAN's configured project |

## Findings, in priority order

### F01 — HIGH: JourneyProof calculation results are writable through the database

The Phase 06 migration grants `authenticated` users INSERT and UPDATE on `journeyproof_summaries`. RLS checks ownership, but does not attest that the `summary` was produced by the calculation API. The JSON constraint checks the document version, object type and size, not its computed contents.

The extra isolated-database test performed this sequence:

1. Apply the project's seven migrations and create two synthetic accounts.
2. Create an owned vehicle, journey and legitimate summary using the existing test fixtures/calculation engine.
3. As the ordinary authenticated owner, change the stored summary status from `NEEDS_VERIFICATION` to `MODEL_FEASIBLE` without using the Worker calculation API.
4. Share that document with the second synthetic account.
5. Read the existing recipient projection as the recipient: the altered status is returned.

The recipient still cannot read the owner's raw private summary, and anonymous Garage access remains denied. This is a **calculation-integrity problem**, rather than a demonstrated cross-user read breach. It is confirmed against the checked-in migrations; the equivalent hosted permission state could not be inspected.

The Phase 04 comparison and Phase 05 journey tables also grant owners direct writes to their snapshot documents. Their API endpoints recompute correctly, but direct Data API writes are a separate trust boundary that needs review.

**Required fix:** establish a trusted write path for calculated documents. Preserve owner-scoped reads and legitimate rename/delete behavior, while preventing ordinary database clients from attesting arbitrary calculation results. Recompute or verify authenticity before serving/exporting/sharing results. Do not merely revoke INSERT globally: the current Worker also writes with the user's JWT, so a schema/API change must be designed together. A JSON shape check alone does not authenticate a calculation.

Reproducer: `node --import tsx scripts/backend-audit-db.ts`. The audit intentionally exits nonzero while it detects this issue. It uses an isolated database and never connects to hosted Supabase.

### F02 — HIGH functional blocker: routing and geocoding return 404

The local configuration contains `ORS_API_KEY`, has `ORS_USE_AUTHORIZED=true`, and uses the configured base `https://api.heigit.org/openrouteservice`.

Actual native-fetch probes returned HTTP 404 for:

- `POST /openrouteservice/v2/directions/driving-car/geojson`
- `GET /pelias/v1/search?text=Vadodara&size=1`

The configured service prefixes agree with the provider's published migration announcement. A 404 does **not** prove that the key is invalid. Provider account/service access, endpoint behavior and access from the deployment network still need investigation. No working real road response was obtained; do not mark real SafeRoute planning or JourneyProof regeneration as passing.

Provider reference: https://ask.openrouteservice.org/t/deprecating-api-openrouteservice-org-in-favour-of-api-heigit-org/7912/

### F03 — Google OAuth is disabled in the hosted Auth project

The login UI and client OAuth tests exist, but Supabase reports Google disabled. Enable/configure Google in the intended Supabase Auth project, supply the provider's client ID/secret there, and confirm the Google redirect URI plus AYAN's allowed callback URLs. No Google secret belongs in a `VITE_*` variable.

Email signup is enabled and email autoconfirm is disabled. Actual confirmation/recovery email delivery, callback whitelists and real login/session refresh remain unverified.

### F04 — Reviewed catalog and charging evidence are incomplete

Real public/anonymous catalog reads returned:

| Dataset | Visible records |
| --- | ---: |
| Vehicle categories | 16 |
| Reviewed/public vehicle manufacturers | 0 |
| Reviewed/public vehicle models | 0 |
| Reviewed/public vehicle variants | 0 |
| Reviewed/public charging capabilities | 0 |
| Charging stations | 2 |
| EVSE connectors | 2 |

Zero visible catalog records does not prove the physical tables have no hidden/unreviewed records. The photo collection is a UI reference collection, not a populated, reviewed vehicle-specification database.

The two stations returned by the real Worker have:

- Zero sources passing the current freshness check.
- Zero connectors carrying reviewed specifications.
- Zero authorized live operating observations; both connector statuses are `UNKNOWN`.
- Zero stations with payment methods supplied.
- Zero stations with confirmed access evidence.

Populate/review authorized vehicle and station evidence before claiming useful verified compatibility or journey readiness. Import more legally usable station coverage for the intended area. These are data-readiness gaps, not a reason to fabricate specifications or availability.

### F05 — TrueCost live tariffs remain unverified

The `charging_tariffs` table correctly rejects anonymous access. Without an authorized signed-in test session or management access, this audit could not count active tariffs or validate hosted tariff documents. Price calculations, missing-tariff behavior and owner persistence passed fixture/local database tests, but a real hosted comparison has not passed.

TrueCost does not have a separate price-provider API key in this codebase. It needs actual sourced tariff records and suitable vehicle/connector evidence.

### F06 — Production configuration and hosted verification remain pending

- `wrangler.jsonc` production `ALLOWED_ORIGINS` is empty. The production guard will fail closed until it is configured.
- `VITE_API_BASE_URL` is empty. This is valid for the existing local Vite proxy; split production hosting needs the actual HTTPS Worker URL. A same-origin production design instead needs its reverse proxy implemented and tested.
- Production Worker secrets cannot be inferred from `.dev.vars`; the deployed secret inventory is unverified.
- The production rate-limit bindings and production-environment flag are present in the template.
- Scheduled station refresh is disabled, the production cron list is empty, and no local scheduler service-role key is supplied. This is an optional opt-in capability, not a missing requirement for normal user APIs or manual administrator imports.
- Real two-account hosted CRUD/RLS, deployed CORS, OAuth/email delivery, backup/restore, operational monitoring, load limits and production release smoke tests remain pending.

## API keys and configuration: what is actually pending

| Item | Local result | Required action |
| --- | --- | --- |
| Supabase URL + publishable key | Present, same project/key in frontend and Worker; real reads succeeded | No new local key needed; verify production bindings separately |
| `OCM_API_KEY` | Present; real application-style native request returned 200 | Keep server-only; production deployment and expanded import coverage still need verification |
| `ORS_API_KEY` | Present; real directions/geocoding calls returned 404 | Resolve provider access/endpoint failure; key validity remains unverified |
| Google OAuth client ID/secret | Hosted Google provider is disabled | Configure in Supabase Auth, with correct callback/redirect URLs |
| `SUPABASE_SERVICE_ROLE_KEY` | Absent locally | Optional for unattended scheduled imports; do not add to the browser or treat it as required for ordinary user CRUD |
| Map key | Not required for the current public-map configuration | Confirm provider usage terms and deployment availability; no Mapbox key is required by this implementation |
| Separate TrueCost/payment/AI key | Not used by these features | No such key is pending; sourced tariffs and evidence are the dependency |
| Production origin and API URL | Unset in the checked configuration | Configure the intended hosting arrangement before release |

## Database verification limits and next steps

The Supabase connector lists projects from an account that does not have permission for AYAN's configured project. The direct project-management request was denied. No unrelated project's tables or records were inspected.

Read-only Auth/Data API access still established that the current project is reachable, public catalog/station endpoints work, and checked private tables deny anonymous reads. This does not establish all deployed policies, indexes, constraints, RPC grants or migration versions.

`docs/backend-readonly-audit.sql` is a concrete read-only SQL Editor supplement for the intended project. It inventories RLS, grants, policies, privileged functions, calculated-column permissions, indexes and aggregate data readiness without returning private account/journey records. It does not apply migrations. It was syntax/execution checked against the isolated migrated schema; it has not been run on hosted Supabase.

To finish backend sign-off:

1. Fix and rerun F01, including an ordinary authenticated Data API client and the recipient sharing path.
2. Obtain successful real routing/geocoding responses from the intended runtime.
3. Enable and test Google OAuth and confirmation/recovery email delivery.
4. Review the hosted SQL inventory, populate reviewed catalog/equipment/access/tariff evidence, and expand station coverage.
5. Run owned CRUD and foreign-owner denial tests with two designated hosted test accounts in a staging/test environment.
6. Configure production URLs, CORS and secrets; perform a fresh build and deployed smoke/load/monitoring checks.

No production-ready, fully hosted end-to-end PASS is claimed.

## Evidence

- Machine-readable summary: `docs/backend-audit-2026-11-20.json`.
- Repeatable isolated security audit: `scripts/backend-audit-db.ts`.
- Read-only hosted SQL supplement: `docs/backend-readonly-audit.sql`.
- Detailed local logs: `scratch/backend-audit-20261120/` (test fixtures and sanitized reports; no key values).
