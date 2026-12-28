'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { publicErrorText } from '@/lib/errorText';
import { SettingsSection } from '@/components/app/SettingsSurface';
import { buttonClassName } from '@/components/ui/button-styles';
import { apiClient } from '@/lib/api';
import { pendingProps } from '@kor-travel/ui/pending';
import { telegramApi } from '@pinvi/api-client';
import type { TelegramPreferences, TelegramTarget } from '@pinvi/schemas';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { LoadFailure } from '@/components/app/LoadFailure';
import { TelegramNotificationHistory } from './TelegramNotificationHistory';

export function TelegramNotificationPreferences({
  targets,
}: {
  /** 대상 목록을 아직 받지 못했으면 null이다. */
  targets: TelegramTarget[] | null;
}) {
  const [original, setOriginal] = useState<TelegramPreferences | null>(null);
  const [value, setValue] = useState<TelegramPreferences | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const prefs = await telegramApi(apiClient).preferences();
      setOriginal(prefs);
      setValue(prefs);
      setLoadError(null);
    } catch (err) {
      setLoadError(publicErrorText(err, '알림 설정을 불러오지 못했습니다.'));
    }
  }, []);
  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!value || !original || busy) return;
    const changes = Object.fromEntries(
      Object.entries(value).filter(([key, v]) => v !== original[key as keyof TelegramPreferences]),
    );
    if (!Object.keys(changes).length) {
      setSaved(true);
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const prefs = await telegramApi(apiClient).patchPreferences(changes);
      setOriginal(prefs);
      setValue(prefs);
      setSaved(true);
    } catch (err) {
      setError(publicErrorText(err, '알림 설정을 저장하지 못했습니다.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <SettingsSection title="기본 알림">
        {error && (
          <p role="alert" className="mb-3 rounded-sm bg-error-bg p-3 text-sm text-error-text">
            <ErrorText>{error}</ErrorText>
          </p>
        )}
        {loadError && <LoadFailure message={loadError} onRetry={load} />}
        {value ? (
          <form
            onSubmit={(event) => void save(event)}
            className="space-y-3"
            data-testid="telegram-notification-preferences"
          >
            {/* 저장 중에는 응답이 새 편집을 덮지 않게 입력만 막는다. 저장 단추는 밖에 두어 초점이 남는다. */}
            <fieldset disabled={busy} className="space-y-3">
              {(
                [
                  ['trip_created_enabled', '새 여행 생성'],
                  ['companion_invited_enabled', '동행 초대'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex min-h-11 cursor-pointer items-center justify-between gap-3 border-b border-hairline text-sm font-medium"
                >
                  {label}
                  <input
                    type="checkbox"
                    className="focus-ring relative h-6 w-10 shrink-0 appearance-none rounded-full bg-muted after:absolute after:left-1 after:top-1 after:size-4 after:rounded-full after:bg-canvas checked:bg-ink checked:after:translate-x-4 forced-colors:appearance-auto"
                    checked={value[key] ?? true}
                    onChange={(event) => {
                      setValue({ ...value, [key]: event.target.checked });
                      setSaved(false);
                    }}
                  />
                </label>
              ))}
              <p className="text-xs text-muted">
                기본 대화방을 지정하면 알림을 받습니다. 그룹이나 채널에서는 다른 사람도 볼 수
                있습니다.
              </p>
              <h3 className="pt-3 text-lg font-semibold">예약 알림</h3>
              <p className="mb-3 text-sm text-muted">
                한국 표준시(KST) 기준입니다. 일간 브리프는 전날·당일 일정을, 주간 요약은 앞으로 7일
                안에 시작하는 여행 목록을 보냅니다. 일간 알림은 본인 소유 여행에 연결한 검증된
                대상으로만 보냅니다.
              </p>
              <p className="mb-3 text-sm text-muted">
                특보는 예약 시각과 별개로 여행 기간·대표 지역이 확인되고 여행에 연결된 대상으로
                보냅니다. 켠 뒤의 최근 공식 발표만 알리며 일부 구역은 확인되지 않습니다. 현재 안전
                상태를 보장하지 않습니다.
              </p>
              {(
                [
                  ['weather_enabled', '여행 중 기상 특보 발표'],
                  ['daily_enabled', '일간 브리프'],
                  ['weekly_enabled', '주간 여행 요약'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex min-h-11 items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={value[key]}
                    onChange={(event) => {
                      setValue({ ...value, [key]: event.target.checked });
                      setSaved(false);
                    }}
                  />
                  {label}
                </label>
              ))}
              <label className="block text-sm text-ink">
                발송 시각 (KST)
                <input
                  type="time"
                  value={value.send_time}
                  required
                  onChange={(event) => {
                    setValue({ ...value, send_time: event.target.value });
                    setSaved(false);
                  }}
                  className="ml-3 min-h-11 rounded-sm border border-muted bg-canvas px-3"
                />
              </label>
              <label className="block text-sm text-ink">
                주간 요약 요일
                <select
                  value={value.weekly_day}
                  onChange={(event) => {
                    setValue({ ...value, weekly_day: Number(event.target.value) });
                    setSaved(false);
                  }}
                  className="ml-3 min-h-11 rounded-sm border border-muted bg-canvas px-3"
                >
                  {['월', '화', '수', '목', '금', '토', '일'].map((day, index) => (
                    <option key={day} value={index}>
                      {day}요일
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm text-ink">
                주간 요약 대상
                <select
                  value={value.weekly_target_id ?? ''}
                  required={
                    value.weekly_enabled &&
                    (!original?.weekly_enabled ||
                      value.weekly_target_id !== original.weekly_target_id)
                  }
                  onChange={(event) => {
                    setValue({ ...value, weekly_target_id: event.target.value || null });
                    setSaved(false);
                  }}
                  className="mt-1 block min-h-11 w-full max-w-full rounded-sm border border-muted bg-canvas px-3"
                >
                  <option value="">선택하세요</option>
                  {targets == null && value.weekly_target_id && (
                    <option value={value.weekly_target_id}>저장된 대상</option>
                  )}
                  {(targets ?? [])
                    .filter((target) => target.is_enabled && target.last_verified_at)
                    .map((target) => (
                      <option key={target.id} value={target.id}>
                        {[
                          target.telegram_label || target.title_snapshot,
                          target.telegram_chat_id,
                          target.telegram_message_thread_id &&
                            '주제 ' + target.telegram_message_thread_id,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </option>
                    ))}
                </select>
              </label>
            </fieldset>
            <button
              type="submit"
              {...pendingProps(busy)}
              className={buttonClassName({ size: 'sm' })}
            >
              {busy ? '저장 중…' : '알림 설정 저장'}
            </button>
            {saved && (
              <p role="status" className="text-sm text-ink">
                알림 설정을 저장했습니다.
              </p>
            )}
          </form>
        ) : (
          !loadError && <p className="text-sm text-muted">불러오는 중…</p>
        )}
      </SettingsSection>
      <SettingsSection title="발송 결과">
        <TelegramNotificationHistory targets={targets ?? []} />
      </SettingsSection>
    </>
  );
}
