# AYAN — Every Journey, Simplified.

AYAN includes accounts, UniversalFit Garage, ChargeReady discovery, TrueCost comparisons, SafeRoute planning and JourneyProof. See [the current backend remediation record](docs/BACKEND-REMEDIATION-2026-12-02.md) for completed fixes, exact verification and remaining hosted/data dependencies. Local implementation is separate from production acceptance; AYAN is not deployed yet.

The [3 December operator integration report](docs/VDYUT-INTEGRATION-2026-12-03.md) covers the VDYUT status/tariff adapter, verified manual database setup, GPS hardening and current acceptance limits. The [free data and Vercel setup guide](docs/FREE-DATA-SETUP-2026-12-03.md) lists the required server and frontend settings.

The [national coverage update](docs/NATIONAL-COVERAGE-2026-12-03.md) records the verified 2,017 India source locations, country map cursors beyond 10,000 markers and the expiring Data coverage view. The government's 52,718 figure is a dated aggregate, not AYAN's imported or live station count. See [the national data access request](docs/INDIA-NATIONAL-DATA-ACCESS.md) for the station-level dataset and operator access still needed.

See [UniversalFit architecture and setup](docs/universalfit.md) and [Phase 02 verification report](PHASE02-REPORT.md). Apply the additive Phase 02 migration before using the hosted Garage.

## Existing project and architecture

The original React 19, Vite 7, TypeScript, Motion, Lucide, custom CSS, local fonts, imagery, and landing page are retained. Tailwind was not installed: existing styling is preserved. Phase 03 lazy-loads MapLibre and uses the documented OpenFreeMap basemap with attribution.

The existing frontend now uses React Router, Supabase Auth, and TanStack Query. A single Hono Cloudflare Worker in `worker/` provides the account API. Frontend and Worker share Zod contracts in `shared/contracts.ts`. There is no additional Express server or custom password database.

## Configure Supabase

Local Supabase configuration is present. All fourteen checked-in ordered migrations were verified in AYAN's intended hosted project on 3 December. The owner also installed `docs/migrations/vdyut_operator_feed.sql` manually; its functions, permissions, indexes and constraint were verified against the reviewed source. This manual installation has no CLI ledger entry: do not rerun that non-idempotent file on the existing project. The steps below document setup for a fresh environment.

1. Create or select your own AYAN Supabase project on the free plan. Copy its project URL and **publishable** key from the Supabase dashboard. Do not use a secret or service-role key.
2. Copy `.env.example` to `.env.local` and `.dev.vars.example` to `.dev.vars`. Replace both example values with values from the same project. Do not commit either populated file.
3. Compare the intended project's migration history with `supabase/migrations/` and apply only unapplied migrations in filename order through the SQL editor or approved CLI workflow. Check the installed Supabase CLI help and confirm the exact project before targeting hosted infrastructure; CLI v3 defaults to local. Do not rerun an applied migration. The account-repair and due-region scheduler functions require the two migrations added on 2 December.
4. In Authentication settings, enable email/password signup, email confirmation, and a minimum password length of 12. Preserve Supabase Auth rate limits. The Hono API also limits account requests through a Cloudflare rate-limiter binding.
5. Set Site URL to your frontend origin. Allow these **exact** redirect URLs for each deployed origin:
   - `http://127.0.0.1:5173/auth/callback`
   - `http://127.0.0.1:5173/auth/reset-password`
   - `http://localhost:5173/auth/callback`
   - `http://localhost:5173/auth/reset-password`
6. Complete verification and recovery in the same browser that requested the email (PKCE). Expired/used links can be requested again. Hosted email sending is subject to Supabase's current free-service email limits and recipient restrictions; verify delivery configuration for your intended users. No paid mail provider is integrated.
7. Restart Vite and Wrangler after changing environment values.

The generated `supabase/config.toml` is configured for local port 5173, exact callback paths, confirmation, and 12-character passwords. Running a complete local Supabase stack additionally requires Docker; embedded database tests do not run Supabase Auth.

## Run and validate

```sh
npm install
npm run dev
# Starts both Vite (5173) and the Worker API (8788).
# For separate terminals instead: npm run dev:web and npm run dev:api

npm run typecheck
npm test
npm run build
```

