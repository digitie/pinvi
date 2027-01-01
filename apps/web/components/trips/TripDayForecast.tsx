'use client';

import { useEffect, useState } from 'react';
import { TripListLink } from '@/components/trips/TripListLink';
import { UpLink } from '@/components/ui/UpLink';
import {
  Cloud,
  CloudFog,
  CloudRain,
  CloudSnow,
  CloudSun,
  CloudHail,
  Sun,
  CircleHelp,
} from 'lucide-react';
import { tripApi } from '@pinvi/api-client';
import type { TripDayWeatherBrief, TripWeatherPeriod, TripWeatherBriefPlace } from '@pinvi/schemas';
import { apiClient } from '@/lib/api';

const icons = {
  sun: Sun,
  cloud: Cloud,
  partly_cloudy: CloudSun,
  rain: CloudRain,
  snow: CloudSnow,
  sleet: CloudHail,
  fog: CloudFog,
  unknown: CircleHelp,
};

function Period({
  title,
  value,
  visit = false,
}: {
  title: string;
  value: TripWeatherPeriod | null;
  visit?: boolean;
}) {
  const Icon = icons[value?.icon ?? 'unknown'];
  return (
    <div
      className={`min-w-0 rounded-xl border p-3 ${visit ? 'border-ink bg-surface-strong' : 'border-hairline bg-surface-soft'}`}
    >
      <dt className="text-sm text-muted">
        {title}
        {visit && <span className="ml-2 font-semibold text-ink">방문 예정</span>}
      </dt>
      <dd className="mt-2 space-y-1">
        {value ? (
          <>
            <div className="flex flex-wrap items-center gap-2 font-semibold">
              <Icon aria-hidden className="size-6" />
              {value.label}
            </div>
            {value.temperature_c !== null && <div>{value.temperature_c}°C</div>}
            {value.precipitation_probability !== null && (
              <div className="text-sm">강수확률 {value.precipitation_probability}%</div>
            )}
          </>
        ) : (
          '미제공'
        )}
      </dd>
    </div>
  );
}

// The brief omits place IDs. Distinguish duplicate stops without keying by itinerary position.
function keyedPlaces(places: TripWeatherBriefPlace[]) {
  const counts = new Map<string, number>();
  return places.map((place) => {
    const identity = JSON.stringify([place.name, place.times]);
    const occurrence = counts.get(identity) ?? 0;
    counts.set(identity, occurrence + 1);
    return { place, key: identity + ':' + occurrence };
  });
}

function Place({ place }: { place: TripWeatherBriefPlace }) {
  const { times, morning, afternoon, daily } = place;
  const hours = times.flatMap((time) =>
    Array.from(time.matchAll(/\b([01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?/g), (match) =>
      Number(match[1]),
    ),
  );
  return (
    <li className="space-y-3 py-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold">{place.name}</h2>
        <span className="text-sm text-muted">
          {times.length ? times.join(' · ') : '방문 시간 미정'}
        </span>
      </div>
      <div className="space-y-2">
        {(morning || afternoon || !daily) && (
          <dl className="grid grid-cols-2 gap-2">
            <Period title="오전" value={morning} visit={hours.some((h) => h < 12)} />
            <Period title="오후" value={afternoon} visit={hours.some((h) => h >= 12)} />
          </dl>
        )}
        {daily && (
          <dl>
            <Period title="하루 예보" value={daily} />
          </dl>
        )}
      </div>
    </li>
  );
}

export function TripDayForecast({
  tripId,
  day,
  date,
}: {
  tripId: string;
  day: number;
  date: string;
}) {
  const [brief, setBrief] = useState<TripDayWeatherBrief | null>();
  useEffect(() => {
    let current = true;
    tripApi(apiClient)
      .getDayWeatherBrief(tripId, day)
      .then(
        (data) => {
          if (current) setBrief(data);
        },
        () => {
          if (current) setBrief(null);
        },
      );
    return () => {
      current = false;
    };
  }, [tripId, day]);
  return (
    <section className="mx-auto w-full max-w-2xl break-words text-ink">
      <TripListLink className="focus-ring text-sm underline">여행 목록</TripListLink>
      <h1 className="mt-5 text-2xl font-bold">장소별 날씨</h1>
      {brief === undefined ? (
        <p role="status">예보를 확인하고 있어요.</p>
      ) : brief === null ? (
        <p role="alert">일정이나 접근 권한을 확인할 수 없어요. 여행 목록에서 다시 확인해 주세요.</p>
      ) : (
        <>
          {brief.date !== date && <p role="status">일정 날짜가 변경되어 최신 일정을 표시합니다.</p>}
          <div className="mt-2 flex flex-wrap justify-between gap-2">
            <p>
              {brief.date} · {day}일차
            </p>
            <UpLink className="focus-ring underline" href={`/trips/${tripId}`}>
              여행 일정 보기
            </UpLink>
          </div>
          {brief.places.length ? (
            <ol className="mt-4 divide-y divide-hairline border-t border-hairline">
              {keyedPlaces(brief.places).map(({ place, key }) => (
                <Place key={key} place={place} />
              ))}
            </ol>
          ) : (
            <p className="mt-6">이날 방문할 장소를 추가하면 예보를 확인할 수 있어요.</p>
          )}
        </>
      )}
    </section>
  );
}
