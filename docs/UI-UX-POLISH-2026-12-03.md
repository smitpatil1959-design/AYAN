# AYAN interface polish — 3 December 2026

AYAN keeps its existing charcoal, putty and yellow palette, Manrope typography, page compositions, footer and seven-shot EV film. This update makes small usability improvements across the public pages and shared driver workspace styles.

| Area | Change |
| --- | --- |
| Landing | More readable body copy, feature labels and FAQs; larger tab controls; a direct Find chargers link in desktop and mobile navigation. |
| Product explanation | FAQ copy now describes the existing directory and account tools. The sample journey remains clearly illustrative, and unknown availability is not described as live or available. |
| Video | Pause stays visible and clickable during playback, with a darker background and short label. The seven sources, speed and edit are unchanged. |
| Mobile navigation | Escape closes the menu and returns keyboard focus to its toggle; the charger action has comfortable horizontal padding. |
| Sample journey | The phone form stacks its fields and uses 16 px inputs. Results can scroll within the dialog. |
| Account screens | More readable copy, labels and hints; 44 px password and account-mode controls; clearer focus rings; form errors associated with the form and busy state announced. |
| Workspace | Shared refinements cover Garage, cost comparison, trip planning, trip readiness and Settings: readable labels/hints, 44–46 px primary form controls, clearer page descriptions and loading text, keyboard navigation focus and safe wrapping for long account text. |
| Discovery | Larger filters, save buttons and map controls; more readable station metadata; separated phone/tablet search and map actions. |
| Map | Absolute camera padding prevents the existing padding from being added twice when fitting India or search results. Cluster counts remain visible over basemap labels. Station records and availability rules are unchanged. |
| Page navigation | Page-specific browser titles; focus moves to the new heading on internal page changes. Filter/search changes and in-page anchors retain their position. |
| Recovery | A branded loading screen and a clear missing-page screen with a working return link. |

## Verification

The final production TypeScript/Vite build passed. Output: `scratch/ui-polish-final-build-20261203`. Log: `scratch/ayan-ui-polish-final-build-2026-12-03.log`. The existing large MapLibre bundle warning remains.

Native browser checks covered the landing page, discovery, sign-in, registration, password recovery, sample journey and missing-page recovery. The normal desktop preview, a 390×844 phone viewport and a 768×1024 tablet viewport were inspected. No horizontal document overflow was found in the checked layouts.

Observed checks:

- Password-recovery navigation updated the title and focused the new H1.
- Registration inputs measured 55 px high at 16 px text on the phone; the password toggle measured 44 px.
- Escape returned focus to Open navigation. The visible video pause control paused every video layer.
- The landing Find chargers action opened discovery with one main landmark and the correct browser title.
- Discovery filters measured 44 px high. Map actions had 16 px clearance below the phone search panel and 36 px on the checked tablet layout.
- India framing and cluster counts were verified visually after the map changes.
- The sample journey displayed its result in a scrollable 352 px wide phone dialog with 16 px form fields.
- The missing-page screen returned to the landing page. The normal viewport was restored and AYAN was left open.

Signed-in workflows were reviewed through the shared components and styles, and compiled successfully; they were not exercised in a logged-in browser session. This is not a full production acceptance result or a new backend/data audit. The earlier automated browser run was blocked by approval review over a Visual Studio telemetry request; it was not retried for this polish. Verification here used the native preview and the production build.

## Files

`src/components/LandingPolish.css`, `src/components/workspace/WorkspacePolish.css`, `src/components/RouteExperience.tsx`, `src/interface.css`, `src/App.tsx`, `src/main.tsx`, `src/Router.tsx`, `src/pages/WorkspaceHome.tsx`, `src/pages/AuthPage.tsx`, `src/pages/auth-premium.css`, `src/components/HeroFilm.tsx`, `src/components/HeroFilm.css`, `src/features/stations/ChargeReady.tsx`, `src/features/stations/StationMap.tsx`, `src/features/stations/explorer.css`.
