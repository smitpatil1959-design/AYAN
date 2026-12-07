# Discovery and map repair - 20 November 2026

> Historical checkpoint: the Mumbai preset and manual administrator form below have been replaced by the nationwide submitted-city lookup and automatic public-source cache. See [current discovery report](INDIA-DISCOVERY-2026-11-21.md).

## Confirmed causes

- The configured database contains two stored station records and no records tagged Mumbai. This was checked through zero-row public count requests; no private account data was downloaded.
- The source provider returned eight open-licensed POI records within 25 km of the Mumbai city center when asked for up to 100. The existing normalizer accepted all eight, withholding zero for license review. These are source records, not confirmed live or independently verified physical chargers.
- The AYAN cluster symbol layer omitted `text-font`, causing MapLibre to request its default Open Sans/Arial Unicode stack, which does not match the OpenFreeMap style's Noto fonts.
- Three upstream road-shield filters compare a nullable `ref_length` directly with a number. MapLibre falls back to false and emits repeated expression warnings.
- The bare backend origin had no handler. Its 404 did not demonstrate an API outage; `/api/health` was the proper liveness endpoint.

## Changes

- Shared map-style normalization runs before layers load in both StationMap and RouteMap. Known road-shield filters use an explicit numeric fallback that excludes missing/invalid references without warnings. OpenFreeMap symbol layers without a font inherit Noto Sans Regular; existing explicit fonts/custom provider defaults remain intact.
- The cluster-count layer explicitly uses Noto Sans Regular.
- StationMap resets its fitting state when a submitted city search changes, allowing new city results to come into view.
- Mumbai/Bombay and recognized locality suffixes resolve to a documented approximate Mumbai search center. A city-area search includes nearby POIs with missing Town fields; explicitly supplied viewport/device geography is preserved. This preset does not implement a global geocoder or supply road distances.
- Empty results now explain that AYAN searches imported records and that missing records do not prove the absence of chargers.
- An administrator-only coverage form invokes the existing authenticated, license-filtered bounded import API. Mumbai coordinates are prefilled; other Indian areas can be entered by coordinates. Importing is an explicit button action and never happens from typing a search.
- The bare API origin now responds with service information and links to `/api/health` and `/api/stations`. Unknown paths retain their normal error behavior.

## Actual verification

| Check | Result |
| --- | --- |
| MapLibre expression evaluation for null, absent, string and valid numeric reference lengths | PASS; zero captured warnings |
| Noto fallback, explicit-font preservation and custom provider defaults | PASS |
| API origin / real missing path / authentication boundary | PASS |
| Mumbai aliases and locality suffixes | PASS |
| Geographic city scope and explicit geographic-filter preservation | PASS |
| Public station endpoint forwarding city geography into the database RPC | PASS |
| Targeted test aggregate | 6 passed, 0 failed, 0 skipped |
| Running API root on port 8788 | HTTP 200 |
| Running API health and Vite API proxy | HTTP 200 on both |
| Actual OCM Mumbai source request | HTTP 200, eight source records |
| Offline normalization/license preparation | Eight accepted, zero withheld |
| Browser render, fresh full typecheck/build and import-button workflow | UNVERIFIED; prior execution-review blocks were not bypassed |

The separate Noto glyph connectivity probe did not complete successfully from this execution environment, so no live glyph-download PASS is claimed. The selected font is the one advertised by the successfully read provider style, and the application no longer selects the failing default stack.

`net::ERR_CACHE_OPERATION_NOT_SUPPORTED` remains unverified: the reported console line did not identify its resource URL, and browser automation was unavailable under the earlier automatic-review block. No blanket cache removal or unsupported assumption that this is a database error was introduced.

## Production data remains unchanged

No hosted station import, user-data write or deployment was performed. `docs/mumbai-import-preview.json` is the reviewable eight-record source preview; `scratch/mumbai-import-ready.json` contains the normalized import payload. Existing user instructions prohibit production data changes without authorization, so importing that batch requires explicit approval or the administrator pressing the new import button.

After approval, import the bounded Mumbai batch, verify persisted source references/connector counts and geographic results through the real API, then confirm discovery and comparison selection in an actual signed-in browser. Missing tariff documents, reviewed vehicle/equipment specifications and authorized live status remain separate data dependencies; none is fabricated by this repair.

## Files

- `src/lib/mapStyle.ts`, both map components: style/font handling and city fitting.
- `shared/station-search.ts`, `worker/station-service.ts`: city query normalization/geographic scope.
- `src/features/stations/StationCoverage.tsx`, `ChargeReady.tsx`, `stations.css`: honest coverage states and explicit administrator import action.
- `worker/index.ts`: backend origin information.
- `tests/map-style.test.ts`, `tests/station-discovery-entry.test.ts`: targeted regression checks.
- `docs/discovery-map-diagnosis.json`, `docs/mumbai-import-preview.json`: sanitized evidence and import preview.
