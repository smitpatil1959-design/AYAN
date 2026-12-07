# AYAN Phase 01 implementation and verification

Status: Supabase configuration, hosted table availability, and the configured local API are verified. Authenticated end-to-end sign-off remains pending a signed-in test session.

## 1. Existing codebase findings

The project was an existing React 19 / Vite 7 / TypeScript landing page with Motion, Lucide, custom CSS, local Manrope, and local photos. There was no backend, routing, auth, database configuration, or query library. No Git repository was present. The existing visual system was retained; Tailwind was not introduced solely to replace working styles. No mapping package or future feature implementation was added.

## 2. Architecture implemented

- Existing Vite frontend with lazy-loaded routes, React Router, Supabase Auth provider, protected workspace, and TanStack Query.
- One Hono Worker with authentication and administrator middleware, rate limiting, strict origin allowlist, secure headers, safe errors, and request IDs.
- Shared Zod validation and TypeScript contracts.
- Supabase PostgreSQL migration with private provisioning, own-row policies, and restricted column grants.
- Frontend credential management uses the Supabase SDK directly. The Worker never receives or stores passwords.

## 3. Files created or modified

| Area | Files |
| --- | --- |
| Existing entry and tooling modified | `src/main.tsx`, `vite.config.ts`, `package.json`, `package-lock.json`, `.gitignore` |
| Routing and account styling | `src/Router.tsx`, `src/account.css`, `src/env.d.ts` |
| Auth and data services | `src/auth/AuthProvider.tsx`, `src/auth/Protected.tsx`, `src/lib/supabase.ts`, `src/lib/api.ts`, `src/lib/query.ts` |
| Account UI | `src/pages/AuthPage.tsx`, `src/pages/Workspace.tsx` |
| Single backend | `worker/index.ts`, `worker/env.ts`, `worker/errors.ts`, `worker/middleware/auth.ts`, `worker/routes/account.ts` |
| Shared validation | `shared/contracts.ts` |
| Worker/environment configuration | `wrangler.jsonc`, `tsconfig.worker.json`, `.env.example`, `.dev.vars.example` |
| Database | `supabase/config.toml`, `supabase/migrations/20261118134353_phase01_accounts.sql`, `supabase/FUTURE-MODULES.md` |
| Tests and documentation | `tests/api.test.ts`, `tests/database.test.ts`, `README.md`, this report |

The original `src/App.tsx` and `src/styles.css` were not edited. A separate account-entry link is rendered by the new route wrapper. The existing landing page's preview interactions remain concept demonstrations from before Phase 01.

## 4. Tables and migrations

`profiles`: auth-linked UUID, name, optional HTTPS avatar URL, country and language, timestamps.

`user_preferences`: owner UUID, currency, distance, energy unit, validated notification preferences. Delivery of notifications is not implemented.

`account_roles`: owner UUID and constrained role (`driver`, `platform_administrator`) with composite primary key. Ordinary users can read their own roles but cannot write them.

Private auth-user trigger provisions all three records; preexisting auth users are backfilled. Foreign keys cascade on deletion. All ownership lookups and foreign keys are covered by primary-key indexes. RLS protects all three public tables. No future EV tables were created.

The migration was applied successfully to embedded PostgreSQL for verification. The user subsequently applied it to the hosted AYAN project. Live REST probes now find all three tables and reject anonymous access with PostgreSQL permission error 42501. Hosted policy definitions and migration history cannot be inspected with the currently connected Supabase account.

## 5. API endpoints

| Endpoint | Implemented access |
| --- | --- |
| `GET /api/health` | Public; reports configuration presence, not database connectivity |
| `GET /api/auth/me` | Supabase-verified identity plus database roles |
| `GET /api/profile` | Own profile |
| `PATCH /api/profile` | Own validated allowlisted fields |
| `GET /api/preferences` | Own preferences |
| `PATCH /api/preferences` | Own validated preference fields |

## 6. Authentication status

Code exists for signup, login, logout, persisted/refreshed SDK sessions, recovery email requests, recovery-session password changes, email verification/resend/callback, protected routes, and account settings. Missing configuration disables auth submissions and displays a truthful notice. API errors and loading states are surfaced; mutations invalidate the relevant queries. Account transitions clear cached private queries.

