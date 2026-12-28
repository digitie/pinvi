'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { LoadFailure } from '@/components/app/LoadFailure';
import { apiClient } from '@/lib/api';
import { publicErrorText } from '@/lib/errorText';
import { telegramApi } from '@pinvi/api-client';
import type { TelegramPreferences } from '@pinvi/schemas';
import { useCallback, useEffect, useId, useState } from 'react';

export function TripTelegramDaily({ canEnable }: { canEnable: boolean }) {
  const description = useId();
  const [value, setValue] = useState<TelegramPreferences | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const load = useCallback(async () => {
    try {
      setValue(await telegramApi(apiClient).preferences());
      setError(null);
    } catch (err) {
      setError(publicErrorText(err, '매일 발송 설정을 불러오지 못했습니다.'));
    }
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  async function toggle() {
    if (!value || saving || (!canEnable && !value.daily_enabled)) return;
    setSaving(true);
    setError(null);
    try {
      setValue(
        await telegramApi(apiClient).patchPreferences({ daily_enabled: !value.daily_enabled }),
      );
    } catch (err) {
      setError(publicErrorText(err, '매일 발송 설정을 저장하지 못했습니다.'));
    } finally {
      setSaving(false);
    }
  }

  if (!value)
    return error ? (
      <LoadFailure message={error} onRetry={load} />
    ) : (
      <p className="text-sm text-muted">매일 발송 설정을 불러오는 중…</p>
    );

  return (
    <div className="space-y-1">
      <button
        type="button"
        role="switch"
        aria-checked={value.daily_enabled}
        aria-describedby={description}
        disabled={!value.daily_enabled && !canEnable}
        aria-disabled={saving || (!value.daily_enabled && !canEnable)}
        aria-busy={saving}
        onClick={() => void toggle()}
        className="focus-ring group flex min-h-11 w-full items-center justify-between gap-3 text-sm font-semibold disabled:opacity-60"
      >
        여행 중 매일 일정 보내기
        <span
          aria-hidden="true"
          className="flex h-6 w-10 shrink-0 items-center rounded-full bg-muted-soft p-0.5 group-aria-checked:bg-ink"
        >
          <span className="size-5 rounded-full bg-canvas shadow-card group-aria-checked:translate-x-4" />
        </span>
      </button>
      <p id={description} className="text-xs leading-relaxed text-muted">
        계정 전체에 적용됩니다. 매일 {value.send_time} (KST)에 내가 소유한 각 여행의 오늘·내일
        일정을 해당 여행에 연결된 모든 활성·검증 대화방에 보냅니다.
      </p>
      {error && (
        <p role="alert" className="text-sm text-error-text">
          <ErrorText>{error}</ErrorText>
        </p>
      )}
    </div>
  );
}
