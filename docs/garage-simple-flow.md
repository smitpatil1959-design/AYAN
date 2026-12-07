# Simple Garage setup

Updated 2 December 2026. This replaces the previous two-step/manual-specification flow.

The customer form now contains five familiar fields: **Brand, Model, Model year, Version, and optional Nickname**. Battery capacities, test-cycle context, consumption, removable/swappable flags, voltage, protocols and charging paths are not customer input fields. Existing notes and electrical data are preserved privately; notes remain readable.

Choosing a sourced version automatically previews and saves its published battery and range. Available charging information and source links appear as read-only details. Add Vehicle, Vehicle Details and Edit Vehicle use the same simple concept. Brand/model of an existing vehicle are read-only; selecting another car means adding another vehicle. Active/default selections and confirmed deletion remain available.

The backend accepts a small, strict setup payload. It resolves make/model/category and source values on the server and calls the existing owner-scoped garage persistence. Edits condition the update on the owner, vehicle ID and update timestamp. No new database migration, secret or hosted data modification is required.

There are **123 selectable model identities** and **65 bundled manufacturer-reference versions covering 31 of those models**. The other **92 model identities do not yet have bundled sourced specifications**. An existing hosted reviewed catalog can add versions at runtime. Models without a sourced version can be saved without invented specifications. This is not complete specification coverage for every EV.

See `garage-simple-setup-2026-12-02.md` for implementation and validation, and `garage-catalog-coverage-2026-12-02.json` for the full coverage inventory.
