import { z } from "zod";

export const provenance = z.enum([
  "verified",
  "user_supplied",
  "estimated",
  "unknown",
]);
export const mode = z.enum(["AC", "DC", "PORTABLE", "REMOVABLE", "SWAP"]);
const identifier = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[a-zA-Z0-9_.:-]+$/);
const optionalNumber = (max: number) =>
  z.number().positive().max(max).nullable().default(null);
export const sourceSchema = z
  .object({
    reference: z.string().trim().min(1).max(2048),
    publisher: z.string().trim().min(1).max(150),
    verified_at: z.iso.datetime().nullable().default(null),
  })
  .strict();
export const capabilitySchema = z
  .object({
    mode,
    interface_id: identifier.nullable().default(null),
    interface_kind: z
      .enum(["vehicle_inlet", "outlet", "portable_equipment", "swap_ecosystem"])
      .nullable()
      .default(null),
    protocols: z.array(identifier).max(20).nullable().default(null),
    voltage_min: optionalNumber(5000),
    voltage_max: optionalNumber(5000),
    current_min: z.number().min(0).max(10000).nullable().default(null),
    current_max: optionalNumber(10000),
    power_max_kw: optionalNumber(10000),
    phases: z
      .array(z.union([z.literal(1), z.literal(3)]))
      .min(1)
      .max(2)
      .nullable()
      .default(null),
    frequency_hz: optionalNumber(100),
    power_negotiation: z.boolean().nullable().default(null),
    ecosystem: identifier.nullable().default(null),
    required_equipment: z.array(identifier).max(20).nullable().default(null),
    available_equipment: z.array(identifier).max(20).nullable().default(null),
    restrictions_confirmed: z.boolean().nullable().default(null),
    provenance: provenance.default("user_supplied"),
    source_references: z.array(sourceSchema).max(8).default([]),
  })
  .strict()
  .refine(
    (v) =>
      v.voltage_min === null ||
      v.voltage_max === null ||
      v.voltage_min <= v.voltage_max,
    "Minimum voltage must not exceed maximum voltage",
  )
  .refine(
    (v) =>
      v.current_min === null ||
      v.current_max === null ||
      v.current_min <= v.current_max,
    "Minimum current must not exceed maximum current",
  );
export type Capability = z.infer<typeof capabilitySchema>;
export const categorySchema = z.object({
  id: identifier,
  label: z.string(),
  family: z.string(),
});
export type Category = z.infer<typeof categorySchema>;
const shortText = z.string().trim().min(1).max(100);
export const specsSchema = z
  .object({
    battery_nominal_kwh: optionalNumber(5000),
    battery_usable_kwh: optionalNumber(5000),
    range_km: optionalNumber(10000),
    range_cycle: z.string().trim().max(100).nullable().default(null),
    energy_kwh_per_100km: optionalNumber(1000),
    battery_configuration: z.string().trim().max(300).nullable().default(null),
    removable: z.boolean().nullable().default(null),
    swappable: z.boolean().nullable().default(null),
  })
  .strict()
  .refine(
    (v) =>
      v.battery_nominal_kwh === null ||
      v.battery_usable_kwh === null ||
      v.battery_usable_kwh <= v.battery_nominal_kwh,
    "Usable capacity cannot exceed nominal capacity",
  );
export type Specs = z.infer<typeof specsSchema>;
export const vehicleCreate = z
  .object({
    catalog_variant_id: z.uuid().nullable().default(null),
    category_id: identifier,
    manufacturer: shortText,
    model: shortText,
    variant: z.string().trim().max(100).default(""),
    nickname: z.string().trim().max(80).default(""),
    model_year: z.number().int().min(1900).max(2100).nullable().default(null),
    notes: z.string().trim().max(1000).default(""),
    specs: specsSchema.default(() => specsSchema.parse({})),
    capabilities: z.array(capabilitySchema).max(12).default([]),
  })
  .strict();
export const personalPatch = z
  .object({
    nickname: z.string().trim().max(80).optional(),
    model_year: z.number().int().min(1900).max(2100).nullable().optional(),
    notes: z.string().trim().max(1000).optional(),
    specs: specsSchema.optional(),
    capabilities: z.array(capabilitySchema).max(12).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, "Provide at least one change");
export type VehicleCreate = z.infer<typeof vehicleCreate>;
export interface Variant {
  id: string;
  model_id: string;
  name: string;
  category_id: string;
  manufacturer: string;
  model: string;
  market: string;
  year_from: number | null;
  year_to: number | null;
  specs: Specs;
  verification_status: "verified" | "unreviewed";
  source_id: string;
  verified_at: string | null;
  sources?: Source;
  capabilities?: Capability[];
}
export interface Source {
  id: string;
  publisher: string;
  reference: string;
  verified_at: string | null;
  applicability: string;
}
export interface GarageVehicle {
  has_custom_capabilities?: boolean;
  applicability_warning?: string | null;
  id: string;
  user_id: string;
  catalog_variant_id: string | null;
  category_id: string;
  manufacturer: string;
  model: string;
  variant: string;
  nickname: string;
  model_year: number | null;
  notes: string;
  specs: Specs;
  created_at: string;
  updated_at: string;
  capabilities: Capability[];
  catalog?: Variant | null;
  is_default: boolean;
  is_active: boolean;
}
export interface Garage {
  vehicles: GarageVehicle[];
  default_vehicle_id: string | null;
  active_vehicle_id: string | null;
  next_offset?: number | null;
}
export const evaluationSchema = z
  .object({
    vehicle_id: z.uuid().optional(),
    variant_id: z.uuid().optional(),
    vehicle_capabilities: z.array(capabilitySchema).min(1).max(12).optional(),
    equipment: capabilitySchema,
  })
  .strict()
  .refine(
    (v) =>
      [v.vehicle_id, v.variant_id, v.vehicle_capabilities].filter(Boolean)
        .length === 1,
    "Choose exactly one vehicle input",
  );
export interface CompatibilityResult {
  status: "COMPATIBLE" | "INCOMPATIBLE" | "INSUFFICIENT_INFORMATION";
  explanation: string;
  reason_codes: string[];
  matched_requirements: string[];
  conflicting_requirements: string[];
  missing_information: string[];
  source_references: Capability["source_references"];
  effective_power_constraints: {
    max_kw: number | null;
    max_current_a: number | null;
    voltage_overlap: [number, number] | null;
  };
  cautions: string[];
}
export const untrustedCapability = (c: Capability): Capability => ({
  ...c,
  provenance: "user_supplied",
  source_references: c.source_references.map((s) => ({
    ...s,
    verified_at: null,
  })),
});
export const catalogPublish = z
  .object({
    manufacturer: shortText,
    market: z.string().regex(/^[A-Z]{2}$/),
    model: shortText,
    category_id: identifier,
    variant: shortText,
    year_from: z.number().int().min(1900).max(2100).nullable().default(null),
    year_to: z.number().int().min(1900).max(2100).nullable().default(null),
    specs: specsSchema,
    source: sourceSchema.extend({
      verified_at: z.iso.datetime(),
      applicability: z.string().max(1000).default(""),
    }),
    capabilities: z.array(capabilitySchema).max(12),
  })
  .strict()
  .refine(
    (v) =>
      v.year_from === null || v.year_to === null || v.year_to >= v.year_from,
    "Invalid model-year range",
  );
