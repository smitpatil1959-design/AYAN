# AYAN backend: A–Z completion audit

Historical audit. For subsequent fixes and current verification, read [the 2 December remediation record](BACKEND-REMEDIATION-2026-12-02.md). The original findings below describe their dated checkpoint, not the latest implementation.

Date: 21 November 2026. Scope: current local source, configuration presence, eight SQL migrations and existing verification artifacts. This is a read-only code/configuration audit and evidence reconciliation, not a new hosted end-to-end test. No deployment, migration, account creation or private production-data modification was performed for this report. No credential values are included.

**Overall: production acceptance NOT PASSED.** The five-feature backend is substantially implemented. The largest gaps are trustworthy production datasets, route-planning integration and search depth, hosted authentication/persistence/security verification, deployment configuration and operations. A new visual design or another copy of the same API key will not resolve those gaps.

Status vocabulary: **implemented** means a code path exists; **tested locally** means isolated automated checks, often with controlled identity/provider fixtures; **live checkpoint** means a particular recorded real request succeeded; **pending** means a known missing requirement; **unverified** means the evidence cannot establish current hosted behavior. These are different claims.

## A — Architecture and completion boundary

The actual Hono Worker mounts account/profile/preferences, public vehicle catalog, private Garage, compatibility, station discovery, city lookup, compact map pins, source coverage/import, favorites, TrueCost, SafeRoute, JourneyProof and administrator readiness APIs. React uses these APIs and Supabase Auth. There are eight checked-in migrations defining 28 public tables in total.

The platform is not merely a frontend mock. It also has not passed a complete current hosted user workflow. Do not describe it as production-ready until the remaining acceptance checks below succeed.

## B — API keys and environment

Current local files were inspected by presence only:

| Configuration | Current evidence | Remaining action |
| --- | --- | --- |
| Worker Supabase URL and publishable key | Present in `.dev.vars` | Verify intended deployed project and production bindings |
| Worker `SUPABASE_SERVICE_ROLE_KEY` | Present; earlier zero-row hosted reads succeeded | Verify running/deployed Worker receives it and real owner-scoped calculated saving succeeds |
| `OCM_API_KEY` | Present; earlier live source calls succeeded | Verify quotas, ingestion, coverage and deployed secret |
| `ORS_API_KEY`, `ORS_BASE_URL` | Present | Verify production runtime and representative vehicle/route cases |
| `ORS_USE_AUTHORIZED` | `true` locally | Account authorization, service terms and quotas still need deployment review |
| Frontend Supabase URL and public key | Present in `.env.local` | Verify production frontend build configuration |
| `VITE_API_BASE_URL` | Empty locally | Fine for Vite proxy development; configure the actual Worker origin for split production hosting |
| Production `ALLOWED_ORIGINS` | Empty in `wrangler.jsonc` | Confirmed production blocker; set exact authorized HTTPS frontend origins |
| Google OAuth client configuration | Not established by local variables | Configure/verify in Supabase Auth and Google project; last hosted check reported Google disabled |
| `STATION_SYNC_ENABLED` | False in checked-in development/production configuration | Decide and configure reviewed scheduled ingestion |
| Production cron | Empty list | No production background station schedule currently configured |

There is no demonstrated missing core local OCM/ORS/Supabase key. Presence does not prove validity, deployment or complete functionality. The default MapLibre/OpenFreeMap and Photon place-search paths do not need an additional Google Maps or Mapbox key. No new key is required for the route-location display change.

## C — Authentication and sessions

Implemented: email/password auth UI, Google OAuth initiation/callback handling, protected pages, Supabase token verification in the Worker, session refresh handling, account-switch response guards, query/draft cleanup and protected administrator roles.

Pending or unverified:

1. Real signup, confirmation email, confirmation callback and initial profile/settings provisioning.
2. Google sign-in with the actual hosted provider enabled. Last recorded Auth settings on 20 November returned `external.google=false`; this was not rechecked for this audit.
3. Real login/logout, expired access-token refresh, invalid/revoked refresh token and logout during a request.
4. Password-recovery email delivery, callback and password change with a real account.
5. Production/local callback allowlists and redirect behavior on the actual domains.
6. Hosted handling/recovery for `ACCOUNT_NOT_PROVISIONED` if the auth provisioning trigger fails or historical accounts are incomplete.
7. Dashboard-level Auth abuse settings and email delivery configuration, which source inspection cannot prove.

