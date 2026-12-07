# Dedicated journey results workspace — 2 December 2026

A successful Plan my journey request now opens a separate results layout. The input form is hidden while preserving the entered places, battery controls and other assumptions. Edit trip restores those controls; Back to trip returns to the unchanged estimate. Editing an input still invalidates old predictions through the existing fingerprint checks.

The results layout uses AYAN's ink, heather, paper and yellow palette:

- A compact header shows start/destination names, readiness, road distance, journey time and arrival battery. Full location labels remain in endpoint titles rather than overflowing a large overlay.
- Desktop uses actual columns: evaluated route choices and a charger browser on the left, with the map on the right. The map camera fits inside its own column instead of reserving space for a floating form.
- Chargers is the default tab. Its list scrolls independently, includes a search over all currently loaded route locations and exposes incremental Show more controls. It no longer sits below the entire planning form and route report.
- Trip plan contains battery predictions, charging stops, prices, backups, failure simulation and evidence. Save and Saved contain the existing private journey workflows and JourneyProof entry point.
- Smaller screens switch between the full charger panel and full map. Short-screen styling prioritizes useful list space, while readiness remains visible. Route choices are available in Trip plan on short landscape screens.
- Keyboard tab navigation supports Left/Right, Home and End, with a linked panel, visible focus states and reduced-motion styling. Heading focus announces entry into the results view.

No backend endpoint, authentication requirement, data source, database schema or production record was changed by this layout work. Unknown values remain unknown. Nearby directory pins remain distinct from calculated charging stops and conditional backups. Station detail/favorite operations still use the existing authenticated controls. Saved snapshots still require recalculation before a new trusted save.

## Verification

| Check                                                                           | Result                                       |
| ------------------------------------------------------------------------------- | -------------------------------------------- |
| Presentation, escaped location labels, unknown estimates and snapshot messaging | PASS: 4 automated tests                      |
| Road map data and results camera padding                                        | PASS: 7 automated tests                      |
| Route charger source coverage, cancellation and partial failures                | PASS: 5 automated tests                      |
| Battery, prices, backups and failure calculations                               | PASS: 9 automated tests                      |
| Automatic place suggestion regression                                           | PASS: 6 automated tests                      |
| Affected frontend modules and browser scenario TypeScript checks                | PASS                                         |
| Changed code formatting                                                         | PASS                                         |
| Actual desktop/mobile browser interactions and visual layout                    | UNVERIFIED                                   |
| Full production build and deployment                                            | UNVERIFIED; not performed for this UI change |

The 31 passing automated checks are recorded in `scratch/journey-results-layout-2026-12-02.log`. Browser scenarios were updated for the explicit Edit trip/Save/Saved flows. New scenarios cover the automatic results transition, independent charger scrolling, searching a later loaded item, preserving entered places and desktop/tablet/mobile/landscape bounds. These browser scenarios were prepared and type-checked but were not executed; the existing browser execution restriction has not been bypassed. No browser PASS or production-readiness claim is made.
