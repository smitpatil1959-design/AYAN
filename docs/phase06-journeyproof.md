# Phase 06 — JourneyProof and production hardening

## What was implemented

JourneyProof at `/app/journeyproof` connects UniversalFit, ChargeReady, TrueCost 360° and SafeRoute. Generation accepts an owned saved journey ID, a route preference and a name. The Worker reloads its saved input, recalculates roads, vehicle limits, compatible stops, backups and tariffs, then reads current station evidence. Client-provided calculations or summaries are not accepted.

The private summary contains the journey's EV and battery inputs, predicted arrival and minimum charge, actual road distance, travel and charging estimates, individual charging costs, payment/access/app/account requirements, alternatives, source timestamps and missing-data warnings. Monetary values come from the existing decimal-safe TrueCost engine; currencies remain separate. Full journey cost is explicitly unavailable. Unknown operation never becomes confirmed future availability.

Users can generate/save, list with pagination, reopen, export private JSON, print/save PDF, delete and prepare a fresh summary. Deleting a proof cascades its shares without deleting the source journey. Generating a fresh check creates a new snapshot; previously shared snapshots retain their original evidence. A saved summary becomes visibly stale after 15 minutes. Route, station, access, vehicle and tariff evidence dates are displayed where available; absent dates stay undated.

The workspace links Garage → Find Chargers → Compare → SafeRoute → JourneyProof, with the active EV shared through the existing Garage state. SafeRoute can open JourneyProof for its saved plan, and JourneyProof can reopen that plan for edits and failure simulation. Phone navigation includes JourneyProof. Unsaved route/comparison inputs and results survive route navigation in per-account, per-tab memory for up to two hours; they clear on sign-out/account change, and do not survive a full browser reload. Persisted plans and summaries remain in Supabase. The account subtree remounts on identity change to discard old React state.

The landing page and its animations were not redesigned in Phase 06. The prior workspace redesign's palette and components are reused.

## Sharing design

There are no public bearer links or anonymous summary endpoints. The owner enters the recipient's AYAN account UUID, which the recipient can copy from Settings, and chooses a one- or seven-day expiry. The app creates a link for that signed-in account. It does not send a message or email.

Only the named, authenticated recipient can call `received_journeyproof(uuid)`. This security-definer function has an empty search path, fully qualified tables, explicit `auth.uid()` and expiry checks, and an explicit projection. It returns battery percentages, road distance, estimated time, charging subtotals, stop/backup counts and generic warnings. It omits exact locations, departure time, vehicle/station names, owner identity, the private title, source URLs, raw route geometry and private notes. The recipient cannot read the underlying proof or share tables through RLS. The owner can revoke a share or delete the proof. Previously downloaded or printed copies cannot be remotely revoked.

## APIs

All routes below are under `/api/journeyproof`, require a Supabase-verified bearer session, use the caller's token for RLS and return `Cache-Control: no-store`.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/proofs?offset=0` | Owner-only paginated list |
| POST | `/proofs` | Recompute and save `{journey_id, route: time/distance, name}` |
| GET | `/proofs/:id` | Owner-only private detail |
| PATCH | `/proofs/:id` | Rename with `{name}` |
| DELETE | `/proofs/:id` | Delete and revoke dependent shares |
| GET | `/proofs/:id/export` | Owner-only JSON attachment |
| GET | `/proofs/:id/shares` | Owner-only share management |
| POST | `/proofs/:id/shares` | Create `{recipient_id, days: 1/7}` |
| DELETE | `/proofs/:id/shares/:share` | Revoke owner access grant |
| GET | `/shared/:id` | Recipient-only redacted projection |

The browser exports the authenticated detail as a Blob using the same private JSON format. Print/PDF uses browser printing and a dedicated print stylesheet. Before printing, detail sections open so warnings and tariff evidence are included; their state is restored afterwards.

## Database migration

`supabase/migrations/20261119193000_phase06_journeyproof.sql` adds:

- `journeyproof_summaries`: owner, source journey, title, bounded versioned JSON and timestamps; owner list index; RLS on read/create/update/delete, including source journey ownership.
- `journeyproof_shares`: owned proof, named recipient, expiry and creation date; owner/recipient indexes; owner-only metadata CRUD; no update privilege; bounded expiry; cascading revocation.
- `received_journeyproof(uuid)`: recipient-only whitelist projection; execute denied to PUBLIC/anon and granted to authenticated users.

Apply all prior migrations first. No station, vehicle, tariff, route or user fixture is seeded. The migration has been tested against a local PostgreSQL-compatible PGlite engine; its application to hosted Supabase is not assumed.

## Security and performance