No new real account was created for this report. A login button being present is not a live OAuth pass.

## D — Account settings and account lifecycle

Implemented: owner-filtered profile and preference GET/PATCH, strict field validation, currency/distance/energy preferences and notification preferences.

Confirmed limits:

- Product-update and journey-reminder switches only save preferences. The UI explicitly states notification delivery is not available. No reminder scheduler, email/push delivery pipeline or delivery tracking was found in the current implementation.
- Avatar editing accepts an HTTPS image URL; there is no first-party image upload/storage pipeline in the checked backend.
- No self-service account deletion or complete account-data export API was found. JourneyProof JSON export is a different feature.
- Hosted persistence and whether every display preference is honored throughout all tools still require real workflow verification.

Account deletion/export and notification delivery are product/operational additions, not proof that existing profile CRUD is broken.

## E — EV Garage and reviewed vehicle specifications

Implemented: private custom/catalog vehicles, create/read/update/delete, default/active selection, custom capabilities, ownership constraints, published catalog queries and protected catalog publishing/retirement APIs.

The last recorded hosted catalog audit on 20 November found 16 visible categories but zero reviewed public manufacturers, models, variants and charging capabilities. This does not establish today's hosted counts; there is no later reviewed-specification population verification in the evidence inspected.

Required completion:

- Populate real market/year/variant-specific reviewed specifications from authorized documentation.
- Record usable battery separately from nominal battery, real AC/DC input limits, exact connector/protocol requirements, and documented consumption/range-cycle information.
- Preserve evidence, review dates, publication status and applicability.
- Verify picker-to-catalog linking and Garage updates against hosted records.

Vehicle photographs and recognizable model names do not establish battery capacity, charging power or compatible equipment. A custom Nexon with missing facts can legitimately remain unable to produce a trustworthy charging plan.

## F — UniversalFit compatibility

The compatibility engine exists and has local tests for compatible/incompatible/insufficient-information cases, electrical/protocol requirements, adapters and equipment ecosystems. It deliberately avoids inferring compatibility from a vehicle photo or a broad connector label.

Remaining bottlenecks are reviewed vehicle capabilities and source equipment evidence. Unknown imported connector specifications stay unknown until reviewed. Two-/three-wheeler, proprietary/OEM and swapping support requires exact ecosystem information, not a generic AC/DC label. Catalog and station review APIs exist; production evidence curation and a usable operational review process still need completion.

## G — India station coverage

Implemented: licensed Open Charge Map normalization/import, stable provider references, city/area refresh, bounded nationwide ID-cursor ingestion and public map data.

Current limitations:

- This is not a complete registry of every charger from every Indian operator.
- Upstream licensing and missing data can exclude records.
- Source requests are bounded to 100 provider records; geographic refresh is capped at 50 km.
- National refresh proceeds page by page while the client is active; it is not proof of a complete continuously maintained inventory.
- Stable IDs prevent repeated import duplication; they do not prove that two different upstream IDs represent different physical sites.

Recorded real evidence includes 51 licensed Delhi records imported and four source locations within a widened 50 km Anand search. Those are specific checkpoints, not current nationwide totals. Separate Kochi, Guwahati and Leh probe artifacts record HTTP errors; those failures still need diagnosis/retest, and do not establish absence of chargers in those cities.

## H — City search, filters and map discovery

Implemented: server-side Photon city lookup, India filtering, ambiguity selection, geographic radius queries, equipment filters, compact map/list pagination, favorite/detail endpoints and sourced station information.

Remaining limits:

- A radius search is not an exact city-boundary inventory. “All chargers in Delhi” cannot be certified from these queries.
- A 100 km display search can exceed the 50 km fresh-source query; farther results depend on existing cached data.
- Discovery cursors stop at 10,000 candidates. Post-filter scans are bounded, and compatibility sorting is scoped to the current result page.
- Broad national pin loading, selective filters and card pagination need current live/browser verification together.
- Photon/default tile service reachability, quota behavior and deployment latency remain operational dependencies.
- Earlier nullable road-shield/font-stack map fixes exist, but the latest full-map pages have no fresh rendered-browser acceptance result.

## I — Real charger availability

The schema can store connector observations, authorization and expiry/TTL; the application distinguishes unknown/stale/available/unavailable. It does not turn a directory “operational” flag into live status.

