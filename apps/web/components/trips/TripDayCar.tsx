'use client';

import { ApiError, myCarApi } from '@pinvi/api-client';
import { carDayCard, isCarCardDay } from '@pinvi/domain';
import type { MyCar, TripViewDay } from '@pinvi/schemas';
import { BatteryLow, CarFront, Fuel, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { buttonClassName } from '@/components/ui/button-styles';
import { sharedApiClient } from '@/lib/api';
import { retryRead } from '@/lib/retryRead';
import { useNowTick } from '@/lib/useNowTick';

/**
 * 여행 당일이나 전날인 날이 있을 때만 읽고, 이 탭으로 돌아오면 다시 읽는다. 실패해도 일정은 그대로 둔다.
 * 다른 탭에서 로그아웃했거나 계정을 바꿨으면 앞 사람의 차를 지운다.
 */
export function useTripCar(allowed: boolean, days: readonly TripViewDay[]): MyCar | null {
  const [openedAt] = useState(() => Date.now());
  const needed = allowed && days.some((day) => isCarCardDay(day, openedAt));
  const [car, setCar] = useState<MyCar | null>(null);
  useEffect(() => {
    if (!needed) return;
    const controller = new AbortController();
    const { signal } = controller;
    const read = () => {
      if (document.visibilityState !== 'visible') return;
      retryRead(() => myCarApi(sharedApiClient).get({ signal }), signal)
        .then((next) => {
          if (!signal.aborted) setCar(next);
        })
        .catch((err: unknown) => {
          if (err instanceof ApiError && (err.status === 401 || err.status === 404)) setCar(null);
        });
    };
    read();
    document.addEventListener('visibilitychange', read);
    return () => {
      controller.abort();
      document.removeEventListener('visibilitychange', read);
    };
  }, [needed]);
  return needed ? car : null;
}

/** 그날 장소 목록 위의 차 카드. */
export function TripDayCar({
  car,
  day,
  onFind,
}: {
  car: MyCar;
  day: TripViewDay;
  onFind: (target: 'ev' | 'fuel') => void;
}) {
  const card = carDayCard(car, day, useNowTick(60_000));
  if (!card) return null;
  const short = card.tone === 'short';
  const Icon = !short ? CarFront : card.action?.target === 'fuel' ? Fuel : BatteryLow;
  const ActionIcon = card.action?.target === 'ev' ? Zap : Fuel;
  return (
    <section
      aria-label="내 차"
      data-testid="trip-day-car"
      data-tone={card.tone}
      className={`flex items-start gap-3 rounded-lg p-3 ${short ? 'bg-warning-bg' : 'border border-hairline bg-canvas'}`}
    >
      <span
        aria-hidden
        className={`flex size-10 shrink-0 items-center justify-center rounded-md ${short ? 'bg-canvas text-warning-text' : 'bg-primary-tint text-cta'}`}
      >
        <Icon className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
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
