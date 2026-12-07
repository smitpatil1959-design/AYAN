# Compare costs studio — 3 December 2026

Replaced the Compare costs workspace presentation while preserving the workspace navigation, AYAN palette, existing API calls, authentication boundary, draft persistence and TrueCost calculation engine.

## Presentation

- The original large navy header is restored with its animated comparison artwork, original heading and description. The new comparison studio remains underneath it, with a separate saved-comparisons shortcut.
- Three desktop panels separate the station directory, equipment shortlist and charcoal charge brief.
- The charge brief includes the active EV, battery window, editable sliders, quick target buttons and calculation assumptions.
- Selected stations have numbered cards, equipment selectors and explicit removal controls. The five-station cap and two-station minimum remain enforced.
- Results show backend totals, line items, warnings, source validity, compatibility evidence and independent charts for each currency. Only backend-supported cheapest station IDs receive the highlight.
- Saved comparisons have a compact card gallery, snapshot controls and inline delete confirmation.
- Smaller screens stack panels, retain full-width controls and use 16px editable field text on phones. Reduced-motion preferences and keyboard focus are respected.

## Verification

- Frontend TypeScript check passed before the final build.
- Final production build verification was blocked by automatic approval review, which cited telemetry to an external Visual Studio endpoint. That operation was not retried; no final production build pass is claimed.
- All 8 existing `tests/truecost.test.ts` engine tests passed.
- Browser inspection used the real presentation component, production styles and the existing synthetic cost fixtures in a local development-only preview. No account API requests or production records were used by that preview.
- Verified desktop, 768px tablet and 390px phone layouts without horizontal overflow; station selection and the five-station limit; keyboard target validation; result rendering; missing tariff handling without a cheapest recommendation; save/open/recalculate/delete callbacks; empty and retry states.
- Phone equipment selectors render at 16px.
- After restoring the header, rechecked desktop and 390px phone layouts: the navy card, comparison artwork and `ws3-orbit` animation are present, all three comparison panels remain, and there is no horizontal overflow. Frontend TypeScript passed again.
- The authenticated route was not exercised against a signed-in account in this check. Existing route protection and API implementation were preserved.

The preview under `scratch/compare-studio-preview.html` is a synthetic development fixture, not a production route or live-data demonstration.
