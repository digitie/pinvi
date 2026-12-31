'use client';

import { TravelPreferences } from '@/components/trips/TravelPreferences';
import { ErrorText } from '@kor-travel/ui/request-id-note';
import { publicErrorText } from '@/lib/errorText';
import { SettingsList, SettingsSection } from '@/components/app/SettingsSurface';
import { FormField } from '@/components/forms/FormField';
import { TelegramNotificationPreferences } from '@/components/trips/TelegramNotificationPreferences';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { buttonClassName } from '@/components/ui/button-styles';
import { UnsavedInput } from '@/components/ui/useDiscardGuard';
import { apiClient } from '@/lib/api';
import { pendingProps } from '@kor-travel/ui/pending';
import { telegramApi } from '@pinvi/api-client';
import type { TelegramTarget } from '@pinvi/schemas';
import { Plus, Send } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { TelegramChat, type ChatAction } from '@/components/app/TelegramChat';
import { targetName } from '@/components/trips/tripTelegramTarget';
import { PendingIcon } from '@/components/PendingIcon';

export default function TelegramTargetsSettingsPage() {
  const [targets, setTargets] = useState<TelegramTarget[] | null>(null);
  const [chatId, setChatId] = useState('');
  const [label, setLabel] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState('');
  const [confirmDefault, setConfirmDefault] = useState<TelegramTarget | null>(null);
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
    if (saving || busyTargetId) return;
    setNotice('');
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
      setIsDefault(false);
      setAdding(true);
      setNotice('대화방을 연결했습니다.');
    } catch (err) {
      setError(publicErrorText(err, '등록 실패'));
    } finally {
      setSaving(false);
    }
  };

  const onAction = async (target: TelegramTarget, action: ChatAction) => {
    if (saving || busyTargetId) return;
    const api = telegramApi(apiClient);
    setBusyTargetId(target.id);
    setError(null);
    setNotice('');
    try {
      if (action === 'test') {
        await api.testTarget(target.id);
        setNotice(targetName(target) + '에 테스트 메시지를 보냈습니다.');
      } else {
        const updated =
          action === 'verify'
            ? await api.verifyTarget(target.id)
            : await api.setDefaultTarget(target.id);
        setTargets(
          (prev) =>
            prev?.map((t) =>
              t.id === target.id ? updated : updated.is_default ? { ...t, is_default: false } : t,
            ) ?? null,
        );
        setNotice(action === 'verify' ? '연결을 확인했습니다.' : '기본 대화방을 변경했습니다.');
      }
    } catch (err) {
      setError(publicErrorText(err, '대화방 요청에 실패했습니다.'));
      await load();
    } finally {
      setBusyTargetId(null);
      setConfirmDefault(null);
    }
  };
  const onDelete = async () => {
    if (!pendingDelete || saving || busyTargetId) return;
    setNotice('');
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
        <p className="text-sm text-muted">여행 소식을 받을 대화방을 관리합니다.</p>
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

      <p role="status" className="text-sm wrap-anywhere text-ink empty:hidden">
        {notice}
      </p>
      <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 space-y-5">
          <SettingsSection title={targets ? '연결된 대화방 ' + targets.length : '연결된 대화방'}>
            <SettingsList
              items={targets}
              loadError={loadError}
              onRetry={load}
              loading={loading}
              aria-label="연결된 Telegram 대상"
              rowKey={(t) => t.id}
              empty="연결된 대상이 없습니다."
              renderRow={(t) => (
                <TelegramChat
                  target={t}
                  disabled={busyTargetId !== null || saving}
                  onAction={(action) =>
                    action === 'default' ? setConfirmDefault(t) : void onAction(t, action)
                  }
                  onDelete={() => setPendingDelete(t)}
                />
              )}
            />
          </SettingsSection>
        </div>
        <div className="min-w-0 xl:col-start-2 xl:row-span-2 xl:row-start-1">
          {targets?.length && !adding ? (
            <button
              type="button"
              className={buttonClassName({ variant: 'secondary', fullWidth: true })}
              onClick={() => setAdding(true)}
            >
              <Plus className="size-4" aria-hidden />새 대화방 연결
            </button>
          ) : null}
          {(adding || targets?.length === 0 || loadError) && (
            <>
              {' '}
              <SettingsSection
                title="새 대화방 연결"
                description="Pinvi 봇을 초대한 뒤 Chat ID를 입력하세요. 그룹과 채널에서는 참여자 모두가 알림을 볼 수 있습니다."
              >
                <UnsavedInput unsaved={!!(chatId || label)} busy={saving} />
                <form onSubmit={onCreate} className="grid gap-2" noValidate>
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
                    className="inline-flex min-h-12 items-center gap-2 text-sm text-ink"
                  >
                    <input
                      id="telegram-default"
                      type="checkbox"
                      checked={isDefault}
                      onChange={(e) => setIsDefault(e.target.checked)}
                      data-testid="telegram-default"
                    />
                    계정 기본 대화방으로 지정
                  </label>
                  <button
                    type="submit"
                    {...pendingProps(saving || busyTargetId !== null)}
                    className={buttonClassName({ fullWidth: true })}
                    data-testid="telegram-create"
                  >
                    <PendingIcon pending={saving} icon={Send} className="h-4 w-4" />
                    연결
                  </button>
                </form>
              </SettingsSection>
            </>
          )}
        </div>
        <div className="min-w-0 space-y-6">
          <TravelPreferences channel="telegram" />
          <TelegramNotificationPreferences targets={targets} />
        </div>
      </div>
      <ConfirmDialog
        open={!!confirmDefault}
        title="기본 대화방을 바꿀까요?"
        description="여행 생성과 동행 초대 알림이 이 대화방으로 전송됩니다. 그룹이나 채널에서는 다른 사람도 볼 수 있습니다."
        confirmLabel="기본으로 지정"
        busy={busyTargetId !== null}
        onCancel={() => setConfirmDefault(null)}
        onConfirm={() => {
          if (confirmDefault) void onAction(confirmDefault, 'default');
        }}
        returnFocusRef={headingRef}
        testId="telegram-default-confirm"
      >
        <p className="wrap-anywhere">{confirmDefault && targetName(confirmDefault)}</p>
      </ConfirmDialog>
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
