# AYAN free data and deployment setup

Checked 3 December 2026. No API key values belong in this document, chat, screenshots or frontend bundles.

## Charging locations: Open Charge Map

1. Open https://openchargemap.org/profile and sign in using your own account.
2. Choose **My profile → My apps → Register an Application**.
3. Register AYAN and obtain the free key.
4. Store it as `OCM_API_KEY` in the local Worker configuration, and later as a Cloudflare Worker secret.

AYAN already has local OCM configuration. Do not replace a working key merely because a new one can be created. This review verified 2,013 India directory stations and 2,744 connector records in the intended hosted database. It did not verify fresh upstream retrieval from this execution environment.

Directory coordinates, connector listings and source notes are real sourced data. An Operational directory listing is not a free/busy observation. Coverage is incomplete; do not describe these as every Indian charger. Cache and throttle queries; OCM provides no service-level guarantee. Keep attribution and original-data licensing checks.

Official API and usage: https://www.openchargemap.org/develop/api

## Roads and trip planning: openrouteservice / HeiGIT

1. Create your own account at https://account.heigit.org/ and verify your email.
2. Select the free Standard plan and create an API key in the account dashboard.
3. Store it as Worker-only `ORS_API_KEY`.
4. Use `ORS_BASE_URL=https://api.heigit.org/openrouteservice`. Set `ORS_USE_AUTHORIZED=true` after reviewing the provider terms.

The documented Standard Directions quota is 2,000 requests per day and 40 per minute. Check your account dashboard for your actual limits. One AYAN journey can use multiple road requests while evaluating stops; this is not 2,000 complete journeys. This is real road routing, not live traffic or vehicle telemetry.

The old api.openrouteservice.org hostname was removed on 24 November 2026. AYAN's current default already uses HeiGIT; preserve it.

Plans: https://account.heigit.org/info/plans

Provider FAQ: https://giscience.github.io/openrouteservice/frequently-asked-questions

## Device GPS and basemaps

Browser GPS needs no API key. Open AYAN over HTTPS, enable location services on the device and allow the browser's location request. Position quality depends on the device. Discovery now rejects stale, invalid or overly coarse positions, and displays approximate accuracy. Active journeys already use high-accuracy position watching while visible.

Browser location and notifications do not provide guaranteed background navigation on a locked phone. Actual GPS/notification field acceptance is still required. No location is invented when permission is denied.

The existing MapLibre/OpenFreeMap basemap does not require a paid Google Maps key. Preserve OpenStreetMap attribution and comply with provider usage policies.

## Operator status and tariff source: VDYUT

VDYUT's official map-feed documentation says its public Locations and Tariffs feeds accept plain GET requests without a token. The documented polling interval is once per minute. Optional partner tokens can be requested directly from the operator.

- Documentation: https://vdyut.in/map-feed
- Locations: https://api.vdyut.in/ocpi/2.2.1/locations
- Tariffs: https://api.vdyut.in/ocpi/2.2.1/tariffs
- Partner enquiries: connect@vdyut.in

The owner confirmed successful Locations and Tariffs responses in their browser. AYAN now implements a read-only adapter, a database refresh lease, complete-snapshot imports and expiring status/price display. The owner installed the reviewed SQL manually and the hosted definitions and restricted function grants were verified. Do not rerun `docs/migrations/vdyut_operator_feed.sql` on the existing project. For a new project, apply the fourteen ordered migrations first, then that setup once.

Keep `VDYUT_FEED_ENABLED=true` only with the matching schema installed, and provide the Worker's existing server-only Supabase credentials. Availability expires after 120 seconds; supported energy-only prices expire within five minutes. Unsupported pricing stays unpriced. The tariff in the owner's response was INR 22/kWh plus 18% GST, or INR 25.96/kWh including GST.

This covers VDYUT's own network. The real local API successfully fetched a current operator snapshot and updated one location, four connector observations and four provider tariffs in hosted Supabase. An independent database query confirmed the snapshot timestamp and expiry. Initial direct Node networking failures did not prevent the actual Worker from fetching the feed. Ongoing scheduled refresh from a deployed Worker remains an acceptance check. Never seed screenshots or documentation examples as live observations. A status-change timestamp can be older than the current snapshot response; AYAN stores both separately. See the integration report for exact verification and release checks.

For other networks, request read-only OCPI Locations and Tariffs access from their partnership/integration team. Ask whether a student/noncommercial pilot is free. OCPI being an open protocol does not make a network's data or access free. Do not extract private app keys or scrape undocumented endpoints.

## National coverage beyond the available sources

The source refresh verified 2,017 active India location records: 2,016 OCM records and one direct VDYUT location. AYAN's new Data coverage view distinguishes those records and fresh physical connector readings from the historical government total of 52,718 installed stations on 29 July 2026. A national total cannot supply GPS coordinates or live status. See [the national coverage report](NATIONAL-COVERAGE-2026-12-03.md) and [the BEE access-request email](INDIA-NATIONAL-DATA-ACCESS.md). No additional station data or live-feed access has been assumed.

## Vercel frontend and the existing Cloudflare API

The project now includes `vercel.json`: Vite build, `dist` output, SPA deep links for /app, /auth and /discover, security headers permitting same-origin geolocation, immutable generated assets and an uncached notification worker. API routes are not rewritten into HTML.

Set these frontend variables in Vercel before building:

- `VITE_SUPABASE_URL`: the intended AYAN project's HTTPS URL.
- `VITE_SUPABASE_PUBLISHABLE_KEY`: its public/publishable key.
- `VITE_API_BASE_URL`: the deployed Cloudflare Worker's exact HTTPS origin.

Worker secrets hold Supabase server credentials, `OCM_API_KEY` and `ORS_API_KEY`. Do not put any of those server credentials in Vercel's VITE_ variables. Set the Worker's production `ALLOWED_ORIGINS` to the actual Vercel production origin and any specifically approved preview origins; do not use wildcards. Configure Supabase Site URL and exact `/auth/callback` and `/auth/reset-password` URLs for that origin.

Deploy the matching database/Worker/frontend, then verify HTTPS login, email callbacks, ownership, save/reopen/recalculate, public discovery, road routes, location denial/recovery, mobile layout and secret-free assets. Hosted database migrations and local fixture checks are distinct from this acceptance. No production origin or successful deployment was invented in this review.
