# AYAN workspace redesign — 20 November 2026

> Current palette: AYAN ink (#262A33), heather (#CFC8BC) and yellow (#FFE014), shared across every workspace page. This supersedes the distinct page colors described in the earlier color/motion revision.

This revision replaces the previous wide sidebar and oversized introductory cards with a new EV-focused workspace. The landing page, authentication pages, API contracts, authentication logic, provider configuration and database policies were not changed by this revision.

## Navigation and page experience

- Desktop uses one compact navigation capsule at the top. The same six links become a fixed bottom dock on tablet and phone: Overview, My Garage, Find chargers, Compare costs, Plan a trip, and Trip readiness. Settings remains directly accessible in the header. There is no duplicate navigation drawer.
- The selected EV and its actual model photo remain visible in the context bar across pages. Loading, empty Garage and Garage errors have separate states.
- The dashboard puts the user's EV and available specifications beside an explicit city/area charger search. Short task cards lead to comparison, planning and readiness. Saved journeys come from the existing authenticated API. No synthetic battery level, station count or price is displayed.
- Garage uses vehicle photo stages and compact factual cards. The existing two-step vehicle flow is preserved; catalogue family filters are now horizontal, with optional private entry nearby.
- Find chargers groups search, optional filters, station results and the map in a consistent layout. Its existing vehicle-specific compatibility selection remains available.
- Compare costs and Plan a trip use distinct controls/results areas with smaller task headers. Repeated workflow banners were removed. Existing tariff evidence, compatibility decisions, provider blockers, calculations and missing-data notices remain visible.
- Trip readiness receives the same document, panel and action styles. Existing owner controls, export and authenticated sharing remain intact.
- Settings has Profile, Preferences and Security sections. All three forms/panels remain mounted when switching sections, preserving unsaved input. Section hashes can be reopened directly. Password recovery and authenticated profile/preference saves use their existing handlers. Private-sharing account details are optional disclosure content.
- The workspace retains AYAN's cream, charcoal and yellow palette. Focus indicators, a skip link, reduced-motion treatment, print styles and account-dialog keyboard controls are included.

## UX references consulted

Only publicly accessible official product material was consulted; private competitor workspaces were not accessed, and no competitor assets are shipped.

- [A Better Routeplanner](https://abetterrouteplanner.com/home): vehicle and destination as planning context.
- [Electroverse official app guide](https://electroverse.com/en-GB/community/ev-blogs-and-guides/how-to-use-the-octopus-electroverse-app): search with optional filters and vehicle compatibility.
- [ChargePoint driver app](https://www.chargepoint.com/drivers/mobile): clear charger information and personalized discovery.
- [PlugShare trip-planning guide](https://help.plugshare.com/hc/en-us/articles/7387256318227-Trip-Planner-Complete-Guide-To-Planning-Your-First-Trip): explicit trip-planning actions.

## Changed application files in this revision

| File | Responsibility |
| --- | --- |
| `src/pages/WorkspaceHome.tsx` | New shell, shared navigation, selected EV context, account dialog and dashboard |
| `src/workspace-redesign.css` | New scoped workspace layout and visual system, feature layouts and responsive rules |
| `src/pages/Workspace.tsx` | Section-based Settings, persistent forms and private-sharing disclosure |
| `src/features/garage/Garage.tsx` | Clearer Garage introduction |
| `src/features/stations/ChargeReady.tsx` | Clearer workspace discovery introduction |
| `src/features/truecost/TrueCost.tsx` | Remove repeated workflow banner |
| `src/features/saferoute/SafeRoute.tsx` | Simpler introduction and removal of repeated/decorative integration labels |
| `src/features/journeyproof/JourneyProof.tsx` | Clearer readiness introduction and removal of repeated workflow banner |
| `tests/browser/workspace.spec.ts` | New navigation/account behavior, Settings state preservation, updated responsive selectors |
| `tests/browser/auth-phase06.spec.ts` | Updated Settings heading expectation |
| `tests/browser/saferoute.spec.ts` | Updated planner heading expectation |
| `tests/browser/journeyproof.spec.ts` | Updated readiness heading expectation |

The previous `workspace.css` remains the base for existing feature controls. This revision needs no database migration, RLS change, new dependency, paid service or environment variable. It has not been deployed and does not modify hosted user data.

## Actual verification for this revision

| Check | Result | Scope |
| --- | --- | --- |
| `npm run typecheck` | PASS | Frontend and Worker TypeScript |
| `npm test` | PASS | 163 tests, zero failures, zero skipped |
| Offline component render checks | PASS | Ten routes: overview, Garage list/add/detail/compatibility, chargers, comparison, planner, readiness and Settings |
| Offline shared-context assertions | PASS | Six actual navigation links, exact selected vehicle photo, missing-specification honesty, Settings hash/panel rendering and mounted fields |
| Stylesheet compilation | PASS | New workspace stylesheet through esbuild |
| Live network/hosted mutations in offline check | None | Fixture QueryClient/AuthContext only; fetch rejects unexpected calls |
| Updated Playwright regression cases | UNVERIFIED | Source updated, browser runner not executed for this revision |
| Actual phone/tablet/desktop visual behavior | UNVERIFIED | Responsive CSS provided; no browser measurements or screenshot review claimed |
| Production build | UNVERIFIED | Not rerun for this revision |
| Production deployment | Not performed | Outside this redesign |

The offline check uses the real page components and local vehicle-photo manifest with test-only cached data. CSS imports and the MapLibre worker URL are substituted for Node rendering, and minimal browser globals are supplied. It does not validate WebGL maps, layout geometry, clicks, effects, animation, network responses, sign-in, or real persistence. Its passing result is not an end-to-end browser result.

Automatic approval review previously rejected browser/build execution because the environment could invoke Visual Studio telemetry with an unknown payload. Those blocked actions were not retried during this revision. Browser rendering and a production build remain required before release; earlier redesign reports do not verify this new revision.

## Dashboard search refinement

The dashboard search now uses one ivory surface containing the search icon, transparent text input and an inset yellow submit arrow. The duplicate full-width button below the field was removed. An input-specific selector prevents generic form styling from introducing a second rounded background inside the control. Keyboard focus is shown around the whole field; the submit button retains its accessible name and visible focus indicator. Search still navigates to the existing encoded charger-discovery query. TypeScript and standalone CSS compilation were checked for this refinement; browser appearance remains unverified.

## Color, typography and motion revision — 20 November 2026

The workspace now has a separate visual identity for each task, while retaining AYAN's charcoal navigation, yellow primary actions, existing forms and real-data behavior.

| Page | Visual treatment |
| --- | --- |
| Overview | Gold vehicle showcase, deep blue/teal charger search, violet/blue/peach task cards and plum next-step card |
| Garage, add and details | Amber showroom tones, alternating warm/blue/lavender vehicle cards, dark catalog introduction and transparent photo stages |
| Find chargers | Jade/teal header, deep green search console, pale green station cards and framed map |
| Compare costs | Peach station collection, violet battery controls and warm cost breakdowns |
| Plan a trip | Blue sky header, blue planning controls and a blue/green empty results canvas |
| Trip readiness | Lavender travel document, violet generator and blue saved-summary panels |
| Settings | Rose forms, plum selected section and a dark plum account identity card |

Locally served Space Grotesk variable headings complement the existing Manrope body font. The new WOFF2 is 49,392 bytes, supports weights 300–700, uses font-display: swap, and includes its SIL Open Font License. There are no new runtime font-provider requests.

Motion includes page/card entrances, staggered dashboard cards, slow energy orbits, ambient background drift, floating artwork and hover movement. Reduced-motion styles disable the added decorative animations and large movements. Abstract artwork is aria-hidden, cannot receive pointer events, and does not represent a real route, station status, measured battery percentage, price or availability. Vehicle paint colors, tariff warnings, compatibility decisions and readiness status colors are preserved. Print styles remove the decorative backdrop/art and restore white JourneyProof paper.

New files: src/workspace-atmosphere.css, src/lib/workspaceAppearance.ts, src/components/workspace/WorkspaceArtwork.tsx, public/fonts/space-grotesk-variable.woff2 and public/fonts/space-grotesk-OFL.txt. WorkspaceHome.tsx assigns the route theme and adds the backdrop; PageIntro.tsx renders the page-specific artwork. Browser regression source was updated for current dashboard controls and extended for page identities and reduced motion.

Actual checks for this revision:

- Frontend and Worker typecheck: PASS.
- Automated tests: 163 PASS, zero failed/skipped.
- Offline rendering: all ten workspace routes PASS, including route theme attributes, shared navigation, real model photos and mounted Settings fields.
- Standalone CSS compilation: PASS, with public font URLs treated as externally served assets.
- WOFF2 signature, variable-font axes and license: PASS.
- Static contrast check: header accent text is at least 4.96:1 against both ends of each feature's header gradient. This is a limited color check, not a full accessibility audit.
- Actual browser appearance, animation behavior, responsive geometry, production build and live CRUD: UNVERIFIED for this revision. Playwright cases were updated but were not run; the previously reported browser/build approval blocker remains.

No landing-page, authentication, API, migration, RLS, provider, environment or production-deployment change is included.


## Unified AYAN palette — 20 November 2026

Removed all six route-specific color overrides and the alternating colored card variants. Every page now shares ink headers, heather/paper surfaces, neutral borders and yellow primary actions and artwork. Dashboard, Garage/picker, Find chargers, Compare, Plan a trip, Readiness and Settings use the same visual vocabulary.

Decorative colors were normalized in workspace-atmosphere.css, workspace-redesign.css, vehicleBrowser.css and vehicleImage.css. No blue, teal, violet, rose or peach page palette remains in those layers. There are no image filters or recolors; natural vehicle photos and real map tiles retain their source colors. Semantic errors, warnings and charging/readiness status indicators remain in their existing feature styles.

The variable heading font, animations, reduced-motion handling, transparent photo surfaces, responsive layout and picker containment fixes are retained. Print headings are explicitly ink on white paper. No application data, API, authentication or database behavior was changed.

A static palette audit passed for all four decorative stylesheets and confirmed no route-specific color overrides remain. Shared header text contrast against the two ink gradient endpoints is 10.13:1 for paper text, 7.07:1 for heather text, and 8.91:1 for yellow. These are static checks, not a complete browser accessibility audit. The existing Playwright case now checks identical palette variables across all seven pages; browser execution remains unverified.

Unified-palette verification: frontend/Worker typecheck PASS; all 163 automated tests PASS; ten offline workspace renders PASS; stylesheet compilation PASS. Actual browser appearance and production-build verification remain UNVERIFIED for this revision.
