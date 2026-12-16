import { z } from "zod";
import { evaluateCompatibility } from "./ev/compatibility";
import type { Capability } from "./ev/contracts";
import type { Station, Connector } from "./stations";
import { equipmentFor } from "./station-facts";

export const currencyDigits = {
  INR: 2,
  USD: 2,
  EUR: 2,
  GBP: 2,
  AED: 2,
  JPY: 0,
  KWD: 3,
} as const;
export const decimal = z.string().regex(/^(0|[1-9]\d{0,7})(\.\d{1,6})?$/);
const nullableRate = decimal.nullable();
export const tariffSchema = z
  .object({
    connector_id: z.uuid(),
    currency: z.enum(["INR", "USD", "EUR", "GBP", "AED", "JPY", "KWD"]),
    energy_per_kwh: nullableRate,
    energy_step_wh: z.number().int().positive().max(100000).optional(),
    session_fee: nullableRate,
    charging_per_minute: nullableRate,
    parking_per_minute: nullableRate,
    billing_step_minutes: z.number().int().min(1).max(60),
    tax_percent: decimal.refine((v) => Number(v) <= 100).nullable(),
    tax_mode: z.enum(["inclusive", "exclusive", "unknown"]),
    tax_scope: z.literal("all_charges"),
    terms_complete: z.boolean(),
    restrictions: z.string().trim().max(1500),
    source_url: z.url().refine((v) => v.startsWith("https://")),
    publisher: z.string().trim().min(1).max(150),
    verified_at: z.iso.datetime(),
    valid_from: z.iso.datetime(),
    valid_until: z.iso.datetime(),
  })
  .strict()
  .refine(
    (t) => Date.parse(t.valid_until) > Date.parse(t.valid_from),
    "Invalid tariff validity period",
  )
  .refine(
    (t) => Date.parse(t.verified_at) <= Date.now(),
    "Verification cannot be in the future",
  );
export type Tariff = z.infer<typeof tariffSchema> & { id: string };
export const comparisonInput = z
  .object({
    vehicle_id: z.uuid().optional(),
    stations: z
      .array(
        z.object({ station_id: z.uuid(), connector_id: z.uuid() }).strict(),
      )
      .min(2)
      .max(5),
    current_pct: z.number().int().min(0).max(99),
    target_pct: z.number().int().min(1).max(100),
    efficiency_pct: z.number().int().min(50).max(100).default(90),
    average_power_pct: z.number().int().min(10).max(100).default(80),
    extra_parking_minutes: z.number().int().min(0).max(1440).default(0),
  })
  .strict()
  .refine(
    (v) => v.target_pct > v.current_pct,
    "Target battery must exceed current battery",
  )
  .refine(
    (v) =>
      new Set(v.stations.map((s) => s.station_id)).size === v.stations.length,
    "Choose different stations",
  );
export type ComparisonInput = z.infer<typeof comparisonInput>;
export const saveComparison = z
  .object({ name: z.string().trim().min(1).max(100), input: comparisonInput })
  .strict();

// Six fractional digits for physical quantities and rates; BigInt throughout.
const S = 1000000n;
export function fixed(value: string) {
  return (
    BigInt(value.split(".")[0]) * S +
    BigInt((value.split(".")[1] ?? "").padEnd(6, "0"))
  );
}
const ceilDiv = (a: bigint, b: bigint) => (a + b - 1n) / b;
const rounded = (a: bigint, b: bigint) => (a + b / 2n) / b;
function quantity(v: bigint) {
  return `${v / S}.${(v % S).toString().padStart(6, "0")}`;
}
type Fraction = { n: bigint; d: bigint };
const add = (a: Fraction, b: Fraction): Fraction => ({
  n: a.n * b.d + b.n * a.d,
  d: a.d * b.d,
});
function fractionMoney(v: Fraction, currency: keyof typeof currencyDigits) {
  const digits = currencyDigits[currency],
    scale = 10n ** BigInt(digits);
  const units = rounded(v.n * scale, v.d * S);
  return digits
    ? `${units / scale}.${(units % scale).toString().padStart(digits, "0")}`
    : String(units);
}
export function money(v: bigint, currency: keyof typeof currencyDigits) {
  return fractionMoney({ n: v, d: 1n }, currency);
}
export type CostLine = { label: string; amount: string | null };
export type ComparedStationInfo = Pick<
  Station,
  | "address"
  | "latitude"
  | "longitude"
  | "city"
  | "region"
  | "postal_code"
  | "country_code"
  | "operator_name"
  | "operator_website"
  | "source_related_url"
  | "source_contact_phone"
  | "access"
  | "opening_hours"
  | "opening_schedule"
  | "access_open_now"
  | "instructions"
  | "required_app"
  | "required_account"
  | "payment_methods"
  | "facilities"
  | "location_type"
  | "source_number_of_points"
  | "source_membership_required"
  | "source_equipment"
  | "source_price_note"
  | "source_access_note"
  | "source_reported_status"
  | "source_updated_at"
  | "source_checked_at"
  | "access_observed_at"
  | "access_source_url"
  | "source_refresh_state"
  | "source_url"
  | "attribution"
  | "operator_feed"
