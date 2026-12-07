import { z } from "zod";
import { ocmCapability } from "../../shared/stations";

export const VDYUT_ROOT = "https://api.vdyut.in/ocpi/2.2.1/";
export const VDYUT_SOURCE = "https://vdyut.in/map-feed";
export const VDYUT_STATUS_TTL = 120;
const id = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-zA-Z0-9_*:.\-]+$/);
const date = z.iso.datetime({ offset: true });
const point = z.object({
  latitude: z.coerce.number().finite().min(6).max(38),
  longitude: z.coerce.number().finite().min(68).max(98),
});
const connector = z.object({
  id,
  standard: z.string().max(100),
  format: z.string().max(30),
  power_type: z.string().max(30),
  max_voltage: z.number().finite().positive().max(5000),
  max_amperage: z.number().finite().positive().max(10000),
  max_electric_power: z.number().finite().positive().max(10000000).optional(),
  tariff_ids: z.array(id).max(10).default([]),
  last_updated: date,
});
const location = z.object({
  country_code: z.literal("IN"),
  party_id: z.literal("VDY"),
  id,
  publish: z.boolean(),
  name: z.string().trim().min(1).max(300),
  address: z.string().max(1000),
  city: z.string().max(200),
  postal_code: z.string().max(30).optional(),
  country: z.literal("IND"),
  coordinates: point,
  time_zone: z.literal("Asia/Kolkata"),
  opening_times: z.object({ twentyfourseven: z.boolean() }).optional(),
  evses: z
    .array(
      z.object({
        uid: id,
        status: z.string().max(30),
        last_updated: date,
        connectors: z.array(connector).max(20),
      }),
    )
    .max(100),
  last_updated: date,
});
const tariff = z
  .object({
    country_code: z.literal("IN"),
    party_id: z.literal("VDY"),
    id,
    currency: z.literal("INR"),
    last_updated: date,
    start_date_time: date.optional(),
    end_date_time: date.optional(),
    tariff_alt_text: z
      .array(
        z.object({ language: z.string().max(10), text: z.string().max(1500) }),
      )
      .max(10)
      .default([]),
    elements: z
      .array(
        z.object({
          price_components: z
            .array(
              z.object({
                type: z.string().max(30),
                price: z.number().finite().min(0).max(1000000),
                vat: z.number().finite().min(0).max(100).optional(),
                step_size: z.number().int().positive().max(1000000),
              }),
            )
            .min(1)
            .max(10),
          restrictions: z.unknown().optional(),
        }),
      )
      .min(1)
      .max(20),
  })
  .passthrough();
type RawTariff = z.infer<typeof tariff>;

/** Only unrestricted energy-only OCPI tariffs are supported; other structures stay unpriced. */
export function simpleVdyutTariff(t: RawTariff, snapshot: string) {
  if (
    t.min_price != null ||
    t.max_price != null ||
    t.type != null ||
    t.elements.length !== 1 ||
    t.elements[0].restrictions != null ||
    t.elements[0].price_components.length !== 1
  )
    return null;
  const p = t.elements[0].price_components[0],
    checked = Date.parse(snapshot);
  if (
    p.type !== "ENERGY" ||
    p.vat === undefined ||
    p.step_size > 100000 ||
    Date.parse(t.last_updated) > checked
  )
    return null;
  const start = t.start_date_time ? Date.parse(t.start_date_time) : checked;
  const until = Math.min(
    checked + 300000,
    t.end_date_time ? Date.parse(t.end_date_time) : Infinity,
  );
  if (start > checked || until <= checked) return null;
  const rate = p.price.toFixed(6),
    vat = p.vat.toFixed(6);
  // Reject contradictory human-readable all-in prices instead of choosing a convenient number.
  for (const text of t.tariff_alt_text) {
    const match = /₹\s*(\d+(?:\.\d+)?)\s*per\s*kWh.*GST included/i.exec(
      text.text,
    );
    if (
      match &&
      Math.abs(Number(match[1]) - p.price * (1 + p.vat / 100)) > 0.011
    )
      return null;
  }
  return {
    provider_tariff_id: t.id,
    source_updated_at: t.last_updated,
    terms: {
      currency: "INR" as const,
      energy_per_kwh: rate,
      energy_step_wh: p.step_size,
      session_fee: "0",
      charging_per_minute: "0",
      parking_per_minute: "0",
      billing_step_minutes: 1,
      tax_percent: vat,
      tax_mode: "exclusive" as const,
      tax_scope: "all_charges" as const,
      terms_complete: true,
      restrictions: "",
      publisher: "VDYUT (direct operator OCPI feed)",
      source_url: VDYUT_ROOT + "tariffs",
      verified_at: snapshot,
      valid_from: new Date(start).toISOString(),
      valid_until: new Date(until).toISOString(),
    },
  };
}

