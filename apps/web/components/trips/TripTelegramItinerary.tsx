'use client';

import { LoadFailure } from '@/components/app/LoadFailure';
import { PendingIcon } from '@/components/PendingIcon';
import { apiClient } from '@/lib/api';
import { publicErrorText } from '@/lib/errorText';
import { telegramApi } from '@pinvi/api-client';
import type { TelegramItineraryPreview, TelegramTarget } from '@pinvi/schemas';
import { Send } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { targetName } from './tripTelegramTarget';
import type { TripTelegramTargetsProps } from './TripTelegramTargets';

interface ItineraryProps extends TripTelegramTargetsProps {
  recipients: TelegramTarget[];
  sending: boolean;
  editing: boolean;
  revision: number;
  onSend: (digest: string, day?: number) => void;
}

export function TripTelegramItinerary(props: ItineraryProps) {
  const [day, setDay] = useState<number>();
  const [indexes, setIndexes] = useState<number[]>(props.dayIndexes ?? []);
  return (
    <div className="space-y-4">
      <fieldset className="min-w-0 space-y-2">
        <legend className="text-sm font-bold">보낼 일정</legend>
        <div className="flex gap-1 overflow-x-auto rounded-xl bg-surface-strong p-1">
          {[undefined, ...indexes].map((index) => (
            <button
              key={index ?? 'all'}
              type="button"
              aria-pressed={day === index}
              onClick={() => setDay(index)}
              className="focus-ring min-h-10 flex-1 rounded-lg px-3 text-sm font-semibold whitespace-nowrap text-muted aria-pressed:bg-canvas aria-pressed:text-ink aria-pressed:shadow-card"
            >
              {index === undefined ? '여행 전체' : `${index}일차`}
            </button>
          ))}
        </div>
      </fieldset>
      {/* 일차를 바꾸거나 서버가 변경을 감지하면 이전 본문과 확인 상태를 즉시 버린다. */}
      <MessagePreview
        key={`${day ?? 'all'}:${props.revision}`}
        {...props}
        day={day}
        onIndexes={setIndexes}
      />
    </div>
  );
}

function MessagePreview({
  tripId,
  day,
  onIndexes,
  recipients,
  editing,
  sending,
  onSend,
  revision,
}: ItineraryProps & { day?: number; onIndexes: (indexes: number[]) => void }) {
  const [preview, setPreview] = useState<TelegramItineraryPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    try {
      const data = await telegramApi(apiClient).previewItinerary(tripId, day, { signal });
      if (signal.aborted) return;
      setPreview(data);
      onIndexes(data.day_indexes);
      setError(null);
    } catch (err) {
      if (!signal.aborted) setError(publicErrorText(err, '일정 미리보기를 불러오지 못했습니다.'));
    }
  }, [tripId, day, onIndexes]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => {
      clearTimeout(timer);
      pending.current?.abort();
    };
  }, [load]);

  const ready =
    preview &&
    preview.day_indexes.length > 0 &&
    (day === undefined || preview.day_indexes.includes(day));
  return (
    <>
      {error ? (
        <LoadFailure message={error} onRetry={load} />
      ) : !preview ? (
        <p className="text-sm text-muted">일정 미리보기를 불러오는 중…</p>
      ) : !ready ? (
        <p className="text-sm text-muted">보낼 일정이 없습니다.</p>
      ) : (
        <section
          className="space-y-3 rounded-xl bg-surface-soft p-4 text-sm"
          aria-label="보낼 일정 미리보기"
        >
          <p className="leading-relaxed whitespace-pre-wrap wrap-anywhere">{preview.message}</p>
          {revision > 0 && (
            <label className="flex min-h-12 items-center gap-2 border-t border-hairline pt-3 font-semibold">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
              />
              변경된 일정과 메모를 확인했습니다
            </label>
          )}
        </section>
      )}
      <p className="text-xs leading-relaxed text-muted wrap-anywhere">
        {editing
          ? '대화방 연결을 완료하거나 선택을 취소하세요.'
          : `${recipients.map(targetName).join(', ')} · 총 ${recipients.length}곳에 장소와 시각, 메모 요약을 보냅니다.`}
      </p>
      <button
        type="button"
        disabled={
          sending || editing || !ready || (revision > 0 && !confirmed) || !recipients.length
        }
        aria-busy={sending}
        onClick={() => preview && onSend(preview.content_digest, day)}
        data-testid="telegram-send-itinerary"
        className="focus-ring flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-cta text-base font-bold text-on-primary hover:bg-cta-hover disabled:bg-primary-disabled disabled:text-cta-hover"
      >
        <PendingIcon pending={sending} icon={Send} className="size-4" />
        {sending ? '요청 중…' : '지금 보내기'}
      </button>
    </>
  );
}