**A production authorized live-status feed is not implemented in the inspected backend.** No OCPI/OCPP operator feed, real connector polling/webhook pipeline or queue/occupancy service was found. A live operating label requires trustworthy, recent operator observations. Changing a database flag is insufficient.

There is also no future availability guarantee. Even current status cannot guarantee an available charger at tomorrow's arrival time.

## J — Station access, payment and entrance evidence

Station details and JourneyProof support access classification, payment methods, required app/account, opening hours, instructions, evidence URLs/dates and operator confirmation. Protected administration routes can review connector and access information.

Pending: populate/review actual evidence for the sites users will rely on, verify time zones/opening schedules, distinguish restricted sites and locate drivable entrances. Existing station POIs do not establish parking access, UPI/card acceptance, free entry or 24-hour availability. The earlier hosted audit found missing payment/access evidence; there is no later comprehensive evidence-quality audit.

Displaying payment requirements is implemented. Taking payments or starting a charging session is outside the current feature scope.

## K — TrueCost calculations and real prices

Implemented: 2–5 selected stations, active owned EV, decimal-safe monetary arithmetic, charging energy/time estimates, energy/session/time/parking charges, inclusive/exclusive tax, source validity, missing-data warnings and conditional cheapest-station ranking. Saved comparisons are server-recomputed.

The largest blocker is reliable structured tariff data. Raw Open Charge Map price notes are not converted into trusted numerical tariffs. Administrator tariff create/retire APIs exist, but there is no automatic official multi-network structured tariff synchronization. Current hosted tariff count/completeness was not verified in this audit.

For a useful comparison, populate current connector-specific tariffs with known fee components, tax treatment, source, validity period and review date. Missing charges must remain unknown. A comparison should refuse a cheapest claim when the selected equipment, currencies or prices do not permit a fair comparison.

## L — Tariff and charging-time model limits

The current contract supports INR, USD, EUR, GBP, AED, JPY and KWD; it does not convert currencies. Supported tax scope is one documented treatment for all charges. Time bills use a fixed billing step.

Not modeled automatically: membership discounts, coupons, dynamic/time-of-day tiers, idle penalties, differentiated tax treatments across components, reservations or exchange rates. Duration uses a user-visible average percentage of the lower compatible vehicle/charger limit. It is not a measured SOC/temperature charging curve.

These limitations must be disclosed and unsupported terms must not be encoded as a deceptively complete tariff. Adding them is a product-scope decision after real supported tariffs work reliably.

## M — Real road routing

The older routing-failure audit is superseded in part. The GeoJSON `Accept` header was corrected, and recorded real requests through the actual RoutingProvider subsequently returned Makarpura–Mumbai fastest and shortest roads: approximately 394.3 km and 384.2 km. Geocoding also succeeded at that checkpoint.

Remaining verification: production Worker access, different regions/long routes, provider quotas, road closures/restrictions, commercial profiles and actual authenticated trip planning. The latest Makarpura–Delhi route-plus-charger live diagnostic was blocked; no successful aggregate charger count is claimed.

No straight-line road fallback exists. Provider failures remain explicit. Vehicle types without a confirmed road profile retain uncertainty; recognizing a scooter/truck category is not universal routing certification.

## N — Charging stops: the main integration gap

The backend planner examines **at most 200 stored station candidates**, selects **at most four positively compatible wired sites**, and budgets roughly **22 road requests**. It is bounded, not exhaustive or globally optimal.

Important current behavior:

1. `planJourney()` reads the stored directory. It does not call the new corridor source-refresh workflow before constructing its charging graph.
2. The new frontend charger list runs after a route result exists and can populate more source locations.
3. Refreshing the pin cache does not automatically recalculate the charging plan.
4. Therefore, additional pins can appear without entering the current plan. A fresh replan can see newly cached data, subject to the same evidence and candidate limits.
5. Candidate shortlisting is based on the initial direct route and sampled geographic proximity; alternate-road coverage is not independently exhaustive.

**Required improvement for dependable planning:** hydrate trustworthy corridor source data before candidate planning, retrieve candidates by useful route coverage/reachability rather than a small bounded box scan alone, and provide a deliberate replan path when new data changes evaluated options. Preserve the external request budget and reject incompatible equipment. Merely displaying every pin is not this fix.

## O — Backups and charger-failure recovery

The engine models conditional backups and simulates a failed planned charger using predicted arrival SOC without taking energy from the failed site. Local tests cover reserve and road feasibility.

