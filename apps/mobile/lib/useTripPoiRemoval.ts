import { ApiError, queryKeys } from '@pinvi/api-client';
import { friendlyErrorText } from '@pinvi/domain';
import type { TripView } from '@pinvi/schemas';
import { onlineManager, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { Alert } from 'react-native';
import { api } from './api';
import { useAuth } from './auth';
import { confirmDestructive } from './confirm';
import { tripAccess } from './invites';

type Visit = { id: string; version: number; day: number; ordinal: number; title: string };

function findVisit(
  view: TripView | undefined,
  id: string,
  userId: string | undefined,
): Visit | null {
  if (!view || !userId || !tripAccess(view, userId).editable) return null;
  for (const day of view.days) {
    const index = day.pois.findIndex((p) => p.poi_id === id);
    const poi = day.pois[index];
    if (poi)
      return {
        id,
        version: poi.version,
        day: day.day_index,
        ordinal: index + 1,
        title: poi.title || '제목 없는 장소',
      };
  }
  return null;
}

// A failed background refresh must not replace the schedule on transient network errors.
export function tripReadBlocked(error: unknown) {
  return error instanceof ApiError && [401, 403, 404, 410].includes(error.status);
}

export function useTripPoiRemoval(tripId: string, onRemoved?: (id: string) => void) {
  const { user } = useAuth();
  const userId = user?.user_id;
  const client = useQueryClient();
  const detail = queryKeys.trips.detail(tripId);
  const busy = useRef(false);
  const removal = useMutation({
    mutationFn: ({ id, version }: Visit) => api.pois.delete(tripId, id, version),
    // 오프라인의 삭제 확인은 재접속 뒤 실행하지 않는다.
    networkMode: 'always',
    retry: false,
    onSuccess: async (_, { id }) => {
      await client.cancelQueries({ queryKey: detail, exact: true });
      client.setQueryData<TripView>(
        detail,
        (current) =>
          current && {
            ...current,
            days: current.days.map((day) => ({
              ...day,
              pois: day.pois.filter((p) => p.poi_id !== id),
            })),
          },
      );
      onRemoved?.(id);
      await Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.trips.all() }),
        client.invalidateQueries({ queryKey: ['my-files', userId] }),
        client.invalidateQueries({ queryKey: ['trip-attachments', userId, tripId] }),
      ]);
    },
    onError: async (error) => {
      const conflict = error instanceof ApiError && [409, 412].includes(error.status);
      if (conflict || tripReadBlocked(error)) {
        await client.invalidateQueries({ queryKey: detail, exact: true });
      }
      if (conflict) Alert.alert('일정이 변경됐어요', '장소와 날짜를 다시 확인해 주세요.');
      else Alert.alert('삭제 실패', friendlyErrorText(error));
    },
    onSettled: () => {
      busy.current = false;
    },
  });

  function ask(id: string, isMoving?: () => boolean) {
    const current = () => findVisit(client.getQueryData<TripView>(detail), id, userId);
    const visit = current();
    if (busy.current || isMoving?.() || !visit) return;
    confirmDestructive({
      title: '일정에서 삭제',
      message:
        visit.day +
        '일차 ' +
        visit.ordinal +
        '번째 ‘' +
        visit.title +
        '’ 방문을 삭제할까요? 이 일정의 메모와 첨부 파일도 보이지 않게 되며 되돌릴 수 없습니다. 원본 장소와 다른 방문은 그대로 남습니다.',
      confirmLabel: '삭제',
      onConfirm: () => {
        if (busy.current || isMoving?.()) return;
        if (!onlineManager.isOnline()) {
          Alert.alert('오프라인 상태예요', '인터넷 연결 후 다시 삭제해 주세요.');
          return;
        }
        const latest = current();
        if (
          !latest ||
          latest.day !== visit.day ||
          latest.ordinal !== visit.ordinal ||
          latest.version !== visit.version ||
          latest.title !== visit.title
        ) {
          Alert.alert('일정이 변경됐어요', '장소와 날짜를 다시 확인해 주세요.');
          return;
        }
        busy.current = true;
        removal.mutate(visit);
      },
    });
  }

  return { ask, pending: removal.isPending, pendingId: removal.variables?.id };
}
