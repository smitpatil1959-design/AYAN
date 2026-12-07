import { authClient } from "./supabase";
import type { ApiErrorBody } from "../../shared/contracts";
import { beginSaveRequest, completeSaveRequest } from "./saveRequests";
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
const base = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");
/** Upgrade historical snapshots only through a fresh server calculation. */
export async function openCalculated<T>(path: string): Promise<T> {
  try {
    return await api<T>(path);
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== "RECALCULATION_REQUIRED")
      throw error;
    await api(path + "/recalculate", { method: "POST" });
    return api<T>(path);
  }
}
export async function api<T>(
  path: string,
  options: RequestInit = {},
  retry = true,
  recoverAccount = true,
): Promise<T> {
  const client = authClient();
  const {
    data: { session },
    error,
  } = await client.auth.getSession();
  if (error || !session)
    throw new ApiError(401, "UNAUTHORIZED", "Sign in to continue.");
  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${session.access_token}`);
  if (options.body) headers.set("Content-Type", "application/json");
  const saving =
    options.method?.toUpperCase() === "POST" &&
    /^\/(truecost\/comparisons|saferoute\/journeys|journeyproof\/proofs)$/.test(
      path,
    ) &&
    typeof options.body === "string"
      ? beginSaveRequest(session.user.id, path, options.body)
      : null;
  if (saving && !headers.has("Idempotency-Key"))
    headers.set("Idempotency-Key", saving.key);
  let response: Response;
  const timeout = AbortSignal.timeout(90000);
  try {
    response = await fetch(`${base}/api${path}`, {
      ...options,
      headers,
      cache: "no-store",
      signal: options.signal
        ? AbortSignal.any([timeout, options.signal])
        : timeout,
    });
  } catch {
    throw new ApiError(
      0,
      "NETWORK_ERROR",
      "AYAN could not reach the account service. Please try again.",
    );
  }
  const sameAccount = async () => {
    const current = await client.auth.getSession();
    if (current.error || current.data.session?.user.id !== session.user.id)
      throw new ApiError(
        401,
        "SESSION_CHANGED",
        "Your account changed while this request was running. Try again.",
      );
  };
  await sameAccount();
  if (response.status === 401 && retry) {
    const refreshed = await client.auth.refreshSession();
    // Account changes during token refresh must not replay an old user's save
    // against a newly signed-in account or sign that new account out.
    await sameAccount();
    if (!refreshed.error && refreshed.data.session)
      return api<T>(path, { ...options, headers }, false, recoverAccount);
    if (refreshed.error?.status && refreshed.error.status < 500)
      await client.auth.signOut({ scope: "local" });
  }
  if (response.status === 401 && !retry)
    await client.auth.signOut({ scope: "local" });
  let body: { data: T } & Partial<ApiErrorBody>;
  try {
    body = await response.json();
  } catch {
    throw new ApiError(
      response.status,
      "INVALID_RESPONSE",
      "The account service returned an unexpected response.",
    );
  }
  await sameAccount();
  if (
    recoverAccount &&
    response.status === 404 &&
    body.error?.code === "ACCOUNT_NOT_PROVISIONED" &&
    ["/profile", "/preferences"].includes(path) &&
    (!options.method || options.method.toUpperCase() === "GET")
  ) {
    await api("/account/repair", { method: "POST", body: "{}" }, retry, false);
    await sameAccount();
    return api<T>(path, options, retry, false);
  }
  if (
    saving &&
    (response.ok ||
      (response.status >= 400 &&
        response.status < 500 &&
        ![401, 429].includes(response.status)))
  )
    completeSaveRequest(saving);
  if (!response.ok)
    throw new ApiError(
      response.status,
      body.error?.code ?? "REQUEST_FAILED",
      body.error?.message ?? "The request failed. Please try again.",
    );
  return body.data;
}
