# AYAN production hardening — 2 December 2026

Later acceptance and account/scheduler changes are recorded in [the backend remediation record](BACKEND-REMEDIATION-2026-12-02.md). In particular, full frontend and Worker TypeScript checks subsequently passed. Browser/build and hosted certification remain unverified. This document preserves its earlier checkpoint results.

**Overall: BLOCKED / not production-certified.** This implementation closes important backend gaps, but hosted access, real datasets, production origins and fresh browser/build acceptance are still required. No deployment, hosted migration, hosted account creation or private production-record modification was performed.

## Implemented changes

### Route data is loaded before charging-stop planning

- Moved the road-corridor spatial filter into shared TypeScript, preserving the frontend import path.
- The backend obtains actual fastest/shortest provider roads, then refreshes relevant licensed source areas before reading charging candidates when charging may be necessary. Source failures preserve stored locations and add explicit coverage warnings.
- Source areas are selected across the full road alternatives, including their far ends, within twelve refresh areas. Geographic sampling is explicitly a shortlist, not driving distance or battery reachability.
- Reads up to 100 nearby records per selected area instead of selecting the first 200 records in one broad bounding box. Stable station IDs deduplicate overlapping area results; exact road-segment proximity excludes off-corridor records.
- Candidate selection supports up to ten positively compatible wired sites, distributed across route progress. Small candidate sets preserve the previous directed graph. Larger sets use forward/skip-one roads to stay within 23 road requests including the two direct alternatives.
- Short trips that can reach the reserve under the stated energy model do not needlessly depend on a charging-source refresh. Missing capacity/consumption never activates this shortcut.
- Explicit source/search limits remain; this is not exhaustive global optimization or a guarantee that every suitable charger has been considered.

### Cancellation and finite upstream calls

- Planning has a 75-second cancellation/deadline signal; source refresh has a separate 25-second budget. Database bookkeeping has bounded calls so source failures can be recorded after cancellation.
- Routing and station candidate requests propagate cancellation. A cancelled driver cannot cancel another driver's identical in-flight road request; completed road caching remains available.
- Supabase authentication, authenticated reads, public catalog/discovery reads and trusted calculated writes now use bounded fetches that preserve headers and supplied abort signals.
- Supabase upstream outages return `503 AUTH_UNAVAILABLE` instead of falsely returning an expired-session `401`.
- The frontend rechecks account identity after token refresh, before retrying an old request or signing out. Browser regression scenarios were added for refresh/account-switch races; these scenarios were not executed here.

### Safe create/save retries

- Comparisons, saved journeys and JourneyProof use a common server-calculated save path.
- An optional UUID `Idempotency-Key` is scoped to the authenticated owner and resource. A SHA-256 fingerprint of the validated original payload detects conflicting reuse with `409 IDEMPOTENCY_CONFLICT`.
- The database uniquely indexes `(user_id, request_id)` for each calculated-document table, protecting against duplicate inserts across Worker isolates. In-memory coalescing also avoids duplicate work for matching in-flight saves in one isolate.
- Replays read through the caller's RLS and return the existing record. Private ownership validation and server-only attested writes remain in force; request headers never become authorization.
- The frontend retains an uncertain save operation for retries, preserves its key through token refresh, clears it after success, expires it after fifteen minutes and clears it on account change/sign-out.
- Existing callers without the new header remain supported. **Apply the new migration before rolling out the new frontend**, which sends retry identifiers on calculated creates. Missing migration columns fail explicitly rather than pretending retry safety works.

### Release readiness diagnostics

- Administrator readiness now checks retry/attestation columns and reports counts for published reviewed variants, reviewed active connectors, current declared-complete fee/tax records and confirmed access evidence.
- Missing/unknown datasets, storage columns, required configuration and production origins produce explicit blockers.
- Positive counts do not certify live operation. The report always distinguishes configuration/data prerequisites from actual hosted acceptance and never labels an untested deployment production-ready.
- Added read-only hosted security inventory SQL and `npm run verify:release`, which records local typecheck, test, build, browser-fixture and production-configuration results when run in an approved execution environment. It neither deploys nor applies migrations, and a local pass remains separate from hosted production certification.

### Test maintenance

- Fixed live-clock synthetic API/journey tariff fixtures that expired on 1 December. Fixed-clock calculation fixtures remain fixed; production expiry checks were not weakened.
- Added focused source-hydration/order, long-route coverage, candidate budget, cancellation, cross-request isolation, retry/SQL uniqueness, fingerprint constraints, metadata privilege and readiness regressions.

## Database migration and rollout

New migration: `supabase/migrations/20261202052521_calculated_request_idempotency.sql`.

It adds nullable `request_id`/`request_hash` columns, paired-value constraints and owner/request unique indexes to `charging_comparisons`, `journey_plans` and `journeyproof_summaries`. It adds no sample data, changes no RLS policy and grants no new client write privileges. Restricted clients cannot modify these server-written retry fields. Existing rows remain valid.

Local PostgreSQL-compatible tests applied the actual migration and verified constraints, duplicate rejection and denied authenticated metadata writes. **Hosted application is unverified and was not attempted.** Apply all nine migrations in order to AYAN's intended environment, verify final grants/policies, then roll out the matching API/frontend together. Existing production code was not deployed or changed remotely by this work.

## Actual verification

