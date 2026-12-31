'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { featureCategory } from '@/lib/mobility';
import { PlaceSources } from '@/components/map/PlaceSources';
import { Dialog } from '@/components/ui/Dialog';
import { useBackDismiss } from '@kor-travel/ui/back-dismiss';
import { useCardHours } from '@/lib/useCardHours';

import { ImageCredit } from '@/components/map/ImageCredit';
import { OperationUnconfirmedBadge } from '@/components/map/OperationUnconfirmedBadge';
import { SavedMark } from '@/components/map/PlaceDetailParts';
import { TemporarilyClosedBadge } from '@/components/map/TemporarilyClosedBadge';
import { WeatherIcon } from '@/components/weather/WeatherIcon';
import { WeatherSourceInfo } from '@/components/weather/WeatherSourceInfo';
import {
  featurePopupMedia,
  isUnverifiedPopupThumbnail,
  type FeaturePopupThumbnail,
} from '@/lib/featurePopupMedia';
import { useMinuteNow } from '@/lib/usePoiWeather';
import { providerLabel } from '@/lib/weatherProviderLabels';
import {
  cardOperationUnconfirmed,
  cardTemporarilyClosed,
  cardVisitGuides,
  formatFees,
  closureAsOfLabel,
  conditionLabel,
  currentWeather,
  formatTemp,
  todayHoursLine,
  todayRange,
} from '@pinvi/domain';
import type { FeatureDetailCard, FeatureWeatherCard } from '@pinvi/schemas';
import {
  CalendarDays,
  CalendarOff,
  CarFront,
  Ticket,
  CalendarPlus,
  Clock,
  Info,
  Loader2,
  MapPin,
  X,
} from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';

const NO_FAILED: ReadonlySet<string> = new Set();

export interface FeaturePopupCardProps {
  /** 상세가 오기 전·실패 때 보이는 이름(마커 제목). */
  name: string;
  savedTitle?: string;
  savedNote?: string | null;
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

/** 아이콘 + 짧은 한 줄(넘치면 말줄임 — 주소·영업시간은 전체 상세에 전문이 있다). */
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
    <li className="flex min-w-0 items-center gap-1" data-testid={testId}>
      <span className="shrink-0 text-muted" aria-hidden="true">
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </li>
  );
}

