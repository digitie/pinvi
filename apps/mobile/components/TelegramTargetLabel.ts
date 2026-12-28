import type { TelegramTarget } from '@pinvi/schemas';
import { targetName } from '@pinvi/domain';
export function chatIdLabel(id: string) {
  return id.length > 4 ? '•••• ' + id.slice(-4) : id;
}
export function chatName(target: TelegramTarget) {
  return targetName({ ...target, telegram_chat_id: chatIdLabel(target.telegram_chat_id) });
}

export function address(target: TelegramTarget) {
  const thread = target.telegram_message_thread_id;
  const parts = [
    chatName(target),
    target.title_snapshot,
    chatIdLabel(target.telegram_chat_id),
    thread && '주제 ' + thread,
  ];
  return [...new Set(parts.filter(Boolean))].join(' · ');
}