Limits: alternatives come from the same small graph; a missing backup can reflect search limits or data gaps, not the absence of alternatives in reality. Separate POIs do not prove independent power supply, access or network reliability. Unknown live operation remains unknown. Multi-failure resilience and a nationwide independent-backup guarantee are not implemented claims.

## P — Battery, duration and journey expense assumptions

Predictions use usable battery, a constant vehicle/assumed consumption rate, reserve, charging target and configurable margins. Missing values are not invented.

The model does not measure live vehicle SOC, battery health/degradation, temperature, weather, elevation, speed, HVAC or payload effects. Road time is a provider estimate without a live traffic prediction guarantee. Stop overhead is assumed. Battery-swapping energy/service-time planning is not automated.

Only estimated charging expenses are supported. Tolls, the cost of starting battery energy, accommodation and other trip expenses are absent; a complete total journey price is unavailable.

## Q — JourneyProof and secure sharing

Implemented: owned saved-journey input is recalculated server-side; summaries combine EV/battery, routes/stops/backups, costs, access/payment and risk evidence. Owners can save/list/open/rename/delete, export private JSON, print/save PDF and create/revoke expiring recipient-specific shares.

Remaining acceptance:

- Complete hosted generation/saving/export and two-real-account share/revoke/expiry verification.
- Verify source freshness and missing-data results with actual vehicles/stations/tariffs.
- Confirm that newly calculated route alternatives remain available; generation can reject a strategy no longer returned.
- Summaries are snapshots, visibly stale after 15 minutes, not continuous monitoring or future-availability certificates.
- Sharing requires the recipient's AYAN account UUID and authentication; it sends no email/message and is not a public bearer link.
- Recipient views deliberately omit private locations, departure time, owner/vehicle/station identity, title and raw geometry. Downloads/printed copies cannot be revoked remotely.

`MODEL_FEASIBLE` is deliberately restricted; a journey with planned charging stops remains verification-dependent. This is a safety/data limitation, not a promise to mark every generated proof green.

## R — Secure calculated storage and legacy results

An earlier audit demonstrated that an owner could directly alter stored calculated status through the Data API. The source now includes the trusted-write migration, server-only calculated writes, relationship guards and attestation checks. Local adversarial tests passed after the fix.

The service secret is now locally present. Recorded hosted zero-row reads verified `calculation_verified_at` visibility on comparisons, plans and summaries. This does **not** prove all hosted grants/triggers/RLS were applied correctly or that a real signed-in save works.

Historical unattested comparisons/plans require server recalculation; historical proofs require regeneration. Old shares can become unavailable until trusted regeneration. Deleted/unowned vehicles or missing provider access can prevent recalculation. Roll out matching API/schema changes together; do not restore arbitrary owner writes to make saving appear to work.

## S — Hosted database, RLS and ownership acceptance

Eight migrations cover accounts, Garage, station data/import, tariffs/comparisons, plans, proofs/shares and calculated-storage hardening. Local SQL tests apply migrations and exercise restricted roles. Explicit user filters coexist with RLS and protected RPCs.

Still unverified on hosted Supabase:

- Full migration-history consistency, grants, triggers and all table/function policies.
- Anonymous public data allowlists and private-table/function denial in the final deployed state.
- Two-account Garage, favorite, comparison, journey, proof and share isolation.
- Direct Data API attempts to forge calculated snapshots after hardening.
- Privileged-write ownership guard behavior and administrator permissions.
- Cascades/deletion behavior, provisioning failures, index/query plans and backup/restore.

The connected management account previously lacked access to AYAN's intended project. Do not apply migrations to an unrelated accessible project. A 200 response for zero rows is not a full database acceptance test.

## T — Background refresh and data operations

The scheduler code exists, but station sync is disabled and production cron is empty. When enabled, the scheduler handles at most four eligible regions per invocation. A region being cached during a user search does not make it an enabled scheduled region.

Pending: reviewed refresh-region coverage, schedules, source-wide quota budgets, monitoring of failed/partial imports, data-age targets, license exclusions, duplicate review, retired connector/site handling and recovery from prolonged outages. Existing coalescing/backoff/caches help; they do not establish a continuously fresh national inventory.

## U — Performance, request budgets and resilience

Implemented safeguards include streamed body limits, finite fetch timeouts, pagination, route response/geometry budgets, bounded graph requests, cache/coalescing, provider retry/backoff on applicable imports and per-IP/per-user production limits.

