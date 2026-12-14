# AYAN ChargeReady — architecture and operations

ChargeReady extends the existing React/Vite app, Hono Cloudflare Worker, Supabase database and UniversalFit engine. The landing page, authentication and Garage are retained. No pricing, trip planning, payments, reservations, chatbot, fleet or operator portal is added.

## Hosted activation

After the existing Phase 01/02 and Phase 03 foundation, apply only the new migration, once:

supabase/migrations/20261118161408_chargeready_completion.sql

This is additive: it creates no example stations and deletes no user vehicles or favorites. It adds equipment/access reviews, normalized reads, filters, import checkpoints and refresh controls. The old import RPC is revoked in favor of its validated replacement. Failed transactions roll back.

Hosted application of this migration, hosted advisors and real-account favorites persistence are not verified. The management connector denies access to this project. Browser control stopped before the SQL Editor could be opened. The discovery UI reports a setup error until the new migration is applied.

## Provider configuration

1. Obtain an authorized Open Charge Map key through https://openchargemap.org/profile and its application-registration flow.
2. Set OCM_API_KEY in .dev.vars and restart with npm run dev. For deployment, store it as a Cloudflare server secret. The frontend never receives this key.
3. An independently authorized platform_administrator configures a bounded import region using POST /api/admin/stations/regions and imports it using POST /api/admin/stations/sync with its region_id. Drivers cannot import or assign themselves administrator status.
4. Review counts, license-review exclusions and truncation. A source request returns at most 100 locations. Split dense regions into smaller named areas; a truncated batch is not complete coverage.

Example region:

    {"name":"Vadodara","latitude":22.3072,"longitude":73.1812,"radius_km":15,"enabled":false,"refresh_seconds":86400}

Legacy bounded latitude/longitude/radius sync requests remain supported. They create/reuse a named administrative region. Public device-location searches never create import regions or location history.

The adapter uses the documented OCM endpoint, an X-API-Key header, identifying client/User-Agent, opendata=true and bounded geography. It validates records, rejects invalid coordinates and oversized responses, deduplicates provider IDs, preserves timestamps, and retries transient failures at most three times with exponential backoff. Long Retry-After delays are persisted across import regions.

Provider requests use `redirect: "manual"` and explicitly refuse redirects without forwarding the API key. Cloudflare Workers does not implement `redirect: "error"`; that option throws before sending a request. Import errors distinguish access denial, DNS, HTTPS certificate verification, connection failures and actual timeouts. Raw transport errors and credentials are never included in API responses.

Source records must explicitly declare open-data licensing and supply a license description. Others are withheld. Imported sites retain the original publisher/license and visible attribution. POI operational labels are never presented as live connector availability.

## Normalized database model

| Entity | Relationship and purpose |
| --- | --- |
| data_providers | Provider licensing, enabled state, health and retry deadline |
| charging_operators | Source-backed name, website and market |
| charging_stations | Physical site, coordinates, address, source facts and duplicate-review flag |
| provider_station_references | Unique provider/station identity and last import |
| station_evses | Distinct equipment or explicitly labeled logical group under a location |
| evse_connectors | Interfaces, modes, power, nominal source volts/amps, reviews and status TTL |
| station_status_observations | Timestamped operational evidence, separate from POI updates |
| station_access_information | Sourced access, app/account/payment requirements, restrictions and schedules |
| user_favorite_stations | Unique private owner/station pair |
| charging_sync_regions | Administrator-only import regions, cooldowns and source checkpoints |

OCM connection groups are logical aggregates and do not prove a physical EVSE count. API details are assembled from normalized rows with stable internal connector UUIDs. The original connector snapshot remains available for source reconciliation.

Imports update stable provider identities, coordinates, operators and provenance atomically. Removed connectors are retired rather than deleting historical references. Source specification changes invalidate prior connector reviews. Nearby sites with matching operator/name evidence are flagged for review and never force-merged. Sites absent from bounded or incremental responses are not deleted.

