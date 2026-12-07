import { useEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

const pageNames: Record<string, string> = {
  "/": "A new direction for electric.",
  "/discover": "Find chargers",
  "/auth/sign-in": "Sign in",
  "/auth/sign-up": "Create an account",
  "/auth/forgot-password": "Recover your account",
  "/auth/reset-password": "Reset your password",
  "/auth/verify-email": "Verify your email",
  "/auth/callback": "Confirm your account",
  "/app": "Your workspace",
  "/app/garage": "My Garage",
  "/app/garage/new": "Add your EV",
  "/app/garage/compatibility": "Check compatibility",
  "/app/chargers": "Find chargers",
  "/app/compare": "Compare charging costs",
  "/app/journeys": "Plan a trip",
  "/app/journeyproof": "Trip readiness",
  "/app/settings": "Account settings",
};

/** Keep browser tabs and keyboard navigation in step with actual page changes. */
export function RouteExperience() {
  const { pathname, hash } = useLocation();
  const navigationType = useNavigationType();
  const previousPath = useRef(pathname);

  useEffect(() => {
    const name =
      pageNames[pathname] ??
      (pathname.startsWith("/app/garage/")
        ? "Your EV details"
        : pathname.startsWith("/app/journeyproof/shared/")
          ? "Shared trip readiness"
          : "Page not found");
    document.title = `AYAN — ${name}`;

    // Search, filters and section anchors should retain the user's position.
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    if (hash) return;
    if (navigationType !== "POP")
      window.scrollTo({ top: 0, behavior: "instant" });
    const heading = document.querySelector<HTMLElement>("#root h1");
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  }, [pathname, hash, navigationType]);

  return null;
}
