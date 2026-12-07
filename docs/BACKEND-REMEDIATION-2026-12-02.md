# AYAN backend remediation — 2 December 2026

**Implementation advanced; production acceptance remains blocked.** AYAN is not deployed yet, as confirmed by the owner. This record supersedes the implementation gaps in the 21 November audit wherever later fixes are listed. It does not convert historical provider successes or local fixtures into a live production pass.

No hosted migrations, real account deletions, registration emails, production imports or deployment were performed in this remediation. No credential values are included.

## Fixes completed in this pass

### Missing account records recover without an administrator intervention

Previously a valid Auth account with a missing profile/preferences row stopped at `ACCOUNT_NOT_PROVISIONED`. The frontend now makes one authenticated, explicit `POST /api/account/repair`, then retries the failed read once. It cannot loop indefinitely or silently replay another account's request after a session change.

The new `repair_own_account()` SQL function obtains the owner from `auth.uid()`. It accepts no identity, role or profile arguments. It adds only missing profile, preferences, driver role and Garage-settings rows; existing names, preferences, role assignments and vehicle selections are preserved. User metadata cannot grant administrator privileges. Anonymous calls and nonexistent users are denied. This recovery requires its new migration to be applied remotely.

### Settings can export application data

Settings → Security now has **Download my data**. Eleven allowlisted resource groups cover profile, preferences, roles, Garage, Garage selection, custom charging capabilities, favorites, comparisons, journeys, proofs and outgoing sharing records.

The API authenticates every request, uses the caller's JWT/RLS, explicitly filters the owner and pages by stable keys in batches of 25. Arbitrary table names, alternate owners and invalid cursors are rejected. The frontend downloads JSON only after every resource finishes successfully. It aborts on account change/unmount, detects cursor loops and rejects oversized downloads instead of claiming a complete partial file. It rechecks the account immediately before creating the download.

This is an application-record export, not an Auth-secret export or a transaction-consistent database backup. Other users' incoming private proof documents are not included. Browser download behavior is prepared for acceptance but has not been rendered/tested here.

### Guarded self-service driver-account deletion

Settings → Security now supports account deletion with exact typed confirmation: `DELETE MY ACCOUNT`. The backend validates the session with Supabase before accepting authentication-time claims. Authentication must have occurred within five minutes; refreshing an old token does not count as signing in again. Administrator accounts require an ownership review and cannot use this path.

Only the verified caller's ID reaches the server-only Auth administration client. Global refresh sessions are revoked before requesting a hard deletion. Revocation failures stop deletion; deletion failures never return success. Raw upstream errors and server credentials are not exposed. The UI provides an explicit sign-in-again action for an older session.

An isolated database test verifies removal of the driver's profile, preferences, roles, Garage/charging paths/selections, favorites, saved calculations, journeys, proofs and both incoming/outgoing share permissions. Another driver's records and shared public charging-station records survive. These are disposable test records; no real account was deleted. Existing downloaded exports/prints cannot be revoked by deleting an account.

### Scheduled refresh no longer starves overdue regions

The old scheduler selected four rows before checking whether they were due. Fresh regions with long refresh intervals could occupy all slots while later overdue regions waited indefinitely.

The new service-role-only `due_charging_sync_regions()` filters due times, enabled state and the 15-minute attempt cooldown **before** its bounded selection. It keeps the four-region maximum and stable ordering. A partial index supports selection. Anonymous/authenticated browser roles cannot execute it.

Scheduled DB/provider calls now share cancellation and a finite deadline. A failed region does not prevent attempting the remaining selected regions. Structured logs record selected/refreshed/failed counts and whether the deadline was reached. Scheduling stays disabled until reviewed regions, quotas and production configuration exist; this change does not silently begin imports.

## Important earlier fixes retained

- Charging-source corridor hydration now occurs before backend stop selection when charging may be needed. The planner considers up to ten distributed compatible sites across bounded source areas, with cancellation and a bounded road-request budget. Map pins remain separate from approved charging stops.
- Calculated comparisons, journeys and proofs use owner-scoped idempotency keys, payload hashes, SQL uniqueness and server-only attested writes. Unknown results are not trusted through direct client writes.
- Upstream Auth outages return service-unavailable responses rather than falsely expiring a valid session. Account switches are checked around retries and token refresh.
- Garage add/edit uses five straightforward fields and documented model-version defaults. Existing source coverage is 65 versions across 31 of the 123 catalogue models; the remaining 92 do not acquire invented specifications.
- Foreground journey GPS following and proximity alerts exist. This is separate from a guaranteed background navigation/push service and from live operator availability.

