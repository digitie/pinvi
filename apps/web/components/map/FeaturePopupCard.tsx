'use client';

import { WeatherIcon } from '@/components/weather/WeatherIcon';
import { featurePopupMedia } from '@/lib/featurePopupMedia';
import { useMinuteNow } from '@/lib/usePoiWeather';
import {
  conditionLabel,
  currentWeather,
  formatTemp,
  todayHoursLine,
  todayRange,
  type IntroductionThumbnail,
} from '@pinvi/domain';
import type { FeatureDetailCard, FeatureWeatherCard } from '@pinvi/schemas';
import { CalendarDays, Clock, ExternalLink, Loader2, MapPin, Plus, X } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';

const NO_FAILED: ReadonlySet<string> = new Set();

export interface FeaturePopupCardProps {
  /** 상세가 오기 전·실패 때 보이는 이름(마커 제목). */
  name: string;
  /** 상세가 오기 전 보이는 분류(목록 응답의 category_label). */
  categoryLabel?: string | null;
  /** 상세 카드(`GET /features/{id}/detail-card`) — 오면 미리보기 줄을 채운다. */
  card?: FeatureDetailCard | null;
  loading?: boolean;
  error?: string | null;
  /** 장소 날씨 카드 — 오면 날씨 한 줄. */
  weather?: FeatureWeatherCard | null;
  /** 길(route) feature의 요약 줄. */
  extraLine?: string | null;
  onClose: () => void;
  /** 전체 상세(시트/모달) 열기. 없으면(weather kind) 버튼이 없다. */
  onOpenDetail?: () => void;
  /** 일정에 추가. 없으면 버튼이 없다(탐색 지도). */
  onAdd?: () => void;
  addDisabled?: boolean;
  /** 접두어 — `${testId}-detail-open` 등. 탐색 지도 `feature-map`, 여행 지도 `trip-map`. */
  testId: string;
  /** 테스트용 기준 시각. */
  now?: number;
}

function Line({
  icon,
  children,
  testId,
}: {
  icon: ReactNode;
  children: ReactNode;
  testId: string;
}) {
  return (
    <li className="flex min-w-0 items-start gap-1.5" data-testid={testId}>
      <span className="mt-0.5 shrink-0 text-muted" aria-hidden="true">
        {icon}
      </span>
      <span className="min-w-0 flex-1">{children}</span>
    </li>
  );
}

/** 상세 카드에서 "오늘" 한 줄 — 장소는 오늘 영업시간, 행사·공지는 기간. */
function scheduleLine(card: FeatureDetailCard | null | undefined, now: number): string | null {
  if (!card) return null;
  if (card.kind === 'place' && card.business_hours) {
    const lines = card.business_hours
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    return todayHoursLine(lines, now);
  }
  if ((card.kind === 'event' || card.kind === 'notice') && (card.start_date || card.end_date)) {
    return [card.start_date, card.end_date].filter(Boolean).join(' ~ ');
  }
  return null;
}

function WeatherLine({ weather, now }: { weather: FeatureWeatherCard; now: number }) {
  const current = useMemo(() => currentWeather(weather, now), [weather, now]);
  const range = useMemo(() => todayRange(weather, now), [weather, now]);
  if (!current) return null;
  return (
    <Line
      icon={
        <WeatherIcon condition={current.condition} night={current.night} className="size-3.5" />
      }
      testId="feature-popup-weather"
    >
      <span className="tabular-nums">
        {current.temp != null && (
          <span className="font-semibold text-ink">현재 기온 {Math.round(current.temp)}°C</span>
        )}
        {current.condition !== 'unknown' && <> · {conditionLabel(current.condition)}</>}
        {range && (
          <span className="text-muted">
            {' '}
            · 최고 {formatTemp(range.max)} 최저 {formatTemp(range.min)}
          </span>
        )}
        {weather.is_stale && <span className="text-warning-text"> · 오래된 정보 포함</span>}
      </span>
    </Line>
  );
}