Latitude/longitude indexes support geographic queries. If PostGIS already exists, the migration adds a generated geography and GiST index. It installs no extension.

## Refresh, caching and scheduling

Cloudflare Cache stores validated provider batches for six hours, keyed by region, coordinates, radius and checkpoint. Supabase is the durable source, so provider outages preserve existing searchable records.

OCM modifiedsince requests use a five-minute overlap from the last committed source checkpoint. Cached responses retain their original checkpoint. Failed or truncated imports do not advance beyond unseen source data. Changing region coordinates/radius resets its checkpoint. Atomic cooldowns persist across Worker instances.

The production Worker keeps its minute cron for the VDYUT feed and checks scheduled station refresh every 15 minutes. Each run handles at most four enabled, due regions; regions default to disabled, default to a 24-hour refresh interval, and have a persistent 15-minute attempt cooldown. Only a platform administrator can enable a region. Production uses server-only STATION_SYNC_ENABLED=true, SUPABASE_SERVICE_ROLE_KEY, the normal Supabase URL and the OCM key. Local and development scheduling remain disabled by default. The service key is used only by the trusted scheduled importer; interactive imports retain administrator authorization and caller RLS. Review provider terms and region coverage before enabling individual regions.

Site information defaults to 90-day freshness. Operational observations require explicit live authorization and a separate connector TTL capped at 3,600 seconds. OCM imports supply no live TTL and never invent available/busy observations.

## API contracts

Success responses use {data:...}; failures use {error:{code,message,request_id}}. Supplying a bearer token invokes server-side Supabase verification. Private Garage references and favorite mutations require authenticated ownership.

| Method | Path | Response or input |
| --- | --- | --- |
| GET | /api/stations | {stations,pagination:{next_offset,scanned,scan_limited,sort_scope}} |
| GET | /api/stations/nearby | Same page; paired lat/lon required |
| GET | /api/stations/:id | Normalized location, connectors and caller-specific favorite marker |
| GET | /api/stations/:id/connectors | Normalized connector list |
| GET | /api/stations/:id/readiness | Optional vehicle_id and ISO at; private EV requires ownership |
| POST | /api/stations/:id/compatibility | Strict {vehicle_id} |
| GET | /api/stations/operators | Bounded operator options |
| GET | /api/stations/filters | Interface vocabulary, filters and configuration presence |
| GET | /api/favorites/stations | {favorites,next_offset}, with offset/limit |
| POST | /api/favorites/stations | Strict {station_id}; idempotent save |
| DELETE | /api/favorites/stations/:id | Own favorite removal |
| POST | /api/favorites/stations/:id/readiness | Backwards-compatible owned-EV assessment |
| GET | /api/admin/stations/configuration | Administrator-only import status/configuration |
| POST | /api/admin/stations/regions | Administrator-only region configuration |
| POST | /api/admin/stations/sync | Controlled administrator import |
| PATCH | /api/admin/stations/connectors/:id/review | Source-backed capability review |
| PATCH | /api/admin/stations/:id/access | Source-backed access/operator review |

Search accepts q, lat/lon/radius or all west/east/south/north viewport bounds, including antimeridian viewports. Other filters are country (IN by default), mode, connector, operator, access, min_power, max_power, status, vehicle_id, compatibility, favorites, open_at, sort, offset and limit. Coordinates, numeric ranges, UUIDs, lengths and enum values are validated. Mode/connector/power/status constraints apply to the same connector.

UniversalFit and structured-hours post-filters scan at most 250 SQL candidates per request. Continuation cursors account for excluded candidates. More candidates may remain even when a page has no matches; scan_limited explains this. Distance/power/freshness ordering is server-side. Compatibility ordering is explicitly within the current results page, not a global ranking. Queries containing device locations or private EVs are not HTTP-cached or logged with their query strings.

## Compatibility and readiness

