import { safeNext } from "./redirect";

export function googleSignInOptions(origin: string, next: unknown) {
  const site = new URL(origin);
  if (
    site.protocol !== "https:" &&
    !(
      site.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(site.hostname)
    )
  ) {
    throw new Error("Google sign-in requires a secure site or localhost.");
  }
  const callback = new URL("/auth/callback", site.origin);
  callback.searchParams.set("flow", "google");
  callback.searchParams.set("next", safeNext(next));
  return {
    provider: "google" as const,
    options: {
      redirectTo: callback.href,
      skipBrowserRedirect: true,
      queryParams: { prompt: "select_account" },
    },
  };
}

export function googleSignInError(code?: string) {
  if (code === "access_denied")
    return "Google sign-in was cancelled. You can try again or sign in with email.";
  if (code === "provider_disabled" || code === "unsupported_provider")
    return "Google sign-in is not enabled for AYAN yet. Please sign in with email.";
  return "Google sign-in couldn’t be completed. Please try again or sign in with email.";
}

/** Public settings only. A failed preflight must not block an otherwise valid OAuth flow. */
export async function googleProviderStatus(
  base: string,
  publishableKey: string,
  fetcher: typeof fetch = fetch,
): Promise<"enabled" | "disabled" | "unknown"> {
  try {
    const url = new URL(base);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (
      (url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !publishableKey
    )
      return "unknown";
    const response = await fetcher(
      base.replace(/\/$/, "") + "/auth/v1/settings",
      {
        headers: { apikey: publishableKey, Accept: "application/json" },
        signal: AbortSignal.timeout(4000),
        cache: "no-store",
        redirect: "error",
      },
    );
    if (!response.ok) return "unknown";
    const body: unknown = await response.json();
    if (!body || typeof body !== "object" || !("external" in body))
      return "unknown";
    const external = body.external;
    if (!external || typeof external !== "object" || !("google" in external))
      return "unknown";
    return external.google === true
      ? "enabled"
      : external.google === false
        ? "disabled"
        : "unknown";
  } catch {
    return "unknown";
  }
}

export function readGoogleCallback(search: string, hash = "") {
  const params = new URLSearchParams(search);
  const fragment = new URLSearchParams(hash.replace(/^#/, ""));
  const isGoogle = params.get("flow") === "google";
  const error =
    params.get("error") ||
    fragment.get("error") ||
    params.get("error_code") ||
    fragment.get("error_code");
  return {
    isGoogle,
    next: safeNext(params.get("next")),
    error: isGoogle && error ? googleSignInError(error) : null,
  };
}