/** 원본 사진을 작은 틀에 크롭·필터 없이(`thumbnail.fit` = contain, ADR-080) 그린다. 글자·배지를 얹지 않는다. */
function Thumbnail({
  thumbnail,
  onError,
}: {
  thumbnail: IntroductionThumbnail;
  onError: () => void;
}) {
  return (
    <span className="flex size-14 shrink-0 items-center justify-center border border-hairline bg-surface-soft">
      {/* eslint-disable-next-line @next/next/no-img-element -- 원본 그대로 표시(next/image 최적화 = 변형 금지) */}
      <img
        src={thumbnail.image.url}
        alt={thumbnail.image.alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={onError}
        style={{ objectFit: thumbnail.fit }}
        className="block max-h-full max-w-full"
        data-testid="feature-popup-thumbnail"
        data-no-derivatives={thumbnail.image.no_derivatives ? 'true' : 'false'}
      />
    </span>
  );
}

/**
 * 사진 곁 출처 줄 + 공공누리 유형 링크(사진마다, ADR-080 결정 3). 좁은 팝업에서도 말줄임하지 않고 줄바꿈한다 —
 * 공공누리 표시가 잘리면 안 된다. 사진 없이 소개문만 있으면 출처 줄만.
 */
function SourceCaption({
  thumbnail,
  attribution,
}: {
  thumbnail: IntroductionThumbnail | null;
  attribution: string | null;
}) {
  const line = thumbnail?.attribution ?? attribution;
  if (!line) return null;
  return (
    <p className="mt-1 break-words leading-snug text-muted" data-testid="feature-popup-attribution">
      {line}
      {thumbnail && (
        <>
          {' · '}
          <a
            href={thumbnail.licenseUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-0.5 text-ink underline underline-offset-2 hover:text-body"
            data-testid="feature-popup-license"
            data-kogl-type={thumbnail.image.kogl_type}
          >
            {thumbnail.licenseLabel}
            <ExternalLink className="size-3" aria-hidden="true" />
            <span className="sr-only">(새 창)</span>
          </a>
        </>
      )}
    </p>
  );
}

function PopupHeading({
  title,
  category,
  extraLine,
  onClose,
  testId,
}: {
  title: string;
  category: string | null;
  extraLine: string | null;
  onClose: () => void;
  testId: string;
}) {
  return (
    <div className="min-w-0 flex-1">
      <div className="flex items-start gap-1">
        <p className="line-clamp-2 min-w-0 flex-1 text-sm font-semibold leading-snug text-ink">
          {title}
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="닫기"
          title="닫기"
          className="focus-ring relative -mr-1 -mt-1 inline-flex size-7 shrink-0 items-center justify-center rounded-sm text-muted before:absolute before:-inset-2 before:content-[''] hover:bg-surface-soft hover:text-ink"
          data-testid={`${testId}-popup-close`}
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      {category && (
        <p className="truncate text-muted" data-testid="feature-popup-category">
          {category}
        </p>
      )}
      {extraLine && (
        <p className="text-muted" data-testid={`${testId}-route-summary`}>
          {extraLine}
        </p>
      )}
    </div>
  );
}

/** 주소·오늘 일정(영업시간/기간)·날씨 — 값이 있는 줄만. */
function FactLines({
  card,
  weather,
  now,
}: {
  card: FeatureDetailCard | null;
  weather: FeatureWeatherCard | null;
  now: number;
}) {
  const schedule = scheduleLine(card, now);
  const dated = card?.kind === 'event' || card?.kind === 'notice';
  return (
    <ul className="mt-1.5 space-y-0.5">
      {card?.address_line && (
        <Line icon={<MapPin className="size-3.5" />} testId="feature-popup-address">
          <span className="line-clamp-2">{card.address_line}</span>
        </Line>
      )}
      {schedule && (
        <Line
          icon={dated ? <CalendarDays className="size-3.5" /> : <Clock className="size-3.5" />}
          testId="feature-popup-schedule"
        >
          <span className="line-clamp-1">{schedule}</span>
        </Line>
      )}
      {weather && <WeatherLine weather={weather} now={now} />}
    </ul>
  );
}

function LoadState({
  card,
  loading,
  error,
}: {
  card: FeatureDetailCard | null;
  loading: boolean;
  error: string | null;
}) {
  if (card) {
    return card.degraded_providers.length > 0 ? (
      <p role="status" className="mt-1.5 text-muted">
        일부 상세 정보가 지연되고 있습니다.
      </p>
    ) : null;
  }
  if (error) {
    return (
      <p role="alert" className="mt-1.5 text-error-text">
        {error}
      </p>
    );
  }
  if (!loading) return null;
  return (
    <p className="mt-1.5 flex items-center gap-1 text-muted" role="status">
      <Loader2 className="size-3 animate-spin" aria-hidden="true" />
      상세 불러오는 중…
    </p>
  );
}

function PopupActions({
  onOpenDetail,
  onAdd,
  addDisabled,
  testId,
}: Pick<FeaturePopupCardProps, 'onOpenDetail' | 'onAdd' | 'addDisabled' | 'testId'>) {
  if (!onOpenDetail && !onAdd) return null;
  return (
    <div className="mt-2 flex gap-1.5">
      {onOpenDetail && (
        <button
          type="button"
          onClick={onOpenDetail}
          data-testid={`${testId}-detail-open`}
          className="focus-ring inline-flex min-h-11 flex-1 items-center justify-center rounded-sm border border-hairline px-2 text-sm font-semibold text-ink hover:bg-surface-soft"
        >
          상세보기
        </button>
      )}
      {onAdd && (
        <button
          type="button"
          onClick={onAdd}
          disabled={addDisabled}
          aria-label="일정에 추가"
          title="일정에 추가"
          data-testid={`${testId}-add`}
          className="focus-ring inline-flex min-h-11 shrink-0 items-center justify-center gap-1 rounded-sm bg-ink px-3 text-sm font-semibold text-canvas hover:bg-ink/90 disabled:opacity-50"
        >
          <Plus className="size-4" aria-hidden="true" />
          추가
        </button>
      )}
    </div>
  );
}

/**
 * 지도 마커 팝업 카드 — 작은 면적에 상세 미리보기를 담는다(소유자 요청 2026-11-29). 분류·주소·오늘
 * 영업시간(행사는 기간)·날씨 한 줄·대표 사진 썸네일·소개 두 줄을 **값이 있는 것만** 보이고, "상세보기"는
 * 소개 전문·영업시간·이미지 갤러리·공공누리·이용 안내가 있는 전체 상세 시트를 연다.
 *
 * 썸네일은 domain `introductionThumbnail`(`SOURCE_IMAGE_FIT` = contain, 크롭·필터 금지)로 고르고, 사진 바로
 * 아래 출처 줄(기준일 포함)과 공공누리 유형 링크를 말줄임 없이 붙인다(ADR-080 — 상세 시트와 같은 규칙).
 */
export function FeaturePopupCard({
  name,
  categoryLabel = null,
  card = null,
  loading = false,
  error = null,
  weather = null,
  extraLine = null,
  onClose,
  onOpenDetail,
  onAdd,
  addDisabled = false,
  testId,
  now,
}: FeaturePopupCardProps) {
  const clock = useMinuteNow();
  const [failedImages, setFailedImages] = useState<ReadonlySet<string>>(NO_FAILED);
  // 사진·소개·출처 선택은 한 곳(`featurePopupMedia`)에서 — 팝업은 그 결과만 그린다.
  const { thumbnail, overview, attribution } = featurePopupMedia(card, failedImages);

  return (
    <div
      className="w-[min(17.5rem,calc(100vw-3rem))] text-xs text-body"
      data-testid={`${testId}-popup-card`}
      data-loaded={card ? 'true' : 'false'}
    >
      <div className="flex items-start gap-2">
        {thumbnail && (
          <Thumbnail
            thumbnail={thumbnail}
            onError={() => setFailedImages((prev) => new Set(prev).add(thumbnail.image.url))}
          />
        )}
        <PopupHeading
          title={card?.name || name}
          category={card?.category_label ?? categoryLabel}
          extraLine={extraLine}
          onClose={onClose}
          testId={testId}
        />
      </div>
      {/* 사진이 있으면 출처·공공누리 링크를 사진 바로 아래에 붙인다(이미지와 함께). */}
      {thumbnail && <SourceCaption thumbnail={thumbnail} attribution={null} />}
      <FactLines card={card} weather={weather} now={now ?? clock} />
      {overview && (
        <p className="mt-1.5 line-clamp-2 text-body" data-testid="feature-popup-overview">
          {overview}
        </p>
      )}
      {!thumbnail && <SourceCaption thumbnail={null} attribution={attribution} />}
      <LoadState card={card} loading={loading} error={error} />
      <PopupActions
        onOpenDetail={onOpenDetail}
        onAdd={onAdd}
        addDisabled={addDisabled}
        testId={testId}
      />
    </div>
  );
}