> & {
  connector_inventory: Pick<
    Connector,
    | "interface_id"
    | "id"
    | "mode"
    | "power_kw"
    | "status"
    | "observed_at"
    | "live_authorized"
    | "status_ttl_seconds"
    | "source_voltage_v"
    | "source_current_a"
  >[];
};
export type CostRow = {
  station_id: string;
  connector_id: string;
  name: string;
  station_info: ComparedStationInfo;
  compatibility: ReturnType<typeof evaluateCompatibility>;
  tariff: Tariff | null;
  currency: Tariff["currency"] | null;
  battery_kwh: string | null;
  billed_kwh: string | null;
  minutes: string | null;
  effective_kw: string | null;
  lines: CostLine[];
  total: string | null;
  complete: boolean;
  warnings: string[];
};
export type ComparisonResult = {
  engine_version: "truecost-1";
  calculated_at: string;
  input: ComparisonInput;
  vehicle: {
    id: string;
    name: string;
    usable_kwh: string | null;
    capacity_source: string;
  };
  rows: CostRow[];
  cheapest_station_ids: string[];
  recommendation: string;
  assumptions: string[];
};
export type CostVehicle = {
  id: string;
  name: string;
  usable_kwh: string | null;
  capacity_source: string;
  paths: Capability[];
};