Vite serves port 5173 and proxies `/api` to Wrangler on port 8788. Vercel proxies `/api/*` to the existing production Worker through `vercel.json`; for a separately hosted frontend/API, set `VITE_API_BASE_URL` to the HTTPS Worker origin and configure `ALLOWED_ORIGINS` in `wrangler.jsonc` with exact frontend origins. Configure Worker `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` via Cloudflare environment variables/secrets. Secure calculated-document saving additionally requires the Worker-only `SUPABASE_SERVICE_ROLE_KEY` and the `20261120160000_trusted_calculated_storage.sql` migration. Never expose a secret/service-role key through Vite. Ordinary account/Garage/favorite reads and writes continue to use user JWTs and RLS. SPA routes must resolve to `index.html` without rewriting API requests to HTML.

The checked-in production CORS allowlist is the exact current Vercel origin. This config and a successful local build do not verify deployed Worker secrets, database access, migrations, or production authentication.

Cloudflare rate limiting is per location, not a global financial/accounting quota. The API fails closed if the limiter binding is absent. Local requests share the fallback `local` bucket; Cloudflare production requests use the trusted `CF-Connecting-IP` header. Browser credential operations go directly to Supabase and use Supabase's own Auth limits.

## Routes

Public landing: `/`. Account entry is a separate fixed link; the original landing component, styling, section anchors, and preview interactions are unchanged.

