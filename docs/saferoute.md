# SafeRoute — Phase 05

SafeRoute is implemented at `/app/journeys`. It reuses Garage/UniversalFit, ChargeReady, TrueCost, authenticated API calls, MapLibre, and AYAN's existing light workspace styles. Landing, authentication, and previous feature implementations are preserved. Phase 06 is not implemented. The repository uses scoped CSS rather than an installed Tailwind dependency; this change does not replace its styling system.

## Enable real routing

No production road routes, stations, tariffs, or vehicle specifications are seeded. There is no public demo-route or straight-line fallback.

1. Apply `supabase/migrations/20261119080337_phase05_saferoute.sql` to the existing project, after the earlier migrations. If applying in Supabase SQL Editor, run the **complete file**, including `begin;` and `commit;`, once. The migration creates `journey_plans`, its owner/time index, grants, and four RLS policies. It does not modify previous tables or grant new administrator roles. No dollar-quoted functions are involved.
2. Configure an authorized openrouteservice endpoint in server-only `.dev.vars`, or the corresponding Cloudflare Worker bindings/secrets:

   ```dotenv
   ORS_USE_AUTHORIZED=true
   ORS_API_KEY=YOUR_AUTHORIZED_HOSTED_KEY
   # Optional; this is the default hosted endpoint:
   ORS_BASE_URL=https://api.heigit.org/openrouteservice
   ```

   `ORS_USE_AUTHORIZED` is an explicit authorization assertion. Review the provider's current license, usage terms and quotas for your use case before setting it. No paid subscription is introduced or purchased. An authorized self-hosted open-source ORS HTTPS endpoint is also supported and may omit the hosted API key. Do not use an OCM key for ORS, put keys in `VITE_*`, or commit `.dev.vars`.
3. Restart the local Worker (`npm run dev`), or configure bindings and deploy the existing Worker through the project's normal deployment flow. Reopen SafeRoute. `/api/saferoute/config`, authenticated, reports configuration presence without exposing credentials. It does not promise that a key is valid or a provider is reachable.
4. Select an owned EV with usable battery capacity and documented consumption, or enter an explicit personal consumption assumption. The planner never substitutes nominal capacity or derives invented consumption from claimed range. Search and choose both address results, or enter exact coordinates manually. A self-hosted ORS server may not have geocoding; coordinate entry remains supported.
5. Plan, inspect assumptions/readiness, and confirm conditional charging sites before travel. Update the departure time when reopening an old journey. Saved departures are retained rather than silently moved to today.

Official provider documentation used during implementation:

Hosted directions use the current HeiGIT `/openrouteservice/v2` endpoint, and address search uses `/pelias/v1`. The earlier `api.openrouteservice.org` hostname is deprecated. Signup and key management are at https://account.heigit.org/ .

Endpoint correction follow-up: updated hosted directions and Pelias paths against the official migration announcement. The 15 routing/provider/API tests and the frontend/Worker typecheck passed after this correction; no live provider key was used.

- https://giscience.github.io/openrouteservice/api-reference/endpoints/directions/
- https://giscience.github.io/openrouteservice/api-reference/endpoints/directions/routing-options
- https://giscience.github.io/openrouteservice/hosted-api-restrictions
- https://account.heigit.org/info/plans
- https://account.heigit.org/info/tos

## Implementation

The Worker resolves the active/default or explicitly selected **owned** Garage EV. It derives charging capabilities from the existing trusted loader; callers cannot submit capabilities, routes, stations, prices, ownership, or calculated results.

ORS GeoJSON directions supply all road distances, durations and geometry. Geographic distance only shortlists charger candidates. The adapter validates bounded summaries and coordinate arrays, rejects distant snapped endpoints, rejects redirects, keeps authorization in request headers, uses a 12-second request timeout and a two-megabyte response limit, and reports provider authorization, quota and network failures explicitly. No provider error is replaced with fabricated road data.

At most 200 database station records and four positively compatible wired charging sites are evaluated. Candidate selection covers corridor progress, then proximity. Unknown compatibility never becomes a stop. Restricted, known closed, category-blocked, incompatible, or currently authorized-unavailable equipment is excluded. Scheduled closure is checked again at predicted arrival. Unresolved technical evidence, scan truncation and candidate limits make results uncertain. Directory coverage and the candidate graph are not exhaustive.

