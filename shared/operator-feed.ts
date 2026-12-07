import { z } from "zod";
const rate = z.string().regex(/^(0|[1-9]\d{0,7})(\.\d{1,6})?$/);
const date = z.iso.datetime({ offset: true });
export const operatorFeedSchema = z.object({
  provider: z.literal("vdyut"),
  snapshot_at: date,
  tariffs_checked_at: date,
  prices: z
    .array(
      z.object({
        connector_id: z.uuid(),
        tariff_id: z.string().max(100),
        energy_per_kwh: rate,
        tax_percent: rate.refine((v) => Number(v) <= 100),
        verified_at: date,
        valid_until: date,
        source_updated_at: date,
      }),
    )
    .max(2000),
  statuses: z
    .array(
      z.object({
        connector_id: z.uuid(),
        status: z.string().max(30),
        changed_at: date,
      }),
    )
    .max(2000),
});
export type OperatorFeed = z.infer<typeof operatorFeedSchema>;
export function operatorEnergyPrice(
  price: OperatorFeed["prices"][number],
  now = Date.now(),
): string | null {
  if (
    now < Date.parse(price.verified_at) ||
    now >= Date.parse(price.valid_until)
  )
    return null;
  const fixed = (v: string) =>
    BigInt(v.split(".")[0]) * 1000000n +
    BigInt((v.split(".")[1] ?? "").padEnd(6, "0"));
  const numerator =
    fixed(price.energy_per_kwh) *
    (100000000n + fixed(price.tax_percent)) *
    100n;
  const denominator = 100000000000000n;
  const cents = (numerator + denominator / 2n) / denominator;
  return `${cents / 100n}.${String(cents % 100n).padStart(2, "0")}`;
}
