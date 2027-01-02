import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { isCarCardDay } from '@pinvi/domain';
import type { MyCar, TripViewDay } from '@pinvi/schemas';
import { api } from './api';
import { useAuth } from './auth';

export const MY_CAR_KEY = ['my-car'] as const;

/** 1분마다 바뀌는 지금. "오늘"과 "어제"가 날이 바뀌면 따라간다. */
export function useMinute(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** 여행 당일이나 전날인 날이 있을 때만 읽는다. 실패해도 일정은 그대로 둔다. */
export function useTripCar(days: readonly TripViewDay[], now: number): MyCar | undefined {
  const { user } = useAuth();
  const needed = user?.my_car === true && days.some((day) => isCarCardDay(day, now));
  const query = useQuery({
    queryKey: MY_CAR_KEY,
    queryFn: () => api.car.get(),
    enabled: needed,
    retry: false,
    staleTime: 60_000,
  });
  return needed ? query.data : undefined;
}
