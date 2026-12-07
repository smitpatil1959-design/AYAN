import { createClient } from "@supabase/supabase-js";
import { googleProviderStatus } from "../auth/google";
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
export const configured = Boolean(
  url && key && !url.includes("YOUR_PROJECT") && !key.includes("YOUR_"),
);
export const supabase = configured
  ? createClient(url!, key!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: "pkce",
      },
    })
  : null;
export function authClient() {
  if (!supabase)
    throw new Error(
      "AYAN account services are not configured. Add the Supabase environment values first.",
    );
  return supabase;
}
export const authRedirect = (path: "/auth/callback" | "/auth/reset-password") =>
  new URL(path, window.location.origin).href;
export const googleAvailability = () =>
  url && key
    ? googleProviderStatus(url, key)
    : Promise.resolve("unknown" as const);
