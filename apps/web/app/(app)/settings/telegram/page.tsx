'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { publicErrorText } from '@/lib/errorText';
import { SettingsList, SettingsSection } from '@/components/app/SettingsSurface';
import { FormField } from '@/components/forms/FormField';
import { TelegramNotificationPreferences } from '@/components/trips/TelegramNotificationPreferences';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { buttonClassName } from '@/components/ui/button-styles';
import { apiClient } from '@/lib/api';
import { pendingProps } from '@kor-travel/ui/pending';
import { telegramApi } from '@pinvi/api-client';
import type { TelegramTarget } from '@pinvi/schemas';
import { BadgeCheck, Send, Star, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { PendingIcon } from '@/components/PendingIcon';

function targetStatus(target: TelegramTarget): string {
  if (!target.is_enabled) return '비활성';
  if (!target.last_verified_at) return '미검증';
  return target.last_send_status === 'ok' ? '정상' : (target.last_send_status ?? '정상');
}

export default function TelegramTargetsSettingsPage() {
  const [targets, setTargets] = useState<TelegramTarget[] | null>(null);
  const [chatId, setChatId] = useState('');
  const [label, setLabel] = useState('');
  const [isDefault, setIsDefault] = useState(true);
  const [chatIdError, setChatIdError] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyTargetId, setBusyTargetId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<TelegramTarget | null>(null);
  const chatIdRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const load = useCallback(async () => {
    try {
      setTargets(await telegramApi(apiClient).listTargets());
      setLoadError(null);
    } catch (err) {
      setLoadError(publicErrorText(err, '연결된 대상을 불러오지 못했습니다.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const run = async () => {
      await load();
    };
    void run();
  }, [load]);

  const onCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = chatId.trim();
    if (!trimmed) {
      setChatIdError('chat ID를 입력하세요.');
      chatIdRef.current?.focus();
      return;
    }
    setChatIdError(undefined);
    setSaving(true);
    setError(null);
    try {
      const created = await telegramApi(apiClient).createTarget({
        telegram_chat_id: trimmed,
        telegram_label: label.trim() || null,
        is_default: isDefault,
      });
      // 목록을 아직 받지 못했으면 새 대상만으로 전부인 것처럼 보이지 않게 다시 읽는다.
      if (targets == null) await load();
      else
        setTargets((prev) => [
          created,
          ...(prev ?? []).map((t) => (created.is_default ? { ...t, is_default: false } : t)),
        ]);
      setChatId('');
      setLabel('');
    } catch (err) {
      setError(publicErrorText(err, '등록 실패'));
    } finally {
      setSaving(false);
    }
  };

  const onVerify = useCallback(
    async (targetId: string) => {
      setBusyTargetId(targetId);
      setError(null);
      try {
        const updated = await telegramApi(apiClient).verifyTarget(targetId);
        setTargets((prev) => prev && prev.map((t) => (t.id === targetId ? updated : t)));
      } catch (err) {
        setError(publicErrorText(err, '검증 실패'));
        setLoading(true);
        await load();
      } finally {
        setBusyTargetId(null);
      }
    },
    [load],
  );

  const onDelete = async () => {
    if (!pendingDelete) return;
    const targetId = pendingDelete.id;
    setBusyTargetId(targetId);
    setError(null);
    try {
      await telegramApi(apiClient).deleteTarget(targetId);
      setTargets((prev) => prev && prev.filter((t) => t.id !== targetId));
    } catch (err) {
      setError(publicErrorText(err, '삭제 실패'));
    } finally {
      setBusyTargetId(null);
      setPendingDelete(null);
    }
  };

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-bold text-ink outline-hidden">
          Telegram 알림
        </h1>
        <p className="text-sm text-muted">
          여행 생성·동반자 초대 알림을 받을 Telegram chat을 연결합니다. Pinvi 봇을 chat에 추가한 뒤
          chat ID를 등록하세요.
        </p>
        <p className="text-xs text-muted">
          ⚠️ 그룹/채널을 연결하면 그 방의 다른 사람도 알림을 볼 수 있습니다.
        </p>
      </header>

      {error && (
        <p
          role="alert"
          className="rounded-sm bg-error-bg p-3 text-sm text-error-text"
          data-testid="telegram-error"
        >
          <ErrorText>{error}</ErrorText>
        </p>
      )}

      <SettingsSection title="새 대상 연결">
        <form
          onSubmit={onCreate}
          className="grid items-start gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_auto]"
          noValidate
        >
          <FormField
            ref={chatIdRef}
            id="telegram-chat-id"
            label="Chat ID"
            hint="예: -1001234567890 (그룹) 또는 123456789 (개인)"
            value={chatId}
            onChange={(e) => setChatId(e.target.value)}
            maxLength={64}
            error={chatIdError}
            data-testid="telegram-chat-id"
          />
          <FormField
            id="telegram-label"
            label="별칭 (선택)"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            maxLength={80}
            placeholder="가족 단톡"
            data-testid="telegram-label"
          />
          <label
            htmlFor="telegram-default"
            className="mt-7 inline-flex min-h-11 items-center gap-2 text-sm text-ink"
          >
            <input
              id="telegram-default"
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
              data-testid="telegram-default"
            />
            기본 대상
          </label>
          <button
            type="submit"
            {...pendingProps(saving)}
            className={buttonClassName({ className: 'mt-7' })}
            data-testid="telegram-create"
          >
            <PendingIcon pending={saving} icon={Send} className="h-4 w-4" />
            연결
          </button>
        </form>
      </SettingsSection>

      <TelegramNotificationPreferences targets={targets} />

      <SettingsSection title="연결된 대상">
        <SettingsList
          items={targets}
          loadError={loadError}
          onRetry={load}
          loading={loading}
          aria-label="연결된 Telegram 대상"
          rowKey={(t) => t.id}
          empty="연결된 대상이 없습니다. 위에서 chat ID를 등록하면 알림을 받을 수 있습니다."
          renderRow={(t) => (
            <>
              <p className="flex items-center gap-1 text-base font-semibold text-ink">
                {t.is_default && <Star className="size-4 text-primary" aria-label="기본" />}
                {t.telegram_label ?? '—'}
              </p>
              <p className="mt-1 font-mono text-sm text-muted">
                {t.telegram_chat_id}
                {t.title_snapshot ? ` · ${t.title_snapshot}` : ''}
              </p>
              <p className="mt-1 text-sm text-muted">
                {t.telegram_chat_type ?? '—'} · {targetStatus(t)}
              </p>
            </>
          )}
          renderActions={(t) => (
            <>
              <button
                type="button"
                title="재검증"
                aria-label={`${t.telegram_label ?? t.telegram_chat_id} 재검증`}
                disabled={!(busyTargetId === t.id) && busyTargetId !== null}
                {...pendingProps(busyTargetId === t.id)}
                onClick={() => void onVerify(t.id)}
                className="focus-ring inline-flex size-11 items-center justify-center rounded-sm text-ink hover:bg-surface-soft disabled:opacity-40 aria-disabled:cursor-wait"
                data-testid={`telegram-verify-${t.telegram_chat_id}`}
              >
                <PendingIcon
                  pending={busyTargetId === t.id}
                  icon={BadgeCheck}
                  className="h-4 w-4"
                />
              </button>
              <button
                type="button"
                title="삭제"
                aria-label={`${t.telegram_label ?? t.telegram_chat_id} 삭제`}
                disabled={!(busyTargetId === t.id) && busyTargetId !== null}
                {...pendingProps(busyTargetId === t.id)}
                onClick={() => setPendingDelete(t)}
                className="focus-ring inline-flex size-11 items-center justify-center rounded-sm text-error-text hover:bg-error-bg disabled:opacity-40 aria-disabled:cursor-wait"
                data-testid={`telegram-delete-${t.telegram_chat_id}`}
              >
                <PendingIcon pending={busyTargetId === t.id} icon={Trash2} className="h-4 w-4" />
              </button>
            </>
          )}
        />
      </SettingsSection>

      <ConfirmDialog
        open={pendingDelete != null}
        tone="danger"
        title="이 알림 연결을 삭제할까요?"
        description="이 대상에는 더 이상 알림을 보내지 않습니다. 나중에 다시 연결할 수 있습니다."
        confirmLabel="삭제"
        busy={pendingDelete != null && busyTargetId === pendingDelete.id}
        onConfirm={() => void onDelete()}
        onCancel={() => setPendingDelete(null)}
        returnFocusRef={headingRef}
        testId="telegram-delete-confirm"
      >
        <p className="rounded-sm bg-surface-soft px-3 py-2 wrap-anywhere">
          {pendingDelete?.telegram_label ?? pendingDelete?.telegram_chat_id}
        </p>
      </ConfirmDialog>
    </div>
  );
}
