import { z } from 'zod';

/** 내 차(현대자동차 블루링크) — `docs/api/my-car.md`. */
export const CarKindSchema = z.enum(['ev', 'gas', 'hybrid', 'phev', 'hydrogen', 'unknown']);
export type CarKind = z.infer<typeof CarKindSchema>;

export const CarFuelTypeSchema = z.enum(['gasoline', 'premium_gasoline', 'diesel', 'lpg']);
export type CarFuelType = z.infer<typeof CarFuelTypeSchema>;

const sentAt = z.string().datetime({ offset: true }).nullable();
const distance = z.object({ km: z.number().int().nonnegative(), at: sentAt }).nullable();
/** true 켜짐, false 꺼짐, null 확인 안 됨. */
const warning = z.boolean().nullable();

export const CarWarningsSchema = z.object({
  low_fuel: warning,
  tire_pressure: warning,
  lamp: warning,
  smart_key_battery: warning,
  washer_fluid: warning,
  brake_oil: warning,
  engine_oil: warning,
  /** 마지막 읽기에서 답하지 않은 경고등이 있다. 그 값은 그 전에 읽은 것이다. */
  incomplete: z.boolean(),
});
export type CarWarnings = z.infer<typeof CarWarningsSchema>;

export const CarVehicleSchema = z.object({
  vehicle_id: z.string().uuid(),
  name: z.string(),
  kind: CarKindSchema,
  is_primary: z.boolean(),
  fuel_type: CarFuelTypeSchema.nullable(),
  range: distance,
  odometer: distance,
  battery: z.object({ percent: z.number().int().min(0).max(100), at: sentAt }).nullable(),
  charging: z
    .object({ state: z.enum(['unplugged', 'plugged', 'charging']), at: sentAt })
    .nullable(),
  warnings: CarWarningsSchema,
});
export type CarVehicle = z.infer<typeof CarVehicleSchema>;

export const MyCarSchema = z.object({
  state: z.enum(['not_connected', 'active', 'expired']),
  problem: z.enum(['unavailable', 'consent']).nullable(),
  /** 차 목록을 마지막으로 받은 시각. null이면 받은 적이 없어 차가 있는지 모른다. */
  read_at: sentAt,
  cars: z.array(CarVehicleSchema),
});
export type MyCar = z.infer<typeof MyCarSchema>;

export const CarConnectSchema = z.object({ authorize_url: z.string().url() });
export const CarReturnToSchema = z.enum(['web', 'app']);
export const CarVehicleUpdateSchema = z
  .object({ is_primary: z.literal(true), fuel_type: CarFuelTypeSchema.nullable() })
  .partial()
  .strict();
