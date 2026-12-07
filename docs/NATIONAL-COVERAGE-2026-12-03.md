# AYAN nationwide coverage update — 3 December 2026

AYAN has real source records and one direct operator feed. It does **not** have station-level access to all 52,718 stations or live status for every Indian network. No national-total placeholders, invented GPS coordinates or assumed availability were inserted.

## Real data verified

A bounded scan reached the end of the accessible Open Charge Map India source in 21 pages on 3 December. Cached source pages retained their original check timestamps; subsequent pages were refreshed through the configured Worker adapter. Only permitted, normalized India records were imported. This is source completeness, not national registry completeness.

| Verified item | Result |
| --- | ---: |
| Active India location records in hosted Supabase | 2,017 |
| Open Charge Map location records | 2,016 |
| Direct VDYUT location records | 1 |
| VDYUT physical connector readings in the checked snapshot | 4 |
| Generated scale-test records in hosted Supabase | 0 |

The previous inventory had 2,014 source location records; the refresh added three net records. Records can overlap physically across sources and must not be presented as a deduplicated count of India's stations.

The real Worker fetched a VDYUT snapshot at **15:20:52 IST**. Its four connectors reported AVAILABLE at that snapshot, with a two-minute status window. That observation is not a claim that they remain available now. The coverage endpoint independently returned the current inventory, direct-source count and fresh connector counts. A subsequent read-only hosted database query at **15:21:58 IST** confirmed 2,017 records and four recent connector observations, with zero generated scale fixtures. The real public map API traversed all 2,017 stored locations in three pages at **15:22:56 IST**. The existing local frontend `/discover` returned HTTP 200 with AYAN's title.

## Implementation

- The nationwide map uses UUID keyset continuation: `GET /api/stations/map?country=IN&pagination=cursor`, then `after_id` from `pagination.next_cursor`. Each response contains at most 900 compact location markers plus a continuation indicator. This path has no 10,000-record cap and uses the existing ID index. Country cursors reject filters, favorites and vehicle scopes rather than silently bypassing them. Existing filtered discovery remains bounded and continues to require the correct user authorization.
- Marker continuation waits 1.5 seconds between pages while visible. Full marker pages are not refetched for every minute's operator snapshot. Source updates and retries restart a paced traversal; visible directory positions refresh every five minutes. Card/status queries retain their one-minute foreground refresh. Hidden tabs pause page continuation and periodic marker traversal.
- A newly completed city-source import refreshes its marker page even if the first map request finished before the import. The map and 25-card list have independent pagination.
- `GET /api/stations/coverage` reads exact public inventory counts without a service credential. It separates source location records, VDYUT locations and VDYUT physical connector readings. Counts exclude archived locations and retired/aggregate/unauthorized connectors. Live counts use one recent atomic provider snapshot and fail safely if the provider changes during the count reads or an exact count cannot be retrieved.
- **Data coverage**, below the discovery results, opens an accessible dialog with real counts, source time, manual refresh and the dated government reference. A one-second local timer removes expired availability even without another successful network response. No recent readings means unknown availability. A recent reading of zero available connectors is displayed only when the source has current known readings.
- No hosted schema change, new paid service, frontend secret, change to the original landing page or production deployment was required for this update.

## Government total and missing access

The Ministry of Heavy Industries reported **52,718 installed stations as of 29 July 2026**, in Rajya Sabha Question 2333 answered 7 August 2026. The annexure contains state/UT totals; it does not contain 52,718 station records, coordinates, working status or live availability. AYAN labels it as a historical reference, without calculating a misleading coverage percentage or subtracting unlike counts.

Official source: https://www.heavyindustries.gov.in/sites/default/files/2026-08/rsauq_2333.pdf

Completing the national directory requires a permitted station-level national dataset/API. Completing live coverage also requires authorized operator feeds and their freshness/redistribution terms. BEE's published guidelines describe third-party access to non-confidential database information; they do not establish that AYAN already has access or that all live feeds are free. A concrete request email and the official contacts are in [INDIA-NATIONAL-DATA-ACCESS.md](INDIA-NATIONAL-DATA-ACCESS.md). No email has been sent.

## Validation

All **317 automated tests passed**, including real migrated PostgreSQL tests that traverse **52,718 synthetic test-only locations in 59 country map pages**. These rows exist only in isolated local test databases. Frontend and Worker type checks passed; the production build passed with the existing lazy MapLibre chunk-size warning.

The final station browser run logged **26 passing cases** across desktop and mobile, including the coverage dialog and offline expiry, marker traversal beyond 10,000 without repeated minute-by-minute country paging, the city-import/map race, city search, source details, favorites, vehicle selection, GPS denial, filters, responsive layout, interactive maps and operator status/price expiry. All cases completed; the runner retained its fixture server during teardown and was stopped afterward, so this was not a clean runner exit. An earlier focused run also logged four passing cases. The latest production build passed in 20.64 seconds after the final map refresh changes, and both frontend/Worker type checks passed.

Local evidence: `scratch/ayan-national-all-tests-2026-12-03.log`, `scratch/ayan-national-data-tests-2026-12-03.log`, `scratch/ayan-national-data-browser-2026-12-03.log`, `scratch/ayan-national-final-browser-2026-12-03.log`, `scratch/ayan-national-accepted-build-2026-12-03.log`, `scratch/ayan-national-accepted-typecheck-2026-12-03.log`, `scratch/ayan-real-india-sync-2026-12-03.json`, `scratch/ayan-real-national-map-2026-12-03.log`.

Production publication and hosted HTTPS/GPS/login/cron acceptance remain outstanding. Vercel is connected, but this update did not create or deploy a Vercel project. The existing frontend server and Worker were left running.
