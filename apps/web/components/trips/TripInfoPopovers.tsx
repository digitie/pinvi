'use client';

import { TripDayHeader, type TripDayHeaderProps } from '@/components/trips/TripDayHeader';
import {
  TripWeatherSummary,
  type TripWeatherSummaryProps,
} from '@/components/trips/TripWeatherSummary';
import type { PoiWeatherDetailTarget } from '@/lib/usePoiWeatherDetail';
import { kstToday } from '@/lib/forecastHorizon';
import { dayForecastFor } from '@/lib/weatherDay';
import { BackPopover } from '@/components/ui/BackPopover';
import { PopoverContent, PopoverTrigger } from '@kor-travel/ui/popover';
import type { TripWeatherCard, TripWeatherResolution } from '@pinvi/schemas';
import { CloudSun, Info, type LucideIcon } from 'lucide-react';
import { SkyRow, useSky, type SkyPlace } from '@/components/sky/SkyContext';
import { type ReactNode, useMemo, useState } from 'react';

export interface InfoPopoverButtonProps {
  label: string;
  /** 함수로 주면 팝업을 닫고 다른 화면으로 넘어가는 함수와 이 단추를 받는다. */
  children: ReactNode | ((leave: () => void, button: HTMLElement | null) => ReactNode);
  /** 단추의 그림. 기본은 ⓘ다. */
  icon?: LucideIcon;
  /** 아이콘 색 클래스(예: 예보 없음은 주황). */
  toneClassName?: string;
  /** 아이콘 위 상태 점 색 클래스(실시간 연결 상태). 없으면 점을 그리지 않는다. */
  dotClassName?: string | null;
  testId?: string;
  contentTestId?: string;
}

/** 우선순위가 낮은 정보를 한 단계 안에 두는 ⓘ 버튼 + 팝업(2026-12-12 소유자 요청). */
export function InfoPopoverButton({
  label,
  children,
  icon: Icon = Info,
  toneClassName = 'text-muted hover:text-ink',
  dotClassName = null,
  testId,
  contentTestId,
}: InfoPopoverButtonProps) {
  const [open, setOpen] = useState(false);
  /** 다른 화면으로 넘어갔다. 팝업을 서서히 없애지 않고 바로 뺀다. */
  const [left, setLeft] = useState(false);
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const change = (next: boolean) => {
    setLeft(false);
    setOpen(next);
  };
  const leave = () => {
    setLeft(true);
    setOpen(false);
  };
  return (
    <BackPopover open={open} onOpenChange={change}>
      <PopoverTrigger asChild>
        <button
          ref={setButton}
          type="button"
          aria-label={label}
          title={label}
          className={`relative inline-flex size-[48px] shrink-0 items-center justify-center rounded-full hover:bg-surface-soft data-[state=open]:bg-surface-soft ${toneClassName}`}
          data-testid={testId}
        >
          <Icon className="size-[20px]" aria-hidden="true" />
          {dotClassName && (
            <span
              aria-hidden="true"
              className={`absolute right-[calc(50%-14px)] top-[10px] size-[10px] rounded-full border-2 border-canvas ${dotClassName}`}
            />
          )}
        </button>
      </PopoverTrigger>
      {/* 사라지는 동안 남아 있으면 새 화면에서 바로 누른 Escape를 가로챈다. */}
      {!left && (
        <PopoverContent
          align="end"
          sideOffset={4}
          collisionPadding={12}
          aria-label={label}
          className="z-overlay block w-[min(24rem,calc(100vw-2rem))] rounded-md border border-hairline bg-canvas p-3 text-ink shadow-overlay ring-0"
          data-testid={contentTestId}
          onCloseAutoFocus={(event) => {
            // 해·달 화면을 열며 닫혔으면 초점은 그 화면에 둔다.
            if (document.querySelector('[data-sky-panel]')) event.preventDefault();
          }}
        >
          {typeof children === 'function' ? children(leave, button) : children}
        </PopoverContent>
      )}
    </BackPopover>
  );
}

export interface TripDayInfoButtonProps {
  dayLabel: string;
  /** 특일(공휴일 등) 이름 — 머리글 대신 팝업 맨 위에 보인다. */
  holidayNames?: string;
  day: TripDayHeaderProps['day'];
  weather: TripWeatherResolution | null;
  weatherCards: Record<string, TripWeatherCard>;
  date: string | null;
  onRefresh?: TripWeatherSummaryProps['onRefresh'];
  detailTarget?: PoiWeatherDetailTarget | null;
  /** 해·달 화면을 열 장소. 없으면 일출·일몰 글자만 보인다. */
  sky?: SkyPlace | null;
}

/**
 * 일자 날씨 단추 — 그 날짜의 예보 요약과 일출·일몰을 팝업에 모은다. 그 날짜 예보가 없으면(예보 기간 밖 등)
 * 아이콘을 주황으로 칠해 열지 않아도 알 수 있게 한다. 팝업은 "예보는 N일 앞(M월 D일)까지만 제공됩니다."와
 * 일출·일몰을 보인다(2026-12-12 소유자 요청 6).
 */
export function TripDayInfoButton({
  dayLabel,
  holidayNames = '',
  day,
  weather,
  weatherCards,
  date,
  onRefresh,
  detailTarget = null,
  sky = null,
}: TripDayInfoButtonProps) {
  const card = weather?.state === 'found' ? (weatherCards[weather.card_key] ?? null) : null;
  const forecast = useMemo(() => dayForecastFor(card, date), [card, date]);
  const hasForecast = forecast != null;
  // 주황은 "다가올 날인데 예보가 아직 없음"일 때만 — 지난 날(지난 날씨를 따로 보인다)이나 날씨를 볼 장소가
  // 없는 날은 기본색으로 둔다(적대 리뷰 2026-12-12).
  const upcoming = date != null && date >= kstToday();
  const canOpenSky = useSky() != null && sky != null;
  const noForecastYet = !hasForecast && upcoming && weather != null;
  return (
    <InfoPopoverButton
      label={`${dayLabel} 날씨·일출일몰`}
      icon={CloudSun}
      toneClassName={noForecastYet ? 'text-warning-text' : 'text-muted hover:text-ink'}
      testId="trip-day-info"
      contentTestId="trip-day-info-popover"
    >
      {(leave, button) => (
        <div className="space-y-2" data-has-forecast={hasForecast ? 'true' : 'false'}>
          {holidayNames && (
            <p className="text-base font-bold text-error-text" data-testid="trip-day-holiday">
              {holidayNames}
            </p>
          )}
          {weather == null && (
            <p className="text-sm text-muted" data-testid="trip-day-no-weather">
              이 날짜에 날씨를 볼 장소가 없습니다
            </p>
          )}
          <TripWeatherSummary
            weather={weather}
            weatherCards={weatherCards}
            date={date}
            label={`${dayLabel} 날씨`}
            compact
            onRefresh={onRefresh}
            detailTarget={detailTarget}
            detailOnMount={hasForecast}
          />
          {/* 메모는 펼친 일자 본문이 보이므로 팝업에서는 뺀다. */}
          {canOpenSky && sky ? (
            <SkyRow
              place={sky}
              note={`${sky.name} 기준`}
              testId="trip-day-rise-set"
              onOpen={leave}
              returnFocus={() => button}
            />
          ) : (
            <TripDayHeader day={{ ...day, note: null }} showSummary={false} />
          )}
        </div>
      )}
    </InfoPopoverButton>
  );
}
