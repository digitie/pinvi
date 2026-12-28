import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { uuid } from 'expo';
import { ApiError } from '@pinvi/api-client';
import { api } from './api';

type Delivery = {
  userId: string;
  tripId: string;
  day?: number;
  digest: string;
  ids: string[];
  scope: string;
};
type Attempt = { id: string; status: 'pending' | 'uncertain' | 'accepted' };
type DeliveryState = {
  attempts: Record<string, Attempt>;
  conflict?: string;
};

function conflictKind(error: unknown) {
  if (!(error instanceof ApiError) || error.status !== 409) return;
  if (error.code === 'TELEGRAM_CONTENT_CHANGED') return 'preview';
  if (error.code === 'TELEGRAM_TARGETS_CHANGED') return 'tripTargets';
}

// 미리보기 수명과 분리한다. 본문은 보관하지 않고 로그아웃 시 QueryClient와 함께 비운다.
export function useTelegramDelivery({ userId, tripId, day, digest, ids, scope }: Delivery) {
  const client = useQueryClient();
  const key = ['telegram', userId, 'delivery', tripId, day ?? null] as const;
  const { data } = useQuery<DeliveryState>({ queryKey: key, queryFn: skipToken, gcTime: Infinity });
  const pending = (id: string) =>
    client.getQueryData<DeliveryState>(key)?.attempts[scope]?.id === id;

  function settle(id: string, status: Attempt['status']) {
    client.setQueryData<DeliveryState>(key, (previous) => {
      if (previous?.attempts[scope]?.id !== id) return previous;
      return { ...previous, attempts: { ...previous.attempts, [scope]: { id, status } } };
    });
  }

  const send = useMutation({
    retry: false,
    networkMode: 'always',
    mutationFn: async (id: string) => {
      if (!pending(id)) return;
      await api.telegram.sendItinerary(tripId, id, day, ids, digest);
    },
    onSuccess: (_, id) => {
      settle(id, 'accepted');
      return client.invalidateQueries({ queryKey: ['telegram', userId, 'notifications'] });
    },
    onError: async (error, id) => {
      if (!pending(id)) return;
      const kind = conflictKind(error);
      if (!kind) {
        // 응답 유실 시 서버가 이미 접수했을 수 있으므로 다음 확인에서도 같은 ID를 쓴다.
        settle(id, 'uncertain');
        return;
      }
      const conflict =
        kind === 'preview'
          ? '일정이 바뀌어 보내지 않았습니다. 새 미리보기를 다시 확인하세요.'
          : '받는 대화방이 바뀌어 보내지 않았습니다. 수신 대상을 다시 확인하세요.';
      const queryKey =
        kind === 'preview'
          ? ['telegram', userId, kind, tripId, day]
          : ['telegram', userId, kind, tripId];
      // 갱신 중에는 이전 확인으로 재전송하지 못하게 잠금을 유지한다.
      await client.invalidateQueries({ queryKey, exact: true });
      client.setQueryData<DeliveryState>(key, (previous) => {
        if (previous?.attempts[scope]?.id !== id) return previous;
        const attempts = { ...previous.attempts };
        delete attempts[scope];
        return { attempts, conflict };
      });
    },
  });
  function submit() {
    // 렌더 사이의 연속 탭과 다른 화면에서의 재진입도 동기적으로 차단한다.
    const previous = client.getQueryData<DeliveryState>(key);
    const attempt = previous?.attempts[scope];
    if (attempt && attempt.status !== 'uncertain') return;
    const id = attempt?.id ?? uuid.v4();
    client.setQueryData<DeliveryState>(key, {
      attempts: { ...previous?.attempts, [scope]: { id, status: 'pending' } },
    });
    send.mutate(id);
  }
  return {
    submit,
    status: data?.attempts[scope]?.status,
    conflict: data?.conflict,
    error: send.error,
  };
}
