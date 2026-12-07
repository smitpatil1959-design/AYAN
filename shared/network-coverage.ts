import { z } from "zod";

/** Historical aggregate only; never used to seed locations or infer availability. */
export const indiaStationReference = {
  installed_stations: 52718,
  as_of: "2026-07-29",
  source: "Ministry of Heavy Industries / BHEL",
  source_url:
    "https://www.heavyindustries.gov.in/sites/default/files/2026-08/rsauq_2333.pdf",
} as const;

const count = z.number().int().nonnegative();
export const networkCoverageSchema = z
  .object({
    country: z.literal("IN"),
    checked_at: z.iso.datetime({ offset: true }),
    imported_location_records: count,
    direct_operator_location_records: count,
    reference: z.object({
      installed_stations: z.literal(52718),
      as_of: z.literal("2026-07-29"),
      source: z.string(),
      source_url: z.literal(indiaStationReference.source_url),
    }),
    availability: z.object({
      provider: z.literal("VDYUT"),
      reporting_connectors: count,
      available_connectors: count,
      snapshot_at: z.iso.datetime({ offset: true }).nullable(),
      expires_at: z.iso.datetime({ offset: true }).nullable(),
    }),
  })
  .superRefine((v, ctx) => {
    const a = v.availability;
    if (
      v.direct_operator_location_records > v.imported_location_records ||
      a.available_connectors > a.reporting_connectors ||
      (a.reporting_connectors > 0 && (!a.snapshot_at || !a.expires_at)) ||
      (a.snapshot_at &&
        a.expires_at &&
        Date.parse(a.expires_at) !== Date.parse(a.snapshot_at) + 120000)
    )
      ctx.addIssue({
        code: "custom",
        message: "Inconsistent coverage snapshot",
      });
  });
export type NetworkCoverage = z.infer<typeof networkCoverageSchema>;

export function currentNetworkAvailability(
  value: NetworkCoverage,
  now = Date.now(),
) {
  const a = value.availability;
  return a.reporting_connectors > 0 &&
    a.snapshot_at &&
    a.expires_at &&
    now >= Date.parse(a.snapshot_at) &&
    now < Date.parse(a.expires_at)
    ? a
    : null;
}
