import type { OpsOverviewData, OpsFailureSignature } from '@kor-travel/ui/ops';
import { z } from 'zod';

const list = <T>(key: keyof T) =>
  z.custom<T>(
    (value) => value != null && typeof value === 'object' && Array.isArray(Reflect.get(value, key)),
  );
export const overviewSchema = list<OpsOverviewData>('provided');
export const runHref = (runId: string) => `/admin/etl/runs/${encodeURIComponent(runId)}`;
export const failureHref = (signature: string) =>
  '/admin/ops/failures/' + encodeURIComponent(signature);
export const signatureSchema = z
  .string()
  .min(1)
  .max(300)
  .refine((value) => value !== '.' && value !== '..' && !/[\\/]/.test(value));
const text = z.string().nullable();
export const failureDetailSchema = z
  .object({
    signature: signatureSchema,
    state: z.enum(['open', 'acked', 'muted', 'resolved']),
    job_keys: z.array(z.string()),
    first_seen_at: z.string(),
    last_seen_at: z.string(),
    count_24h: z.number(),
    count_total: z.number(),
    reason: z.string(),
    error_class: text,
    step_key: text,
    sqlstate: text,
    upstream: text,
    sample_message: text.optional(),
    last_run_id: text,
    mute_until: text,
    ack: z.object({ at: z.string(), by: z.string(), memo: text.optional() }).nullable(),
    delivery: z
      .object({
        at: text,
        channel: z.string(),
        error_code: text,
        status: z.enum(['sent', 'failed', 'suppressed', 'disabled', 'pending']),
      })
      .nullable(),
    allowed_actions: z.array(
      z.object({
        action: z.string(),
        tier: z.literal([0, 1, 2, 3]),
        disabled_reason: text.optional(),
        confirm_phrase: text.optional(),
        label_key: text.optional(),
        dry_run: z.boolean().optional(),
      }),
    ),
  })
  .transform((item) => ({
    ...item,
    // 서명 조회는 300자까지지만 명령 대상은 200자까지만 허용된다.
    allowed_actions:
      item.signature.length > 200
        ? []
        : item.allowed_actions.filter(({ action }) =>
            ['failure.ack', 'failure.mute', 'failure.unmute'].includes(action),
          ),
  })) satisfies z.ZodType<OpsFailureSignature>;
export const failureSchema = z.object({
  items: z
    .array(failureDetailSchema)
    .refine((items) => new Set(items.map((item) => item.signature)).size === items.length),
});
export { list as opsList };