export function normalizeVdyut(
  locations: unknown[],
  tariffs: unknown[],
  observedAt: string,
  tariffsAt: string,
  now = Date.now(),
) {
  for (const timestamp of [observedAt, tariffsAt]) {
    const age = now - Date.parse(timestamp);
    if (!Number.isFinite(age) || age < 0 || age >= VDYUT_STATUS_TTL * 1000)
      throw Error("VDYUT_SNAPSHOT_STALE");
  }
  const prices = new Map<string, RawTariff>();
  for (const value of tariffs) {
    const t = tariff.parse(value);
    if (prices.has(t.id)) throw Error("VDYUT_DUPLICATE_TARIFF");
    prices.set(t.id, t);
  }
  const seen = new Set<string>();
  return {
    observed_at: observedAt,
    tariffs_checked_at: tariffsAt,
    stations: locations
      .map((value) => location.parse(value))
      .filter((l) => l.publish)
      .map((l) => {
        if (
          seen.has(l.id) ||
          Date.parse(l.last_updated) > Date.parse(observedAt)
        )
          throw Error("VDYUT_INVALID_LOCATION");
        seen.add(l.id);
        const evses = new Set<string>();
        return {
          provider_station_id: l.id,
          name: l.name,
          latitude: l.coordinates.latitude,
          longitude: l.coordinates.longitude,
          address: l.address,
          city: l.city,
          postal_code: l.postal_code ?? null,
          source_updated_at: l.last_updated,
          opening_24h: l.opening_times?.twentyfourseven === true,
          evses: l.evses.map((e) => {
            if (
              evses.has(e.uid) ||
              Date.parse(e.last_updated) > Date.parse(observedAt)
            )
              throw Error("VDYUT_INVALID_EVSE");
            evses.add(e.uid);
            const ids = new Set<string>();
            return {
              provider_evse_id: e.uid,
              raw_status: e.status,
              source_updated_at: e.last_updated,
              status:
                e.status === "AVAILABLE"
                  ? "AVAILABLE"
                  : [
                        "BLOCKED",
                        "CHARGING",
                        "RESERVED",
                        "OUTOFORDER",
                        "INOPERATIVE",
                      ].includes(e.status)
                    ? "UNAVAILABLE"
                    : "UNKNOWN",
              connectors: e.connectors.map((c) => {
                if (
                  ids.has(c.id) ||
                  Date.parse(c.last_updated) > Date.parse(observedAt)
                )
                  throw Error("VDYUT_INVALID_CONNECTOR");
                ids.add(c.id);
                const supported =
                  c.standard === "IEC_62196_T2_COMBO" &&
                  c.power_type === "DC" &&
                  c.format === "CABLE";
                const power = c.max_electric_power
                  ? c.max_electric_power / 1000
                  : null;
                const price =
                  c.tariff_ids.length === 1
                    ? prices.get(c.tariff_ids[0])
                    : undefined;
                return {
                  provider_connector_id: c.id,
                  interface_id: supported ? "ccs2" : null,
                  mode: c.power_type === "DC" ? "DC" : null,
                  power_kw: power,
                  source_voltage_v: c.max_voltage,
                  source_current_a: c.max_amperage,
                  capability: supported ? ocmCapability(33, 30, power) : {},
                  source_updated_at: c.last_updated,
                  tariff: price ? simpleVdyutTariff(price, tariffsAt) : null,
                };
              }),
            };
          }),
        };
      }),
  };
}
export type VdyutSnapshot = ReturnType<typeof normalizeVdyut>;

async function boundedJson(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw Error("VDYUT_EMPTY_RESPONSE");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2000000) {
        await reader.cancel();
        throw Error("VDYUT_RESPONSE_LIMIT");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

/** Fixed public GET origins only. Never forward user tokens or follow pagination URLs/redirects. */
export async function fetchVdyut(
  fetcher: typeof fetch = fetch,
): Promise<VdyutSnapshot> {
  const signal = AbortSignal.timeout(10000);
  const read = async (resource: "locations" | "tariffs") => {
    const values: unknown[] = [];
    let oldest = Infinity,
      expected: number | undefined;
    for (let page = 0; page < 5; page++) {
      signal.throwIfAborted();
      const response = await fetcher(
        `${VDYUT_ROOT}${resource}?offset=${values.length}&limit=100`,
        {
          headers: { Accept: "application/json" },
          redirect: "manual",
          signal,
        },
      );
      if (!response.ok) {
        await response.body?.cancel();
        throw Error("VDYUT_UNAVAILABLE");
      }
      const body = z
        .object({
          status_code: z.literal(1000),
          timestamp: date,
          data: z.array(z.unknown()).max(100),
        })
        .parse(await boundedJson(response));
      const age = Date.now() - Date.parse(body.timestamp);
      if (age < 0 || age >= 120000) throw Error("VDYUT_SNAPSHOT_STALE");
      oldest = Math.min(oldest, Date.parse(body.timestamp));
      const total = response.headers.get("x-total-count");
      if (total !== null) {
        if (
          !/^\d+$/.test(total) ||
          Number(total) > 500 ||
          (expected !== undefined && expected !== Number(total))
        )
          throw Error("VDYUT_PAGINATION_INVALID");
        expected = Number(total);
      }
      values.push(...body.data);
      if (expected !== undefined && values.length > expected)
        throw Error("VDYUT_PAGINATION_INVALID");
      if (
        expected === values.length ||
        (expected === undefined &&
          body.data.length < 100 &&
          !response.headers.get("link")?.includes('rel="next"'))
      )
        return { values, timestamp: new Date(oldest).toISOString() };
      if (!body.data.length) throw Error("VDYUT_PAGINATION_INVALID");
    }
    throw Error("VDYUT_INCOMPLETE_SNAPSHOT");
  };
  const [locations, tariffs] = await Promise.all([
    read("locations"),
    read("tariffs"),
  ]);
  return normalizeVdyut(
    locations.values,
    tariffs.values,
    locations.timestamp,
    tariffs.timestamp,
  );
}
