import { BadgeCheck, Send, Trash2, UserRound, Users } from 'lucide-react';
import type { TelegramTarget } from '@pinvi/schemas';
import { canReceive, targetName } from '@/components/trips/tripTelegramTarget';
import { buttonClassName } from '@/components/ui/button-styles';

export type ChatAction = 'verify' | 'default' | 'test';
export function TelegramChat({
  target: t,
  disabled,
  onAction,
  onDelete,
}: {
  target: TelegramTarget;
  disabled: boolean;
  onAction: (action: ChatAction) => void;
  onDelete: () => void;
}) {
  const name = targetName(t);
  const personal = t.telegram_chat_type === 'private';
  const Icon = personal ? UserRound : Users;
  const kind = personal ? '개인 대화' : t.telegram_chat_type === 'channel' ? '채널' : '그룹 대화';
  const status = !t.is_enabled ? '비활성' : !t.last_verified_at ? '미검증' : '연결 확인됨';
  const lastFailed = t.last_send_status?.startsWith('failed');
  const actionStyle = buttonClassName({
    variant: 'secondary',
    size: 'sm',
    className: 'min-h-12 flex-auto',
  });
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-soft">
          <Icon aria-hidden className="size-5" />
        </span>
        <div className="min-w-0 flex-1 wrap-anywhere">
          <div className="flex flex-wrap items-center gap-1 text-sm font-bold">
            {name}
            {t.is_default && (
              <span className="rounded-sm bg-primary-tint px-1.5 py-0.5 text-xs text-cta">
                기본
              </span>
            )}
          </div>
          {t.title_snapshot && t.title_snapshot !== name && (
            <p className="text-xs text-muted">{t.title_snapshot}</p>
          )}
          <p className="text-xs text-muted">
            {kind} · {status}
            {lastFailed && <span className="text-error-text"> · 최근 발송 실패</span>}
          </p>
          <p className="text-xs text-muted">
            {t.telegram_chat_id}
            {t.telegram_message_thread_id && ' · 주제 ' + t.telegram_message_thread_id}
          </p>
        </div>
        <button
          type="button"
          disabled={disabled}
          aria-label={name + ' 다시 확인'}
          title="연결 다시 확인"
          onClick={() => onAction('verify')}
          className="focus-ring inline-flex size-12 shrink-0 items-center justify-center rounded-sm hover:bg-surface-soft"
          data-testid={'telegram-verify-' + t.telegram_chat_id}
        >
          <BadgeCheck className="size-4" aria-hidden />
        </button>
        <button
          type="button"
          disabled={disabled}
          aria-label={name + ' 삭제'}
          title="삭제"
          onClick={onDelete}
          className="focus-ring inline-flex size-12 shrink-0 items-center justify-center rounded-sm text-muted hover:bg-error-bg hover:text-error-text"
          data-testid={'telegram-delete-' + t.telegram_chat_id}
        >
          <Trash2 className="size-4" aria-hidden />
        </button>
      </div>
      {canReceive(t) && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={actionStyle}
            disabled={disabled}
            onClick={() => onAction('test')}
          >
            <Send className="size-4" aria-hidden />
            테스트 전송
          </button>
          {!t.is_default && (
            <button
              type="button"
              className={actionStyle}
              disabled={disabled}
              onClick={() => onAction('default')}
            >
              기본으로 지정
            </button>
          )}
        </div>
      )}
    </div>
  );
}
