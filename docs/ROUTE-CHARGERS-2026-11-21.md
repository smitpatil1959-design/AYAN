# Selected-route charging locations — 21 November 2026

The previous trip map received only calculated charging stops and energy-feasible backups. The planner intentionally excludes unverified charging equipment. Consequently, a valid road route could look empty despite nearby directory records, especially for a custom EV with incomplete specifications.

## Implemented

- Separate directory layer of sourced locations close to the selected provider road geometry, with MapLibre clusters and clickable station details. Calculated stops and conditional backups retain their own markers.
- A location count on the map links to an inspectable sidebar list, ordered along the selected road. Twenty results appear initially; Show more reveals subsequent records. Existing station evidence, access notes, compatibility assessment, tariff notes and authenticated favorites are reused.
- Public compact station pins load independently of the battery planning graph. Locations are deduplicated and filtered against road segments using a geographic 20 km corridor. Bounding-box inclusion alone is insufficient. Invalid legs are omitted; gaps are never joined with invented lines.
- Existing public discovery requests refresh licensed Open Charge Map areas along the real road. Up to twelve areas, two concurrent requests, a pause between pairs and six-hour query reuse keep requests bounded. Locations appear progressively; the marker cache refreshes once after area checks. Abort signals suppress obsolete route responses.
- Changing selected road alternatives updates the corridor. Editing trip inputs removes stale road and location geometry. Source failures retain known locations and show partial-coverage messaging and a refresh action.
- Unknown compatibility does not hide a directory location or make it a recommended stop. Live status remains unconfirmed. Geographic proximity never substitutes for road detour distance, battery reachability, access or confirmed charger operation.

## Files

| File | Change |
| --- | --- |
| `src/features/saferoute/routeCorridor.ts` | Spatial road-segment filtering and bounded source-area sampling |
| `src/features/saferoute/routeChargerCoverage.ts` | Bounded public source lookup, progress, partial results and cancellation |
| `src/features/saferoute/useRouteChargers.ts` | Directory/query-cache integration independent of charging-plan suitability |
| `src/features/saferoute/RouteChargingLocations.tsx` | Source location list and shared station details/favorites |
| `src/features/saferoute/RouteMap.tsx` | Clustered directory layer, selection and station-detail interaction |
| `src/features/saferoute/tripMapData.ts` | Station IDs retained on planned stop/backup markers |
| `src/features/saferoute/SafeRoute.tsx` | Selected-route wiring, count shortcut and details dialog |
| `src/features/saferoute/tripExplorer.css` | Responsive location cards using existing AYAN colors |
| `src/features/stations/StationDetails.tsx` | Optional favorite-error display inside the dialog |
| `tests/route-corridor.test.ts` | Ten focused geographic/filtering regressions |
| `tests/route-charger-coverage.test.ts` | Five request orchestration/failure/cancellation regressions |
| `tests/browser/saferoute.spec.ts` | Two added browser scenarios and public station fixtures; unexecuted |
| `scripts/check-route-chargers-live.ts` | Sanitized, read-only road/source diagnostic; execution blocked |
| `README.md` | Updated trip workspace behavior and verification reference |

## Database and configuration

No migration, RLS change or new secret. Existing `OCM_API_KEY`, Worker-only `SUPABASE_SERVICE_ROLE_KEY`, authorized routing configuration and applied ChargeReady migrations remain prerequisites. The frontend sends no API key or private vehicle specifications in public source requests. Normal discovery can update the existing licensed public station cache; this task did not deploy, apply migrations or modify private saved journeys.

## Actual verification

| Check | Result |
| --- | --- |
| Corridor filtering: middle of long segments, off-route sites, missing specifications, invalid coordinates, deduplication, route order, alternative selection, invalid/gapped geometry, sampling, dateline | PASS |
| Source lookup: public parameters, two-request concurrency, progress, partial failures, pagination truncation, cancellation and twelve-area cap | PASS |
| Existing map geometry, routing media-type, provider, battery, compatible stop, backup, API authentication and private journey ownership regressions | PASS |
| Combined focused suite | **51 passed, 0 failed** |
| Formatting/parser check for modified implementation and tests | PASS |
| Browser scenarios | UNVERIFIED — ten defined; not executed |
| Full frontend/Worker typecheck and production build | UNVERIFIED — no fresh successful run for this change |
| Live Makarpura–Delhi road plus three charging-source areas | BLOCKED / UNVERIFIED — no successful result or charger count claimed |

Command executed:

```powershell
node --import tsx --test tests/route-charger-coverage.test.ts tests/route-corridor.test.ts tests/trip-map.test.ts tests/saferoute.test.ts tests/saferoute-api.test.ts tests/saferoute-provider.test.ts tests/routing-format-regression.test.ts
```

Unit/API tests use explicitly synthetic engineering fixtures. They do not establish hosted station counts, real-user workflows or rendered browser correctness.

Automatic approval review rejected the live diagnostic because the execution environment triggered an unrelated Visual Studio telemetry request to an untrusted external destination with unknown payload. The request was not authorized or necessary for route verification. No workaround was attempted. Earlier server/browser/full-build verification was blocked for the same stated reason, so those checks were not retried here.

## Remaining limits

- This is licensed directory coverage, not a complete registry of every Indian charger. Source batch, cache, license and 10,000-marker scan limits remain. Dense areas may exceed a provider's first batch or the immediate fifty-card source response; the compact marker refresh retrieves saved directory pages afterward. Warnings preserve this uncertainty.
- Twelve refresh areas cannot continuously cover arbitrarily long trips. Existing cached directory sites still appear when they fall inside the corridor. Failed or limited area refreshes never imply that a road has no chargers.
- The 20 km distance is approximate geographic proximity to road segments. It is not additional driving distance, an access guarantee or a safe reachable charging stop.
- The existing planning engine still has its bounded station scan and four positively compatible candidate-node budget. This fix expands displayed sourced locations; it does not claim that every displayed location was evaluated as a charging stop or backup.
- No live availability, tariffs, charging specifications or battery predictions are invented. Incomplete user EV data can still prevent a trustworthy charging plan even though directory pins now have an independent display path.

Refresh Plan a Trip and calculate the journey again to load the corridor locations. Production deployment was not performed.