The Phase 02 engine is reused. The existing Garage loader retains reviewed catalog provenance, custom overrides, year-applicability warnings and owner isolation. User-supplied data remains unverified. Future or inconsistent review evidence is downgraded. Missing equipment mode/capability returns INSUFFICIENT_INFORMATION.

OCM connector labels alone do not establish physical interface kind, operating voltage ranges, protocols, approved cables or power negotiation. Nominal source volts/amps are stored separately and never substituted for operating ranges. A complete documented administrator review is needed before equipment can satisfy the engine's verified branch.

Readiness returns technical results, operational/access evidence, missing requirements, cautions, timestamps and a next action:

- READY_TO_ATTEMPT requires a compatible path, recent authorized availability, current public access, a documented open schedule, and operator/payment evidence.
- CHECK_BEFORE_TRAVEL means important data is absent, stale or conflicting.
- NOT_SUITABLE means documented incompatibility, restricted/denied category access or known closed hours prevent the intended use.

No percentage or guaranteed charging success is shown. Weekly schedules use IANA time zones, support overnight intervals, and treat equal start/end times as a full day. Arbitrary free-text hours remain unknown. The OCM-only integration does not establish READY_TO_ATTEMPT.

## Frontend and map

Public /discover and protected /app/chargers share the new interface. It supports manual city/address searches, requested geolocation with manual fallback, viewport search, filters, pagination, active-EV changes and saved locations. A station opens an accessible desktop side dialog or mobile bottom sheet. Native dialog focus trapping, Escape, labeled forms and reduced-motion support are retained.

MapLibre is lazy-loaded with its Vite worker URL. OpenFreeMap's documented public style is the default, with attribution and optional permitted VITE_MAP_STYLE_URL override. Map/list selections synchronize, markers cluster with counts/expansion, and panning does not issue uncontrolled station searches. Search this area explicitly submits viewport bounds. Only current-page stations are shown. Tile failures leave a list alternative. No offline tile downloads or prefetching are implemented.

## Verification and remaining acceptance

Run npm run typecheck, npm test, npm run build and npm run test:browser.

Tests use synthetic engineering fixtures only. Unit/API coverage includes provider failures, key handling, time zones, provenance, ownership, filters and safety uncertainty. PGlite executes the real migrations and restricted-role RLS, including normalized imports, idempotency, connector retirement, duplicate flagging, public search and favorite isolation.

New Playwright cases cover manual and denied-location searches, filters, evidence dialogs, favorites, EV switching, pagination, map/list selection and 320/768/1440 layouts. The runner stalled during local web-server startup and was stopped before case results. No new browser-suite pass is claimed.

Browser inspection confirmed the public page and advanced filters render. Hosted activation, real provider coverage, live favorites, marker interaction and the full signed-in discovery flow remain unverified pending the migration and authorized provider setup.

References:
- https://raw.githubusercontent.com/openchargemap/ocm-docs/master/Model/schema/ocm-openapi-spec.yaml
- https://openchargemap.org/about/terms
- https://openfreemap.org/quick_start/
- https://openfreemap.org/tos/

## Workspace search layout correction — 20 November 2026

The authenticated Find Chargers search has an explicit grid layout so generic form/label styles cannot stack its search icon above the input or push its actions into unintended rows. Desktop has one row: a compact cream input field, a yellow Search button, and the location button inside an ink panel. At 900 pixels and below, the input spans the first row and the two actions share the next row. Controls have aligned minimum heights, constrained widths, and mobile input typography.

The search icon is decorative and sits to the left of the input. The field has one background and a visible group focus ring. Search is a native search input with a mobile search key hint. Existing typed-query submission, bounds reset, pagination reset, geolocation permission handling and API calls are unchanged.

A fixture-backed Playwright regression was added for icon/input alignment, panel containment, both actions and query submission at 320, 390, 820 and 1440 pixels. It has not been executed; browser measurements and visual appearance are UNVERIFIED. No production or database changes were made.
