import { z } from "zod";
import type { Profile, Preferences } from "../../shared/contracts";

const profileRecord = z.object({
  id: z.uuid(),
  full_name: z.string().max(100),
  avatar_url: z.string().nullable().optional(),
  country_code: z.string().regex(/^[A-Z]{2}$/),
  preferred_language: z.string().min(2).max(6),
});
const preferencesRecord = z.object({
  user_id: z.uuid(),
  preferred_currency: z.string().regex(/^[A-Z]{3}$/),
  preferred_distance_unit: z.enum(["km", "mi"]),
  preferred_energy_unit: z.literal("kWh"),
  notification_preferences: z.object({
    product_updates: z.boolean(),
    journey_reminders: z.boolean(),
  }),
});
export function accountProfile(value: unknown, owner: string): Profile {
  const parsed = profileRecord.safeParse(value);
  if (!parsed.success || parsed.data.id !== owner)
    throw new Error("Your profile could not be read. Please try again.");
  return value as Profile;
}
export function accountPreferences(value: unknown, owner: string): Preferences {
  const parsed = preferencesRecord.safeParse(value);
  if (!parsed.success || parsed.data.user_id !== owner)
    throw new Error("Your preferences could not be read. Please try again.");
  return value as Preferences;
}
