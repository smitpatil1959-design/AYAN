import { ApiError, api } from "../../lib/api";
import type { Station } from "../../../shared/stations";
export type StationPage = {
  operator_feed?: {
    state: "updated" | "cached" | "unavailable";
    checked_at?: string;
  };
  coverage?: {
    state: "updated" | "cached" | "unavailable" | "updating";
    message: string;
    checked_at?: string;
    limited?: boolean;
  };
  stations: Station[];
  pagination: {
    next_offset: number | null;
    scanned: number;
    scan_limited: boolean;
    sort_scope: string;
  };
};
export async function readStations<T>(
  path: string,
  authenticated = false,
  options: RequestInit = {},
): Promise<T> {
  if (authenticated) return api<T>(path, options);
  const base = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");
  let response: Response;
  try {
    response = await fetch(base + "/api" + path, {
      ...options,
      signal: options.signal
        ? AbortSignal.any([options.signal, AbortSignal.timeout(40000)])
        : AbortSignal.timeout(40000),
      cache: "no-store",
    });
  } catch {
    throw new Error(
      "The charging service could not be reached. Please try again.",
    );
  }
  let body: { data: T; error?: { message?: string } };
  try {
    body = await response.json();
  } catch {
    throw new ApiError(
      response.status,
      "INVALID_RESPONSE",
      "The charging service returned an unexpected response. Check that the AYAN API is running.",
    );
  }
  if (!response.ok)
    throw new ApiError(
      response.status,
      "DISCOVERY_FAILED",
      body.error?.message ?? "Charging information could not be loaded.",
    );
  return body.data;
}
export const words = (v: string) => v.replaceAll("_", " ").toLowerCase();
export const sourceDate = (v: string | null | undefined) =>
  v && Number.isFinite(Date.parse(v))
    ? new Date(v).toLocaleString()
    : "Unknown";