The graph uses actual directed road requests between candidate sites and the destination. A plan uses at most 22 road requests: two direct preferences plus charger legs. Requests run three at a time. Completed road results are cached in bounded Worker memory (128 entries, 100,000 coordinate points, 15 minutes), isolated by a SHA-256 fingerprint of endpoint, credential, profile and request options; failures are not cached. A calculation exceeding 150,000 returned coordinate points stops explicitly rather than exceeding the Worker memory budget. Locations are not written to a shared public cache. Cache hits retain original fetch timestamps. Cache persistence across Worker instances is not assumed. Snapshot writes exceeding 1.5 MB of UTF-8 JSON are rejected with an actionable size error before the SQL document-size check. Large journeys may need shorter endpoints.

Battery energy is `road km × consumption kWh/100 km × (1 + margin/100) / 100`. SOC uses usable battery capacity. Reserve is enforced at **every leg**, including starting battery, rather than only at the destination. A charge raises SOC to the configured target when necessary. Route prediction uses numeric physical quantities, rounded to six decimals for presentation; financial calculations delegate to TrueCost's decimal-safe engine. Charges/time conservatively use floor(arrival SOC) and ceil(departure SOC). Fees and losses are not invented. The model adds five minutes per charging stop; queues, measured charging curves, traffic, weather, elevation, HVAC, payload effects and battery health are not predicted.

Distance and estimated-time options are selected within the evaluated graph. Identical road options are collapsed. Time selection with unknown charging duration is provisional, not a fastest-trip claim. Charging prices are shown separately per currency, with source, validity, breakdown and missing-data warnings; partial amounts are marked as partial. There is no foreign-exchange conversion, global cheapest-route claim, or invented all-in journey cost. Tolls and initial battery energy costs remain unknown.

Backup feasibility starts at the failed site's **predicted arrival SOC**, without charging there. Directed recovery legs can reach another charger or the destination while preserving reserve. Failure simulation recomputes the current baseline, then joins the already-traveled prefix and recovery suffix; previous charging time, energy and fees are retained. A failed site is excluded from further use. There is no independence/availability guarantee for backup records. Future availability is always unconfirmed, so plans requiring charging remain uncertain.

Car/SUV/taxi/MPV categories use `driving-car`; electric bicycles use `cycling-electric`. Commercial categories use `driving-hgv` and require actual dimensions, operating weight and axle load; these user-supplied constraints keep readiness uncertain. Scooters, motorcycles and three-wheelers have no dedicated ORS profile in this integration. They receive a visibly uncertain driving-car scenario with highways avoided, which is **not proof of vehicle-specific road legality**. Swapping is not modeled automatically because ecosystem-specific energy and service-time evidence is required.

## Private APIs

All endpoints require a Supabase-verified user and the existing API rate limiter. Every journey query also filters `user_id`; RLS independently enforces ownership. Writes recompute results using current server-side vehicle, station, road and tariff data. Strict Zod schemas and the existing streamed body limit reject forged result fields and oversized requests.

| Method | Endpoint | Behavior |
|---|---|---|
| GET | `/api/saferoute/config` | Configuration presence; no secrets |
| GET | `/api/saferoute/locations?q=...` | Explicit bounded address search |
| POST | `/api/saferoute/plan` | Current road, battery, stop, price and backup scenario |
| POST | `/api/saferoute/simulate` | `{input, failed_station_id}`; recovery from failed stop |
| GET | `/api/saferoute/journeys?offset=0` | Private page of 20 journeys |
| POST | `/api/saferoute/journeys` | `{name,input}`; recompute and save |
| GET | `/api/saferoute/journeys/:id` | Owned historical snapshot |
| PATCH | `/api/saferoute/journeys/:id` | `{name,input}`; edit and recompute |
| POST | `/api/saferoute/journeys/:id/recalculate` | Recompute retained saved inputs |
| DELETE | `/api/saferoute/journeys/:id` | Delete owned plan |