Items still requiring engineering or measurement:

- Whole-plan time limits/cancellation across multiple upstream routing calls; browser abort does not by itself prove all Worker/provider work stops.
- Idempotency keys for create/save requests. No general idempotency-key mechanism was found; an ambiguous network failure followed by retry can create duplicate documents unless checked at the application level.
- Production cold-start/cache-hit behavior. Routing caches are in Worker memory; they are not a durable globally shared cache.
- Actual query plans with country-scale data, spatial index presence/use, payload sizes and database connection/query load. The migration conditionally creates PostGIS geometry if the extension already exists; hosted extension/index presence is unverified.
- Coordinated provider daily quotas, load tests and many drivers sharing one public IP. General API requests are limited to 60/minute; production journey operations to six/minute/user. These are not proof that external daily limits cannot be exhausted.
- Real high-latency/429/5xx/timeout/outage recovery, mobile bandwidth and memory performance. Lazy MapLibre remains a substantial bundle; earlier build sizes are historical measurements.

## V — Security and operational hardening

Already present: verified Supabase sessions, protected roles, ownership/RLS, strict schemas, secure headers, exact-origin CORS, server-only secrets, redirect refusal for keyed provider requests, calculation attestation, redacted shares and non-sensitive request logging.

Pending verification/hardening:

- Production secret installation/rotation and fresh bundle-secret scan after the final build.
- Deployed Auth abuse protection and rate-limit behavior across real clients.
- A deployment-specific CSP. The checked-in policy limits base/object/frame/form targets but has no full `script-src`/`connect-src` policy.
- Persistent security/admin audit trail, error alerts, monitoring dashboards and incident procedures. Cloudflare observability is enabled in configuration; its usable deployed state and alerting are unverified.
- Retention/deletion rules, recovery procedures and tested backups.
- A fresh dependency/security check on the final release tree. Earlier zero-advisory output is historical and not proof that all vulnerabilities are absent.

These are operational gaps or unverified controls, not newly demonstrated data breaches. The previously reproduced calculation-forgery issue is fixed in checked-in code but still needs full hosted policy confirmation.

## W — Deployment and production environment

Confirmed blocker: empty production `ALLOWED_ORIGINS` causes the production guard to reject requests. For separate static/Worker origins, the frontend needs the real production API origin or an explicitly configured equivalent proxy.

Before release: install production secrets, verify correct environment selection, Auth callbacks, migrations, rate bindings, provider access, supported static headers and SPA fallback; run final typecheck/tests/build, production configuration check and Worker dry-run; then deploy only with authorization and smoke-test actual HTTPS deep links/API origins.

No production deployment or final hosted smoke PASS is established. Local port 8788 is the API, not the React workspace; its informational root/health response does not certify database/provider readiness.

## X — Test evidence and outstanding acceptance

| Evidence | Actual scope |
| --- | --- |
| Latest route-location suite: 51 passed, 0 failed | Focused corridor, source orchestration, map-data, routing, battery and API regressions; fixtures/local checks |
| Map-explorer suite: 21 passed | Independent marker paging, source cursor/license/country checks, city/map/API regressions at that checkpoint |
| Earlier backend baseline: 163 passed | Older full local suite; do not treat as a current final-tree full pass |
| Trusted-storage and integrated workflow checkpoints | Local migrated PostgreSQL-compatible SQL/RLS with controlled identity/provider responses |
| Earlier browser/build reports | Historical fixture-based browser/build results; some browser runners hung after case outcomes |
| Actual provider routing checkpoint | Real Makarpura–Mumbai lookup and fastest/shortest road responses |
| Hosted attestation-column checks | Real zero-row schema visibility only |

Do not sum overlapping suites into a fabricated total. No new tests were run solely for this report.

Outstanding: fresh complete test run, clean current typecheck/build, latest full-map desktop/tablet/mobile browser workflows, real email/OAuth, real hosted CRUD and two-account RLS, new route-plus-charger live flow, actual tariffs/compatibility, failure/expiry/revocation scenarios, deployed production and load/outage/backup checks.

## Y — Features outside the implemented scope

Charging reservations, payments/wallets, remote charger start/stop, OCPI/OCPP network operation, live queues, live vehicle telemetry, native push/SMS/WhatsApp delivery and a complete offline journey system were not implemented as part of AYAN's five-feature driver platform. They should not be advertised as working or added to the critical completion list merely to imitate another operator website.