| Check | Result | Scope |
| --- | --- | --- |
| Final backend/authentication/SQL regression | **PASS — 47 tests** | Auth boundaries, Google client flow, APIs, trusted storage, actual migrated SQL/RLS, the integrated five-feature workflow, source planning and retry logic; identity/provider fixtures |
| Calculation/discovery/security regression | **PASS — 96 tests** | Compatibility, tariff arithmetic/expiry, battery/backups, routing protocol, corridor geometry, source orchestration, map pagination, city lookup, production guards and readiness logic |
| Strengthened retry SQL assertions | PASS in focused recheck | Duplicate owner/request index and missing-hash constraint; see focused test output |
| New release-runner JavaScript syntax | PASS | `node --check scripts/verify-release.mjs`; the full runner was not executed |
| Formatting/parser checks | PASS at completed check | Changed TypeScript/TSX/CSS-facing modules and test files; not a TypeScript semantic certification |
| Fresh whole-tree typecheck and production build | **UNVERIFIED** | Earlier automatic execution-review rejection remains unresolved; no indirect workaround attempted |
| Actual browser test for this implementation | **UNVERIFIED / BLOCKED** | Existing suites and added scenarios are available, but no new rendered browser result is claimed |
| Intended hosted Supabase project access | **BLOCKED** | `get_project` for configured project returned permission denial; other connected projects were not queried or modified |
| Hosted migrations, real accounts and two-account RLS | **UNVERIFIED** | No authorized management access/browser session for final acceptance |
| Real provider plus current EV/tariff workflow | **UNVERIFIED in this pass** | Earlier provider successes remain historical evidence, not a current aggregate workflow pass |
| Production deployment | NOT PERFORMED | No production origins were supplied; checked-in production CORS remains deliberately blank |

The two regression runs are separate scope records, not a claim that the complete current test suite passed. Do not reinterpret synthetic identity/provider fixtures as hosted-user or live-operator verification.

Logs: `scratch/production-hardening-backend-2026-12-02.log`, `scratch/production-hardening-calculations-2026-12-02.log` and `scratch/production-hardening-routing-2026-12-02.log`.

## Confirmed external blockers

1. **Supabase account access:** the connection cannot manage AYAN's configured project `fgrqdkqbtkzlyblynlth`. Reconnect the account that owns this project before inspecting/applying hosted migrations or certifying policies. Do not use another visible project.
2. **Production origins:** actual frontend/API URLs were requested but not supplied during implementation. Exact HTTPS origins, Auth callbacks and deployed secrets must be configured; they cannot be invented.
3. **Reviewed data/operator evidence:** current complete vehicle capability, structured tariff, access/payment and authorized live-status coverage is not established. No vehicle specifications, prices, stations or availability were fabricated. No authorized live operator feed was supplied, so unknown availability remains unknown.
4. **Verification environment:** earlier automatic approval review rejected browser/server/build/live-diagnostic execution after detecting unrelated Visual Studio telemetry to an untrusted destination with unknown payload. This rejection remains unresolved. The blocked operations were not repeated through another execution path; narrowly scoped local tests continued.
5. **Real account acceptance:** email/Google callbacks, hosted saving/reopening, private exports, named-recipient sharing/expiry/revocation, logout/refresh and mobile rendering still need real designated test sessions in the approved runtime.

## Remaining limits and scope

- Licensed public directory coverage is not every Indian charger. Refresh/pagination, licensing and provider quotas remain bounded. Long routes and dense areas can be partial; warnings remain explicit.
- Ten candidate sites and a sparse road graph are a bounded model. Other feasible/cheaper/backward recovery routes may exist; battery predictions still use documented consumption/charging assumptions.
- Tolls/complete journey expenses, live vehicle telemetry, charger reservations/payments/remote control, operator OCPI/OCPP feeds and guaranteed future availability are not implemented claims.
- Existing notification switches store preferences only; delivery, first-party avatar upload and self-service account lifecycle additions were not added in this pass. They are disclosed limits rather than simulated features.
- Cron ingestion remains disabled until reviewed areas, provider quotas and an authorized production schedule are configured. Monitoring alerts, load behavior and backup/restore still require operational acceptance.

## Files changed

- Shared geometry: `shared/route-corridor.ts`, frontend compatibility export `src/features/saferoute/routeCorridor.ts`.
- Planner/source/transport: `worker/journey-corridor.ts`, `worker/saferoute-service.ts`, `worker/routing-provider.ts`, `worker/station-coverage.ts`, `worker/bounded-fetch.ts`.
- Save/auth/security: `worker/calculated-save.ts`, `worker/trusted-storage.ts`, `worker/middleware/auth.ts`, calculation routes, public catalog/station routes, `worker/index.ts`.
- Frontend transport/session: `src/lib/saveRequests.ts`, `src/lib/api.ts`, `src/auth/AuthProvider.tsx`.
- Readiness: `worker/release-readiness.ts`, `worker/routes/readiness.ts`, new SQL migration, `docs/HOSTED-SECURITY-ACCEPTANCE.sql`.
- Verification: focused new tests, live-clock fixture updates, two additional browser scenarios, `scripts/verify-release.mjs`, `package.json`, README and this report.

Primary implementation references checked: [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [column privileges](https://supabase.com/docs/guides/database/postgres/column-level-security), [request cancellation](https://supabase.com/docs/reference/javascript/using-modifiers-abortsignal), and the current Supabase changelog. These references do not verify AYAN's hosted state.
