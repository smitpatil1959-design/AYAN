# My Garage: manufacturer specifications

Implemented 2 December 2026 in the existing AYAN workspace. No production records or hosted configuration were changed.

## What changed

- Added exact battery-version choices to Add Vehicle and existing personal Vehicle Details, with official manufacturer source links and applicability notes.
- Bundled 10 explicitly identified references: three Nexon battery/document specifications and seven iQube comparison-page versions. This is reference coverage for these two model families, not the entire visual vehicle browser.
- Included Tata's distinct earlier 46.08 kWh brochure specification and later 30/45 kWh MR & 45 specifications as separate choices. No inference from the name “Nexon EV” or a registration/model year.
- Current TVS choices include 2.3/3.1/3.5 kWh, MillionR, S 4.7 kWh, ST 5.3 kWh and ST Android Auto. Earlier unlisted versions require their own documentation.
- Garage cards show saved battery and range, the range test cycle, a manufacturer-reference match, charging summary and source link. Missing values have a direct Complete battery & range link.
- Vehicle Details includes published charging duration and its stated state-of-charge window and charger conditions. Existing reviewed-catalog specifications now fill absent personal overrides in detail views as well as cards. Conflicting personal battery packs do not inherit catalog measurements.
- Personal names, notes, favorites/selection and existing charging paths remain separate from the specification update.

## Saving and trust

`PATCH /api/ev/garage/:id/specifications` accepts only `reference_id` and `confirmed_variant: true`.

The authenticated endpoint reads the owned vehicle, validates its model family/category, rejects catalog-linked vehicles and unrelated references, and updates only the existing `specs` JSON. It scopes the conditional update to the owner, vehicle ID and `updated_at`, returning a conflict if a concurrent edit wins. No additional database migration or API key is required.

References populate only documented published capacity, certified range, test cycle and battery description. If the published pack size changes, old personal usable-capacity, consumption, removable and swap assumptions are cleared. Same-pack personal usable-capacity and consumption measurements survive.

A displayed reference match means the saved published fields match the bundled document. It is not an independent inspection of the owner's vehicle or a new “verified” electrical capability. All compatibility evaluation provenance rules are unchanged. New-vehicle specification selections use the existing private creation endpoint and remain owner-selected values.

## Official sources

- Tata MR & 45 brochure: https://ev.tatamotors.com/content/dam/tml/ev/products/nexon/year-2024/ev/promoting-vc/brochure/nexon-ev-mr-and-45-brochure.pdf
- Tata earlier Nexon 45 brochure: https://ev.tatamotors.com/content/dam/tml/ev/products/nexon/year-2023/ev/promoting-vc/brochure/nexon-ev-45-brochure.pdf
- TVS variant comparison: https://www.tvsmotor.com/electric-scooters/tvs-iqube/variant-comparison

Source check date: 2026-12-02. Tata's indexed official brochure tables were retrievable through search, while direct document opens failed in this environment. TVS comparison and individual 3.1 kWh specification pages were opened successfully. These are versioned published reference snapshots, not a live vehicle feed. Future source changes require a new reviewed reference version; do not silently replace old document facts.

## Validation

- 56 targeted Node tests passed: manufacturer specifications, EV API, garage database/RLS, compatibility and reviewed catalog matching.
- New coverage exercises strict confirmation, injected fields, absent ownership, unrelated models/references, catalog-linked vehicles, conditional-write conflicts, bearer identity, pack changes, source matching and real PostgreSQL-compatible schema persistence under owner/other-user roles.
- Targeted frontend and Worker TypeScript checks passed.
- Changed code formatted with Prettier.
- Added a Playwright scenario for creation with a version, card data, changing a version after confirmation, reloading saved values and desktop/mobile widths. This scenario was typechecked; it was **not browser-executed**. Browser/server execution remains restricted by the previously reported environment review.
- Test log: `scratch/garage-manufacturer-specifications-2026-12-02.log`.

## User action and limits

Open My Garage → View details → Your exact battery version → confirm the version on your documents → Save manufacturer specifications. New vehicles can select a version before saving.

Existing vehicles are not silently assigned a variant. Missing usable battery capacity and driving consumption must come from appropriate documentation or personal measurements before reliable battery-based trip estimates can be calculated. Installed, nominal, certified and usable capacities are not interchangeable. Certified range is not guaranteed driving range.

Unsupported models retain document-based manual entry. No live battery percentage, vehicle telemetry, live charger occupancy, automatic manufacturer refresh or hosted deployment was added or claimed by this change.
