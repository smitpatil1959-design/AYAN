# India city charging search — 21 November 2026

The driver workflow is now **enter a city or town → Find chargers → review locations**. No latitude/longitude input or administrator import form remains in the driver workspace. The implementation accepts Indian place names instead of relying on a Mumbai preset. Nationwide geographic support does not establish complete charging-network coverage.

## Implemented behavior

- Submitted city names resolve server-side through Photon/OpenStreetMap. Results are restricted to India, locality results rank ahead of district centroids, and Indian-script vowel marks are preserved. Returned alternatives are keyboard selectable. Coordinates remain internal to the map/API.
- A normal geographic station search automatically refreshes a bounded Open Charge Map area using the existing SQL import procedure and license checks. Existing saved results remain available when an update fails. The privileged client writes public source-cache tables only; private vehicle/favorite queries retain caller authentication and ownership checks.
- Successful source areas have a six-hour cache; place lookups have a 24-hour memory/Cloudflare cache. Requests are deduplicated, concurrency limited and rate limited. City lookup happens on submit, never per keystroke. A provider timeout gets a bounded 20-second interactive attempt; eligible transient failures can retry after one minute without overriding explicit provider backoff.
- Empty results offer a one-click 50 km search and explain coverage limits. Provider failures are distinguished from an empty directory. City changes reset map fitting, stale place/location callbacks are ignored, and clearing an area removes stale city URL parameters.
- Connector names are readable, newer OCM connector identifiers are mapped, and unknown power is not shown as a fabricated number. Source price/access notes are preserved. Price notes are not converted into numeric tariffs. Availability remains unknown without authorized live evidence, and compatibility is not promoted to verified from an unreviewed POI.
- Source attribution/freshness is available under a disclosure instead of dominating the station cards. Existing AYAN palette, landing page and other feature flows are preserved.

## Actual verification

| Check                                                                    | Result                                | Evidence / scope                                                                                                                       |
| ------------------------------------------------------------------------ | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Focused regression run                                                   | PASS                                  | 9 tests passed; 0 failed, skipped or cancelled                                                                                         |
| Automatic source ingestion/cache through actual migrated SQL             | PASS                                  | Hono + PGlite/PostgREST adapter; synthetic upstream, real SQL/RLS/import procedure                                                     |
| Foreign-place filtering, credential isolation, submitted-query cache     | PASS                                  | API fixtures                                                                                                                           |
| Indian-script query validation and city/district ordering                | PASS                                  | API fixtures                                                                                                                           |
| Provider failure handling and connector uncertainty                      | PASS                                  | API fixtures                                                                                                                           |
| Map font defaults, nullable road-shield expressions, backend entry route | PASS                                  | Focused regression suite                                                                                                               |
| Delhi city lookup and station retrieval                                  | PASS, 20 November checkpoint          | HTTP 200; 51 licensed source records imported; first results page returned 25 with next-page offset 25                                 |
| Anand within 25 km                                                       | PASS for request; source coverage gap | HTTP 200; no matching source records. This does not prove an absence of chargers                                                       |
| Anand within 50 km                                                       | PASS, 20 November checkpoint          | HTTP 200; four nearby source locations returned                                                                                        |
| Kochi, Guwahati and Leh fresh regional probes                            | UNVERIFIED                            | 21 November attempts failed; no successful API response/count recorded. Subsequent health probe encountered local connection refusal   |
| Fresh full typecheck/build                                               | UNVERIFIED                            | Earlier automatic execution-review blocks were not bypassed                                                                            |
| Actual browser/render/mobile workflow                                    | UNVERIFIED                            | No successful browser run for these changes; no dedicated browser tool is available and earlier execution attempts were review blocked |
| Deployment                                                               | NOT PERFORMED                         | No deployment or production schema change                                                                                              |

Regression command: `node --import tsx --test tests/india-city-search.test.ts tests/station-discovery-entry.test.ts tests/map-style.test.ts`.

Evidence files: `scratch/india-discovery-tests.log`, `docs/india-discovery-live.json`, `docs/india-small-town-nearby.json`, `docs/india-provider-latency.json`, and `docs/india-regional-discovery-live.json`. The November 20 checkpoints are historical live results, not a claim that the local servers remain running on November 21.

The local development restart first encountered a Wrangler attempt to write its log/registry outside the allowed workspace. Directing those task files inside the workspace resolved that filesystem issue. Automatic approval review subsequently rejected local-server verification because it detected a separate Visual Studio telemetry request with unknown payload and unverified destination. That rejection was not bypassed; further live verification remains blocked.

## Main changed files

| Area                              | Files                                                                                                                                                           |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Place lookup and validation       | `shared/places.ts`, `shared/stations.ts`, `shared/station-search.ts`, `worker/place-provider.ts`, `worker/env.ts`                                               |
| Automatic public-source coverage  | `worker/station-coverage.ts`, `worker/routes/stations.ts`, `worker/providers/ocm.ts`, `worker/providers/sync.ts`                                                |
| Source details and driver UI      | `worker/station-service.ts`, `src/features/stations/ChargeReady.tsx`, `StationDetails.tsx`, `data.ts`, `placeSearch.ts`, `stations.css`, `src/auth/redirect.ts` |
| Removed manual driver import form | `src/features/stations/StationCoverage.tsx` deleted; obsolete import-form styles removed                                                                        |
| Related map/API repairs           | `src/lib/mapStyle.ts`, `StationMap.tsx`, `RouteMap.tsx`, `worker/index.ts`                                                                                      |
| Regression coverage               | `tests/india-city-search.test.ts`, `tests/station-discovery-entry.test.ts`, `tests/map-style.test.ts`                                                           |
| Setup and evidence                | `.dev.vars.example`, `README.md`, this report and sanitized live JSON reports                                                                                   |

No new migration is required for this search change. It uses existing ChargeReady source, region and station tables/RPCs. Normal city-search probes refreshed licensed public station data; no private user records were created or modified by those probes.

## Configuration and remaining limits

- Existing Worker `OCM_API_KEY`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and server-only `SUPABASE_SERVICE_ROLE_KEY` are required for automatic source caching. No additional key is needed for the default place lookup. No secret is sent to the place provider or embedded in frontend code.
- The default public Photon endpoint permits reasonable moderate usage and provides no availability guarantee. For higher traffic configure an approved HTTPS Photon endpoint using `PLACE_SEARCH_BASE_URL`. Server caches/rate limits reduce requests; Cloudflare per-location rate limits are not a global quota.
- Open Charge Map is not an exhaustive directory of every Indian charging operator. Each import is bounded to 100 provider records and at most a 50 km provider radius. The UI indicates limited batches; it must not promise that every charger is listed. Some records are withheld pending license review.
- Duplicate-looking names can refer to separate upstream records or physical duplicates. Stable provider identifiers prevent repeat import duplication; no unverified physical-site merge is performed.
- Complete current prices, working status, payment requirements and exact vehicle compatibility require trustworthy operator data/review. They cannot be inferred or invented from missing POI fields. Adding city search does not repair missing routing authorization, reviewed vehicle specifications or structured tariffs elsewhere in the platform.
- SafeRoute continues to need a separate authorized road-routing provider. Photon place lookup never substitutes straight-line distances for road routes.

Primary place-provider usage reference: https://github.com/komoot/photon . Station source/API reference: https://openchargemap.org/site/develop/api . OpenStreetMap attribution: https://www.openstreetmap.org/copyright .
