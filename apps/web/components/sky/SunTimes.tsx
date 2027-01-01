'use client';

import { Sunrise, Sunset } from 'lucide-react';
import { useMemo } from 'react';
import { extractCoord, skyClockAt, skyDay } from '@pinvi/domain';

/** 일정의 장소 줄에 적는 그 장소의 일출·일몰. 장소 상세의 시각과 같은 계산이다. */
export function SunTimes({ date, feature }: { date: string | null; feature: unknown }) {
  const coord = extractCoord(feature);
  const lat = coord?.lat;
  const lon = coord?.lon;
  const sun = useMemo(
    () => (date && lat != null && lon != null ? skyDay('sun', date, lat, lon) : null),
    [date, lat, lon],
  );
  if (!sun?.rise || !sun.set) return null;
  const { rise, set } = sun;
  return (
    <p
      className="ml-8 flex flex-wrap gap-x-3 pb-1 text-sm leading-5 text-muted"
      data-testid="trip-poi-sun"
    >
      <span className="inline-flex items-center gap-1 whitespace-nowrap">
        <Sunrise className="size-3.5" aria-hidden="true" />
        일출 {skyClockAt(rise.at)}
      </span>
      <span className="inline-flex items-center gap-1 whitespace-nowrap">
        <Sunset className="size-3.5" aria-hidden="true" />
        일몰 {skyClockAt(set.at)}
      </span>
    </p>
  );
}
