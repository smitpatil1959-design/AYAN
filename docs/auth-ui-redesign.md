# Auth UI redesign

The login, signup and recovery screens now use a photographic AYAN panel beside a warm cream form card. The original charcoal, yellow and cream palette remains in use. Styles are scoped to authentication screens.

- Rounded panels, a real existing vehicle photograph, larger editorial typography and a compact mobile banner.
- Clear Sign in / Create account navigation that preserves the sanitized workspace return destination.
- Google sign-in stays above the email form, with its existing official logo and loading behavior.
- Icon fields, descriptive placeholders, visible labels, autofill support and a password visibility button with an explicit controlled-input relationship.
- Password recovery moves beside the password label. Email confirmation help remains a separate real link.
- Stronger focus treatment, readable feedback on the cream surface, submit loading feedback and reduced-motion support.
- The shared design also covers verification, OAuth callback errors, password recovery and session loading.

The existing Supabase submit handlers, PKCE flow, return-path allowlist, cooldowns and password requirements are preserved. No database migration, new dependency, external image/font request or production configuration change was introduced.

## Files

- `src/pages/AuthPage.tsx`: presentation, accessible fields and account navigation.
- `src/pages/auth-premium.css`: isolated desktop, tablet and mobile styling.
- `tests/browser/auth-phase06.spec.ts`: the OAuth regression now switches between account modes before verifying the requested destination survives.

## Actual verification

- `npm run typecheck`: PASS.
- `npm test`: PASS, 163 tests.
- Offline React rendering: PASS across all six auth modes, callback cancellation and session loading. Checks include one active account link, associated password labels, visibility-button controls, a single Google retry link and the social button outside the email form.
- CSS compilation: PASS.
- Actual browser appearance, responsive interaction and live Google consent remain UNVERIFIED. Browser execution was not retried after the environment's earlier telemetry-related approval rejection.

No visual screenshot or live authentication success is claimed by the offline checks.
