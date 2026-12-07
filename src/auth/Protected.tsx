import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "./AuthProvider";
export function Protected() {
  const { session, loading, recovery } = useAuth();
  const location = useLocation();
  if (loading)
    return (
      <div className="account-loading" role="status">
        Restoring your AYAN session…
      </div>
    );
  if (!session)
    return (
      <Navigate
        to="/auth/sign-in"
        state={{ from: location.pathname + location.search }}
        replace
      />
    );
  if (recovery) return <Navigate to="/auth/reset-password" replace />;
  return <Outlet />;
}
export { safeNext } from "./redirect";
