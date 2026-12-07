import { z } from "zod";
import { ocmCapability } from "../../shared/stations";
export interface ProviderRegion {
  lat: number;
  lon: number;
  radius: number;
  country?: string;
}
export interface ChargingProvider {
  id: string;
  fetch(region: ProviderRegion): Promise<ReturnType<typeof normalizeOCM>>;
}
const numeric = z.number().finite().nullable().optional();
const text = z.string().max(3000).nullable().optional();
const record = z.object({
  ID: z.number().int().positive(),
  AddressInfo: z.object({
    Title: z.string().min(1).max(300),
    Latitude: z.number().min(-90).max(90),
    Longitude: z.number().min(-180).max(180),
    AddressLine1: text,
    AddressLine2: text,
    Town: text,
    StateOrProvince: text,
    Postcode: text,
    AccessComments: text,
    ContactTelephone1: text,
    RelatedURL: text,
    Country: z
      .object({ ISOCode: z.string().regex(/^[A-Z]{2}$/) })
      .nullable()
      .optional(),
  }),
  OperatorInfo: z
    .object({ Title: z.string().max(300), WebsiteURL: text })
    .nullable()
    .optional(),
  DateLastVerified: text,
  DateLastStatusUpdate: text,
  DataProvider: z
    .object({
      ID: z.number().optional(),
      Title: z.string().max(300).optional(),
      License: text,
      IsOpenDataLicensed: z.boolean().nullable().optional(),
    })
    .nullable()
    .optional(),
  Connections: z
    .array(
      z.object({
        ID: z.number().int().positive(),
        ConnectionTypeID: z.number().nullable().optional(),
        CurrentTypeID: z.number().nullable().optional(),
        PowerKW: numeric,
        Voltage: numeric,
        Amps: numeric,
        Quantity: numeric,
        ConnectionType: z.object({ Title: text }).nullable().optional(),
        StatusType: z.object({ Title: text }).nullable().optional(),
      }),
    )
    .max(100)
    .default([]),
  UsageTypeID: z.number().nullable().optional(),
  UsageCost: text,
  UsageType: z
    .object({
      Title: text,
      IsMembershipRequired: z.boolean().nullable().optional(),
    })
    .nullable()
    .optional(),
  StatusType: z.object({ Title: text }).nullable().optional(),
  NumberOfPoints: numeric,
  GeneralComments: text,
});
const https = (v: string | null | undefined) =>
  v && /^https:\/\/[^ ]+$/i.test(v) ? v : null;
