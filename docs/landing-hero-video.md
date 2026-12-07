# AYAN landing film: previous three-clip implementation

This historical implementation is superseded by the [current six-shot EV-only film](LANDING-EV-FILM-2026-12-03.md): 1.5x playback, the original lady footage, a whole-station establishing shot and a nominal 24-second cycle. The notes below describe the earlier version.

The hero now plays three different real EV clips in sequence, then returns to the first clip. This is a native browser playlist, not a claim that a merged file has been exported.

## Timeline

| Segment | Time in the cycle | Source trim | Creator |
| --- | --- | --- | --- |
| Charging scene | 0–20 seconds | 0–20 | Gustavo Fring |
| Connector close-up | 20–34 seconds | 0–14 | Gustavo Fring |
| EV driving | 34–60 seconds | 1–27 | mygiguser |

The last segment transitions back to the first. Timing follows real media playback time; timeupdate event granularity and buffering can make a cycle slightly longer than 60 seconds. Video layers overlap for approximately 0.6 seconds during transitions. The outgoing clip keeps moving until the incoming clip has started, then pauses after the fade.

The original headline, palette, journey card and larger cinema layout are preserved. The Pause film pill stays hidden during normal playback; keyboard focus can still reveal the accessibility control. Play/Retry remains available when needed.

## Playback and recovery

- Native muted inline playback starts automatically, subject to browser policy, reduced-motion preferences and Save Data.
- Each clip has its own player and trim. No clip loops by itself: the sequence controller explicitly returns from the third clip to the first.
- The next clip is warmed in advance. Network stalls can delay a transition rather than skipping a clip or presenting a fabricated duration.
- Manual pause stops all layers. Resume preserves the current position. Hidden tabs pause playback and invalidate pending transitions.
- An unsupported or unavailable source tries the declared real fallback. Exhausted sources leave a Retry control; the page does not silently repeat one clip while claiming a three-clip montage.
- Detached players remove their listeners and cancel delayed pauses. Stale play promises cannot reactivate a disposed or paused sequence.

## Media and quality

HD/mobile charging clips are hosted locally:

| Asset | Resolution | Duration | Size |
| --- | --- | --- | ---: |
| `/videos/ev-charging-1080.mp4` | 1920×1080 | 20.75 seconds | 5,843,332 bytes |
| `/videos/ev-charging-720.mp4` | 1280×720 | 20.75 seconds | 2,672,781 bytes |
| `/videos/sequence/detail-hd.mp4` | 1920×1080 | 15.22 seconds | 4,563,171 bytes |
| `/videos/sequence/detail-mobile.mp4` | 1280×720 | 15.22 seconds | 2,225,814 bytes |

The existing 720p WebM is an emergency fallback for the first clip. The poster is served locally.

Suitable large displays use the original 3840×2160 footage from `videos.pexels.com`. The driving clip currently streams from that CDN at native 4K for all display tiers, because its compressed HD export remains unavailable. It is a large source (about 102.5 MB for the full 35.47 seconds); browser buffering and network speed materially affect loading. It is **not** falsely labelled as a locally compressed HD file. External CDN availability is a remaining dependency.

No API key, user token, private vehicle data or profile information is included in any media URL. No paid player or new database API is required.

## Sources

The Pexels license permits website use and modification, while prohibiting implied endorsement of AYAN by the depicted people or vehicle brands. The hero includes a Pexels credit.

- [Charging scene, video 4818164](https://www.pexels.com/video/a-woman-charging-her-electric-car-4818164/), Gustavo Fring.
- [Connector close-up, video 4817952](https://www.pexels.com/video/charging-an-electric-car-4817952/), Gustavo Fring.
- [Urban EV driving, video 32024438](https://www.pexels.com/video/driving-an-electric-tesla-through-urban-streets-32024438/), mygiguser.
- [Pexels license](https://www.pexels.com/license/).

All three original 4K source files were previously downloaded and inspected locally: 3840×2160, 29.97 fps, with durations 20.75, 15.22 and 35.47 seconds. No source footage or scene was generated.

## Verification and limitations

- Focused tests verify 20 + 14 + 26 second progression, third-to-first wrap, manual pause/resume, cancelled transitions, source recovery, autoplay denial, native end and disposal.
- Manifest tests check three distinct clip identities, a 60-second nominal cycle, existing local files and HTTPS-only declared Pexels sources.
- `npm run typecheck`: PASS. `npm test`: PASS, 163 tests. Offline React render: PASS for the three mounted clips, 60-second cycle metadata, original headline and journey control.
- Browser regressions cover actual playback, keyboard pause, clip transitions, retry and reduced motion using local CDN fixtures. They have not been executed in this environment. Production CDN playback and the visual transition quality remain UNVERIFIED.
- Automatic approval review blocked local encoding and a later public asset check because the environment attempted unrelated Visual Studio telemetry with an unverified payload. Neither blocked action was retried. The active playlist uses already available clips and browser playback; it does not invoke that encoder. No merged one-minute export is claimed.

Implementation: `src/components/HeroFilm.tsx`, `src/lib/heroFilm.ts`, `src/lib/heroSequence.ts`, `src/components/HeroFilm.css`.
