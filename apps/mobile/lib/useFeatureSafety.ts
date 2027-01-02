import { useQuery } from '@tanstack/react-query';
import { ApiError, featureApi } from '@pinvi/api-client';
import { SAFETY_FAILED_TEXT, WILDFIRE_UNREAD_TEXT } from '@pinvi/domain';
import { apiClient } from './api';

/** 꺼진 기능과 없는 장소는 404다. 확인하지 못한 것과 가른다. */
export const isOff = (error: unknown) => error instanceof ApiError && error.status === 404;

/** 장소의 "출발 전 확인". `unread`는 읽지 못한 것을 알리는 말이다. `featureId`가 null이면 부르지 않는다. */
export function useFeatureSafety(featureId: string | null) {
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['feature', 'safety', featureId],
    queryFn: ({ signal }) => featureApi(apiClient).safety(featureId!, { signal }),
    enabled: featureId !== null,
    // 산불위험예보를 읽지 못한 답은 다시 쓰지 않는다.
    staleTime: ({ state }) => (state.data?.wildfire_unread ? 0 : 5 * 60_000),
    retry: false,
  });
  const failed = error !== null && !isOff(error);
  const unread = failed ? SAFETY_FAILED_TEXT : data?.wildfire_unread ? WILDFIRE_UNREAD_TEXT : null;
  return {
    sections: data?.sections ?? [],
    unread,
    /** 이미 모두 읽은 답을 조용히 새로 읽는 것은 알리지 않는다. */
    loading: isFetching && (!data || unread !== null),
    retry: () => void refetch(),
  };
}
