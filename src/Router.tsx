import { lazy, Suspense } from "react";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "./lib/query";
import { AuthProvider } from "./auth/AuthProvider";
import { Protected } from "./auth/Protected";
const ChargeReady = lazy(() => import("./features/stations/ChargeReady"));
const TrueCost = lazy(() => import("./features/truecost/TrueCost"));
const SafeRoute = lazy(() => import("./features/saferoute/SafeRoute"));
const JourneyProof = lazy(() => import("./features/journeyproof/JourneyProof"));
const AuthPage = lazy(() =>
  import("./pages/AuthPage").then((m) => ({ default: m.AuthPage })),
);
const Dashboard = lazy(() =>
  import("./pages/Workspace").then((m) => ({ default: m.Dashboard })),
);
const SettingsPage = lazy(() =>
  import("./pages/Workspace").then((m) => ({ default: m.SettingsPage })),
);
const Workspace = lazy(() =>
  import("./pages/Workspace").then((m) => ({ default: m.Workspace })),
);
const LandingPage = lazy(() => import("./App"));
const GaragePage = lazy(() =>
  import("./features/garage/Garage").then((m) => ({ default: m.GaragePage })),
);
const AddVehiclePage = lazy(() =>
  import("./features/garage/Garage").then((m) => ({
    default: m.AddVehiclePage,
  })),
);
const VehicleDetailPage = lazy(() =>
  import("./features/garage/Garage").then((m) => ({
    default: m.VehicleDetailPage,
  })),
);
const CompatibilityCheck = lazy(() =>
  import("./features/garage/CompatibilityCheck").then((m) => ({
    default: m.CompatibilityCheck,
  })),
);
import "./account.css";
import "./workspace.css";
import { AccountEntry } from "./components/AccountEntry";
import { RouteExperience } from "./components/RouteExperience";
function Landing() {
  return (
    <>
      <LandingPage />
      <AccountEntry />
    </>
  );
}
export default function Router() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <Suspense
            fallback={
              <div className="app-loading" role="status" aria-live="polite">
                <span className="app-loading-mark" aria-hidden="true">
                  ↗
                </span>
                <strong>Getting AYAN ready</strong>
                <span>Just a moment…</span>
              </div>
            }
          >
            <RouteExperience />
            <Routes>
              <Route path="/" element={<Landing />} />
              <Route path="/discover" element={<ChargeReady />} />
              {(
                [
                  "sign-in",
                  "sign-up",
                  "forgot-password",
                  "reset-password",
                  "verify-email",
                  "callback",
                ] as const
              ).map((mode) => (
                <Route
                  key={mode}
                  path={`/auth/${mode}`}
                  element={<AuthPage mode={mode} />}
                />
              ))}
              <Route element={<Protected />}>
                <Route path="/app" element={<Workspace />}>
                  <Route index element={<Dashboard />} />
                  <Route path="settings" element={<SettingsPage />} />
                  <Route path="garage" element={<GaragePage />} />
                  <Route path="garage/new" element={<AddVehiclePage />} />
                  <Route
                    path="garage/compatibility"
                    element={<CompatibilityCheck />}
                  />
                  <Route path="garage/:id" element={<VehicleDetailPage />} />
                  <Route path="chargers" element={<ChargeReady />} />
                  <Route path="compare" element={<TrueCost />} />
                  <Route path="journeys" element={<SafeRoute />} />
                  <Route path="journeyproof" element={<JourneyProof />} />
                  <Route
                    path="journeyproof/shared/:share"
                    element={<JourneyProof />}
                  />
                </Route>
              </Route>
              <Route
                path="*"
                element={
                  <main className="workspace-content not-found-page">
                    <span className="eyebrow">404 / A DIFFERENT DIRECTION</span>
                    <h1>This road ends here.</h1>
                    <p>
                      The page may have moved. Head back to AYAN to find your
                      next stop.
                    </p>
                    <Link className="button button-yellow" to="/">
                      Back to AYAN <span aria-hidden="true">↗</span>
                    </Link>
                  </main>
                }
              />
            </Routes>
          </Suspense>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