export function normalizeOCM(input: unknown, now = Date.now()) {
  const seen = new Set<number>();
  return z
    .array(z.unknown())
    .max(100)
    .parse(input)
    .flatMap((raw) => {
      const p = record.safeParse(raw);
      if (!p.success || seen.has(p.data.ID)) return [];
      const r = p.data;
      seen.add(r.ID);
      const conflicts: string[] = [];
      const time = (s: string | null | undefined) => {
        if (!s) return null;
        const t = Date.parse(s);
        if (!Number.isFinite(t) || t > now + 300000) {
          conflicts.push("Invalid or future source timestamp");
          return null;
        }
        return new Date(t).toISOString();
      };
      const updated = time(r.DateLastStatusUpdate),
        verified = time(r.DateLastVerified);
      if (
        updated &&
        verified &&
        Date.parse(verified) > Date.parse(updated) + 86400000
      )
        conflicts.push(
          "Verification date is later than the reported source update",
        );
      const connectorIds = new Set<number>();
      return [
        {
          provider_id: "ocm",
          provider_station_id: String(r.ID),
          name: r.AddressInfo.Title,
          latitude: r.AddressInfo.Latitude,
          longitude: r.AddressInfo.Longitude,
          address:
            [r.AddressInfo.AddressLine1, r.AddressInfo.AddressLine2]
              .filter(Boolean)
              .join(", ") || null,
          city: r.AddressInfo.Town ?? null,
          region: r.AddressInfo.StateOrProvince ?? null,
          postal_code: r.AddressInfo.Postcode ?? null,
          country_code: r.AddressInfo.Country?.ISOCode ?? "IN",
          operator_name:
            r.OperatorInfo?.Title &&
            !/^\(?unknown operator\)?$/i.test(r.OperatorInfo.Title.trim())
              ? r.OperatorInfo.Title
              : null,
          operator_website: https(r.OperatorInfo?.WebsiteURL),
          source_updated_at: updated,
          source_verified_at: verified,
          source_conflicts: conflicts,
          source_metadata: {
            original_publisher: r.DataProvider?.Title ?? null,
            license: r.DataProvider?.License ?? null,
            open_data_licensed: r.DataProvider?.IsOpenDataLicensed ?? null,
            last_verified_at: verified,
            price_note: r.UsageCost ?? null,
            access_note: r.UsageType?.Title ?? null,
            contact_phone:
              r.AddressInfo.ContactTelephone1 &&
              r.AddressInfo.ContactTelephone1.length <= 100
                ? r.AddressInfo.ContactTelephone1
                : null,
            related_url: https(r.AddressInfo.RelatedURL),
            reported_status: r.StatusType?.Title ?? null,
            number_of_points:
              Number.isInteger(r.NumberOfPoints) &&
              r.NumberOfPoints! > 0 &&
              r.NumberOfPoints! <= 10000
                ? r.NumberOfPoints
                : null,
            membership_required: r.UsageType?.IsMembershipRequired ?? null,
            connection_details: r.Connections.map((c) => ({
              id: String(c.ID),
              label: c.ConnectionType?.Title ?? null,
              mode:
                c.CurrentTypeID === 30
                  ? "DC"
                  : c.CurrentTypeID === 10 || c.CurrentTypeID === 20
                    ? "AC"
                    : null,
              power_kw:
                c.PowerKW && c.PowerKW > 0 && c.PowerKW <= 10000
                  ? c.PowerKW
                  : null,
              quantity:
                Number.isInteger(c.Quantity) &&
                c.Quantity! > 0 &&
                c.Quantity! <= 10000
                  ? c.Quantity
                  : null,
              reported_status: c.StatusType?.Title ?? null,
            })),
          },
          source_url: "https://openchargemap.org/site/poi/details/" + r.ID,
          attribution:
            "Open Charge Map; original provider: " +
            (r.DataProvider?.Title ?? "unknown") +
            "; " +
            (r.DataProvider?.License ?? "license must be reviewed"),
          access: r.UsageTypeID === 1 ? "public" : "unknown",
          instructions:
            r.AddressInfo.AccessComments ?? r.GeneralComments ?? null,
          opening_hours: null,
          payment_methods: null,
          required_app: null,
          connectors: r.Connections.flatMap((c) => {
            if (connectorIds.has(c.ID)) return [];
            connectorIds.add(c.ID);
            const power =
              c.PowerKW && c.PowerKW > 0 && c.PowerKW <= 10000
                ? c.PowerKW
                : null;
            const cap = ocmCapability(
              c.ConnectionTypeID ?? undefined,
              c.CurrentTypeID ?? undefined,
              power,
            );
            // A nominal voltage/current is not an operating range; preserve these only as source facts.
            return [
              {
                provider_connector_id: String(c.ID),
                mode:
                  c.CurrentTypeID === 30
                    ? "DC"
                    : c.CurrentTypeID === 10 || c.CurrentTypeID === 20
                      ? "AC"
                      : null,
                interface_id: cap?.interface_id ?? null,
                power_kw: power,
                source_voltage_v:
                  c.Voltage && c.Voltage > 0 && c.Voltage <= 5000
                    ? c.Voltage
                    : null,
                source_current_a:
                  c.Amps && c.Amps > 0 && c.Amps <= 10000 ? c.Amps : null,
                capability: cap
                  ? {
                      ...cap,
                      source_references: [
                        {
                          reference:
                            "https://openchargemap.org/site/poi/details/" +
                            r.ID,
                          publisher: r.DataProvider?.Title ?? "Open Charge Map",
                          verified_at: null,
                        },
                      ],
                    }
                  : null,
                status: "UNKNOWN",
                observed_at: null,
                live_authorized: false,
              },
            ];
          }),
          license_review_required:
            r.DataProvider?.IsOpenDataLicensed !== true ||
            !r.DataProvider?.License?.trim(),
        },
      ];
    });
}
export class ProviderError extends Error {
  constructor(
    public code: string,
    public retryAfter = 0,
  ) {
    super(code);
  }
}
// Fetch exceptions are not all timeouts. Keep transport diagnostics useful without
// returning raw exception messages, request headers or the provider key.
function transportError(error: unknown): ProviderError {
  if (error instanceof ProviderError) return error;
  const failure = error as {
    name?: string;
    code?: string;
    cause?: { code?: string };
  } | null;
  const code = failure?.cause?.code ?? failure?.code;
  if (
    failure?.name === "TimeoutError" ||
    failure?.name === "AbortError" ||
    code === "ETIMEDOUT" ||
    code === "UND_ERR_CONNECT_TIMEOUT" ||
    code === "UND_ERR_HEADERS_TIMEOUT" ||
    code === "UND_ERR_BODY_TIMEOUT"
  )
    return new ProviderError("PROVIDER_TIMEOUT");
  if (code === "ENOTFOUND" || code === "EAI_AGAIN")
    return new ProviderError("PROVIDER_DNS_ERROR");
  if (
    code &&
    /^(ERR_TLS_|ERR_SSL_|CERT_|DEPTH_ZERO_SELF_SIGNED_CERT$|SELF_SIGNED_CERT_IN_CHAIN$|UNABLE_TO_VERIFY_LEAF_SIGNATURE$|UNABLE_TO_GET_ISSUER_CERT_LOCALLY$)/.test(
      code,
    )
  )
    return new ProviderError("PROVIDER_TLS_ERROR");
  return new ProviderError("PROVIDER_CONNECTION_FAILED");
}
export async function fetchOCM(
  key: string,
  lat: number,
  lon: number,
  radius: number,
  fetcher: typeof fetch = fetch,
  country = "IN",
  pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
  modifiedSince?: string,
  attempts = 3,
  timeoutMs = 10000,
  inventory?: { after: number; onPage(count: number, lastId: number): void },
  stationId?: number,
) {
  if (
    stationId !== undefined &&
    (!Number.isSafeInteger(stationId) || stationId <= 0)
  )
    throw new ProviderError("PROVIDER_REQUEST_FAILED");
  const url = new URL("https://api.openchargemap.io/v3/poi/");
  for (const [k, v] of Object.entries({
    output: "json",
    countrycode: country,
    ...(stationId !== undefined
      ? { chargepointid: stationId }
      : inventory
        ? { sortby: "id_asc", greaterthanid: inventory.after }
        : { latitude: lat, longitude: lon, distance: radius }),
    distanceunit: "KM",
    maxresults: stationId !== undefined ? 1 : 100,
    compact: false,
    verbose: false,
    opendata: true,
    client: "AYAN-ChargeReady",
  }))
    url.searchParams.set(k, String(v));
  if (modifiedSince && Number.isFinite(Date.parse(modifiedSince)))
    url.searchParams.set(
      "modifiedsince",
      new Date(Date.parse(modifiedSince) - 300000).toISOString(),
    );
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const response = await fetcher(url, {
        headers: {
          "X-API-Key": key,
          Accept: "application/json",
          "User-Agent": "AYAN-ChargeReady/1.0",
        },
        signal: AbortSignal.timeout(timeoutMs),
        // workerd rejects redirect: "error" before making a network request.
        // Handle redirects ourselves so the API key never follows another URL.
        redirect: "manual",
      });
      if (response.status >= 300 && response.status < 400) {
        await response.body?.cancel();
        throw new ProviderError("PROVIDER_REDIRECTED");
      }
      if (response.status === 401 || response.status === 403)
        throw new ProviderError("PROVIDER_ACCESS_DENIED");
      if (response.status === 429 || response.status >= 500) {
        const delay = Number(response.headers.get("Retry-After"));
        const until = Date.parse(response.headers.get("Retry-After") ?? "");
        const retry =
          Number.isFinite(delay) && delay > 0
            ? delay
            : Number.isFinite(until)
              ? Math.max(0, (until - Date.now()) / 1000)
              : 0;
        if (retry > 10)
          throw new ProviderError(
            "PROVIDER_RATE_LIMITED",
            Math.min(Math.ceil(retry), 86400),
          );
        throw new ProviderError(
          response.status === 429
            ? "PROVIDER_RATE_LIMITED"
            : "PROVIDER_UNAVAILABLE",
          retry,
        );
      }
      if (!response.ok) throw new ProviderError("PROVIDER_REQUEST_FAILED");
      if (Number(response.headers.get("Content-Length")) > 2000000)
        throw new ProviderError("PROVIDER_RESPONSE_TOO_LARGE");
      // Stream with a byte cap, including responses without Content-Length.
      const reader = response.body?.getReader();
      let size = 0;
      const chunks: Uint8Array[] = [];
      if (reader) {
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > 2000000)
              throw new ProviderError("PROVIDER_RESPONSE_TOO_LARGE");
            chunks.push(value);
          }
        } finally {
          await reader.cancel();
        }
      }
      const bytes = new Uint8Array(size);
      let cursor = 0;
      for (const c of chunks) {
        bytes.set(c, cursor);
        cursor += c.length;
      }
      try {
        const raw = z
          .array(z.unknown())
          .max(100)
          .parse(JSON.parse(new TextDecoder().decode(bytes)));
        const rows = normalizeOCM(raw);
        if (inventory) {
          const ids = raw.map(
            (r) =>
              z.object({ ID: z.number().int().positive().safe() }).parse(r).ID,
          );
          if (
            ids.some(
              (id, i) => id <= inventory.after || (i > 0 && id <= ids[i - 1]),
            )
          )
            throw new Error("Invalid inventory cursor order");
          inventory.onPage(raw.length, ids.at(-1) ?? inventory.after);
        }
        return rows;
      } catch {
        throw new ProviderError("PROVIDER_INVALID_RESPONSE");
      }
    } catch (error) {
      const e = transportError(error);
      if (
        attempt === attempts - 1 ||
        [
          "PROVIDER_ACCESS_DENIED",
          "PROVIDER_REDIRECTED",
          "PROVIDER_REQUEST_FAILED",
          "PROVIDER_RESPONSE_TOO_LARGE",
          "PROVIDER_INVALID_RESPONSE",
          "PROVIDER_TLS_ERROR",
        ].includes(e.code) ||
        e.retryAfter > 10
      )
        throw e;
      await pause(Math.max(e.retryAfter * 1000, 250 * 2 ** attempt));
    }
  }
  throw new ProviderError("PROVIDER_UNAVAILABLE");
}
export function openChargeMapProvider(key: string): ChargingProvider {
  return {
    id: "ocm",
    fetch: (r) =>
      fetchOCM(key, r.lat, r.lon, r.radius, fetch, r.country ?? "IN"),
  };
}