- Existing strict Zod validation, streamed request-body limits, verified authentication, ownership filters and RLS remain active.
- Production requests fail closed when required Supabase configuration, HTTPS CORS origins or rate-limit bindings are absent/unsafe. Privileged keys are rejected in the publishable-key slot.
- Production has a separate authenticated journey calculation limiter (six requests/minute), in addition to the existing general API limiter. New plans, simulations, saved-plan recalculations and proof generation use it.
- Private queries and drafts clear on account changes; private API responses are not cached publicly. A network banner explains that offline inputs do not establish current readiness. Fetches have a finite timeout and retain explicit failure messages.
- Late API responses verify that the signed-in account still matches the initiating account before refreshing/retrying or returning private data. Auth context identity is separated from the hot-reloadable provider; a root error boundary offers a reload action after unexpected render failures.
- Features and MapLibre remain lazily loaded. Maps cap tile caches, keep a list alternative, avoid world copies and clean up WebGL maps on unmount. The existing bounded route graph, 15-minute route cache, request coalescing and geometry budgets are retained.
- Static hosting receives `_headers` with nosniff, frame denial, referrer/permission restrictions and a limited CSP, plus immutable hashed-asset caching. `_redirects` supplies SPA navigation fallback. This is not a full script/connect-src CSP; custom map and API hosts need deployment-specific review.
- MapLibre still has a large lazy chunk (about 1.08 MB before gzip, about 300 KB gzip). No claim is made about measured production Core Web Vitals.

## Free-tier-compatible deployment steps

No deployment was performed. Complete these with the actual hosting account and explicit deployment authorization:

1. Review and apply the Phase 06 SQL migration in Supabase after the existing Phase 01–05 migrations. Confirm RLS is enabled and test with two distinct real accounts.
2. In `wrangler.jsonc` → `env.production.vars`, replace the empty `ALLOWED_ORIGINS` with the exact HTTPS frontend origin(s), comma separated, with no paths, trailing slash or wildcard. The empty value deliberately blocks a premature production launch.
3. Configure Worker production secrets using `wrangler secret put NAME --env production`: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and the authorized `ORS_API_KEY`. Set `ORS_USE_AUTHORIZED=true` and the authorized `ORS_BASE_URL` in that environment. Use the existing authorized Open Charge Map key as `OCM_API_KEY` when importing stations. Do not use `VITE_` names for server secrets.
4. Keep scheduled imports disabled unless reviewed and explicitly configured. The production cron list is empty. If later enabling trusted ingestion, its service-role key belongs only in the Worker and must never enter frontend variables.
5. Configure the frontend production build with `VITE_SUPABASE_URL`, a publishable/legacy anon `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_API_BASE_URL=https://YOUR_ACTUAL_WORKER_HOST` (no `/api` suffix). Local development's empty API base uses the Vite proxy and is not a production proxy. Set an authorized HTTPS map style only if overriding the existing default.
6. In Supabase Auth, configure the exact production site/callback/recovery URLs and verify real confirmation and recovery emails. Test origin allowlists against the deployed frontend.
7. Run `npm run typecheck`, `npm test`, `npm run build`, `npm run test:browser` and `npm run check:production`. Run `wrangler deploy --dry-run --env production`. A dry run bundles code; it does not verify deployed secrets, database state or account quotas.
8. After authorization, deploy the Worker and static `dist` to compatible hosting. Verify that the host applies `_headers` and `_redirects`; configure equivalent settings if it does not. Verify direct deep links, CORS, auth, two-account RLS, exports, share revocation, API/provider outages and real mobile maps.
9. Configure operational monitoring, error alerts, backup/restore policy, abuse handling, retention/deletion policy and provider quota monitoring before a public launch.

`npm run check:production` validates local production endpoint configuration, scans the built JavaScript for locally configured server secrets and checks hosting assets. It reports hosted checks as UNVERIFIED rather than treating local development configuration as deployed configuration. It prints no key values.

## Files added or substantially changed

New modules: `shared/journeyproof.ts`, `worker/routes/journeyproof.ts`, `worker/configuration.ts`, `src/features/journeyproof/JourneyProof.tsx`, `src/features/journeyproof/journeyproof.css`, `src/lib/workspaceDraft.ts`, `src/lib/workspaceDraftCache.ts`, `src/components/workspace/ConnectionStatus.tsx`, the Phase 06 migration, `scripts/check-production.mjs`, static hosting headers/redirects and Phase 06 tests.

Integration/hardening changes: `worker/index.ts`, `worker/env.ts`, `worker/station-service.ts`, `shared/stations.ts`, `src/Router.tsx`, `src/main.tsx`, `src/components/AppErrorBoundary.tsx`, `src/pages/WorkspaceHome.tsx`, `src/pages/Workspace.tsx`, `src/auth/AuthProvider.tsx`, `src/auth/Protected.tsx`, `src/auth/redirect.ts`, `src/auth/context.ts`, `src/lib/api.ts`, SafeRoute/TrueCost/MapLibre components, `src/workspace.css`, `wrangler.jsonc`, `package.json` and `.gitignore`.