/** 상세 카드에서 "오늘" 한 줄 — 장소는 오늘 영업시간, 행사·공지는 기간. */
function fallbackSchedule(card: FeatureDetailCard | null | undefined, now: number): string | null {
  if (!card || cardTemporarilyClosed(card)) return null;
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

function ScheduleLine({ card, now }: { card: FeatureDetailCard | null; now: number }) {
  const hours = useCardHours(card);
  const schedule = hours ? hours.headline : fallbackSchedule(card, now);
  const dated = card?.kind === 'event' || card?.kind === 'notice';
  if (!schedule) return null;
  return (
    <Line
      icon={dated ? <CalendarDays className="size-3" /> : <Clock className="size-3" />}
      testId="feature-popup-schedule"
    >
      {schedule}
      {hours && (
        <span className="block whitespace-normal text-xs text-muted tabular-nums">
          {hours.asOf}
        </span>
      )}
    </Line>
  );
}

function VisitBasics({ card, now }: { card: FeatureDetailCard | null; now: number }) {
  const guides = cardVisitGuides(card);
  const first = (key: 'usage_hours' | 'rest_days') =>
    guides
      .filter((guide) => guide.hours_apply !== false)
      .map((guide) => guide[key]?.trim())
      .find(Boolean);
  const charged = guides.find((guide) => guide.fee_text?.trim() || guide.fees?.length);
  const parked = guides.find((guide) => guide.parking?.trim() || guide.parking_fee?.trim());
  const hasHours =
    card?.kind === 'place' &&
    (card.hours_summary?.status === 'open' ||
      card.hours_summary?.status === 'closed' ||
      (!card.hours_summary && fallbackSchedule(card, now)));
  const usage = !hasHours && !cardTemporarilyClosed(card) && first('usage_hours');
  const feeText = charged?.fee_text?.trim();
  const fee = charged && formatFees(charged.fees ?? [], { zeroAsFree: !feeText });
  const price = Array.from(new Set([fee, feeText].filter(Boolean))).join(' · ');
  const rest = !cardTemporarilyClosed(card) && first('rest_days');
  const parking = [
    ...new Set([parked?.parking?.trim(), parked?.parking_fee?.trim()].filter(Boolean)),
  ].join(' · ');
  return (
    <ul className="space-y-1 [&:not(:empty)]:mt-2 [&:not(:empty)]:border-t [&:not(:empty)]:border-hairline [&:not(:empty)]:pt-2">
      <ScheduleLine card={card} now={now} />
      {usage && (
        <Line icon={<Clock className="size-3.5" />} testId="feature-popup-usage">
          <span className="sr-only">이용시간 </span>
          {usage}
        </Line>
      )}
      {price && (
        <Line icon={<Ticket className="size-3.5" />} testId="feature-popup-fees">
          <span className="sr-only">요금 </span>
          <span className="line-clamp-2 whitespace-normal break-words" title={price}>
            {price}
          </span>
        </Line>
      )}
      {rest && (
        <Line icon={<CalendarOff className="size-3.5" />} testId="feature-popup-rest">
          <span className="sr-only">휴무일 </span>
          {rest}
        </Line>
      )}
      {parking && (
        <Line icon={<CarFront className="size-3.5" />} testId="feature-popup-parking">
          주차 {parking}
        </Line>
      )}
    </ul>
  );
}

/** 오늘 최고/최저 — 같으면 하나만. */
function rangeText(range: { max: number; min: number } | null): string | null {
  if (!range) return null;
  return Math.round(range.max) === Math.round(range.min)
    ? formatTemp(range.max)
    : `${formatTemp(range.max)}/${formatTemp(range.min)}`;
}

/**
 * 날씨 한 줄 — 아이콘 + 현재 기온 + 오늘 최고/최저(짧게). 뜻은 이름·툴팁("현재 기온 6°C, 흐림, 최고·최저")에
 * 온전히 적고, 출처·갱신·오래된 정보는 일정의 예보와 같은 출처 아이콘 팝업으로 뺀다.
 */
function WeatherLine({ weather, now }: { weather: FeatureWeatherCard; now: number }) {
  const current = useMemo(() => currentWeather(weather, now), [weather, now]);
  const range = useMemo(() => todayRange(weather, now), [weather, now]);
  const providers = useMemo(
    () =>
      Array.from(
        new Set(
          weather.metrics
            .map((metric) => providerLabel(metric.provider))
            .filter((value): value is string => value != null),
        ),
      ),
    [weather],
  );
  if (!current) return null;
  const spoken = [
    current.temp != null ? `현재 기온 ${Math.round(current.temp)}°C` : null,
    current.condition !== 'unknown' ? conditionLabel(current.condition) : null,
    range ? `최고 ${formatTemp(range.max)} 최저 ${formatTemp(range.min)}` : null,
  ]
    .filter(Boolean)
    .join(', ');
  const short = rangeText(range);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1" data-testid="feature-popup-weather">
      <span
        role="img"
        aria-label={spoken}
        title={spoken}
        className="inline-flex min-w-0 items-center gap-1 tabular-nums"
      >
        <WeatherIcon condition={current.condition} night={current.night} className="size-3.5" />
        {current.temp != null && (
          <span className="font-semibold text-ink">{formatTemp(current.temp)}</span>
        )}
        {short && <span className="text-muted">{short}</span>}
      </span>
      <WeatherSourceInfo
        subject="날씨"
        providers={providers}
        latestAt={weather.latest_at ?? null}
        stale={weather.is_stale}
        testId="feature-popup-weather-source"
      />
    </div>
  );
}

/** 원본 사진을 작은 틀에 크롭·필터 없이(`thumbnail.fit` = contain, ADR-080) 그린다. 글자·배지를 얹지 않는다. */
function Thumbnail({
  thumbnail,
  preview = true,
  onError,
}: {
  thumbnail: FeaturePopupThumbnail;
  preview?: boolean;
  onError: () => void;
}) {
  return (
    <span
      className={
        preview
          ? 'flex h-[clamp(6rem,19svh,9rem)] w-full items-center justify-center bg-surface-soft'
          : 'flex h-[clamp(14rem,42svh,26rem)] w-full items-center justify-center bg-surface-soft'
      }
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- 원본 그대로 표시(next/image 최적화 = 변형 금지) */}
      <img
        src={thumbnail.image.url}
        alt={thumbnail.image.alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={onError}
        style={{ objectFit: thumbnail.fit }}
        className="block h-full w-full"
        data-testid={preview ? 'feature-popup-thumbnail' : 'feature-popup-info-photo'}
        data-no-derivatives={thumbnail.image.no_derivatives ? 'true' : 'false'}
        data-unverified={isUnverifiedPopupThumbnail(thumbnail) ? 'true' : undefined}
      />
    </span>
  );
}

/**
 * 사진 곁 출처표시 + 공공누리 유형 링크(사진마다, ADR-080 결정 3·ADR-085 — 저작물명·작성자·기관·누리집 링크). 좁은
 * 팝업에서도 말줄임하지 않고 줄바꿈한다 — 출처·공공누리 표시가 잘리면 안 된다. 사진 없이 소개문만 있으면 출처 줄만.
 */
