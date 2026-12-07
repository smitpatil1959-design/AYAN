# Full-map Plan a Trip workspace — 21 November 2026

## Implemented

Plan a Trip now fills the available workspace viewport with a real MapLibre map. A floating desktop side panel contains the selected EV, places, battery controls, assumptions, route options, charging stops, backups, costs, evidence, save controls and saved journeys. Journey / Routes / Saved shortcuts scroll within that panel. Opening a calculated or saved trip moves the panel to its results without scrolling the whole workspace.

On mobile/tablet the same panel becomes a collapsible bottom sheet. Landscape rules provide a larger details view when expanded. The AYAN ink, heather and yellow palette is applied only to the trip workspace. The landing page and other workspace tools are unchanged. The secondary workspace context bar is hidden on this route; Garage access remains in the vehicle panel.

The India basemap is present before planning. Valid selected places can appear as A/B pins; no line is drawn between draft places. Actual provider road legs are drawn after calculation. Changing inputs or vehicle still invalidates stale estimates and removes their road lines while retaining the basemap. Invalid road geometry is omitted as a complete leg, with a notice, rather than repaired with a fabricated connecting line.

RouteMap now reuses its map instance when plans change, updates its GeoJSON/markers, uses panel-aware camera framing and handles container resizing. Charging stops and energy-feasible conditional backups are distinct markers with text-only safe popups. Unknown live operation remains explicit. Backup alternatives that fail the battery model are not presented as map backups.

Place search shows human-readable selected labels rather than coordinates. Optional exact-entry coordinates remain collapsed for existing use cases. Stale place responses are ignored after editing/unmounting. Swap places updates the selected endpoints and input controls together. A fit-map button restores the journey view. Action errors, notices and stale-input warnings appear above the panel scroller.

## Preserved integrations

Existing UniversalFit selected-EV state, draft persistence, authorized routing API, road/battery calculations, route comparison, TrueCost estimates, charger-failure simulation, conditional backups, assumptions, evidence timestamps, saved-trip CRUD, recalculation and JourneyProof links are retained. No backend API, database migration, key or deployment configuration was added or changed for this layout.

An unavailable routing service still blocks calculation and reports its configuration issue. A working basemap does not establish a usable road-routing service or a feasible journey. No demonstration route, station, price or availability record was introduced.

## Actual verification

| Check                                                | Result                                                                                  |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Focused tests                                        | PASS — 33 passed, 0 failed, skipped or cancelled                                        |
| Draft endpoint pins without invented road lines      | PASS                                                                                    |
| Invalid places and malformed road legs               | PASS — no invalid markers or substitute connecting geometry                             |
| Existing provider coordinates and stop markers       | PASS — coordinates preserved                                                            |
| Backup marker qualification                          | PASS — only energy-feasible conditional alternatives shown                              |
| Stale-route removal                                  | PASS — road geometry cleared while draft endpoint pins remain                           |
| Camera padding                                       | PASS — positive usable map area across desktop, phone, tablet and short landscape sizes |
| Existing routing/battery/backup/cost/API regressions | PASS with synthetic engineering/provider fixtures                                       |
| Rendered browser workflows and responsive layouts    | UNVERIFIED — browser scenarios updated, not executed                                    |
| Fresh full typecheck and production build            | UNVERIFIED — previous automatic execution-review block remains unresolved               |
| Live road routing and hosted journey persistence     | UNVERIFIED for this change                                                              |

Executed command:

```sh
node --import tsx --test tests/trip-map.test.ts tests/saferoute.test.ts tests/saferoute-api.test.ts tests/saferoute-provider.test.ts
```

Evidence: `scratch/trip-explorer-tests.log`. These tests include synthetic provider and account-storage fixtures. They are not a claim of hosted database, live-provider or browser verification.

The eight browser scenarios in `tests/browser/saferoute.spec.ts` retain the existing journey workflow coverage, now distinguish an always-visible basemap from actual road geometry, and add full-map panel geometry and endpoint swapping checks. Desktop, tablet, phone and short landscape cases are specified. Their existence is not a browser-test PASS.

Automatic approval review previously rejected local-server/browser/build verification after detecting an unrelated Visual Studio telemetry request with an unverified payload. Those rejected operations were not retried through another execution path. No rendered screenshot or fresh build PASS is claimed.

## Changed files

- `src/features/saferoute/SafeRoute.tsx`: full-map composition, scrollable trip panel, section shortcuts, place swapping, search-response protection and human-readable location feedback.
- `src/features/saferoute/RouteMap.tsx`: persistent basemap, optional calculated road layer, marker updates, resizing, fitting and retry state.
- `src/features/saferoute/tripMapData.ts`: deterministic road/marker preparation and responsive camera padding.
- `src/features/saferoute/tripExplorer.css`: route-scoped desktop/mobile/landscape layout and AYAN palette.
- `tests/trip-map.test.ts`: six focused map-data/geometry checks.
- `tests/browser/saferoute.spec.ts`: updated and additional browser scenarios; unexecuted.
- `README.md` and this report: workflow and verification documentation.
