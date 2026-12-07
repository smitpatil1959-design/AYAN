# Login panel UI — 4 December 2026

Redesigned the right-hand sign-in and Create account panels with the same Journey Pass design. The left photograph, its overlay, text, dimensions and existing responsive styles are unchanged. Password-recovery and verification screens retain their structure and use the shared rounded controls.

The final concept is **AYAN Journey Pass**: oversized AYAN lettering above a rounded paper surface, a vertical brand strip and a yellow capsule entry action with an inset circular arrow. The earlier ticket cut-outs are removed to match the shared rounded interface. Sign-in reads "Your way. Forward." and registration reads "Your next chapter." Both screens share the same account-access navigation and treatment. Registration retains full name, email, password, confirmation and the existing password requirements, with a clearer requirement hint. The brand strip responds to field focus, the card has a short entrance animation, and the submit arrow turns forward on hover. Reduced-motion preferences disable these effects.

This is a custom visual direction for AYAN; no claim of worldwide uniqueness has been verified. Standard email/password labels, Google identity, keyboard focus, 16px phone inputs, password visibility, feedback, busy states and recovery links are retained. It adds no pass purchase, QR scan, extra authentication step or account requirement.

Verification:

- Frontend TypeScript check passed.
- All 8 existing Google authentication tests passed, including offline PKCE verification.
- Source comparison confirmed the left panel markup and original photograph/layout stylesheet are unchanged. Authentication handlers and all input/button contracts are preserved; the new stylesheet is scoped to the right-side sign-in and registration panels.
- The browser preview tool was unavailable in this session, so the rendered layout and live sign-in were not visually or interactively verified. Production build verification was not repeated after the earlier approval-review block over external telemetry.

Source: `src/pages/AuthPage.tsx`, `src/pages/auth-login-studio.css` and `src/shapes.css`. Shared geometry details: `docs/ROUNDED-UI-2026-12-04.md`.
