'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { LoadFailure } from '@/components/app/LoadFailure';
import { apiClient } from '@/lib/api';
import { publicErrorText } from '@/lib/errorText';
import { ApiError, telegramApi } from '@pinvi/api-client';
import type { TelegramTarget, TelegramTargetCreate } from '@pinvi/schemas';
import { Send } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { TelegramNotificationHistory } from './TelegramNotificationHistory';
import { TripTelegramDaily } from './TripTelegramDaily';
import { TripTelegramItinerary } from './TripTelegramItinerary';
import { canReceive, targetName, tripTargetLimit } from './tripTelegramTarget';
import { TripTelegramRecipients } from './TripTelegramRecipients';

export interface TripTelegramTargetsProps {
  tripId: string;
  dayIndexes?: number[];
  tripTitle?: string;
  startDate?: string | null;
  endDate?: string | null;
}

type Targets = { all: TelegramTarget[]; linked: TelegramTarget[] };

function TripTelegramPanel(props: TripTelegramTargetsProps) {
  const { tripId } = props;
  const [targets, setTargets] = useState<Targets | null>(null);
  const [selected, setSelected] = useState('');
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<'link' | 'unlink' | 'send' | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewRevision, setPreviewRevision] = useState(0);
  const [receipt, setReceipt] = useState({ count: 0, message: '' });
  const request = useRef<{ scope: string; id: string } | null>(null);

  const load = useCallback(async () => {
    const api = telegramApi(apiClient);
    try {
      const [all, linked] = await Promise.all([api.listTargets(), api.listTripTargets(tripId)]);
      setTargets({ all, linked });
      setSelected('');
      setAdding(false);
      setLoadError(null);
    } catch (err) {
      setLoadError(publicErrorText(err, '알림 대상을 불러오지 못했습니다.'));
    }
  }, [tripId]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  const recipients = targets?.linked.filter(canReceive) ?? [];
  const editing = Boolean(selected || adding);

  async function connect(input: string | TelegramTargetCreate) {
    if (!targets || busy || targets.linked.length >= tripTargetLimit) return;
    const api = telegramApi(apiClient);
    setBusy('link');
    setError(null);
    let created = false;
    try {
      const target =
        typeof input === 'string'
          ? targets.all.find((item) => item.id === input)
          : await api.createTarget(input);
      created = typeof input !== 'string';
      if (!target || !canReceive(target)) {
        setError('활성 상태이며 검증된 대화방만 연결할 수 있습니다.');
      } else {
        await api.linkTripTarget(tripId, target.id);
      }
    } catch (err) {
      const message =
        err instanceof ApiError && err.code === 'MAX_TARGETS_REACHED'
          ? '여행당 최대 3개 대화방까지 연결할 수 있습니다.'
          : publicErrorText(err, '연결에 실패했습니다.');
      setError(
        created ? `대화방은 등록됐습니다. 여행 연결 상태를 확인하세요. ${message}` : message,
      );
    } finally {
      if (typeof input === 'string' || created) await load();
      setBusy(null);
    }
  }

  async function unlink(id: string) {
    if (busy) return;
    setBusy('unlink');
    setError(null);
    try {
      await telegramApi(apiClient).unlinkTripTarget(tripId, id);
    } catch (err) {
      setError(publicErrorText(err, '연결 해제에 실패했습니다.'));
    } finally {
      await load();
      setBusy(null);
    }
  }

  async function send(digest: string, day?: number) {
    if (busy || editing || !targets || !recipients.length) return;
    setBusy('send');
    setError(null);
    try {
      // 사용자가 본 목록으로 고정한다. 서버가 여행 잠금 안에서 실제 수신자와 대조한다.
      const ids = [...new Set(recipients.map((target) => target.id))].sort();
      const scope = `${day ?? 'all'}:${ids.join(',')}:${digest}`;
      if (request.current?.scope !== scope) request.current = { scope, id: crypto.randomUUID() };
      const result = await telegramApi(apiClient).sendItinerary(
        tripId,
        request.current.id,
        day,
        ids,
        digest,
      );
      request.current = null;
      const names = result.deliveries.map((delivery) => {
        const target = targets.all.find((item) => item.id === delivery.target_id);
        return target ? targetName(target) : '목록에 없는 대화방';
      });
      const range = day === undefined ? '여행 전체' : `${day}일차`;
      setReceipt((previous) => ({
        count: previous.count + 1,
        message: `${range} 전송 요청을 접수했습니다. 받는 대화방 · ${names.join(', ')}`,
      }));
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.status === 409 &&
        err.code === 'TELEGRAM_CONTENT_CHANGED'
      ) {
        request.current = null;
        setError('일정이 바뀌어 보내지 않았습니다. 새 미리보기에서 시각과 메모를 다시 확인하세요.');
        setPreviewRevision((value) => value + 1);
        return;
      }
      if (
        err instanceof ApiError &&
        err.status === 409 &&
        err.code === 'TELEGRAM_TARGETS_CHANGED'
      ) {
        request.current = null;
        setError('받는 대화방이 바뀌어 보내지 않았습니다. 목록을 확인하고 다시 보내세요.');
        await load();
        return;
      }
      setError(
        publicErrorText(err, '전송 요청에 실패했습니다. 전송 이력을 확인한 뒤 다시 시도하세요.'),
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <section
      className="space-y-5 border-t border-hairline pt-5 text-ink"
      aria-label="Telegram 알림 대상"
      data-testid="trip-telegram-targets"
    >
      <h2
        className="flex items-center gap-3 text-xl font-bold tracking-tight"
        aria-label="Telegram 알림 대상"
      >
        <Send className="size-5" aria-hidden="true" />
        Telegram으로 보내기
      </h2>
      {loadError ? (
        <LoadFailure message={loadError} onRetry={load} testId="trip-telegram-load-error" />
      ) : !targets ? (
        <p className="text-sm text-muted">불러오는 중…</p>
      ) : (
        <fieldset className="min-w-0 space-y-4" disabled={busy !== null} aria-busy={busy !== null}>
          <TripTelegramRecipients
            {...targets}
            selected={selected}
            adding={adding}
            connecting={busy === 'link'}
            onSelect={setSelected}
            onAdd={setAdding}
            onConnect={connect}
            onUnlink={unlink}
          />
          {recipients.length > 0 && (
            <TripTelegramItinerary
              revision={previewRevision}
              {...props}
              recipients={recipients}
              sending={busy === 'send'}
              editing={editing}
              onSend={send}
            />
          )}
          {error && (
            <p
              role="alert"
              data-testid="trip-telegram-error"
              className="rounded-sm bg-error-bg p-3 text-sm text-error-text"
            >
              <ErrorText>{error}</ErrorText>
            </p>
          )}
          {receipt.message && !error && (
            <p role="status" className="text-sm text-ink wrap-anywhere">
              {receipt.message}
            </p>
          )}
          <TripTelegramDaily canEnable={recipients.length > 0 && !editing} />
        </fieldset>
      )}
      <TelegramNotificationHistory
        collapsible
        tripId={tripId}
        targets={targets?.all}
        refreshKey={receipt.count}
      />
    </section>
  );
}

export function TripTelegramTargets(props: TripTelegramTargetsProps) {
  return <TripTelegramPanel key={props.tripId} {...props} />;
}