export function calculateRow(
  vehicle: CostVehicle,
  station: Station,
  connector: Connector,
  tariffs: Tariff[],
  input: ComparisonInput,
  now: number,
): CostRow {
  const connectorIds = new Set(station.connectors.map((item) => item.id));
  const compatibility = evaluateCompatibility(
    vehicle.paths,
    connector.capability,
  );
  const warnings: string[] = [];
  const valid = tariffs.filter(
    (t) =>
      t.connector_id === connector.id &&
      Date.parse(t.valid_from) <= now &&
      Date.parse(t.valid_until) > now,
  );
  const tariff = valid.length === 1 ? valid[0] : null;
  if (!tariff)
    warnings.push(
      valid.length > 1
        ? "Conflicting active tariffs; price cannot be selected safely."
        : "No unambiguous, currently valid tariff is available.",
    );
  if (tariff && now - Date.parse(tariff.verified_at) > 30 * 86400000)
    warnings.push("Tariff verification is older than 30 days.");
  if (tariff && Date.parse(tariff.verified_at) > now)
    warnings.push("Tariff verification is in the future.");
  if (tariff && (!tariff.terms_complete || tariff.restrictions))
    warnings.push(
      "Tariff conditions are incomplete or conditional; no fair total can be quoted.",
    );
  if (compatibility.status !== "COMPATIBLE")
    warnings.push(compatibility.explanation);
  const supported = connector.mode === "AC" || connector.mode === "DC";
  if (!supported)
    warnings.push(
      "This calculator supports plug-in AC/DC charging; no swap or unknown-mode estimate.",
    );
  let battery: bigint | null = null,
    billed: bigint | null = null,
    minutes: bigint | null = null,
    power: bigint | null = null;
  let energyNumerator = 0n,
    minuteNumerator = 0n,
    minuteDenominator = 1n;
  const energyDenominator = BigInt(input.efficiency_pct);
  if (vehicle.usable_kwh) {
    energyNumerator =
      fixed(vehicle.usable_kwh) * BigInt(input.target_pct - input.current_pct);
    battery = rounded(
      fixed(vehicle.usable_kwh) * BigInt(input.target_pct - input.current_pct),
      100n,
    );
    billed = rounded(energyNumerator, energyDenominator);
  } else
    warnings.push(
      "Usable battery capacity is missing. Nominal capacity is not substituted.",
    );
  const matching = vehicle.paths.filter(
    (p) =>
      p.mode === connector.mode &&
      p.interface_id &&
      p.interface_id === connector.interface_id &&
      p.power_max_kw,
  );
  const limit =
    compatibility.effective_power_constraints.max_kw ??
    (matching.length
      ? Math.max(...matching.map((p) => p.power_max_kw!))
      : null);
  if (
    supported &&
    limit &&
    connector.power_kw &&
    billed !== null &&
    compatibility.status !== "INCOMPATIBLE"
  ) {
    power = BigInt(Math.round(Math.min(limit, connector.power_kw) * 1000000));
    if (power > 0n) {
      minuteNumerator = energyNumerator * 60n * S * 100n;
      minuteDenominator =
        energyDenominator * power * BigInt(input.average_power_pct);
      minutes = rounded(minuteNumerator, minuteDenominator);
    }
  }
  if (minutes === null)
    warnings.push(
      "Charging duration needs a vehicle power limit and charger power on the same charging path.",
    );
  const lines: CostLine[] = [];
  let total: string | null = null;
  if (
    tariff &&
    supported &&
    compatibility.status !== "INCOMPATIBLE" &&
    battery !== null &&
    billed !== null
  ) {
    const rate = (v: string | null) => (v === null ? null : fixed(v));
    const chargeMinutes =
      minutes === null
        ? null
        : ceilDiv(
            minuteNumerator,
            minuteDenominator * BigInt(tariff.billing_step_minutes) * S,
          ) *
          BigInt(tariff.billing_step_minutes) *
          S;
    const parkingMinutes =
      minutes === null
        ? null
        : ceilDiv(
            minuteNumerator +
              BigInt(input.extra_parking_minutes) * S * minuteDenominator,
            minuteDenominator * BigInt(tariff.billing_step_minutes) * S,
          ) *
          BigInt(tariff.billing_step_minutes) *
          S;
    const fee = (
      r: bigint | null,
      units: bigint | null,
      denominator = 1n,
    ): Fraction | null =>
      r === null
        ? null
        : r === 0n
          ? { n: 0n, d: 1n }
          : units === null
            ? null
            : { n: r * units, d: S * denominator };
    const energyUnits = tariff.energy_step_wh
      ? ceilDiv(
          energyNumerator,
          energyDenominator * BigInt(tariff.energy_step_wh) * 1000n,
        ) *
        BigInt(tariff.energy_step_wh) *
        1000n
      : energyNumerator;
    if (tariff.energy_step_wh && billed !== null) billed = energyUnits;
    const values = [
      fee(
        rate(tariff.energy_per_kwh),
        energyUnits,
        tariff.energy_step_wh ? 1n : energyDenominator,
      ),
      tariff.session_fee === null
        ? null
        : { n: fixed(tariff.session_fee), d: 1n },
      fee(rate(tariff.charging_per_minute), chargeMinutes),
      fee(rate(tariff.parking_per_minute), parkingMinutes),
    ];
    ["Energy", "Session", "Charging time", "Parking"].forEach((label, i) =>
      lines.push({
        label,
        amount:
          values[i] === null
            ? null
            : fractionMoney(values[i]!, tariff.currency),
      }),
    );
    if (values.some((v) => v === null))
      warnings.push(
        "One or more fee components are unknown. Unknown is never treated as free.",
      );
    if (tariff.tax_mode === "unknown" || tariff.tax_percent === null)
      warnings.push("Tax treatment is unknown.");
    if (
      values.every((v) => v !== null) &&
      tariff.tax_mode !== "unknown" &&
      tariff.tax_percent !== null &&
      tariff.terms_complete &&
      !tariff.restrictions
    ) {
      const subtotal = values.reduce<Fraction>((sum, v) => add(sum, v!), {
        n: 0n,
        d: 1n,
      });
      const tax: Fraction = {
        n: subtotal.n * fixed(tariff.tax_percent),
        d:
          subtotal.d *
          (tariff.tax_mode === "exclusive"
            ? 100n * S
            : 100n * S + fixed(tariff.tax_percent)),
      };
      lines.push({
        label: tariff.tax_mode === "inclusive" ? "Tax (included)" : "Tax",
        amount: fractionMoney(tax, tariff.currency),
      });
      total = fractionMoney(
        tariff.tax_mode === "exclusive" ? add(subtotal, tax) : subtotal,
        tariff.currency,
      );
    }
  }
  return {
    station_id: station.id,
    connector_id: connector.id,
    name: station.name,
    station_info: {
      address: station.address,
      latitude: station.latitude,
      longitude: station.longitude,
      city: station.city,
      region: station.region,
      postal_code: station.postal_code,
      country_code: station.country_code,
      operator_name: station.operator_name,
      operator_website: station.operator_website,
      source_related_url: station.source_related_url,
      source_contact_phone: station.source_contact_phone,
      access: station.access,
      opening_hours: station.opening_hours,
      opening_schedule: station.opening_schedule,
      access_open_now: station.access_open_now,
      instructions: station.instructions,
      required_app: station.required_app,
      required_account: station.required_account,
      payment_methods: station.payment_methods,
      facilities: station.facilities,
      location_type: station.location_type,
      source_number_of_points: station.source_number_of_points,
      source_membership_required: station.source_membership_required,
      source_price_note: station.source_price_note,
      source_access_note: station.source_access_note,
      source_reported_status: station.source_reported_status,
      source_updated_at: station.source_updated_at,
      source_checked_at: station.source_checked_at,
      access_observed_at: station.access_observed_at,
      access_source_url: station.access_source_url,
      source_refresh_state: station.source_refresh_state,
      source_url: station.source_url,
      attribution: station.attribution,
      operator_feed: station.operator_feed
        ? {
            ...station.operator_feed,
            prices: station.operator_feed.prices
              .filter((item) => connectorIds.has(item.connector_id))
              .slice(0, 100),
            statuses: station.operator_feed.statuses
              .filter((item) => connectorIds.has(item.connector_id))
              .slice(0, 100),
          }
        : undefined,
      connector_inventory: station.connectors.map((item) => ({
        id: item.id,
        interface_id: item.interface_id,
        mode: item.mode,
        power_kw: item.power_kw,
        status: item.status,
        observed_at: item.observed_at,
        live_authorized: item.live_authorized,
        status_ttl_seconds: item.status_ttl_seconds,
        source_voltage_v: item.source_voltage_v,
        source_current_a: item.source_current_a,
      })),
      source_equipment: equipmentFor(station),
    },
    compatibility,
    tariff,
    currency: tariff?.currency ?? null,
    battery_kwh: battery === null ? null : quantity(battery),
    billed_kwh: billed === null ? null : quantity(billed),
    minutes: minutes === null ? null : quantity(minutes),
    effective_kw: power === null ? null : quantity(power),
    lines,
    total,
    complete:
      total !== null &&
      minutes !== null &&
      compatibility.status === "COMPATIBLE" &&
      warnings.length === 0,
    warnings,
  };
}
export function compareCosts(
  vehicle: CostVehicle,
  sites: { station: Station; connector: Connector; tariffs: Tariff[] }[],
  raw: ComparisonInput,
  now = Date.now(),
): ComparisonResult {
  const input = comparisonInput.parse(raw);
  const rows = sites.map((s) =>
    calculateRow(vehicle, s.station, s.connector, s.tariffs, input, now),
  );
  // Every selected alternative must be fairly comparable; never omit an unknown cheaper possibility.
  const fair =
    rows.length === input.stations.length &&
    rows.every((r) => r.complete) &&
    new Set(rows.map((r) => r.currency)).size === 1;
  const cheapest = fair
    ? rows.reduce<string[]>((ids, r) => {
        if (!ids.length) return [r.station_id];
        const best = rows.find((x) => x.station_id === ids[0])!;
        const delta = fixed(r.total!) - fixed(best.total!);
        return delta < 0n
          ? [r.station_id]
          : delta === 0n
            ? [...ids, r.station_id]
            : ids;
      }, [])
    : [];
  return {
    engine_version: "truecost-1",
    calculated_at: new Date(now).toISOString(),
    input,
    vehicle: {
      id: vehicle.id,
      name: vehicle.name,
      usable_kwh: vehicle.usable_kwh,
      capacity_source: vehicle.capacity_source,
    },
    rows,
    cheapest_station_ids: cheapest,
    recommendation: fair
      ? "Lowest estimated total among all selected stations, using the stated assumptions."
      : "No cheapest-station recommendation: every selected station needs compatible equipment, complete fresh tariffs, a duration estimate and the same currency.",
    assumptions: [
      `Charging efficiency: ${input.efficiency_pct}%. Billed energy includes estimated losses.`,
      `Average charging power: ${input.average_power_pct}% of the lower vehicle/charger limit. This is an editable approximation for taper and conditions, not a measured charging curve.`,
      `Parking includes charging time plus ${input.extra_parking_minutes} extra minutes. Time charges round up to each tariff billing step.`,
      `All charges share the documented tax treatment. Components and total round half-up independently to the currency's minor unit. Component rounding can differ from the total by a minor unit.`,
      `No currency conversion, memberships, time-of-day tiers, idle penalties, reservations or live availability are inferred.`,
    ],
  };
}