Snapshots are private planning documents, not bookings, invoices or live safety evidence. The UI labels reopened snapshots, hides predictions when inputs or active vehicle change, and requires replanning before updating a saved snapshot. If the saved EV differs from the current active EV, the difference is displayed. Deleting an EV leaves its historical journey readable/deletable; recalculation needs an owned current EV.

## Changed files

- `shared/saferoute.ts`: strict contracts, profile selection, graph/battery engine, backups and recovery.
- `worker/routing-provider.ts`: authorized ORS adapter, response/request bounds and memory cache.
- `worker/saferoute-service.ts`: existing data integration and current server calculation.
- `worker/routes/saferoute.ts`, `worker/index.ts`, `worker/env.ts`: protected APIs and bindings.
- `src/features/saferoute/SafeRoute.tsx`, `RouteMap.tsx`, `saferoute.css`: responsive planner, comparisons, battery chart, map, costs, warnings and persistence controls.
- `src/Router.tsx`, `src/pages/Workspace.tsx`: SafeRoute navigation and accurate workspace copy.
- `supabase/migrations/20261119080337_phase05_saferoute.sql`: private journey table and RLS.
- `.dev.vars.example`, `.gitignore`: server configuration example and ignored QA output.
- `tests/saferoute.test.ts`, `saferoute-provider.test.ts`, `saferoute-api.test.ts`, `saferoute-db.test.ts`, `tests/fixtures/saferoute.ts`, `tests/browser/saferoute.spec.ts`: deterministic fixtures and verification.
- `docs/saferoute.md`: setup, behavior, limitations and validation record.

## Validation and deployment status

Actual final verification on 19 November 2026:

| Check | Observed result |
|---|---|
| `npm test` | **124 passed, 0 failed**, clean exit 0 |
| `npm run typecheck` | Frontend and Worker passed, clean exit 0 |
| `npm run build` | Passed, clean exit 0; dependency annotation/MapLibre chunk warnings |
| Full Playwright regression | **50 case outcomes passed** across Garage, ChargeReady, TrueCost and SafeRoute; desktop/mobile projects and tablet checks |
| Final SafeRoute browser recheck | **12 case outcomes passed**, including MapLibre readiness, after final UI changes |
| Playwright runner termination | Case outcomes completed; Windows runner hung in teardown and was interrupted. This is not a clean test-runner exit. |
| Hosted ORS request | Not run: no authorized routing configuration |
| Hosted journey RLS/persistence | Not verified: migration application blocked; local PostgreSQL policy checks passed |

The calculation/provider/API/RLS suite passes locally. PGlite applies all migrations and exercises actual PostgreSQL policies: owner CRUD, foreign EV rejection, owner-transfer denial, anonymous denial and document size limits. API integration tests run the real Hono app with controlled Supabase/provider HTTP fixtures. Browser tests run actual Chrome on desktop, mobile and tablet viewports, exercising route selection, battery controls, MapLibre geometry/markers, failure simulation, save/open/edit/recalculate/delete, stale-result suppression, address selection and absent-provider behavior. Browser HTTP/authentication/road and tile data are explicitly synthetic test fixtures, never production seeds.

The production build and frontend/Worker typecheck pass. Existing dependency annotation warnings and the large lazy-loaded MapLibre chunk warning remain. Windows Playwright prints all case outcomes but can hang during teardown; outcome counts and any interrupted runner termination are reported separately from a clean CLI exit.

The live authenticated workspace was inspected and correctly reports absent routing configuration and unavailable journey storage. Local `.dev.vars` has no ORS authorization/key/base configuration. The Supabase connector refused migration inspection with a permission error; native browser inspection worked, but editor interaction failed with `coordinate input geometry is unavailable`. The Phase 05 migration is therefore **not confirmed applied remotely**. Hosted routing and production database persistence are **not verified**. Do not treat fixture-based browser/API passes as a live provider/database end-to-end certification.

The Supabase CLI migration creation command also failed because its telemetry write targeted a directory outside the writable workspace. The migration filename was created locally from the actual UTC timestamp. No paid resources, credentials or provider accounts were created.
