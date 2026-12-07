# Phase 04 — TrueCost 360° implementation report

Implemented in the existing AYAN workspace on 19 November 2026. Route: `/app/compare`, now labelled TrueCost 360° in the driver navigation. Landing, account/authentication, UniversalFit and ChargeReady behavior are preserved; the only ChargeReady UI addition is a link carrying a station into the comparison picker. SafeRoute, JourneyProof and trip-planning work were not started.

## Delivered

- Compare 2–5 distinct sourced ChargeReady stations and their explicitly selected connectors.
- Automatically use the active/default owned UniversalFit EV; resolve specifications and compatibility on the server using the existing Garage and compatibility code.
- Estimate usable-battery energy, charger energy including losses, duration, energy charges, session fees, charging-minute fees, parking-minute fees and inclusive/exclusive taxes.
- BigInt rational calculation engine retains exact intermediate fractions through time-block billing; money rounds half-up only at currency precision. An intermediate-energy rounding boundary was caught and corrected by the tests.
- INR/USD/EUR/GBP/AED/JPY/KWD support with separate currency charts and no guessed exchange rates. Other currency codes are explicitly rejected.
- Source links, verification/validity timestamps, fee breakdowns, assumptions and missing-data warnings. Unknown fees never become zero. A cheapest recommendation requires every selected alternative to be fully comparable; ties are supported.
- Editable battery and assumption controls, responsive cards/charts, reduced-motion behavior, focus states and a direct ChargeReady evidence link for each result.
- Authenticated named saves, private saved pagination, snapshot viewing, recalculation from current records, and confirmed deletion. Changing current inputs hides a stale calculation immediately. Recalculation cannot substitute the currently active EV for the saved comparison's original EV.
- Administrator-only documented tariff creation and retirement APIs. Terms remain immutable for ordinary authenticated database clients; administrators retire and replace a tariff instead of rewriting history.

## Files changed

| File | Purpose |
|---|---|
| `shared/truecost.ts` | Shared Zod contracts, currency rules, exact calculator, comparison eligibility |
| `worker/routes/truecost.ts` | Verified-user APIs, source/vehicle loading, administrator tariff entry/retirement, private saved CRUD/recalculation |
| `worker/index.ts` | Mount TrueCost after authentication |
| `src/features/truecost/TrueCost.tsx` | Comparison controls, station/connector selection, result cards, charts and saved workflows |
| `src/features/truecost/truecost.css` | Responsive styling matching the current light workspace |
| `src/Router.tsx` | Lazy-load TrueCost at the existing compare route |
| `src/pages/Workspace.tsx` | TrueCost navigation label and removal of its SOON badge |
| `src/features/stations/ChargeReady.tsx` | Comparison link on authenticated station cards |
| `supabase/migrations/20261119073006_phase04_truecost.sql` | Tariff/comparison tables, FK/indexes, grants and RLS |
| `tests/fixtures/truecost.ts` | Explicitly synthetic engineering fixtures, test-only |
| `tests/truecost.test.ts` | Arithmetic, billing boundaries, compatibility, currencies and missing-data tests |
| `tests/truecost-api.test.ts` | Authentication, active EV resolution, forged input/foreign resource denial and server-owned snapshots |
| `tests/truecost-db.test.ts` | Real migration execution in PGlite; owner CRUD, anonymous isolation, foreign EV denial, immutable tariff terms and administrator policies |
| `tests/browser/truecost.spec.ts` | Desktop/mobile end-to-end fixture workflows and screenshots |
| `tests/browser/stations.spec.ts` | Fix existing dropdown locators to use accessible combobox roles |
| `docs/truecost.md`, `README.md` | API, activation, tariff-entry and modelling documentation |
| `.gitignore` | Exclude generated Phase 04 browser artifacts |

No dependency was added or upgraded. The repository currently uses custom CSS, not an installed Tailwind package; its existing styling system and visuals were retained rather than changing the build architecture.

## Database changes and activation

The additive migration creates:

