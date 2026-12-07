# AYAN landing video update - previous mixed-footage version

**Superseded:** The current playlist contains seven different EV clips and excludes these petrol-car scenes. See [the current seven-shot film notes](LANDING-SEVEN-EV-FILM-2026-12-03.md). The notes below describe an earlier version and are retained as history.

The landing film now uses **six distinct shots at 1.5x playback**, with a **24-second nominal cycle** instead of the previous 60-second cycle. The opening shot lasts about five seconds instead of twenty. Transitions use a shorter 350 ms fade. The landing layout, branding, headlines and journey preview remain unchanged.

## Timeline

| Shot | Media trim | Time on screen at 1.5x | Creator |
| --- | --- | --- | --- |
| Charging wide shot | 1–8.5 seconds | 5 seconds | Gustavo Fring |
| New charger plug-in close-up | 0–4.5 seconds | 3 seconds | mygiguser |
| Urban EV driving | 1–8.5 seconds | 5 seconds | mygiguser |
| New Indian mountain-road aerial | 0–4.5 seconds | 3 seconds | Rohan Batra |
| Charging detail | 0–6 seconds | 4 seconds | Gustavo Fring |
| New scenic mountain drive at dusk | 1–7 seconds | 4 seconds | Andreas Berget |

Media event timing and buffering can extend the actual cycle slightly. Speed is applied to every shot, restored after metadata reload and maintained after pause/resume. All layers pause in hidden tabs. Reduced-motion and Save Data preferences still wait for an explicit Play action.

## Sources and hosting

The original charging clips retain their local HD/mobile files and first-shot WebM fallback. The existing driving shot now uses a verified 2560x1440 preview on ordinary/mobile tiers instead of forcing the original 3840x2160 file on every screen. Its native 4K source remains available for the large-display tier.

The three added shots stream from their actual Pexels 1440p preview sources. They are not described as local, compressed mobile or 4K exports. Direct downloads were unavailable in this environment; no incomplete local files were referenced, and no encoder was run. Network access to Pexels remains necessary for these shots and the driving shot. Existing Retry recovery remains available when a clip's sources fail.

The new stock footage's native dimensions/durations were observed in the provider's actual video elements:

| Source | Observed preview | Duration |
| --- | --- | --- |
| EV charging plug-in, 27421573 | 2731x1440 | 6.30 seconds |
| Mountain-road aerial, 40686504 | 2560x1440 | 5.80 seconds |
| Scenic dusk drive, 40412888 | 2560x1440 | 12.96 seconds |
| Existing urban EV drive, 32024438 | 2560x1440 | 35.47 seconds |

Source pages:

- https://www.pexels.com/video/a-woman-charging-her-electric-car-4818164/
- https://www.pexels.com/video/ev-charging-plugin-27421573/
- https://www.pexels.com/video/driving-an-electric-tesla-through-urban-streets-32024438/
- https://www.pexels.com/video/scenic-aerial-view-of-car-on-mountain-road-40686504/
- https://www.pexels.com/video/charging-an-electric-car-4817952/
- https://www.pexels.com/video/car-travels-on-scenic-mountain-road-at-dusk-40412888/

The Pexels license permits website use and editing without implying endorsement by depicted people or brands: https://www.pexels.com/license/. Scenic stock footage is illustrative; it is not evidence of a particular charging location or the Mumbai–Pune route shown in the concept card.

## Validation

- Ten focused unit checks passed, covering the six-shot manifest, 1.5x speed, media-time progression, wrapping, pause/resume, metadata reload, fallback/retry, autoplay rejection and disposal.
- Frontend and Worker type checks passed. The production build passed with the existing MapLibre chunk-size warning.
- The actual local landing page was opened in the in-app browser with real CDN sources. All six video elements decoded real frames, ran at 1.5x, recorded non-empty played ranges and reported no media errors. The original landing content and 24-second cycle metadata were present.
- All ten desktop/mobile browser cases logged passing results for moving frames, 1.5x playback, pause/resume, WebM fallback, retry, reduced motion and six-shot progression/wrapping. These checks use local CDN fixtures to isolate controls and transition behavior from provider networking. All cases completed; the test runner retained the fixture server during teardown and was stopped afterward, so this was not a clean runner exit. Evidence: `scratch/ayan-faster-film-browser-2026-12-03.log`.

Implementation: `src/lib/heroFilm.ts`, `src/lib/heroSequence.ts`, `src/components/HeroFilm.tsx`, `src/components/HeroFilm.css`.