## Migrations and safe rollout

Eleven migrations are now checked in. The two generated in this pass are:

1. `20261202165645_account_self_repair.sql`
2. `20261202170132_station_schedule_due_regions.sql`

The earlier `20261202052521_calculated_request_idempotency.sql` is also required for the matching frontend/API. Complete hosted application of these migrations is **unverified**. Do not rerun already-applied migrations; compare the intended project's ledger first. `HOSTED-SECURITY-ACCEPTANCE.sql` now includes the new function privileges and the migration ledger in its read-only inventory.

The new migrations add functions/indexes and no sample vehicles, stations, prices or availability. Disposable PGlite tests apply all eleven migration files in filename order. That verifies SQL behavior under emulated Auth identities, not the real hosted Auth/email/Storage services.

Rollout order is database migration review/application → matching Worker/frontend → authenticated acceptance → production release. A missing repair RPC or scheduler RPC fails explicitly. Keep refresh disabled until its operational prerequisites are ready.

## Verification evidence

| Check                                                       | Actual result                  | Limits                                                                                                                                                                                    |
| ----------------------------------------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Final focused backend regression                            | PASS — 69 tests                | Account lifecycle, recovery/export, scheduler, SQL/RLS, integrated workflow, trusted storage, idempotency, corridor, cancellation and production guards; controlled identities/providers  |
| Full frontend TypeScript                                    | PASS                           | `tsc --noEmit -p tsconfig.json`; no browser rendering/build implied                                                                                                                       |
| Full Worker TypeScript                                      | PASS                           | `tsc --noEmit -p tsconfig.worker.json`                                                                                                                                                    |
| Changed browser acceptance spec typecheck                   | PASS                           | Prepared scenarios compile; not executed in a browser                                                                                                                                     |
| Changed TypeScript/JS formatting and read-only probe syntax | PASS                           | Parser/style checks, separate from runtime acceptance                                                                                                                                     |
| Hosted management access                                    | BLOCKED                        | Supabase connection denied access to AYAN project `fgrqdkqbtkzlyblynlth`; unrelated projects untouched                                                                                    |
| Narrow read-only hosted API probes                          | UNVERIFIED                     | All six probes timed out/failed networking; no returned provider state or row counts can be inferred                                                                                      |
| Fresh production build and rendered browser acceptance      | UNVERIFIED / execution blocked | Prior automatic execution review rejected these operations after detecting unrelated Visual Studio telemetry to an untrusted destination with unknown payload; no indirect retry was used |
| Production deployment / HTTPS workflow                      | NOT PERFORMED                  | Owner confirmed no deployment yet; no real production origins exist                                                                                                                       |

Final regression log: `scratch/backend-remediation-final-2026-12-02.log`. Earlier overlapping runs are retained for diagnosis and are not added to the final test count. The tests do not contact real accounts or live charger operators.

The read-only probe script pins the intended project host, rejects redirects, reads local credentials without printing them, and records only provider-enabled booleans or HEAD/count metadata. Its timeout result is saved in `hosted-readonly-remediation-2026-12-02.json`. Configuration presence is recorded separately in `backend-remediation-configuration-2026-12-02.json`; presence does not establish feature success.

## One-by-one disposition of the original audit

