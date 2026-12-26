'use client';

import { WeatherIcon } from '@/components/weather/WeatherIcon';
import { useMinuteNow } from '@/lib/usePoiWeather';
import {
  activeAlerts,
  conditionLabel,
  currentWeather,
  formatTemp,
  todayRange,
} from '@pinvi/domain';
import type { FeatureWeatherCard } from '@pinvi/schemas';
import { AlertTriangle, ChevronRight } from 'lucide-react';
import { useMemo, type Ref } from 'react';

export interface WeatherBadgeProps {
  card: FeatureWeatherCard | null;
  loading?: boolean;
  /** 생략하면 버튼이 아니라 표시만 한다. */
  onOpen?: () => void;
  /** `pill`은 상세 머리글의 날씨 버튼 — 테두리와 화살표를 두고, 새 창 대신 같은 상세 안의 예보로 옮긴다. */
  variant?: 'inline' | 'pill';
  /** 버튼 요소 — 상세의 날씨를 닫을 때 초점을 돌려준다. */
  buttonRef?: Ref<HTMLButtonElement>;
  /** 테스트·스토리용 기준 시각. */
  now?: number;
  className?: string;
}

/**
 * 아이콘 + 현재 기온 + 오늘 최고/최저. 보일 값이 없으면 아무것도 그리지 않는다(조용한 실패).
 * 읽는 이름은 보이는 글자에 `sr-only` 설명을 끼워 만든다. 음성으로 보이는 글자를 불러도 눌린다.
 */
export function WeatherBadge({
  card,
  loading = false,
  onOpen,
  variant = 'inline',
  buttonRef,
  now,
  className = '',
}: WeatherBadgeProps) {
  const pill = variant === 'pill';
  const clock = useMinuteNow();
  const at = now ?? clock;
  const current = useMemo(() => currentWeather(card, at), [card, at]);
  const range = useMemo(() => todayRange(card, at), [card, at]);
  const alertCount = useMemo(() => activeAlerts(card, at).length, [card, at]);

  if (!current) {
    if (!loading) return null;
    return (
      <span
        className={`inline-block h-4 w-14 animate-pulse rounded-sm bg-surface-soft ${className}`}
        aria-hidden="true"
        data-testid="weather-badge-loading"
      />
    );
  }
  const body = (
    <>
      <WeatherIcon
        condition={current.condition}
        night={current.night}
        className={pill ? 'size-5' : 'size-4'}
      />
      <span className="sr-only">{`현재 ${conditionLabel(current.condition)}`}</span>
      <span className="font-semibold text-ink" data-testid="weather-badge-temp">
        {formatTemp(current.temp)}
      </span>
      {range && (
        <>
          <span className="sr-only">
            {pill ? `최고 ${formatTemp(range.max)} 최저 ${formatTemp(range.min)}` : '최고/최저'}
          </span>
          {!pill && (
            <span className="text-muted" data-testid="weather-badge-range">
              {formatTemp(range.max)}/{formatTemp(range.min)}
            </span>
          )}
        </>
      )}
      {alertCount > 0 && (
        <>
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-error-text" aria-hidden="true" />
          <span className="sr-only">{`기상 특보 ${alertCount}건`}</span>
        </>
      )}
      {pill && <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden="true" />}
    </>
  );
  const base = `relative inline-flex shrink-0 items-center tabular-nums ${
    pill
      ? 'min-h-11 gap-1.5 rounded-sm border border-hairline bg-canvas px-3 text-sm'
      : 'gap-1 rounded-sm px-1 py-0.5 text-xs'
  } ${className}`;
  if (!onOpen) {
    return (
      <span className={base} data-testid="weather-badge">
        {body}
      </span>
    );
  }
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onOpen();
      }}
      className={`${base} focus-ring hover:bg-surface-soft`}
      aria-haspopup={pill ? undefined : 'dialog'}
      data-testid="weather-badge"
    >
      {body}
      <span className="sr-only">{`— 날씨 예보 ${pill ? '보기' : '열기'}`}</span>
    </button>
  );
}
