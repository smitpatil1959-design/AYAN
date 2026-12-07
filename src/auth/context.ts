import { createContext, useContext } from "react";
import type { Session } from "@supabase/supabase-js";
interface AuthState {
  session: Session | null;
  loading: boolean;
  recovery: boolean;
  error: string | null;
  finishRecovery(): void;
}
// Keep context identity stable when the provider's component is hot-reloaded.
export const AuthContext = createContext<AuthState | undefined>(undefined);
export function useAuth() {
  const state = useContext(AuthContext);
  if (!state) throw new Error("AuthProvider is missing");
  return state;
}
