import type { TelegramTarget } from '@pinvi/schemas';

export const tripTargetLimit = 3;

export function canReceive(target: TelegramTarget) {
  return target.is_enabled && Boolean(target.last_verified_at);
}

export function targetName(target: TelegramTarget) {
  return target.telegram_label || target.title_snapshot || target.telegram_chat_id;
}
