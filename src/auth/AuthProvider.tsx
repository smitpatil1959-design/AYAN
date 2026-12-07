import { useEffect, useState, Fragment } from "react";
import type { ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { queryClient } from "../lib/query";
import { clearWorkspaceDrafts } from "../lib/workspaceDraftCache";
import { clearSaveRequests } from "../lib/saveRequests";
import { AuthContext } from "./context";
export { useAuth } from "./context";
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [recovery, setRecovery] = useState(
    sessionStorage.getItem("ayan-recovery") === "true",
  );
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    let eventReceived = false;
    let previous: string | null | undefined;
    const apply = (next: Session | null) => {
      if (!alive) return;
      if (previous !== next?.user.id) {
        clearSaveRequests();
        queryClient.clear();
        if (previous !== undefined) clearWorkspaceDrafts();
        previous = next?.user.id;
      }
      setSession(next);
      setLoading(false);
    };
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, next) => {
      eventReceived = true;
      if (event === "PASSWORD_RECOVERY") {
        sessionStorage.setItem("ayan-recovery", "true");
        setRecovery(true);
      }
      if (event === "SIGNED_OUT") {
        sessionStorage.removeItem("ayan-recovery");
        setRecovery(false);
      }
      apply(next);
    });
    void supabase.auth
      .getSession()
      .then(({ data, error: authError }) => {
        if (!alive || eventReceived) return;
        if (authError)
          setError(
            "Your saved session could not be restored. Please sign in again.",
          );
        apply(data.session);
      })
      .catch(() => {
        if (alive) {
          setError("Account services could not be reached. Please try again.");
          setLoading(false);
        }
      });
    return () => {
      alive = false;
      subscription.unsubscribe();
    };
  }, []);
  return (
    <AuthContext.Provider
      value={{
        session,
        loading,
        recovery,
        error,
        finishRecovery() {
          sessionStorage.removeItem("ayan-recovery");
          setRecovery(false);
        },
      }}
    >
      <Fragment key={session?.user.id ?? "signed-out"}>{children}</Fragment>
    </AuthContext.Provider>
  );
}
