'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { publicErrorText } from '@/lib/errorText';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Send, Star, Trash2 } from 'lucide-react';
import { ApiError, telegramApi } from '@pinvi/api-client';
import type { TelegramTarget } from '@pinvi/schemas';
import { TelegramNotificationHistory } from './TelegramNotificationHistory';
import { LoadFailure } from '@/components/app/LoadFailure';
import { apiClient } from '@/lib/api';
import { pendingProps } from '@kor-travel/ui/pending';
import { PendingIcon } from '@/components/PendingIcon';

function targetName(target: TelegramTarget): string {
  return target.telegram_label || target.title_snapshot || target.telegram_chat_id;
}

function LinkedTargetRow({
  target,
  busy,
  onUnlink,
}: {
  target: TelegramTarget;
  busy: boolean;
  onUnlink: (targetId: string) => Promise<void>;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-hairline px-3 py-2 text-sm">
      <span className="flex items-center gap-2 text-ink">
        {target.is_default && <Star className="h-3.5 w-3.5 text-primary" aria-label="기본" />}
        <span className="font-medium">{targetName(target)}</span>
        <span className="font-mono text-xs text-muted">{target.telegram_chat_id}</span>
      </span>
      <button
        type="button"
        onClick={() => void onUnlink(target.id)}
        {...pendingProps(busy)}
        aria-label={`${targetName(target)} 연결 해제`}
        className="inline-flex h-7 items-center gap-1 rounded-sm border border-hairline px-2 text-xs font-semibold text-muted hover:bg-error-bg hover:text-error-text disabled:opacity-50 aria-disabled:cursor-wait"
        data-testid={`trip-telegram-unlink-${target.telegram_chat_id}`}
      >
        <PendingIcon pending={busy} icon={Trash2} className="h-3.5 w-3.5" />
        해제
      </button>
    </li>
  );
}

export interface TripTelegramTargetsProps {
  tripId: string;
  dayIndexes?: number[];
}

