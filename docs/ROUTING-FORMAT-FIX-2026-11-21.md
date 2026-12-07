# Vadodara–Mumbai routing error — 21 November 2026

## Confirmed cause and fix

AYAN requested the hosted `/v2/directions/driving-car/geojson` endpoint with `Accept: application/json`. The live provider returned HTTP 406 and ORS code 2007: unsupported response format. AYAN incorrectly mapped that rejection to a generic bad-locations/restrictions message, which is the message in the screenshot.

`worker/routing-provider.ts` now sends `Accept: application/geo+json` for GeoJSON road requests. Geocoding retains `application/json`. Media-type failures (HTTP 406/415 and relevant protocol/unsupported-parameter codes) produce a service error rather than telling the driver to change valid places. Actual provider-limit errors remain explicit. Vehicle restrictions, credential isolation, endpoint matching, response bounds and the prohibition on substitute straight-line routes are preserved.

No API key, migration, vehicle specification, production account or stored journey was changed.

## Actual verification

| Check                                                                   | Result                                                                 |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Original request format, representative Vadodara–Mumbai city endpoints  | HTTP 406, code 2007, reproduced in three bounded probes                |
| Corrected header, same representative city endpoints                    | HTTP 200 for fastest and shortest; real geometry returned              |
| Actual AYAN RoutingProvider place search: Makarpura Main Road, Vadodara | PASS — one result                                                      |
| Actual AYAN RoutingProvider place search: Mumbai, Maharashtra           | PASS — three results                                                   |
| Actual module fastest route between selected first place results        | PASS — 394,286.2 m, 16,564.7 s, 2,853 geometry points                  |
| Actual module shortest route between selected first place results       | PASS — 384,220.2 m, 21,521.2 s, 3,599 geometry points                  |
| Focused regression suite                                                | PASS — 36 passed, 0 failed/skipped/cancelled                           |
| Authenticated browser replay with the user's current selected EV        | UNVERIFIED                                                             |
| Fresh full typecheck/build                                              | UNVERIFIED — prior automatic execution-review block remains unresolved |

The actual module check used the place names shown in the screenshot, then selected the first returned geocoding result. It does not establish that the user's previously selected coordinates are identical. Distances/durations are provider road results, without charging stops, live traffic guarantees or vehicle battery predictions. No production database writes were performed.

Evidence:

- `docs/routing-request-diagnosis-2026-11-21.json`: initial rejected requests.
- `docs/routing-format-fix-live-2026-11-21.json`: corrected representative-city requests.
- `docs/routing-module-live-2026-11-21.json`: actual routing module and screenshot place-name checks.
- `scratch/routing-format-regression.log`: focused test output.

Executed tests:

```sh
node --import tsx --test tests/routing-format-regression.test.ts tests/saferoute-provider.test.ts tests/saferoute-api.test.ts tests/saferoute.test.ts tests/trip-map.test.ts
```

The new regression responds with the original 406 error if the road request uses the old header. Additional checks verify geocoding's JSON media type, format-error classification and preservation of real service-limit failures. Existing route, battery, compatibility, backup, API ownership and map-data cases also passed. Fixture cases are synthetic; the separate hosted module check is real provider verification.

`scripts/check-routing-live.ts` is an explicit, read-only diagnostic for the authorized configured hosted ORS origins. It loads server secrets without printing them, uses the actual RoutingProvider and writes only sanitized verification results. It does not log in as a user or save journey data.

Browser/build execution was previously rejected by automatic approval review over an unrelated Visual Studio telemetry request with an unverified payload. Those rejected actions were not bypassed. The independent, narrowly scoped authorized provider checks above completed successfully.

Primary references: [ORS directions formats](https://giscience.github.io/openrouteservice/api-reference/endpoints/directions/requests-and-return-types) and [ORS error codes](https://giscience.github.io/openrouteservice/api-reference/error-codes).

Changed files: `worker/routing-provider.ts`, `tests/saferoute-provider.test.ts`, `tests/routing-format-regression.test.ts`, `scripts/check-routing-live.ts`, this report and sanitized verification JSON files.
