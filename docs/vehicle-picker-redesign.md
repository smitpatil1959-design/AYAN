# Vehicle picker redesign

The Add Vehicle first step now has a cream and charcoal showroom layout with AYAN yellow selection accents. The landing page, workspace shell, APIs and charging data are preserved.

- Editorial header with actual model and brand counts, plus a compact AYAN connection panel.
- A contained filter panel: vehicle types use a responsive grid, and manual entry has its own full-width row.
- Search, brand filters, alphabetical sorting and reset controls.
- Nine models per page with normal document scrolling instead of a nested scrolling grid.
- Larger vehicle photographs, category labels and clear selected cards.
- Floating selection summary with the first step’s single Continue action.
- Selected model restored when returning from the next wizard step.
- Custom vehicle entry remains available, with a neutral category choice instead of a generic stock model card.
- Keyboard focus states and reduced motion support.

Changed files: `VehicleBrowser.tsx`, `vehicleBrowser.css`, `Garage.tsx`, `workspace.css`, and existing Garage browser coverage for the paginated collection.

Validation: TypeScript PASS; 123 source image checks PASS; server rendering of initial collection, pagination, sorting, filters, restored selection and custom entry PASS. Updated browser coverage has not been run. Live browser and final production build verification remain blocked by the previously reported automatic approval rejection of an external Visual Studio telemetry request with an unknown payload. No browser or production build pass is claimed for this redesign.


## Layout containment correction — 20 November 2026

The picker now has a dedicated contained-layout scope so the surrounding Garage form rules cannot dictate its input, label and card geometry. The header, manual-entry checkbox, search/sort toolbar, results heading, model cards, pagination and selection summary have explicit minimum-width and wrapping behavior. Brand scrolling remains confined to its strip. Category text and card actions have separate spans, keeping long vehicle categories from pushing actions outside a card.

Container queries adapt the grid to the available content column: four, three, two and then one vehicle per row. Image stages have a consistent height and retain object-fit: contain. Search and sort stack on narrow columns; family filters switch to three and two columns. Long model names remain visible and wrap. No global overflow hiding or text truncation is used to conceal the issue.

Continue now follows the collection in normal document flow. The workspace header is opaque so scrolled content does not show through it. The existing selection, filtering, custom entry, photo identity, pagination and two-step save logic are preserved.

A Playwright regression case was added for the longest catalog model name at 320, 520, 820, 1280 and 1800 pixels. It asserts text/element containment and that Continue is positioned below the grid. This browser case has not been executed; it is not evidence of measured layout correctness.

Verification for the containment correction: frontend/Worker TypeScript PASS; picker CSS compilation PASS; ten offline workspace route renders PASS; six vehicle-photo matching regressions PASS. Browser geometry, visual screenshots and production build remain UNVERIFIED for this revision.
