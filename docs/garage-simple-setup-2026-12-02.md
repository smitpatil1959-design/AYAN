# Five-field My Garage

Implemented 2 December 2026 in the existing AYAN workspace. No hosted records, settings or migrations were modified.

## Customer experience

Add Vehicle and Edit Vehicle now show five familiar fields:

1. Brand
2. Model
3. Model year
4. Version
5. Nickname (optional)

The form shows a vehicle preview and fills the available published specifications when a version is selected. Users no longer enter battery capacities, consumption, voltage, protocols, charging paths, removable batteries, swapping flags or technical source metadata. Brand and model are read-only when editing an existing vehicle. Existing private notes remain readable and unrelated electrical data is preserved.

Vehicle Details is a concise overview with a vehicle image, known battery/range, available charging information, an expandable manufacturer source, Find chargers and Plan a trip actions. Active/default vehicle selection and confirmation before deletion remain available. Garage cards link directly to the simple edit form when a version is missing. Absent values are not displayed as repeated “Unknown” rows.

## Research and data

The model-first flow follows the general pattern described in these public product guides:

- ABRP select/save guide: https://abrp.featurebase.app/en/help/articles/5577371-select-and-save-a-vehicle
- Statiq vehicle selection and separate connected-car setup: https://www.statiq.in/blog/2023/11/14/revolutionising-ev-charging-with-statiqconnect-feature-for-a-smarter-driving-experience/

Published manufacturer references expanded from 10 to **65 versions**, covering **31 of 123 selectable model identities**. They include multiple Tata, MG, Hyundai, Mahindra, BYD, Ather, TVS, Ola, VIDA, Bajaj, Revolt, Kia and Piaggio models. The complete inventory, including each source URL and test cycle, is in `garage-catalog-coverage-2026-12-02.json`.

Identity choices and specification coverage are separate. **92 model identities still lack bundled sourced specifications.** An existing hosted reviewed catalog can supply additional versions at runtime; its coverage was not verified here. Unsupported versions can be saved without fabricated facts. This implementation does not claim complete manufacturer data for every model, every year or every market.

References describe the named manufacturer document, not a universal value for every version of that model. Earlier/current battery packs and MIDC P1, MIDC P1+P2, IDC, NEDC and typical on-road ranges are distinguished. Some official Tata/BYD pages provided indexed tables but direct retrieval failed or required JavaScript; other official specification pages were opened. No automated manufacturer feed, live vehicle telemetry or charger occupancy feed was added.

## Server implementation

- `POST /api/ev/garage/setup`: receives model identity ID, year, selected version and nickname. Resolves manufacturer/model/category and published values on the server, then uses the existing `ev_create_vehicle` RPC.
- `PATCH /api/ev/garage/:id/setup`: reads the owned vehicle and saves nickname/year and any selected manufacturer reference through a conditional owner-scoped update. A concurrent edit returns a conflict instead of overwriting silently.
- Strict contracts reject injected owners, arbitrary specifications, capability provenance and extra metadata.
- Reviewed database variants must match the model/category/year and carry verified source evidence. Ordinary manufacturer references never promote electrical capabilities to verified compatibility.
- Version changes clear personal usable-capacity and consumption assumptions if the pack size changes. Same-pack personal measurements and unrelated notes/charging paths survive.
- No database schema change or additional API key is required. The existing schema and RLS enforce ownership.

Unpublished usable battery capacity and driving consumption are not calculated from advertised capacity and certified range. Battery-based trip estimates still require appropriate documented or measured inputs; the garage does not pretend a published test-cycle figure is a live remaining-range measurement.

## Validation

**67 targeted automated tests passed**, covering:

- Five-field validation and injection rejection.
- Server resolution of manufacturer reference values.
- Reviewed catalog normalization, brand aliases, wrong models, missing review evidence and year mismatch.
- Save/edit/reload behavior, concurrent edit conflicts and ownership protection.
- Every one of the 123 model choices passed the actual garage creation route and its resulting RPC payload was saved into a temporary PostgreSQL-compatible database using the real migrations.
- Active/default selection, deletion, compatibility provenance and existing garage API regressions.

Full frontend and Worker TypeScript checks passed. The rewritten Playwright suite was typechecked and covers five fields, automatic preview, persistence, editing, active/default switching, deletion, unsupported versions, failed saves, brand changes, responsive widths and authentication. **It was not executed in a browser.** Browser/server/build execution remains unverified under the previously reported execution restriction; no new browser permission bypass was attempted.

Test log: `scratch/simple-garage-2026-12-02.log`.

This is a local implementation and automated validation result, not a hosted production acceptance certificate.
