import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@pinvi/api-client';
import { isCarCardDay } from '@pinvi/domain';
import type { MyCar, TripViewDay } from '@pinvi/schemas';
import { api } from './api';
import { useAuth } from './auth';

/** 사람마다 칸이 다르다. 계정을 바꿔도 앞 사람의 차가 보이지 않는다. */
export type CarKey = readonly ['my-car', string | undefined];
const useCarKey = (): CarKey => ['my-car', useAuth().user?.user_id];

/** 1분마다 바뀌는 지금. "오늘"과 "어제"가 날이 바뀌면 따라간다. */
export function useMinute(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** 내 차. 더는 허용하지 않는 계정이면 null이고 앞에서 읽은 차도 남기지 않는다. */
export function useCarQuery(options: {
  enabled: boolean;
  staleTime?: number;
  /** 조용히 실패한 읽기를 다시 할 간격. */
  retryEvery?: number;
}) {
  const { enabled, staleTime, retryEvery } = options;
  return useQuery<MyCar | null>({
    queryKey: useCarKey(),
    queryFn: () =>
      api.car.get().catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }),
    enabled,
    staleTime,
    refetchInterval: ({ state }) => (retryEvery && state.status === 'error' ? retryEvery : false),
  });
}

/** 내 차를 바꾸는 동작이 함께 쓰는 규칙. 답은 동작을 시작한 사람의 칸에만 넣는다. */
export function useCarStore() {
  const client = useQueryClient();
  const key = useCarKey();
  return {
    onMutate: (): CarKey => key,
    onError: (error: unknown, _: unknown, startedBy: CarKey | undefined) => {
      // 404는 계정이나 연결이 바뀐 것이고, 429는 다른 곳에서 방금 읽은 것이다. 서버의 값을 다시 가져온다.
      if (startedBy && error instanceof ApiError && [404, 429].includes(error.status))
        void client.invalidateQueries({ queryKey: startedBy, exact: true });
    },
    /** 답을 넣을 칸이 있는가. 그 사이 로그아웃했으면 없다. 먼저 시작한 읽기가 답을 덮지 않게 멈춘다. */
    takeSlot: async (startedBy: CarKey): Promise<boolean> => {
      const filter = { queryKey: startedBy, exact: true };
      if (!client.getQueryCache().find(filter)) return false;
      await client.cancelQueries(filter);
      return true;
    },
  };
}

/** 여행 당일이나 전날인 날이 있을 때만 읽는다. 실패해도 일정은 그대로 둔다. */
export function useTripCar(days: readonly TripViewDay[], now: number): MyCar | undefined {
  const { user } = useAuth();
  const needed = user?.my_car === true && days.some((day) => isCarCardDay(day, now));
  const query = useCarQuery({ enabled: needed, staleTime: 60_000, retryEvery: 30_000 });
  return needed ? (query.data ?? undefined) : undefined;
}
