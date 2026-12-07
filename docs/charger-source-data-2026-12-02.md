# Charger information and simpler journey results — 2 December 2026

## What changed

The station detail dialog now leads with useful source facts: connector names, reported power, listed quantities, access instructions, directory pricing notes and available contact/website actions. Compatibility evidence and source history are expandable. Missing information is explained once with an action instead of filling a table with repeated Unknown values.

The Open Charge Map adapter now retains contact telephone, related website, reported directory status, membership requirements, listed charge-point counts and per-connection source details. These use the existing source_metadata JSON column. A local SQL integration test verifies that the richer information survives import and the public station query; no new migration is required.

A new read-only GET `/api/stations/:id/source` refreshes directory facts for an existing station. It uses the existing server-only OCM key, a fixed upstream origin and an exact validated source ID. The response must match the station/country/location and pass the existing open-data licence requirement. Redirects are refused. Refreshes have a six-second upstream deadline, a five-minute success cache, thirty-second failure cache, shared rate limiting and at most four simultaneous lookups. Source failure retains saved or previously checked facts without inventing a new successful check timestamp. This endpoint never writes station records or private data.

The dialog renders stored details immediately and checks the source in the background. Its one-minute visible polling stops on close/backgrounding; polling a directory does not create live availability. Directory updates cannot overwrite canonical reviewed equipment, authorized status observations or favorite state. Keys remain server-side and are never placed in URLs or responses.

The journey sidebar now starts with a compact title/selected EV, full-width search and a larger independently scrolling charger list. The large route option card is confined to Trip plan. Useful equipment/operator facts from already loaded geographic responses are retained rather than discarded. Only an explicit public-field summary is copied into the route list, without extra per-station requests. Closing a station detail refits the journey map.

When total travel plus charging time cannot be calculated, the results show the road provider's driving duration and explicitly exclude charging time. Missing arrival battery opens the relevant vehicle's details, or points to Trip plan when the required model data exists but no arrival estimate was established. Arrival percentages and charging fees are never invented.

## What is still unavailable

The owner confirmed that no authorized operator API/OCPI feed is available yet. Genuine connector free/busy/fault status and current operator tariffs therefore remain blocked. Open Charge Map describes its equipment status as non-live in its [official FAQ](https://community.openchargemap.org/t/frequently-asked-questions-faq/221). Its [API documentation](https://www.openchargemap.org/develop/api) also requires throttling and distinguishes open-data licensing. A directory's Operational listing is displayed as a directory fact, never promoted to a live availability observation.

Exact EV usable battery capacity and consumption are needed for battery predictions. Reviewed electrical/vehicle evidence is required for a positive technical compatibility result. These cannot be inferred from a model image, nominal range or a vehicle name with multiple battery variants. The existing electrical compatibility and readiness checks remain intact.

Two bounded read-only upstream checks from this execution environment did not complete. The diagnostic check ended with TimeoutError and no HTTP response. This establishes a failed check here, not a provider-wide outage. Successful live upstream enrichment has not been verified in this session.

## Verification

| Area                                                                                                                                   | Result                                                                           |
| -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Source adapter, public enrichment endpoint, cache, failure retention, identity/licence checks, key handling and live-status separation | PASS: automated fixtures                                                         |
| Enriched source facts imported and returned through real local SQL                                                                     | PASS                                                                             |
| Station permissions, favorites, readiness, route calculations, map data and source coverage regressions                                | PASS                                                                             |
| Total affected automated checks                                                                                                        | PASS: 65; scratch/station-source-and-layout-2026-12-02.log                       |
| Affected frontend, Worker and prepared browser-scenario TypeScript checks                                                              | PASS                                                                             |
| Changed-file formatting                                                                                                                | PASS                                                                             |
| Actual upstream source query                                                                                                           | FAIL: timed out in this environment; successful live response remains unverified |
| Authorized operator live availability and tariffs                                                                                      | BLOCKED: no feed access supplied                                                 |
| Actual desktop/mobile browser interaction and visual verification                                                                      | UNVERIFIED; scenarios prepared/updated but not run                               |
| Full production build and deployment                                                                                                   | UNVERIFIED; not performed for this change                                        |

All automated station/provider data is synthetic. SQL tests use a local test database. No production records, authentication configuration or deployment were modified. No paid service or new API credential was introduced. Existing browser execution restrictions were not bypassed, and this report does not certify production readiness or complete real-time India coverage.