Unsaved workspace drafts last in per-account, per-tab memory for up to two hours; full reload can lose them. Persisted documents are the durable path. This behavior needs clear UX and current acceptance, not a claim of offline synchronization.

## Z — Prioritized completion and acceptance order

1. **Confirm intended hosted database and trusted storage.** Inventory all eight migrations and final grants/policies/triggers; verify actual save/open/recalculate/delete with two designated accounts, including forgery denial and recipient isolation.
2. **Populate reviewed EV and equipment evidence.** Start with supported real models/variants across relevant categories and representative stations; preserve unknowns and review provenance.
3. **Establish usable charging coverage.** Diagnose failed regional searches, complete a bounded nationwide import/coverage audit and data-freshness process. Set honest coverage claims.
4. **Populate real structured tariffs and access/payment evidence.** Demonstrate a fair 2–5-station comparison with complete applicable charges; retain missing-price behavior elsewhere.
5. **Fix charging-plan/source integration.** Refresh route data before graph construction, improve candidate coverage and replan behavior, and test long routes/backups without relaxing compatibility checks.
6. **Finish real Auth acceptance.** Enable/verify Google if offered; test confirmation/recovery delivery, callbacks, refresh, logout and provisioning.
7. **Finish JourneyProof acceptance.** Generate from real saved plans; verify source quality, export, restricted recipient reads, expiry, revocation and legacy recovery.
8. **Add justified reliability/operations work.** Idempotent creates, deadline/cancellation handling, quota/load monitoring, reviewed scheduled sync, alerts and backup/restore. Decide separately whether notifications/account lifecycle additions are launch requirements.
9. **Run a release acceptance matrix.** Typecheck, full tests, clean browser runner, real signed-in end-to-end journeys and negative paths across desktop/tablet/mobile.
10. **Complete production configuration and deploy after authorization.** Verify actual HTTPS CORS/proxy/auth/secret/header behavior, followed by deployed smoke tests.

Until these are complete, the accurate product statement is: **the integrated backend exists, selected local/API/provider checks pass, but complete trustworthy nationwide behavior and production operation remain unverified or incomplete.**

## Verification-environment blocker

Automatic approval review rejected recent live/backend/browser/build verification after detecting an unrelated Visual Studio telemetry request to an untrusted destination with unknown payload. Those actions were not retried through indirect execution. This report uses available completed evidence and direct source/configuration inspection. The environment restriction is separate from application defects; it also means missing final verification cannot be relabeled as a PASS.

## Evidence and source anchors

- `worker/index.ts`, `worker/configuration.ts`, `worker/env.ts`, `wrangler.jsonc`: API/security/deployment configuration.
- `worker/routes/account.ts`, `src/auth/*`, `src/pages/Workspace.tsx`: account/Auth/settings behavior.
- `worker/routes/ev.ts`, `shared/ev/*`: Garage/catalog/compatibility.
- `worker/routes/stations.ts`, `worker/station-service.ts`, `worker/station-coverage.ts`, `worker/national-coverage.ts`, `worker/station-schedule.ts`, `worker/providers/*`: discovery/source operations.
- `worker/routes/truecost.ts`, `shared/truecost.ts`: cost model and tariff management.
- `worker/saferoute-service.ts`, `worker/routing-provider.ts`, `shared/saferoute.ts`, `src/features/saferoute/useRouteChargers.ts`: road planning and the directory-pin/charging-plan distinction.
- `worker/routes/journeyproof.ts`, `shared/journeyproof.ts`, `worker/trusted-storage.ts`, `supabase/migrations/*`: proofs, ownership and trusted calculated storage.
- `docs/BACKEND-COMPLETION-2026-11-20.md`, `docs/backend-credential-migration-verification.json`, `docs/phase06-production-check.json`: earlier security/schema/deployment evidence.
- `docs/MAP-EXPLORER-2026-11-21.md`, `docs/INDIA-DISCOVERY-2026-11-21.md`, `docs/india-regional-discovery-live.json`, `docs/india-small-town-nearby.json`: geographic coverage evidence and limits.
- `docs/ROUTING-FORMAT-FIX-2026-11-21.md`, `docs/routing-module-live-2026-11-21.json`, `docs/ROUTE-CHARGERS-2026-11-21.md`: later routing fix and latest focused test scope.
