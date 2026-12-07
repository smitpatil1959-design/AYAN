# Map-first ChargeReady — 21 November 2026

## Implemented

Find Chargers now uses the full available viewport for a real MapLibre map. Desktop has floating city search, AC/DC/swapping filters and a separately scrolling results panel. Mobile/tablet use the same map with a collapsible results sheet. The existing workspace header/navigation remains; its secondary context row is hidden only on the charger route. Other workspace pages and the landing page are unchanged.

The map opens on India. Submitting a city resolves its location internally, focuses the map and loads nearby station cards and pins. The default visible radius is 50 km, adjustable up to 100 km. This is a nearby geographic search, not an exact municipal-boundary query. Users can search the visible map, return to India or use device location. Coordinate entry is absent.

Station cards provide network/address information, documented charging mode and power, vehicle-match warnings, favorites, details, external directions and a TrueCost link. Unknown live status stays unconfirmed. No ratings, live availability, charging power or prices have been fabricated. Directions open a user-selected external Maps link; no paid map SDK was introduced.

## Data integration

- `GET /api/stations/map` returns compact station pins with an independent cursor. The Worker scans existing caller-scoped SQL candidates and returns up to 900 compact pins per unfiltered country page through a direct public-column read, or up to 200 pins per filtered page. The client loads subsequent marker pages independently of 25-card list pagination. Existing geographic/equipment filters and ownership checks apply to both.
- `POST /api/stations/coverage/india` accepts only a validated numeric continuation cursor. The Worker requests Open Charge Map country `IN`, sorted by ascending source ID, in bounded pages of 100. It imports only records that pass the existing license checks through the existing trusted SQL import procedure. Foreign records are excluded, invalid/nonadvancing source cursors are rejected, and private user tables are not written.
- Nationwide pages use six-hour caches, request deduplication, concurrency limits and a shared source rate limit. Explicit provider backoff is honored. The browser continues one page at a time, with five seconds between pages, and pauses continuation in hidden tabs. It refreshes visible pins/cards after the first batch, every five batches and completion. A source outage preserves the stored directory and city search.
- The existing geographic source refresh remains in place for city/viewport searches. Nationwide loading fills other areas progressively; it does not ask the driver to configure or import cities.

No migration or additional API key is required for this change. Existing ChargeReady migrations and Worker `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and `OCM_API_KEY` are required. Secrets remain on the Worker. No deployment or hosted country-wide import was executed during this change.

## Actual verification

| Check                                                                     | Result                                                                                            |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Focused automated tests                                                   | PASS — 21 passed, 0 failed/skipped/cancelled                                                      |
| Separate map/list pagination                                              | PASS — SQL-backed fixture with 960 station records: 900 pins then 60; no duplicates               |
| Compact pin payload                                                       | PASS — public station identity/coordinates only                                                   |
| Map filters and private ownership boundary                                | PASS — equipment filtering, unauthorized favorites, invalid cursor and existing station API cases |
| Nationwide source licensing/country isolation/cache                       | PASS — 100 synthetic source records produced 97 licensed India imports; repeat reused cache       |
| Source cursor validation                                                  | PASS — nonadvancing source cursor rejected                                                        |
| Existing geographic source import, place lookup and map-style regressions | PASS in affected aggregate                                                                        |
| New hosted nationwide refresh                                             | UNVERIFIED — no live run for this implementation                                                  |
| Browser interaction and rendered mobile/tablet/desktop layouts            | UNVERIFIED — eight existing browser scenarios updated, not executed                               |
| Fresh full typecheck/production build                                     | UNVERIFIED — previous automatic execution-review blocks remain unresolved                         |

Executed command:

```sh
node --import tsx --test tests/map-explorer.test.ts tests/india-city-search.test.ts tests/map-style.test.ts tests/station-discovery-entry.test.ts tests/stations-api.test.ts
```

Evidence: `scratch/map-explorer-tests.log`. SQL-backed tests run the real migrations, RLS and import functions in PGlite through a test-only PostgREST adapter. Identity and provider inputs are explicitly synthetic; no production demonstration data was added.

Browser scenarios in `tests/browser/stations.spec.ts` now cover city lookup without coordinates, station evidence/directions, favorites, EV switching, location denial, independent marker pagination, responsive sheet geometry and map-area searching. Updating these scenarios is not a browser-test PASS.

Automatic approval review previously rejected local-server/browser/build verification after detecting an unrelated Visual Studio telemetry request with an unknown payload. Those blocked actions were not retried through another execution path. Consequently no rendered screenshot, fresh build PASS or hosted nationwide completeness claim is supplied.

## Files changed

- `src/features/stations/ChargeReady.tsx`: map-first explorer and simplified controls.
- `src/features/stations/explorer.css`: scoped desktop panels, mobile sheet, responsive map controls and reduced-motion behavior.
- `src/features/stations/StationMap.tsx`: compact pins, India camera, panel-aware framing and full-height map integration.
- `src/features/stations/mapData.ts`: independent marker pagination and progressive nationwide refresh.
- `src/features/stations/data.ts`: request options/cancellation support for public station calls.
- `shared/stations.ts`: shared compact-pin and source-page contracts.
- `worker/routes/stations.ts`: marker and bounded country refresh endpoints.
- `worker/national-coverage.ts`: trusted source-cache ingestion and continuity.
- `worker/providers/ocm.ts`: country ID-cursor requests, retaining existing geographic request behavior.
- `tests/map-explorer.test.ts`, `tests/browser/stations.spec.ts`, `README.md`: regression coverage and documentation.

## Coverage limits

The map can display the available imported directory across India and all matching marker pages within the existing 10,000-candidate discovery cursor ceiling. It cannot establish that every charger from every Indian operator is present. Imported POIs may be incomplete, duplicated physically across upstream records or withheld for licensing. Initial nationwide loading is progressive and requires network access; it is not an instantaneous preloaded national registry. UI notices distinguish source limitations from confirmed station facts.

City results include known locations within the chosen radius, not every record inside a certified city boundary. Full current prices, live operating state and guaranteed vehicle compatibility require additional trustworthy operator data/review. Source timestamps and uncertainty remain available in station details.

Primary source references: [OCM API schema](https://raw.githubusercontent.com/openchargemap/ocm-docs/master/Model/schema/ocm-openapi-spec.yaml), [OCM export pagination](https://github.com/openchargemap/ocm-export), and [OCM API terms/fair usage](https://www.openchargemap.org/develop/api). Country inventory uses the documented ID-sort/greater-than-ID export pattern and keeps original license/attribution checks.
