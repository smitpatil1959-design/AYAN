# AYAN VDYUT integration - 3 December 2026

## Implemented

The Worker has a fixed-origin, read-only OCPI adapter for VDYUT Locations and Tariffs. It uses no operator token, forwards no user credentials or locations, refuses redirects, bounds JSON responses/pages and rejects incomplete snapshots. Unknown status stays unknown. Source status-change times are retained separately from the response snapshot time. Availability expires 120 seconds after the current operator snapshot.

Refresh uses a shared, service-role-only database lease and coalesces concurrent requests. Complete imports use stable provider/station/EVSE/connector references, isolate VDYUT from OCM records, flag nearby duplicates without merging identities, retire removed equipment/prices and archive unpublished/removed provider stations. The current-observation index prevents unbounded history growth. Failed retrieval does not renew a stored observation.

Unrestricted energy-only INR tariffs are mapped from OCPI components with explicit VAT and Wh billing steps. Unsupported, conditional, conflicting or missing prices remain unpriced. Price freshness is capped at five minutes; this is AYAN's cache policy, not an operator guarantee. The UI displays connector status, snapshot time and GST-inclusive energy prices, and expires those values. Electrical compatibility evidence is not promoted by a live status response or a maximum voltage/power value.

Discovery, station details, cost comparisons and route calculations refresh the provider before reading canonical data where applicable. The Worker has a minute cron and a feed switch. The filter metadata distinguishes configured feeds from recent physical connector observations. GPS validation rejects invalid, stale and overly coarse positions. Vercel frontend configuration preserves SPA routes, security headers and API boundaries. No frontend or Worker deployment has been performed.

The browser review also repaired malformed place-response handling, restored visible recalculation confirmations, kept the route charger list scrollable on short screens, preserved complete accessible place labels and made unsaved draft updates synchronous before navigation. The existing account boundary still clears drafts and remounts private views when the signed-in user changes. Browser fixtures and selectors were reconciled with the current map workspace and account navigation.

## Hosted database verified

The owner applied `docs/migrations/vdyut_operator_feed.sql` manually through Supabase. Both hosted function bodies match the reviewed file. Execution is denied to anon/authenticated and allowed to service_role; both functions are SECURITY INVOKER with an empty search path. All three indexes and the tariff publisher identity constraint were verified.

The manual SQL execution did not create a CLI migration-ledger entry. Do not rerun this non-idempotent file on the existing hosted project. A future migration-history reconciliation must acknowledge this manual installation. For a new database, apply the fourteen existing ordered migrations first, then this reviewed operator setup once.

Real local ingestion is verified. The actual Worker returned HTTP 200 for its health endpoint and public station discovery, then reported an updated VDYUT snapshot at 14:37:35 IST with one imported location. A separate hosted database query confirmed that timestamp on all four connector observations and four provider tariffs. The public record is VDYUT's Hotel SiyaRam location in Gonde, with four reported CCS2 connectors at up to 160 kW. Tariffs retain INR 22/kWh plus 18% GST (INR 25.96/kWh including GST).

The verification query at 14:39:35 IST was just over 120 seconds after the saved observation: operational observations had correctly expired while all four prices were still within their five-minute validity window. This is a verified snapshot and expiry check, not a promise that those guns remain free. Continuous scheduled refresh still needs verification after deployment. The existing local frontend also returned HTTP 200 with AYAN's title on port 5173; the local API is running on port 8788.

## Verification and outstanding acceptance

- Full automated regression: 313/313 passed, with zero failures, skips or cancellations (`scratch/ayan-release-tests-2026-12-03.log`). This includes SQL/RLS persistence, provider parsing, concurrent refresh coalescing and failure handling, billing steps, malformed place-response recovery, GPS validation and Vercel configuration.
- Fresh frontend and Worker TypeScript checks passed (`scratch/ayan-release-typecheck-2026-12-03.log`).
- Vite production builds passed; the lazy-loaded MapLibre chunk retains its existing size warning. The closing build is recorded in `scratch/ayan-final-accepted-build-2026-12-03.log`.
- The broad desktop/mobile browser review produced 135 passed cases and nine failures before the last fixes (`scratch/ayan-browser-final-verified-2026-12-03.log`). The failures exposed map-readiness, scrolling, stale layout assertions and cold multi-page test timing. These were reviewed and addressed.
- All 16 targeted desktop/mobile scenarios were subsequently verified across the final targeted run and isolated follow-up (`scratch/ayan-final-browser-regressions-2026-12-03.log`, `scratch/ayan-responsive-final-2026-12-03.log`). The targeted run passed 14 cases and timed out on two multi-page reload cases; all four isolated reload/theme checks then passed with the configured default of one browser worker. Functional assertions were retained. An optional screenshot that stalled after assertions was removed from the responsive workflow.
- Targeted coverage includes planning, comparing routes, simulating a failed charger, saving/editing/recalculating/deleting, independent long-list scrolling, phone/tablet/desktop/landscape bounds, GPS-control placement, missing-data handling and reduced motion. Earlier passing checks cover authentication, session refresh, sign-out, owner-scoped export/sharing, Garage and operator price/status expiry. Fixture identities, routes and provider responses are synthetic. The real public API/hosted-data check above is separate.
- A complete fresh 144-case run has not been repeated after the final fixes. Browser runners retained their local webserver during cleanup in this execution environment and were stopped after recording case outcomes. This is not a claim of an uninterrupted clean browser-suite exit or hosted production acceptance.
- The owner's screenshots showed successful Locations and Tariffs responses with a matching tariff ID. Initial direct Node requests failed DNS or timed out. The actual running Worker, checked through a Playwright HTTP request context, successfully fetched the public feed and persisted it to hosted Supabase. See `scratch/ayan-live-api-smoke-2026-12-03.log` and the independent hosted verification above. Public commercial data was refreshed; fixture users or screenshot data were never seeded into the hosted project.
- Production HTTPS frontend/API URLs, deployed secret bindings, CORS, Auth callbacks, hosted workflows, quota acceptance and real-device GPS remain release checks. Deployment identity could not be verified through the restricted execution network. No all-network or all-India live availability claim is made.

The release checker passed the frontend publishable-key and built-bundle secret checks, production guards and rate-limit configuration. It still correctly fails the empty production CORS origin and missing HTTPS API URL (`scratch/ayan-release-readiness-2026-12-03.log`). Vercel access must be added and authenticated before that deployment can be completed. No Vercel or Worker deployment was performed.

The local project and an allowlisted implementation checkpoint are saved in AYAN. An additional persistent archive upload did not complete; no successful remote backup is claimed.

## Sources

- VDYUT public feed and current-snapshot contract: https://vdyut.in/map-feed
- OCPI 2.2.1 tariff component semantics: https://github.com/ocpi/ocpi/blob/2.2.1/mod_tariffs.asciidoc

Reservations, charging start/stop, payments, live vehicle SOC and native background navigation are not supplied by this read-only feed.
