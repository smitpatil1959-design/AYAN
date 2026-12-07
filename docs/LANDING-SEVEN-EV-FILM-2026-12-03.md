# AYAN seven-shot EV landing film — 3 December 2026

This is the current landing-film implementation. All six previous Gustavo Fring clips have been replaced with seven different EV sources. The sequence moves from a vehicle exterior to driving, a charging hub, connecting, charging, a vehicle detail and the road ahead. It is a connected editorial montage, not a claim that the footage shows one car or a single continuous visit.

## Presentation

- Seven distinct landscape clips, at 1.5× playback, with 350 ms crossfades.
- 20 seconds of nominal screen time, using 2–4 second beats. Buffering, media events and transitions can extend the actual loop.
- Videos and poster fill the existing near-full-width desktop cinema canvas with `object-fit: cover`; there are no intentional side bars. Edges crop to fit without stretching.
- Phone framing keeps the vehicle, wheel or charger action in view. The journey card, captions, compact putty-colour footer and account-entry button are preserved.
- Pause/resume, retry, reduced-motion, Save Data and hidden-tab handling remain in place. Inactive videos start with `preload="none"`; the sequence controller prepares the next shot.

## Sources and edit

All sources stream from verified `videos.pexels.com` URLs. These are HD or 1440p landscape sources shared across the existing quality tiers. Separate mobile, 4K, offline or locally encoded versions are not supplied by this update.

| Shot | Creator | Source | Source trim | Nominal screen time |
| --- | --- | --- | --- | --- |
| EV exterior | Foster | [34194673](https://www.pexels.com/video/sleek-tesla-model-x-in-urban-environment-34194673/) | 0–4.5 s | 3 s |
| Urban EV drive | mygiguser | [32024439](https://www.pexels.com/video/tesla-self-driving-car-interior-view-32024439/) | 8–12.5 s | 3 s |
| Charging hub | Kindel Media | [9790001](https://www.pexels.com/video/close-up-footage-of-parked-electric-cars-9790001/) | 0–4.5 s | 3 s |
| Charger handle | Kindel Media | [9789995](https://www.pexels.com/video/a-person-getting-the-charging-port-9789995/) | 1–4 s | 2 s |
| Connected EV | Kindel Media | [9789997](https://www.pexels.com/video/charging-the-electric-car-9789997/) | 1–5.5 s | 3 s |
| EV wheel detail | Ammad Rasool | [8065325](https://www.pexels.com/video/a-luxury-tesla-car-8065325/) | 0.5–3.5 s | 2 s |
| Onward drive | mygiguser | [33016018](https://www.pexels.com/video/autonomous-electric-car-on-scenic-drive-33016018/) | 12–18 s | 4 s |

The new poster comes from source 34194673. None of the previous station, lady, Scorpio or petrol BMW shots are in the production playlist. Existing old media files may still serve historical/test fixtures; they are not selected by this film.

## Reference review

The official [Rivian](https://rivian.com/), [Tesla](https://www.tesla.com/) and [Polestar](https://www.polestar.com/global/) websites were inspected in the browser. The useful presentation choices were full-frame vehicle footage, restrained overlays, a visible pause control, and contrast between wide vehicle/road scenes and close detail. AYAN keeps its own branding and layout. No footage was copied from those manufacturers.

Stock footage does not represent AYAN-operated chargers, Indian station coverage, live charger status, autonomous-driving functionality or manufacturer endorsement.

## Verification

- Production TypeScript/Vite build passed in `scratch/new-seven-film-build-20261203`; the existing large MapLibre chunk warning remains.
- All 10 hero manifest/controller unit tests passed. Log: `scratch/ayan-new-seven-film-unit-2026-12-03.log`.
- Four desktop browser cases completed successfully: advancing frames and pause/resume, Save Data manual play, recovery after a failed media request, and reduced-motion manual play. Log: `scratch/ayan-new-seven-film-browser-2026-12-03.log`.
- The remaining six browser cases did not complete. Automatic approval review blocked the test operation, citing a Visual Studio telemetry request to an untrusted service that could disclose project or execution metadata. The operation was not retried or bypassed. Do not describe the whole browser suite as passed.
- Native preview inspection confirmed all seven actual public video sources had played and decoded without a media error. Desktop was checked at 1920×1080 and phone at 390×844. The active phone video filled its 365×724 px frame at 1.5× with `object-fit: cover`. Temporary viewport overrides were reset and the preview was left open.
- Browser transport tests use the existing local charging video as a network fixture; this does not validate the content of the seven new sources. Actual content was inspected separately in the browser.

## Delivery limits

Automatic approval review also blocked local media preparation, citing the same telemetry risk. That operation was not retried. Production uses the public Pexels streams and therefore depends on their availability and the visitor's connection. There is no merged video export or bundled local version of the new film. Trimming is performed by the browser playlist, so source downloads may be larger than the short visible edit.

Implementation: `src/lib/heroFilm.ts`, `src/components/HeroFilm.tsx`, `src/components/HeroFilm.css`. Regression coverage: `tests/hero-film.test.ts`, `tests/hero-sequence.test.ts`, `tests/browser/landing-video.spec.ts`.