function SendItinerary({
  tripId,
  dayIndexes,
  linked,
  onError,
}: {
  tripId: string;
  dayIndexes: number[];
  linked: TelegramTarget[];
  onError: (message: string | null) => void;
}) {
  const [scopeDay, setScopeDay] = useState('');
  const [sending, setSending] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const request = useRef<{ scope: string; id: string } | null>(null);
  const send = async () => {
    setSending(true);
    onError(null);
    if (request.current?.scope !== `${tripId}:${scopeDay}`)
      request.current = { scope: `${tripId}:${scopeDay}`, id: crypto.randomUUID() };
    try {
      await telegramApi(apiClient).sendItinerary(
        tripId,
        request.current.id,
        scopeDay ? Number(scopeDay) : undefined,
      );
      request.current = null;
      setRefreshKey((key) => key + 1);
    } catch (err) {
      onError(
        publicErrorText(err, '전송 요청에 실패했습니다. 다시 누르면 같은 요청으로 재시도합니다.'),
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-end gap-2 border-t border-hairline pt-3">
        <label className="text-sm text-ink">
          보낼 일정
          <select
            value={scopeDay}
            onChange={(event) => setScopeDay(event.target.value)}
            disabled={sending}
            className="ml-2 min-h-11 rounded-sm border border-muted bg-canvas px-3"
          >
            <option value="">여행 전체</option>
            {dayIndexes.map((index) => (
              <option key={index} value={index}>
                {index}일차
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => void send()}
          disabled={
            !sending && !linked.some((target) => target.is_enabled && target.last_verified_at)
          }
          {...pendingProps(sending)}
          className="focus-ring min-h-11 rounded-sm bg-cta px-3 text-sm font-semibold text-on-primary hover:bg-cta-hover disabled:opacity-50 aria-disabled:cursor-wait"
          data-testid="telegram-send-itinerary"
        >
          {sending ? '요청 중…' : '알람으로 보내기'}
        </button>
      </div>
      <p className="text-xs text-muted">
        연결된 활성·검증 대상에 장소·시각·메모 요약을 보냅니다. 그룹의 다른 사람도 내용을 볼 수
        있습니다.
      </p>
      <TelegramNotificationHistory tripId={tripId} refreshKey={refreshKey} targets={linked} />
    </>
  );
}

/** 등록된 대상 가운데 이 여행에 연결할 것을 고른다. */
function LinkTargetForm({
  registered,
  linkable,
  atLimit,
  selected,
  busy,
  onSelect,
  onLink,
}: {
  registered: boolean;
  linkable: TelegramTarget[];
  atLimit: boolean;
  selected: string;
  busy: boolean;
  onSelect: (targetId: string) => void;
  onLink: () => Promise<void>;
}) {
  if (!registered)
    return (
      <p className="rounded-sm bg-surface-soft px-3 py-2 text-xs text-muted">
        등록된 Telegram 대상이 없습니다. 먼저 설정에서 대상을 등록하세요.
      </p>
    );
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label htmlFor="trip-telegram-select" className="text-xs font-semibold text-ink">
        대상 선택
        <select
          id="trip-telegram-select"
          value={selected}
          onChange={(event) => onSelect(event.target.value)}
          disabled={atLimit || linkable.length === 0}
          className="mt-1 block min-h-11 min-w-48 rounded-sm border border-muted px-2 text-base font-normal text-ink focus-ring disabled:opacity-50"
          data-testid="trip-telegram-select"
        >
          <option value="">{linkable.length === 0 ? '연결 가능한 대상 없음' : '선택하세요'}</option>
          {linkable.map((t) => (
            <option key={t.id} value={t.id}>
              {targetName(t)}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        onClick={() => void onLink()}
        disabled={!busy && (!selected || atLimit)}
        {...pendingProps(busy)}
        className="inline-flex min-h-11 items-center gap-1 rounded-sm bg-cta px-3 text-sm font-semibold text-on-primary hover:bg-cta-hover disabled:opacity-50 aria-disabled:cursor-wait"
        data-testid="trip-telegram-link"
      >
        {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        연결
      </button>
      {atLimit && <span className="text-xs text-muted">최대 3개 연결됨</span>}
    </div>
  );
}

export function TripTelegramTargets({ tripId, dayIndexes = [] }: TripTelegramTargetsProps) {
  const [all, setAll] = useState<TelegramTarget[] | null>(null);
  const [linked, setLinked] = useState<TelegramTarget[]>([]);
  const [selected, setSelected] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const api = telegramApi(apiClient);
      const [allTargets, tripTargets] = await Promise.all([
        api.listTargets(),
        api.listTripTargets(tripId),
      ]);
      setAll(allTargets);
      setLinked(tripTargets);
      setLoadError(null);
    } catch (err) {
      setLoadError(publicErrorText(err, '알림 대상을 불러오지 못했습니다.'));
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  const linkedIds = new Set(linked.map((t) => t.id));
  const linkable = (all ?? []).filter((t) => !linkedIds.has(t.id));
  const atLimit = linked.length >= 3;

  const link = async () => {
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      await telegramApi(apiClient).linkTripTarget(tripId, selected);
      setSelected('');
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'MAX_TARGETS_REACHED') {
        setError('여행당 최대 3개 대상까지 연결할 수 있습니다.');
      } else {
        setError(publicErrorText(err, '연결에 실패했습니다.'));
      }
    } finally {
      setBusy(false);
    }
  };

  const unlink = async (targetId: string) => {
    setBusyId(targetId);
    setError(null);
    try {
      await telegramApi(apiClient).unlinkTripTarget(tripId, targetId);
      await load();
    } catch (err) {
      setError(publicErrorText(err, '연결 해제에 실패했습니다.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section
      className="space-y-3 rounded-sm border border-hairline bg-canvas p-4"
      aria-label="Telegram 알림 대상"
      data-testid="trip-telegram-targets"
    >
      <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
        <Send className="h-4 w-4 text-primary" aria-hidden="true" />
        Telegram 알림 대상
      </h2>
      <p className="text-xs text-muted">
        이 여행의 알림을 받을 대상을 연결합니다(최대 3개). 대상 등록은{' '}
        <Link href="/settings/telegram" className="text-primary underline">
          설정 &gt; Telegram 알림
        </Link>
        에서 합니다.
      </p>

      {error && (
        <p
          role="alert"
          className="rounded-sm bg-error-bg px-3 py-2 text-xs text-error-text"
          data-testid="trip-telegram-error"
        >
          <ErrorText>{error}</ErrorText>
        </p>
      )}

      {loadError && (
        <LoadFailure message={loadError} onRetry={load} testId="trip-telegram-load-error" />
      )}

      {loading ? (
        <p className="flex items-center gap-2 text-sm text-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          불러오는 중…
        </p>
      ) : (
        <>
          {all != null && (
            <LinkTargetForm
              registered={all.length > 0}
              linkable={linkable}
              atLimit={atLimit}
              selected={selected}
              busy={busy}
              onSelect={setSelected}
              onLink={link}
            />
          )}

          {linked.length > 0 && (
            <ul className="space-y-1" data-testid="trip-telegram-list">
              {linked.map((t) => (
                <LinkedTargetRow key={t.id} target={t} busy={busyId === t.id} onUnlink={unlink} />
              ))}
            </ul>
          )}
        </>
      )}
      {!loading && (
        <SendItinerary tripId={tripId} dayIndexes={dayIndexes} linked={linked} onError={setError} />
      )}
    </section>
  );
}
