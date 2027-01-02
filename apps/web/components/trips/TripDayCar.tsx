'use client';

import { ApiError, authApi, myCarApi } from '@pinvi/api-client';
import { CAR_READING_POLL_MS, carDayCard, isCarCardDay } from '@pinvi/domain';
import type { AuthUser, MyCar, TripViewDay } from '@pinvi/schemas';
import { BatteryLow, CarFront, Fuel, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { buttonClassName } from '@/components/ui/button-styles';
import { sharedApiClient } from '@/lib/api';
import { retryRead } from '@/lib/retryRead';
import { useNowTick } from '@/lib/useNowTick';

/**
 * 차를 읽어 알리고, 이 탭으로 돌아오면 다시 읽는다. 실패하면 알리지 않아 보이던 카드가 그대로다. 다른 탭에서 계정을 바꾸거나
 * 로그아웃했으면 null을 알린다. 돌려준 함수를 부르면 멈추고, 그 뒤에 온 답은 버린다.
 */
function watchCar(owner: string, show: (car: MyCar | null) => void): () => void {
  let latest = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    latest.abort();
    clearTimeout(timer);
  };
  const load = async (returned: boolean) => {
    // 늦게 온 앞 요청의 답은 버린다.
    stop();
    latest = new AbortController();
    const { signal } = latest;
    try {
      if (returned) {
        const me = await retryRead(() => authApi(sharedApiClient).me(), signal);
        if (signal.aborted) return;
        if (me.user_id !== owner) return show(null);
      }
      const car = await retryRead(() => myCarApi(sharedApiClient).get({ signal }), signal);
      if (signal.aborted) return;
      show(car);
      // 다른 화면이 읽는 중이면 새 값이 올 때까지 다시 묻는다.
      if (car.reading) timer = setTimeout(() => void load(false), CAR_READING_POLL_MS);
    } catch (err) {
      const gone = err instanceof ApiError && (err.status === 401 || err.status === 404);
      if (!signal.aborted && gone) show(null);
    }
  };
  const back = () => {
    if (document.visibilityState === 'visible') void load(true);
  };
  void load(false);
  document.addEventListener('visibilitychange', back);
  return () => {
    stop();
    document.removeEventListener('visibilitychange', back);
  };
}

/** 여행 일정의 내 차. 여행 당일이나 전날인 날이 있을 때만 읽고, 날이 바뀌면 다시 읽는다. */
export function useTripCar(
  user: Pick<AuthUser, 'user_id' | 'my_car'> | null,
  days: readonly TripViewDay[],
): MyCar | null {
  const owner = user?.my_car ? user.user_id : null;
  const today = useToday(owner != null);
  const needed = days.some((day) => isCarCardDay(day, today)) ? owner : null;
  const [read, setRead] = useState<{ owner: string; car: MyCar } | null>(null);
  useEffect(() => {
    if (needed == null) return;
    return watchCar(needed, (car) => setRead(car && { owner: needed, car }));
  }, [needed, today]);
  return needed != null && read?.owner === needed ? read.car : null;
}

const DAY_MS = 86_400_000;
const KST_MS = 9 * 3_600_000;
const startOfToday = () => Math.floor((Date.now() + KST_MS) / DAY_MS) * DAY_MS - KST_MS;

/** 오늘이 시작한 시각(한국). 날이 바뀔 때만 바뀌어 화면을 분마다 다시 그리지 않는다. */
function useToday(enabled: boolean): number {
  const [today, setToday] = useState(startOfToday);
  useEffect(() => {
    if (!enabled) return;
    const check = () => setToday(startOfToday());
    const timer = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [enabled]);
  return today;
}

/** 그날 장소 목록 위의 차 카드. */
export function TripDayCar({
  car,
  day,
  days,
  onFind,
}: {
  car: MyCar;
  day: TripViewDay;
  days: readonly TripViewDay[];
  onFind: (target: 'ev' | 'fuel') => void;
}) {
  const card = carDayCard(car, day, days, useNowTick(60_000));
  if (!card) return null;
  const short = card.tone === 'short';
  const Icon = !short ? CarFront : card.action?.target === 'fuel' ? Fuel : BatteryLow;
  const ActionIcon = card.action?.target === 'ev' ? Zap : Fuel;
  return (
    <section
      aria-label="내 차"
      data-testid="trip-day-car"
      data-tone={card.tone}
      className={`flex flex-wrap items-start gap-3 rounded-lg p-3 ${short ? 'bg-warning-bg' : 'border border-hairline bg-canvas'}`}
    >
      <span
        aria-hidden
        className={`flex size-10 shrink-0 items-center justify-center rounded-md ${short ? 'bg-canvas text-warning-text' : 'bg-primary-tint text-cta'}`}
      >
        <Icon className="size-5" />
      </span>
      {/* 글자를 키워 좁아지면 아이콘 아래로 내려간다. */}
      <div className="min-w-[min(100%,9rem)] flex-1">
        <p className="m-0 text-base font-bold break-keep text-ink">{card.title}</p>
        {card.lines.map((line) => (
          <p key={line} className="m-0 text-sm break-keep wrap-anywhere text-body">
            {line}
          </p>
        ))}
        {card.action && (
          <button
            type="button"
            onClick={() => onFind(card.action!.target)}
            className={buttonClassName({
              variant: 'secondary',
              size: 'sm',
              className: 'mt-2 [--secondary-bg:var(--color-canvas)]',
            })}
          >
            <ActionIcon className="size-4" aria-hidden />
            {card.action.label}
          </button>
        )}
      </div>
    </section>
  );
}