function SourceCaption({
  thumbnail,
  attribution,
  testId = 'feature-popup-attribution',
}: {
  thumbnail: FeaturePopupThumbnail | null;
  attribution: string | null;
  testId?: string;
}) {
  if (thumbnail && isUnverifiedPopupThumbnail(thumbnail)) {
    // 유형을 모르므로 공공누리 링크 없이 안내를 붙인다(ADR-081) — 말줄임하지 않는다.
    return (
      <p className="mt-1 break-words leading-4 text-muted" data-testid={testId}>
        {thumbnail.attribution}
        {' · '}
        <span data-testid="feature-popup-unverified-notice">{thumbnail.notice}</span>
      </p>
    );
  }
  if (thumbnail) {
    return (
      <p className="mt-1 break-words leading-4 text-muted" data-testid={testId}>
        <ImageCredit
          credit={thumbnail.credit}
          licenseLabel={thumbnail.licenseLabel}
          licenseUrl={thumbnail.licenseUrl}
          koglType={thumbnail.image.kogl_type}
          testId="feature-popup"
          compact
        />
      </p>
    );
  }
  if (!attribution) return null;
  return (
    <p className="mt-1 break-words leading-4 text-muted" data-testid={testId}>
      {attribution}
    </p>
  );
}

/** 휴장(고캠핑, ADR-085)과 운영 여부를 모르는 주유소 — 팝업에서도 "상세보기" 없이 바로 보인다. */
function ClosureLine({ card }: { card: FeatureDetailCard | null }) {
  if (cardOperationUnconfirmed(card))
    return (
      <li className="mt-0.5">
        <OperationUnconfirmedBadge testId="feature-popup-unconfirmed" />
      </li>
    );
  if (!cardTemporarilyClosed(card)) return null;
  return (
    <li className="mt-0.5">
      <TemporarilyClosedBadge testId="feature-popup-closed" asOf={closureAsOfLabel(card)} />
    </li>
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
      <p role="status" className="mt-1 text-muted">
        일부 상세 정보가 지연되고 있습니다.
      </p>
    ) : null;
  }
  if (error) {
    return (
      <p role="alert" className="mt-1 text-error-text">
        <ErrorText>{error}</ErrorText>
      </p>
    );
  }
  if (!loading) return null;
  return (
    <p className="mt-1 flex items-center gap-1 text-muted" role="status">
      <Loader2 className="size-3 animate-spin" aria-hidden="true" />
      상세 불러오는 중…
    </p>
  );
}

const ACTION_SIZE =
  'focus-ring group inline-flex size-[48px] shrink-0 items-center justify-center rounded-sm disabled:opacity-50';

function PopupActions({
  onOpenDetail,
  onAdd,
  addDisabled,
  testId,
}: Pick<FeaturePopupCardProps, 'onOpenDetail' | 'onAdd' | 'addDisabled' | 'testId'>) {
  if (!onOpenDetail && !onAdd) return null;
  return (
    <div className="-mr-1.5 ml-auto flex shrink-0">
      {onOpenDetail && (
        <button
          type="button"
          onClick={onOpenDetail}
          data-testid={`${testId}-detail-open`}
          aria-label="상세보기"
          title="상세보기"
          className="focus-ring group inline-flex min-h-[48px] shrink-0 items-center rounded-sm px-1"
        >
          <span className="rounded-sm bg-surface-soft px-2 py-2 text-xs font-semibold text-ink group-hover:bg-hairline">
            상세보기
          </span>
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
          className={ACTION_SIZE}
        >
          <span className="grid size-9 place-items-center rounded-sm bg-cta text-canvas group-hover:opacity-90">
            <CalendarPlus className="size-5" aria-hidden="true" />
          </span>
        </button>
      )}
    </div>
  );
}

function PopupInfo({
  title,
  thumbnail,
  overview,
  attribution,
  imageFailed,
  infoOpen,
  setInfoOpen,
  guides,
}: ReturnType<typeof featurePopupMedia> & {
  title: string;
  imageFailed: () => void;
  infoOpen: boolean;
  setInfoOpen: (value: boolean) => void;
  guides: ReturnType<typeof cardVisitGuides>;
}) {
  if (!thumbnail && !overview && !attribution && !guides.length) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setInfoOpen(true)}
        className={ACTION_SIZE}
        aria-haspopup="dialog"
        title="소개 및 출처"
        aria-label="소개 및 출처"
        data-testid="feature-popup-info"
      >
        <Info aria-hidden="true" className="size-4.5 text-body" />
      </button>
      {infoOpen && (
        <Dialog
          open
          onClose={() => setInfoOpen(false)}
          size="sm"
          variant="sheet"
          title={title + ' · 소개 및 출처'}
          testId="feature-popup-info-dialog"
        >
          {thumbnail && (
            <figure>
              <Thumbnail thumbnail={thumbnail} preview={false} onError={imageFailed} />
              <figcaption>
                <SourceCaption thumbnail={thumbnail} attribution={null} />
              </figcaption>
            </figure>
          )}
          {overview && (
            <p
              className="mt-3 whitespace-pre-line break-words text-sm text-body"
              data-testid="feature-popup-overview"
            >
              {overview}
            </p>
          )}
          <SourceCaption
            thumbnail={null}
            attribution={attribution}
            testId={thumbnail ? 'feature-popup-overview-attribution' : 'feature-popup-attribution'}
          />
          {guides.map((guide) => (
            <p key={guide.provider} className="mt-2 break-words text-sm text-muted">
              이용 안내 출처 · {guide.attribution}
              {guide.reference_date && ' · ' + guide.reference_date + ' 기준'}
            </p>
          ))}
        </Dialog>
      )}
    </>
  );
}