Browser-verified: account screen rendering and navigation, password visibility toggle, missing-configuration states, invalid recovery-link state, and unauthenticated `/app/settings` redirect.

Not yet verified end-to-end: signup/login/logout, session reload/refresh, verification emails, actual recovery, and hosted profile/preference persistence. The project is configured; these checks need an authenticated browser session.

## 7. Security checks

- Token verification calls `getUser`; decoded client claims are not used as authorization.
- Each database request retains the caller's bearer token, preserving RLS.
- Owner comes from the verified identity; body/query-supplied owners cannot redirect profile updates.
- Ordinary users cannot alter role assignments, IDs, timestamps, or someone else's profile/preferences.
- User-editable metadata cannot assign administrator privileges.
- Strict Zod objects reject extra fields, unsafe avatar URLs, and invalid preference shapes.
- Streamed JSON bodies are capped at 8 KiB, including requests without Content-Length.
- Unknown origins are rejected; allowed CORS preflights work.
- The Worker rate-limiter binding rejects excess traffic and fails closed when unavailable.
- No service-role/secret keys, hardcoded admin accounts, or passwords were added.
- API logs omit tokens, email, user data, bodies, query strings, and raw database errors.

## 8. Actual tests

| Check | Result |
| --- | --- |
| `npm test` | 11 tests passed, including API validation and embedded PostgreSQL integration |
| `npm run typecheck` | Frontend/shared and Worker TypeScript checks passed |
| `npm run build` | Production build passed; upstream Zod annotation warnings are nonfatal |
| Vite server | HTTP 200 on port 5173 |
| Wrangler Worker | Started on port 8788 with a real local Cloudflare rate-limiter binding |
| Worker `/api/health` | HTTP 200, `configured: true` |
| Frontend `/api/health` proxy | HTTP 200 from the same Worker, `configured: true` |
| Original landing source integrity | Original component and CSS SHA-256 hashes preserved |
| Desktop browser | Sign-in rendered at default 1280px viewport; visibility toggle and signup link worked |
| Mobile browser | Signup rendered at 390px; no horizontal overflow (document width 375px including scrollbar allowance) |
| Tablet browser | Callback fallback rendered at 768px; no horizontal overflow |
| Protected browser route | Unauthenticated `/app/settings` redirected to `/auth/sign-in` |
| Recovery/verification UI | Forgot password, reset without link, resend verification, and invalid callback screens rendered |
| Landing browser smoke check | Original headline rendered and new sign-in entry was present |

The database integration test applies the actual migration to PGlite PostgreSQL with minimal Supabase Auth table/function emulation. It inserts users A and B, switches into the restricted `authenticated` database role, verifies read isolation and denied cross-owner writes, tests own updates, checks role insert/update/delete denial and private-function denial, rejects invalid notifications, verifies anonymous denial, and checks cascades. This is not a hosted Supabase end-to-end test.

API token tests use mock Supabase HTTP responses; no successful real Supabase token exchange was claimed. A lazy-route import-order issue found during browser QA was corrected before final checks.

## 9. Configuration and current live checks

Both environment files contain matching URLs and publishable keys for AYAN project `fgrqdkqbtkzlyblynlth`. Supabase Auth settings respond HTTP 200 with email authentication enabled, signup enabled, and email confirmation required. Credentials were not displayed. Hosted tables now exist and deny anonymous access.

A stale local API listener on port 8787 was unresponsive. The same Hono Worker is now served on port 8788; `dev:api`, the Vite proxy, and README are aligned. The frontend proxy returns HTTP 200 with `configured: true`. Live requests without tokens to profile/preferences return 401. A forged token sent to `/api/auth/me` is rejected with 401 by the configured authentication service. An untrusted browser origin receives 403.

The Supabase connector still lacks management access to this project, so hosted advisors, exact redirect configuration, and migration history remain uninspected. No unrelated project was changed. Production deployment was not attempted.

## 10. Remaining issues and boundary

Live authentication and hosted database acceptance tests now await a signed-in test session. The accessible in-app preview is signed out, and the user’s separate Chrome window is minimized, which prevents native browser control. Full keyboard/screen-reader audits and real email link expiry/refresh scenarios remain for the configured environment.

Only Phase 01 was implemented. Garage, map, compatibility, price comparison, trip planning, statistics, and notification delivery are unavailable. Their navigation clearly says so.
