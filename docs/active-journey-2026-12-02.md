# Active journey and charging-stop alerts — 2 December 2026

Start journey now opens a map-focused tracking screen inside AYAN for a fresh calculated road route. Saved snapshots must be replanned before starting. Missing battery inputs do not become invented battery predictions: the active screen identifies route following and allows explicit charger-alert selection when no charging plan was established.

The screen supports live device position, approximate remaining route distance/driving time, next selected charging location, one approach alert per selected site, manual charger arrival/completion or skipping, pause/resume, destination arrival confirmation and ending the session. Closing station details returns to the journey. It does not provide turn instructions or automatic rerouting; leaving the road shows a replan message. A running session can continue using its original geometry beyond the planning estimate's fifteen-minute freshness window; expiry does not silently terminate a multi-hour drive. That does not make old road or battery evidence newly current.

GPS starts only after Start journey. The user must allow location access on a secure origin. Hidden pages, pause, charging, completion, navigation away and unmount stop the watcher. Resume waits for a new fix. Outdated, invalid and imprecise positions do not update tracking or consume proximity alerts; late callbacks from cancelled watches are ignored. GPS fixes stay in component memory and are not sent to AYAN APIs or persisted as travel history. Basemap tile requests still go to the existing map provider and reflect the visible map area. Reloading/leaving ends active tracking; the existing journey draft/save workflow retains the plan separately.

Selected chargers trigger at approximately 1 km with an accuracy margin; the destination proximity notice triggers at approximately 100 m. Proximity is geographic and does not establish entrance access, highway-side suitability, compatibility or a free connector. Arrival/completion is confirmed by the user rather than inferred from GPS. Charging completion does not manufacture a new battery percentage or revise a server calculation.

In-page alerts require no notification permission. Enable system alerts separately requests notification permission and registers a narrowly scoped service worker. Supported mobile browsers use persistent service-worker notifications rather than the Notification constructor. OS notification content is generic and contains no coordinates, itinerary names, access tokens or user identity. Clicks focus/open AYAN's fixed journey path; arbitrary notification payload URLs are ignored. There is no push receiver, background location process or cache interception. System alerts can be muted; delivery depends on browser and OS permission/support.

## Boundaries

- The page must remain open and visible for GPS-based alerts. A service worker does not supply background GPS. Reliable locked-phone/background tracking needs native platform location support and remains unimplemented.
- This is route following rather than a turn-by-turn navigation engine. Driving-time estimates use remaining geometry progress and the original road estimate, excluding charging and live traffic. Off-route progress is withheld.
- The owner has no authorized charging-operator feed, so genuine live connector availability/current tariffs are still unavailable. Location proximity alerts work independently of those feeds.
- No vehicle telemetry is connected. Battery figures remain scenario estimates elsewhere in the planner; this feature does not claim live state of charge.
- No native mobile app, production deployment, database migration or paid service was introduced.

## Verification

| Check                                                                                              | Result                                                   |
| -------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| GPS freshness/accuracy validation, geographic proximity and once-per-site alert claims             | PASS                                                     |
| Progress from supplied roads, off-route detection and missing geometry                             | PASS                                                     |
| Notification worker click routing, same-origin client selection and absence of fetch/push handlers | PASS                                                     |
| Existing journey presentation, map and battery/backup calculations                                 | PASS                                                     |
| Total automated tests                                                                              | PASS: 27; scratch/active-journey-2026-12-02.log          |
| Affected frontend and prepared browser-scenario type checks                                        | PASS                                                     |
| Formatting                                                                                         | PASS                                                     |
| Browser lifecycle scenario                                                                         | UNVERIFIED; prepared with synthetic GPS but not executed |
| Real-device GPS, actual OS notifications and field-drive behavior                                  | UNVERIFIED                                               |
| Full production build/deployment                                                                   | UNVERIFIED; not performed                                |

Browser automation restrictions were not bypassed. Successful algorithm and worker tests do not certify actual notification delivery or road navigation. Further acceptance needs permission-denied/recovery, screen locking, GPS loss, phone/tablet layouts and a supervised real-device route test while parked or operated by a passenger.