/** 사진과 핵심 정보는 바로 보이고, 원본·출처와 소개 전문은 사진 옆 정보 버튼으로 연다. */
export function FeaturePopupCard({
  name,
  savedTitle,
  savedNote,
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
  const [infoOpen, setInfoOpen] = useState(false);
  useBackDismiss({ open: true, onDismiss: onClose });
  const clock = useMinuteNow();
  const at = now ?? clock;
  const [failedImages, setFailedImages] = useState<ReadonlySet<string>>(NO_FAILED);
  const { thumbnail, overview, attribution } = featurePopupMedia(card, failedImages);

  const title = savedTitle || card?.name || name;
  const category = featureCategory(card) || categoryLabel;
  const imageFailed = () => {
    if (thumbnail) setFailedImages((prev) => new Set(prev).add(thumbnail.image.url));
  };
  return (
    <div
      className="pinvi-preview-card max-h-[clamp(12rem,calc(100dvh-18rem),27rem)] w-[min(17rem,calc(100vw-3rem))] overflow-y-auto overscroll-contain rounded-b-md bg-canvas text-sm leading-5 text-body"
      data-testid={`${testId}-popup-card`}
      data-loaded={card ? 'true' : 'false'}
    >
      {thumbnail && !isUnverifiedPopupThumbnail(thumbnail) && (
        <Thumbnail thumbnail={thumbnail} onError={imageFailed} />
      )}
      <div className="pinvi-preview-content px-3.5 pb-1.5">
        <div className="pinvi-preview-header -mr-3 flex items-center">
          <p className="min-w-0 flex-1 py-1.5">
            <span className="break-words text-lg font-bold leading-6 text-ink">{title}</span>
            {category && (
              <span className="ml-1.5 text-xs text-muted" data-testid="feature-popup-category">
                {category}
              </span>
            )}
          </p>
          <PopupInfo
            title={title}
            thumbnail={thumbnail}
            overview={overview}
            attribution={attribution}
            imageFailed={imageFailed}
            infoOpen={infoOpen}
            setInfoOpen={setInfoOpen}
            guides={cardVisitGuides(card)}
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            title="닫기"
            className={ACTION_SIZE}
            data-testid={`${testId}-popup-close`}
          >
            <X className="size-4.5 text-muted" aria-hidden="true" />
          </button>
        </div>
        <div className="pinvi-preview-body">
          {savedTitle && <SavedNote note={savedNote} />}
          {extraLine && (
            <p className="truncate text-muted" data-testid={`${testId}-route-summary`}>
              {extraLine}
            </p>
          )}
          <ul className="space-y-1">
            <ClosureLine card={card} />
            {card?.address_line && (
              <Line icon={<MapPin className="size-3.5" />} testId="feature-popup-address">
                {card.address_line}
              </Line>
            )}
          </ul>
          {overview && (
            <button
              className="focus-ring mt-1.5 line-clamp-2 w-full break-words text-left text-sm leading-5 text-body"
              type="button"
              aria-label="소개 전문 보기"
              aria-haspopup="dialog"
              data-testid="feature-popup-summary"
              onClick={() => setInfoOpen(true)}
            >
              {overview}
            </button>
          )}
          {card?.kind === 'place' && <PlaceSources card={card} category={category} preview />}
          <VisitBasics card={card} now={at} />
          <LoadState card={card} loading={loading} error={error} />
        </div>
        <div className="pinvi-preview-actions sticky bottom-0 flex items-center justify-between bg-canvas">
          {weather && <WeatherLine weather={weather} now={at} />}
          <PopupActions
            onOpenDetail={onOpenDetail}
            onAdd={onAdd}
            addDisabled={addDisabled}
            testId={testId}
          />
        </div>
      </div>
    </div>
  );
}

function SavedNote({ note }: { note: string | null | undefined }) {
  return (
    <div className="mb-1.5 flex items-start gap-2 text-xs">
      <SavedMark compact />
      {note?.trim() && <p className="line-clamp-2 break-words py-1">메모 · {note.trim()}</p>}
    </div>
  );
}
