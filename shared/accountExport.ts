import { z } from "zod";
export const accountExportResource = z.enum([
  "profile",
  "preferences",
  "roles",
  "garage",
  "garage_settings",
  "charging_paths",
  "favorites",
  "comparisons",
  "journeys",
  "proofs",
  "shares",
]);
export type AccountExportResource = z.infer<typeof accountExportResource>;
export interface AccountExportPage {
  format_version: 1;
  account_id: string;
  generated_at: string;
  resource: AccountExportResource;
  records: Record<string, unknown>[];
  next: { resource: AccountExportResource; after?: string } | null;
}
