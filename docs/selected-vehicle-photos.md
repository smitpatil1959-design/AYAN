# Selected vehicle photos throughout the workspace

`VehicleImage` displays the model photo associated with a saved vehicle's manufacturer, model and vehicle family. It shares the model picker photo collection. Identity comes from the existing persisted Garage record; it is not stored as a global browser image preference. Switching the active EV updates all panels through the existing user-scoped Garage queries.

Locations: Garage cards and vehicle details, active EV selector, workspace sidebar, dashboard EV card, ChargeReady vehicle selector, TrueCost selected EV panel, SafeRoute selected EV panel, JourneyProof private vehicle details, and the picker selection summary.

The resolver tolerates repeated manufacturer prefixes from older picker versions, capacity labels and common manufacturer aliases. It distinguishes iQube from iQube ST. Ambiguous, unknown, mismatched-brand or incompatible-family records retain a category icon. A nickname is never used to guess a model. Manufacturer/model prefill now avoids duplicating the brand in newly entered custom vehicle names.

Saved JourneyProof details resolve the vehicle belonging to that proof by its owned Garage ID, rather than using the currently active vehicle. Shared redacted summaries do not gain vehicle identity or image data. Deleted or inaccessible private vehicle records show a neutral fallback.

No migration or production data edit is required. Existing APIs already persist the vehicle identity. Photo matching does not change battery specifications, compatibility, tariffs or readiness claims.

Validation: 144 automated tests passed, including 6 new matching tests; the focused matching tests passed again after final refinements. All 123 named picker models map to their own photo. Server-rendered Nexon, Comet, iQube and unknown-vehicle fallback markup passed. Asset integrity and formatting checks passed. Browser verification and production build verification were not rerun because of the previously reported automatic approval block.

## Transparent photo surfaces and quality refresh — 20 November 2026

Removed the decorative white image tiles from the shared VehicleImage component, active vehicle selector, dashboard, Garage cards, charger selector, planner and vehicle picker. Transparent source cutouts now sit directly on their page/panel surface. No recoloring, blending, brightness filter or synthetic upscaling is applied; genuine opaque photographs retain the background contained in their source file.

Replaced 24 smaller files with larger, locally served source originals. MG ZS EV and MG Windsor also received corrected manufacturer model images after a mismatch was found during review. Their source pages and filenames are recorded in the manifest. The larger files are checked against the model source rather than substituting another vehicle. Old replaced assets were retired to an ignored local review directory.

All 123 photo records now include actual intrinsic width and height, used by both the shared image component and the picker. Hashes, source links and retrieval timestamps were refreshed. No stored vehicle identity or charging specifications changed.

Quality limits: 70 photos are at least 1280 pixels wide, 32 are between 640 and 1279 pixels wide, and 21 remain below 640 pixels. This is not an all-HD collection. In particular, the existing transparent Tata Nexon source is only 340 by 156 pixels; requesting a larger canvas did not increase vehicle detail and was rejected. Larger originals were retained only when both dimensions and, for transparent sources, the actual visible image bounds increased. No interpolated enlargement is represented as an HD original.

Offline asset verification passed for all 123 unique image files: checksums, provenance, decoding and recorded dimensions match. Browser appearance has not been verified for this refinement.

Quality-refresh validation: frontend/Worker typecheck PASS; full automated suite 163 PASS, zero failed/skipped; all ten offline workspace render checks PASS; workspace CSS compilation PASS. Browser appearance and production build were not rerun.
