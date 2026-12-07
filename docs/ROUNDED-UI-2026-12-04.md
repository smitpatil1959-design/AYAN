# AYAN rounded interface — 4 December 2026

Applied the supplied yellow capsule button as the shared shape direction across the landing page, authentication and driver workspace.

- Compact buttons, single-line fields, tab selections and status chips use a 999px capsule radius.
- Major surfaces use 40px corners, content cards 32px and smaller inset surfaces 24px. On phones these become 32px, 28px and 22px so content retains usable space.
- Icon actions use circular ends. The authentication submit button uses the reference's yellow capsule, light edge and inset dark circular arrow.
- Sign-in and registration fields are now fully outlined capsules. The Journey Pass keeps its wordmark and vertical strip, with rounded card corners and no ticket cut-outs.
- Large navy workspace headers and their animations remain present. The authentication photograph is unchanged.

`src/shapes.css` supplies the common geometry. Root-scoped selectors keep it consistent when individual routes load their styles later, without adding `!important`. General layout, grid, visibility, map data and application behavior are unchanged. Native checkbox, radio, colour and range controls keep their native semantics; diagrams and SVG geometry are not restyled.

Verification: frontend TypeScript check; CSS parsing and local dev-server integration; source comparison of authentication handlers, controls and the unchanged left image. Browser visual verification was unavailable, so no rendered cross-page acceptance pass is claimed. Backend workflows and production deployment were not changed.
