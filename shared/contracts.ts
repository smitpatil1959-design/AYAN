import { z } from 'zod'

export const profilePatch = z.object({
  full_name: z.string().trim().min(1).max(100).optional(),
  avatar_url: z.string().url().max(2048).refine(v => v.startsWith('https://'), 'Use an HTTPS URL').nullable().optional(),
  country_code: z.string().regex(/^[A-Z]{2}$/).optional(),
  preferred_language: z.string().regex(/^[a-z]{2,3}(-[A-Z]{2})?$/).optional(),
}).strict().refine(v => Object.keys(v).length > 0, 'Provide at least one field')
export const preferencesPatch = z.object({
  preferred_currency: z.string().regex(/^[A-Z]{3}$/).optional(),
  preferred_distance_unit: z.enum(['km', 'mi']).optional(),
  preferred_energy_unit: z.literal('kWh').optional(),
  notification_preferences: z.object({ product_updates: z.boolean(), journey_reminders: z.boolean() }).strict().optional(),
}).strict().refine(v => Object.keys(v).length > 0, 'Provide at least one field')
export const credentialsSchema = z.object({ email: z.email().max(254), password: z.string().min(12, 'Use at least 12 characters').max(128) })
export type Role = 'driver' | 'platform_administrator'
export interface Profile { id: string; full_name: string; avatar_url: string | null; country_code: string; preferred_language: string; created_at: string; updated_at: string }
export interface Preferences { user_id: string; preferred_currency: string; preferred_distance_unit: 'km' | 'mi'; preferred_energy_unit: 'kWh'; notification_preferences: { product_updates: boolean; journey_reminders: boolean } }
export interface Identity { id: string; email: string | undefined; roles: Role[] }
export interface ApiErrorBody { error: { code: string; message: string; request_id: string } }