1. `charging_tariffs`: connector FK, sourced tariff document, creator, creation/retirement timestamps, connector lookup index, authenticated read access and administrator-only create/retire policies. No fake or example prices are seeded.
2. `charging_comparisons`: owner FK, name, validated API inputs, dated result snapshot, creation/update timestamps, owner/pagination index and owner-only CRUD policies. Inserts/updates also require an owned vehicle referenced in the inputs.

The Hono APIs use the caller's verified Supabase JWT for database access; no service-role bypass was introduced. Request schemas reject client-supplied totals/snapshots/owners and cross-station connector selections. Source documents are fetched from the database, not accepted as calculator overrides.

**Hosted activation remains pending.** Applying the migration through the Supabase management connector returned “You do not have permission to perform this action.” Native Chrome was minimized and could not be inspected through the available browser interface. No hosted schema change or live-account comparison persistence is claimed. Apply the complete migration once through the AYAN project's SQL Editor; the file contains the complete transaction. Existing Phase 01–03 migrations must already be present.

The CLI's migration command was also attempted, but its telemetry write outside the permitted workspace failed. The local migration uses the actual current UTC timestamp, and the complete SQL was executed successfully in the database tests.

## Executed validation

| Check | Result |
|---|---|
| `npm test` | **100 passed**, 0 failed; includes the existing tests and 12 new Phase 04 cases |
| `npm run typecheck` | Passed for frontend/shared code and Worker |
| `npm run build` | Passed; existing large lazy MapLibre chunk warning remains |
| Full browser suite | All 38 cases executed; 34 passed initially and 4 existing ChargeReady dropdown-locator cases failed |
| Targeted browser verification after locator fixes | All **10 cases passed**: 6 TrueCost cases plus 4 corrected ChargeReady cases, covering desktop and mobile |
| Responsive check | TrueCost workflow asserts no horizontal overflow at desktop and Pixel 7 widths; existing Garage/ChargeReady multi-width checks passed |
| Hosted migration/advisors | Not verified: connector permission denied |

The TrueCost browser workflow performs select → calculate → edit battery (old results disappear) → recalculate → save → view snapshot → recalculate saved → delete. Separate cases verify missing tariffs with no cheapest claim and unauthenticated sign-in routing. Browser data is clearly named SYNTHETIC TEST and intercepted only inside the test process, never production fallback data.

Windows browser-runner teardown did not finish normally after printing the individual case results; case-level results and screenshots were collected. The initial test-output directory also encountered an EPERM cleanup error; verification used a fresh output directory instead of deleting locked files. These runner limitations do not constitute a clean browser-command exit, and no live production browser end-to-end pass is claimed.

Logs: `.phase04-tests.log`, `.phase04-typecheck.log`, `.phase04-build.log`, `.phase04-browser.log` (full regression), `.phase04-browser-final.log` (targeted verification).

Test-data screenshots:

- Desktop: `.phase04-browser-final/truecost-TrueCost-calculat-90f9e-ates-and-deletes-a-snapshot-desktop/truecost.png`
- Mobile: `.phase04-browser-final/truecost-TrueCost-calculat-90f9e-ates-and-deletes-a-snapshot-mobile/truecost.png`

## Remaining practical limits

- Production use requires the hosted migration and real sourced tariff records. The existing OCM importer does not provide structured prices. Until tariffs are documented, cards deliberately show unknown totals and no recommendation.
- Time-of-day bands, membership discounts, idle penalties, minimum fees, variable tax scopes, tariff parsing from free text, exchange rates, battery swapping and external live-tariff feeds are not inferred. Conditional/unsupported tariffs are marked ineligible.
- Duration uses visible efficiency and average-power assumptions, not a manufacturer charging curve or measured live delivery. Changes in temperature, taper and battery condition can alter duration and time-based cost.
- Tariff administration is API-only; this phase does not create an operator/admin portal. The saved snapshots are informational private records, not invoices or trusted financial ledger entries.
- Seven currency precisions are explicitly supported. Future currencies require an explicit precision entry and validation update.

See `docs/truecost.md` for the exact contracts, tariff payload shape, computation/rounding rules and activation instructions.
