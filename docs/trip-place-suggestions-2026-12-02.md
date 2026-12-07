# Trip place suggestions — 2 December 2026

Start and Destination now show suggestions automatically after two characters and a 450 ms pause. The Find start/Find destination buttons are removed. Each field occupies the full panel width, with a search icon, loading state, readable place/context labels and a bounded scrolling suggestion list. The existing ink, heather and yellow styling is preserved.

Users choose a result by touch/click or Arrow keys and Enter. Escape dismisses suggestions. Editing a chosen location immediately clears its old coordinates. Controlled field values follow swapped/reopened journeys. Timers and requests cancel on query changes, blur and unmount; late responses cannot change newer suggestions. Composition input is respected. A small five-minute memory cache avoids repeated field queries; no browser search history is persisted by this component. Manual coordinates remain collapsed as an optional fallback.

The authenticated `/api/saferoute/locations` endpoint uses the existing India place adapter, with both an upstream India country filter/bounding box and a server-side country check. Suggestions do not require the road-routing API key. The road-routing configuration and authorization requirements remain in force when calculating a route. Address labels use sourced names and locality/state context, with coordinates retained internally. Upstream failures return an honest service error; they never produce invented locations. Public geocoder requests receive no Supabase or routing credentials.

Two existing backend type errors surfaced during the affected-module checks and were corrected: calculated saves now validate that the returned payload is an object before returning it, and cancellation-aware station-source fetching supplies the global fetch default when no custom transport is passed.

## Verification

| Check | Result | Evidence |
| --- | --- | --- |
| Suggestions, authenticated place API, India discovery, SafeRoute/JourneyProof and routing-provider regression tests | PASS: 33 tests | `scratch/trip-place-suggestions-2026-12-02.log` |
| Save retries/ownership through real local SQL and discovery with a cancellation signal | PASS: 8 tests, including 5 repeated India checks | `scratch/trip-place-backend-regression-2026-12-02.log` |
| Frontend type checks for LocationField, SafeRoute and ChargeReady with their imported dependencies | PASS | Targeted TypeScript CLI checks, no emit |
| Worker type checks for the changed place route/provider and imported dependencies | PASS after the two fixes | Targeted TypeScript CLI check, no emit |
| Live public place-source queries | PASS: 6 queries | Details below; no private account or production data writes |
| Desktop/mobile browser interaction | UNVERIFIED | Four automated browser scenarios prepared/updated in `tests/browser/saferoute.spec.ts`; no browser run performed for this change |
| Full production build, deployment and exhaustive India coverage | UNVERIFIED | Not certified by these scoped checks |

There are 36 distinct passing automated tests across the two runs. Fixtures are synthetic, and SQL tests use the local database fixture rather than production.

Live requests through the actual `indianPlaces` adapter returned:

| Query | Returned places | Relevant sourced match |
| --- | ---: | --- |
| Va | 7 | Vadodara, Gujarat, India |
| Dhu | 8 | Dhule, Maharashtra, India |
| Delhi | 3 | Delhi, India |
| Kochi | 8 | Kochi, Kerala, India |
| Guwahati | 8 | Guwahati, Assam, India |
| Leh | 7 | Leh, Ladakh, India |

These are bounded live source checks, not an end-to-end browser login or a guarantee that every Indian address exists in the source. The existing shared cache, upstream concurrency limits and rate limits remain. Missing or temporarily unavailable source data is shown honestly. No new service, API secret, database migration or production deployment is required by the autocomplete change.