| Area                        | Current implementation / fix                                             | Acceptance still required                                                                                                  |
| --------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Local keys                  | Supabase public/server, OCM and routing configuration present            | Production bindings, quotas and actual successful hosted workflows                                                         |
| Registration/login/recovery | Existing Auth flows retained; missing-row repair added                   | Real confirmation/recovery delivery, expired links, callbacks and revocation                                               |
| Google OAuth                | Client preflight/friendly failure handling retained                      | Owner must configure/reverify Google in Supabase; latest live state is unverified, last recorded check was disabled        |
| Settings                    | Profile/preferences persist through existing APIs; export/deletion added | Hosted persistence, export and deletion with designated disposable accounts                                                |
| Notification preferences    | Stored preferences and foreground trip alerts exist                      | Real reminder/push delivery is not implemented; preference switches alone are not delivery                                 |
| Avatar                      | Existing image-URL editing                                               | First-party image upload is not implemented                                                                                |
| EV Garage                   | Five-field setup and sourced defaults; CRUD/selection tested locally     | Complete current reviewed model/variant applicability and real hosted persistence                                          |
| UniversalFit                | Evidence-based compatibility engine retained                             | Reviewed vehicle/equipment electrical/protocol evidence; missing usable battery/consumption must remain explicit           |
| Nationwide discovery        | City lookup, map pagination, filtering, source refresh retained          | Measured region/corridor coverage, smaller-city gaps, duplicate review and source quotas; no claim of every Indian charger |
| Map/console behavior        | Existing map style/font fixes and current TS checks retained             | Fresh desktop/mobile browser console/render/network acceptance                                                             |
| Live availability/queues    | Freshness/status storage exists                                          | No authorized operator/OCPI feed supplied; occupancy/queue integration unavailable                                         |
| Station access/payment      | Sourced fields and details exist                                         | Current opening, access, account/app, entrance and fee evidence                                                            |
| TrueCost tariffs            | Calculation engine and trusted saving retained                           | Current complete connector-specific official tariffs, taxes and validity; source notes are not numerical tariffs           |
| Road routing                | Correct GeoJSON provider request path retained                           | Fresh representative real provider routes; prior live route successes are historical only                                  |
| Charging-stop planning      | Earlier corridor-before-plan integration retained                        | Real reviewed compatible candidates, quotas and long-route acceptance within published limits                              |
| Battery/backups             | Energy/reserve/backups model tested locally                              | Documented usable capacity/consumption and charger evidence; no live vehicle SOC, weather/health model or swapping planner |
| JourneyProof                | Calculation, saving, private sharing and projection retained             | Hosted owner/recipient access, expiry/revocation, export and historical recalculation                                      |
| Database/RLS                | Trusted result protection plus new owner-only recovery                   | Intended hosted migration ledger, grants, two-account attacks, advisors and indices                                        |
| Retry safety                | Earlier calculated-create idempotency retained                           | Apply its SQL migration; perform ambiguous hosted failure/retry acceptance                                                 |
| Refresh/reliability         | Due-region starvation and cancellation fixed                             | Enable reviewed schedules, verify partial imports, provider cooldowns and alerting                                         |
| Performance/quotas          | Bounded candidate/source/road budgets retained                           | Country-scale load, daily quota budgets and shared-IP behavior                                                             |
| Monitoring/recovery         | Structured request/scheduler logs exist                                  | Production alerts, incident response and a demonstrated backup restore                                                     |
| Hosting/security headers    | Existing fail-closed production checks retained                          | Real frontend/API origins, exact CORS/Auth redirects, secrets, SPA rewrites and deployed smoke tests                       |
| Full acceptance             | 69 focused tests and full TS checks pass                                 | Approved browser/build runtime plus real hosted Auth/data and production acceptance                                        |

Reservations, wallets, remote charging control and fleet/operator-network management remain outside the implemented five-feature scope. They are not implied by directory, planning or tariff features.

## External actions that unlock completion

1. Reconnect Supabase with the account that owns the intended AYAN project. The current connector cannot inspect/apply its migrations. A reconnect request is pending; no keys should be posted in chat.
2. Review/apply only unapplied migrations in that project, then run the read-only security inventory and designated two-account hosted workflow.
3. Configure Google provider credentials and exact local callbacks in the project's Auth dashboard. Google secrets belong in its provider settings, not the frontend or chat.
4. Supply authorized current operator availability/tariff feeds and reviewed vehicle/equipment sources. These require real evidence; unknown fields cannot be repaired by invented data.
5. Resolve the approved browser/build execution environment, then run rendered mobile/desktop acceptance and a fresh production build.
6. After deployment destinations are chosen, configure actual HTTPS frontend/API origins, production secrets, callbacks, reviewed refresh schedules and operations. No production URL was invented.

Until those checks pass, report AYAN as **locally strengthened, hosted/production acceptance pending**, not fully production-ready.
