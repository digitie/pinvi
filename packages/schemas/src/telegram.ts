import { z } from 'zod';
import { Iso8601Schema } from './common';

/** Telegram 알림 대상 — `docs/integrations/telegram.md` §6 (T-106).
 * bot token은 받지 않는다(§1) — 시스템 봇을 chat에 추가한 뒤 chat_id만 등록.
 */
export const TelegramTargetCreateSchema = z.object({
  telegram_chat_id: z.string().min(1).max(64),
  telegram_label: z.string().max(80).nullable().optional(),
  telegram_message_thread_id: z.string().max(64).nullable().optional(),
  is_default: z.boolean().optional().default(false),
});
export type TelegramTargetCreate = z.infer<typeof TelegramTargetCreateSchema>;

export const TelegramTargetSchema = z.object({
  id: z.string().uuid(),
  telegram_chat_id: z.string(),
  telegram_chat_type: z.string().nullable(),
  telegram_message_thread_id: z.string().nullable(),
  telegram_label: z.string().nullable(),
  title_snapshot: z.string().nullable(),
  is_default: z.boolean(),
  is_enabled: z.boolean(),
  last_verified_at: Iso8601Schema.nullable(),
  last_send_status: z.string().nullable(),
  created_at: Iso8601Schema,
});
export type TelegramTarget = z.infer<typeof TelegramTargetSchema>;

export const TelegramPreferencesSchema = z.object({
  trip_created_enabled: z.boolean().optional(),
  companion_invited_enabled: z.boolean().optional(),
  weather_enabled: z.boolean(),
  daily_enabled: z.boolean(),
  weekly_enabled: z.boolean(),
  send_time: z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/),
  weekly_day: z.number().int().min(0).max(6),
  weekly_target_id: z.string().uuid().nullable(),
});
export type TelegramPreferences = z.infer<typeof TelegramPreferencesSchema>;

const contentDigest = z.string().regex(/^[0-9a-f]{64}$/);
export const TelegramItineraryPreviewSchema = z.object({
  message: z.string().min(1),
  content_digest: contentDigest,
  day_indexes: z.array(z.number().int().positive()),
});
export type TelegramItineraryPreview = z.infer<typeof TelegramItineraryPreviewSchema>;

const telegramSendBase = z.object({
  expected_content_digest: contentDigest.optional(),
  request_id: z.string().uuid(),
  expected_target_ids: z
    .array(z.string().uuid().toLowerCase())
    .transform((ids) => [...new Set(ids)].sort())
    .pipe(z.array(z.string()).min(1).max(3))
    .optional(),
});

export const TelegramSendRequestSchema = z
  .discriminatedUnion('scope', [
    telegramSendBase.extend({ scope: z.literal('trip'), day_index: z.undefined().optional() }),
    telegramSendBase.extend({ scope: z.literal('day'), day_index: z.number().int().positive() }),
  ])
  .refine((body) => !body.expected_content_digest || !!body.expected_target_ids, {
    message: '미리보기 확인 시 수신자 목록도 필요합니다.',
  });
export type TelegramSendRequest = z.infer<typeof TelegramSendRequestSchema>;

export const TelegramNotificationSchema = z.object({
  id: z.string().uuid(),
  category: z.string(),
  trip_ids: z.array(z.string().uuid()),
  created_at: Iso8601Schema,
  error_code: z.string().nullable(),
  error_message: z.string().nullable(),
  deliveries: z.array(
    z.object({
      id: z.string().uuid(),
      target_id: z.string().uuid().nullable(),
      status: z.enum(['pending', 'sent', 'skipped', 'failed']),
      sent_chunks: z.number().int().nonnegative(),
      total_chunks: z.number().int().positive(),
      attempts: z.number().int().nonnegative(),
      retry_at: Iso8601Schema.nullable(),
      error_code: z.string().nullable(),
      error_message: z.string().nullable(),
    }),
  ),
});
export type TelegramNotification = z.infer<typeof TelegramNotificationSchema>;
