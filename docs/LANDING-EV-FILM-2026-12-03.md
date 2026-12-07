# AYAN EV-only landing film - previous station-opening version

**Superseded:** The current playlist contains seven different EV clips with full-frame presentation. See [the current seven-shot film notes](LANDING-SEVEN-EV-FILM-2026-12-03.md). The notes below describe the earlier station-opening version.

The hero has six distinct shots at 1.5× speed, with a nominal 24-second cycle and 650 ms crossfades. The original lady footage is restored. Five shots share the same woman, outfit, white Nissan Leaf and daylight setting. A separate wide stock shot establishes a charging station before the visit. It shows the complete covered charging units and surrounding parking area, rather than a close-up of a connector.

The user's uploaded station image was a framing reference only; it is not used as an asset, recreated or copied. The Scorpio, petrol BMW and unrelated mountain-road footage are absent from the current manifest. The temporary Tesla sequence is also replaced, avoiding a switch of cars during the woman's visit.

## Six-shot sequence

| Shot | Source ID | Media trim | Nominal screen time | Creator |
| --- | --- | --- | --- | --- |
| Complete covered charging station | 37588594 | 0–4.5 s | 3 s | Konsta Nurkkala |
| Original lady connecting her EV | 4818164 | 1–8.5 s | 5 s | Gustavo Fring |
| Matching Nissan Leaf charging detail | 4817952 | 0–6 s | 4 s | Gustavo Fring |
| Same lady waiting while charging | 4818229 | 1–7 s | 4 s | Gustavo Fring |
| Same lady returning with shopping | 4818168 | 1–7 s | 4 s | Gustavo Fring |
| Same lady unplugging the EV | 4818262 | 8–14 s | 4 s | Gustavo Fring |

Media event granularity, buffering and fades can extend actual cycle time. These are short edited excerpts, not six untrimmed source videos. The station shot uses `object-fit: contain` to preserve the complete view on both phone and desktop; its phone alignment places the wide frame above the journey card. All shots use the same subtle saturation, contrast and brightness treatment. Original landing content and the new footer are preserved.

## Sources and delivery

- [Whole charging station](https://www.pexels.com/video/modern-electric-car-charging-station-outdoors-37588594/)
- [Original lady](https://www.pexels.com/video/a-woman-charging-her-electric-car-4818164/)
- [Charging detail](https://www.pexels.com/video/charging-an-electric-car-4817952/)
- [Waiting](https://www.pexels.com/video/a-woman-waiting-for-her-electric-car-to-be-charged-4818229/)
- [Returning](https://www.pexels.com/video/a-woman-returning-to-the-electric-car-charging-station-4818168/)
- [Unplugging](https://www.pexels.com/video/woman-unplugging-a-charger-from-an-electric-car-4818262/)
- [Pexels licence](https://www.pexels.com/license/)

The source pages and actual media URLs were checked. Native playback confirmed all six clips decode with nonempty played ranges and no media errors, at 1.5×. Observed source durations: 5.30, 20.75, 15.22, 14.68, 30.96 and 18.69 seconds respectively.

The original lady and detail shots keep local HD/mobile files; the lady also has a local WebM fallback. The four other clips stream the provider's verified 1440p files. Their mobile tier currently uses those same files; this is not a claim of mobile compression or offline availability. The poster uses an actual frame from the station footage. CDN access is required for the remote clips. Retry remains available if a clip fails. This is a native browser playlist, not an exported merged MP4.

The station stock shot illustrates the product theme. It is not represented as an AYAN-owned station, an Indian station, a particular mapped location or proof of operator affiliation. The Mumbai–Pune card remains a labelled concept preview.

## Verification

- 10 focused manifest/player unit tests passed: six distinct sources, original-lady restoration, EV-only ordering, full-station framing metadata, speed, wrapping, resume, metadata reload, fallback/retry and lifecycle.
- Production TypeScript/Vite build passed, with the existing MapLibre chunk warning.
- Native preview: all six actual files decoded, recorded played ranges and reported no media errors. Pause/resume was verified. The complete station shot was inspected paused on desktop (1280×720) and phone (390×844); the charging units and canopy remained visible, with the phone's entire wide frame placed above the overlays. Viewport overrides were reset and the preview was left playing.
- All 10 desktop/mobile browser cases logged passing results: moving frames at 1.5×, pause/resume, the original lady's MP4-to-WebM fallback, failed-download Retry, reduced motion, six-shot progression and looping, and whole-station `contain` framing. These use local CDN fixtures to test controls, errors and transitions independently of external networking. All cases completed; the runner retained its fixture server during teardown and was stopped afterward, so this was not a clean runner exit.

Evidence: `scratch/ayan-six-ev-unit-2026-12-03.log`, `scratch/ayan-six-ev-build-2026-12-03.log`, `scratch/ayan-six-ev-browser-2026-12-03.log`.

Implementation: `src/lib/heroFilm.ts`, `src/components/HeroFilm.tsx`, `src/components/HeroFilm.css`; controller `src/lib/heroSequence.ts` retains its existing recovery and visibility behavior.