Public account screens: `/auth/sign-up`, `/auth/sign-in`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/verify-email`, `/auth/callback`.

Protected workspace: `/app`, `/app/settings`, `/app/garage`, `/app/garage/new`, `/app/garage/:id`, `/app/garage/compatibility`, `/app/chargers`, `/app/compare`, `/app/journeys`, `/app/journeyproof`. Public charging discovery is `/discover`. ChargeReady needs its completion migration and authorized station data; TrueCost needs documented tariffs. SafeRoute needs authorized real routing and geocoding access. JourneyProof combines those results without certifying future charger operation or safety. Missing specifications, prices and availability are never invented.

## India city search

Find Chargers is a full-viewport map with desktop floating search/results and a mobile results sheet. The India overview loads marker pages independently of the 25-card list. City searches focus the map on a visible 50 km default radius; drivers can adjust it in Filters. `GET /api/stations/map` supplies compact, caller-scoped marker pages. `POST /api/stations/coverage/india` progressively fills the public directory from cached, license-filtered OCM country pages using server credentials. Source outages retain saved locations. No new migration or paid map service is required. See `docs/MAP-EXPLORER-2026-11-21.md` for actual test results and coverage limits.

In Find Chargers, enter a city or town and submit **Find chargers**. Place lookup resolves Indian locations through Photon/OpenStreetMap; coordinates stay inside the API and map. Ambiguous places can be selected from the returned list. The empty state offers a **Search within 50 km** action rather than a manual data-import form.

The Worker automatically refreshes a bounded, license-filtered Open Charge Map area when a user searches it. Configure `OCM_API_KEY` and the Worker-only `SUPABASE_SERVICE_ROLE_KEY`, with the existing ChargeReady migrations applied. No additional city-search key is required. Successful charging-source areas are cached for six hours, submitted place queries for 24 hours. India place lookup uses Photon/OpenStreetMap and requests up to 20 city, town, village, address or mapped-facility matches across India. Coverage depends on the underlying OpenStreetMap data and cannot guarantee every college or locality is mapped. The default public Photon service is for moderate usage; for higher traffic set `PLACE_SEARCH_BASE_URL` to an approved HTTPS Photon origin. Lookup is on explicit submit, never per keystroke. SafeRoute still needs its separate authorized road-routing provider.

Nationwide search does not guarantee a complete registry of every Indian charger. Source coverage, source licenses, a bounded provider batch and missing operator data constrain results. Unknown live status, tariff details and vehicle compatibility remain explicit. Raw source price notes are displayed as notes, never invented structured tariffs. See `docs/INDIA-DISCOVERY-2026-11-21.md` for actual tests and limits.

## Full-map trip workspace

The 2 December hardening update refreshes route-source areas before charging-stop selection when charging may be needed, supports ten distributed compatible candidates within a bounded road budget, adds cancellation and owner-scoped idempotent calculated saves. Apply `20261202052521_calculated_request_idempotency.sql` before the matching frontend/API rollout. See `docs/PRODUCTION-HARDENING-2026-12-02.md` for actual test results and hosted/browser/deployment blockers. `npm run verify:release` is a reproducible local release check for an approved execution environment; its results do not certify hosted production behavior.

Plan a Trip uses a full-viewport basemap with a floating desktop planner and a collapsible mobile/tablet panel. Journey, Routes and Saved shortcuts keep trip controls beside the map. Draft selected places appear as endpoint pins; only real calculated road geometry becomes a route line. Existing charging, battery, backup, cost, saved-trip and JourneyProof flows remain connected. This layout needs no new migration or key; the existing authorized routing configuration still governs road calculation. See `docs/TRIP-MAP-WORKSPACE-2026-11-21.md` for the actual 33-test result and outstanding browser/build verification.

Selected routes now also load sourced charging locations within a 20 km geographic corridor of their actual road geometry. Clustered directory pins and an inspectable location list remain independent of the calculated charging stops, so missing vehicle specifications do not hide source locations. Existing public station APIs refresh bounded licensed source areas; unknown EV compatibility and live availability remain explicit. No migration or additional key is required. See `docs/ROUTE-CHARGERS-2026-11-21.md` for the current 51-test result, coverage limits and blocked live/browser verification.

## API

| Method | Path               | Access                                                                        |
| ------ | ------------------ | ----------------------------------------------------------------------------- |
| GET    | `/api/health`      | Public liveness and configuration presence; does not claim database readiness |
| GET    | `/api/auth/me`     | Verified identity and database-backed roles                                   |
| GET    | `/api/profile`     | Own profile                                                                   |
| PATCH  | `/api/profile`     | Own allowlisted profile fields                                                |
| GET    | `/api/preferences` | Own preferences                                                               |
| PATCH  | `/api/preferences` | Own validated preferences                                                     |
| POST   | `/api/account/repair` | Add missing own account rows; accepts only `{}` and requires its migration |
| GET    | `/api/account/export` | Paginated owner-scoped application data; client downloads only on completion |
| DELETE | `/api/account` | Own ordinary driver account; exact typed confirmation and recent authentication |

Success: `{ data: ... }`. Error: `{ error: { code, message, request_id } }`. No arbitrary user ID is accepted. Authenticated API requests call Supabase `getUser(token)` before using the user-scoped Supabase client. Database errors remain private. Logs contain only request ID, method, status, and duration.

## Database and administrator access

The migration creates `profiles`, `user_preferences`, `account_roles`, ownership RLS policies, column-level grants, an update timestamp trigger, and a private auth-user provisioning trigger. Auth registration creates all three initial records transactionally. Existing auth users are backfilled. Every account begins as Driver regardless of user metadata.

Roles use a composite primary key `(user_id, role)`. Only trusted database administrators may assign `platform_administrator`, after independently verifying the user's UUID. No browser role has write grants on `account_roles`. No hardcoded administrator or role-assignment API exists. `worker/middleware/auth.ts` includes a fail-closed administrator middleware for later admin endpoints. Administrators do not automatically gain access to other users' private profiles.

The Phase 01 migration describes account tables. Later additive migrations create the EV Garage and ChargeReady tables; see the module documentation for current schema and setup.

## Verification limits

Unit/API tests use explicit Supabase HTTP fixtures for token and request-ownership cases; they do not claim live identity verification. Database tests apply real migrations in PGlite with minimal emulated `auth.users` and `auth.uid()` definitions, then execute policies under restricted roles. `npm run test:workflow` additionally exercises the actual Hono APIs against SQL-backed persistence and RLS through a test-only PostgREST adapter. Its identity and road-provider responses remain synthetic; it does not replace hosted Supabase, real routing, browser or email verification.

`npm run check:backend` performs read-only live diagnostics and saves sanitized results to `docs/backend-live-readiness.json`. `GET /api/admin/readiness` requires a signed-in platform administrator and reports configuration presence, visible dataset counts and secure-storage schema checks; it is not a readiness certification. See `docs/BACKEND-COMPLETION-2026-11-20.md` for changes, tests and remaining hosted setup.

Live registration/login/logout, refresh and recovery emails, hosted PostgreSQL persistence, and real-user session tests still need a signed-in test session. See `PHASE01-REPORT.md` for actual results and blockers.
