# AYAN full-frame landing film - previous lady-opening version

**Superseded:** All six shots below have been replaced with seven different EV clips, shorter beats and 350 ms fades. See [the current seven-shot film notes](LANDING-SEVEN-EV-FILM-2026-12-03.md). This document records the earlier lady-opening version.

The original lady clip (4818164) is the opening shot again. The user-rejected station scene (37588594) has been removed entirely, including its poster. A Gustavo Fring shopping-and-charging shot replaces it. The EV lifestyle montage connects charging, waiting, shopping and unplugging. All six clips remain EV-related; petrol-car and mountain-road scenes are absent.

Every video and the local original-lady poster use `object-fit: cover` across desktop and phone. The previous `contain` exception and its wide-shot positioning have been removed. The footage fills the full rounded cinema canvas without dark side bars or letterboxing. This preserves the source aspect ratio while cropping the edges as necessary; it does not stretch the footage. The existing near-full-viewport canvas, journey card, caption and footer remain in place.

## Current sequence

| Shot | Pexels source | Media trim | Nominal screen time |
| --- | --- | --- | --- |
| Original lady connecting her EV | 4818164 | 1-8.5 s | 5 s |
| Matching charging detail | 4817952 | 0-6 s | 4 s |
| Waiting while charging | 4818229 | 1-7 s | 4 s |
| Returning with shopping | 4818168 | 1-7 s | 4 s |
| Shopping finished, back at the EV | 4818167 | 8-12.5 s | 3 s |
| Unplugging | 4818262 | 8-14 s | 4 s |

The six distinct source videos all credit Gustavo Fring. Playback remains 1.5x, with 650 ms crossfades and a 24-second nominal cycle. Event timing, buffering and fades can extend actual cycle time.

The original lady and charging-detail shots have local HD/mobile files, with a local WebM fallback for the opener. The other four scenes stream verified Pexels 1440p URLs, including the newly used [shopping-finished shot](https://www.pexels.com/video/a-woman-done-with-her-shopping-while-her-car-is-charging-4818167/). Their phone tier currently uses the same remote files. The local poster avoids downloading the rejected station image. Retry, reduced-motion, Save Data and hidden-tab behavior remain available. This is a native browser playlist, not a merged MP4 export.

The footage is illustrative stock, not proof of a Mumbai-Pune route, a particular mapped charger, live availability or operator affiliation. The journey card remains labelled Concept Preview.

## Verification

- Focused manifest/player unit tests: 10 passed, including the original opener, six matching sources, removal of the rejected scene, timing, speed, wrapping, pause/resume and fallback/retry.
- Production TypeScript/Vite build passed into a fresh workspace output folder, avoiding the previously locked default output directory. The existing MapLibre chunk warning remains.
- Native 1920x1080 desktop preview: the original opener decoded and played; the video and poster matched the cinema canvas bounds (left 17 to right 1888, top 71 to bottom 1020) using `cover`. All six real sources decoded without media errors.
- All 10 desktop/mobile browser cases logged passing results, confirmed after the workspace reconnected: original-lady WebM fallback, retry, reduced motion, six-shot transitions/looping, and `cover` for every video and the poster. External CDN traffic is replaced with local fixtures for these interaction tests. A clean runner exit was not captured before the desktop disconnected.

Evidence: `scratch/ayan-full-frame-film-unit-2026-12-03.log`, `scratch/ayan-full-frame-film-build-2026-12-03.log`, `scratch/ayan-full-frame-film-browser-2026-12-03.log`.
