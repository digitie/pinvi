'use client';

import {
  fuelAverageDiffSpeech,
  fuelAverageDiffText,
  fuelGradeTone,
  fuelGradeVerdict,
  formatWon,
  type FuelGradeTone,
} from '@pinvi/domain';
import type { FuelPriceComparison, FuelProductGrade } from '@pinvi/schemas';
import { BadgeCheck, ReceiptText } from 'lucide-react';
import { useEffect, useState, type ReactNode, type RefObject } from 'react';

/**
 * 주유소 가격 등급 표시 — kor-travel-transport 공개 유가 화면(`fuel-price-distribution.tsx`·
 * `fuel-certification.tsx`)과 같은 뜻·순서. 색은 PinVi 토큰만 쓰고 늘 글자(등급·문구)를 함께 보인다.
 *
 * 톤: A(싸다) = success, B(보통) = ink, C(조금 비싸다) = warning, D(비싸다) = error, 등급 없음 = muted.
 * 12px 글자 배지는 모두 AA(4.5:1) 이상 쌍만 쓴다 — `success-text` 위 `success-bg`는 약 4.0:1이라 채운
 * `bg-success-text text-on-primary`(4.6:1)를 쓴다.
 */

const BADGE_TONE: Record<FuelGradeTone, string> = {
  cheap: 'bg-success-text text-on-primary',
  fair: 'bg-surface-strong text-ink',
  pricey: 'bg-warning-bg text-warning-text',
  expensive: 'bg-error-bg text-error-text',
  none: 'bg-surface-strong text-muted',
};

const RING_TONE: Record<FuelGradeTone | 'price', { ring: string; pill: string }> = {
  price: { ring: 'border-primary text-ink', pill: 'bg-cta text-on-primary' },
  cheap: { ring: 'border-success-text text-success-text', pill: 'bg-success-text text-on-primary' },
  fair: { ring: 'border-ink text-ink', pill: 'bg-ink text-on-primary' },
  pricey: { ring: 'border-warning-text text-warning-text', pill: 'bg-warning-text text-on-primary' },
  expensive: { ring: 'border-error-text text-error-text', pill: 'bg-error-text text-on-primary' },
  none: { ring: 'border-hairline text-muted', pill: 'bg-surface-strong text-body' },
};

/**
 * 전산보고·품질인증 배지. `true`일 때만 보인다 — false(확인된 아님)와 null(원천 미확인)은 그리지 않고
 * "인증 아님"이라고 단정하지 않는다. 아이콘 모양도 달라 색만으로 구분하지 않는다.
 */
export function FuelCertificationBadges({
  isElectronic,
  isKpetro,
}: {
  isElectronic?: boolean | null;
  isKpetro?: boolean | null;
}) {
  const items = [
    isKpetro === true && {
      key: 'kpetro',
      label: '품질인증',
      description: '오피넷에 품질인증 주유소로 표시된 곳입니다.',
      Icon: BadgeCheck,
      tone: 'bg-success-text text-on-primary',
    },
    isElectronic === true && {
      key: 'electronic',
      label: '전산보고',
      description: '오피넷에 석유 거래상황 전산보고 주유소로 표시된 곳입니다.',
      Icon: ReceiptText,
      tone: 'bg-surface-strong text-ink',
    },
  ].filter((item): item is Exclude<typeof item, false> => Boolean(item));
  if (items.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="주유소 인증" data-testid="fuel-cert-badges">
      {items.map(({ key, label, description, Icon, tone }) => (
        <li
          key={key}
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`}
          title={description}
          data-testid="fuel-cert-badge"
          data-cert={key}
        >
          <Icon size={14} aria-hidden="true" />
          {label}
          <span className="sr-only"> · {description}</span>
        </li>
      ))}
    </ul>
  );
}

/** 유종 하나의 시군구 등급 안내("B+ 조금 싸요"). 표본이 모자라면 "비교 부족". */
export function FuelProductGradeBadge({
  grade,
  productLabel,
}: {
  grade: FuelProductGrade;
  productLabel: string;
}) {
  const tone = fuelGradeTone(grade.grade);
  const verdict = fuelGradeVerdict(grade.grade, grade.grade_label);
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${BADGE_TONE[tone]}`}
      data-testid="fuel-product-grade"
      data-tone={tone}
      data-product={grade.product_code}
    >
      {/* 보이는 글자는 화면 읽기에서 숨기고 아래 문장 하나만 읽힌다(겹쳐 읽지 않는다). */}
      <span aria-hidden="true" data-testid="fuel-product-grade-label">
        {verdict}
      </span>
      <span className="sr-only">
        {productLabel} {grade.label} {grade.station_count}곳 중 {verdict}
        {grade.grade ? `, ${fuelAverageDiffSpeech(grade.average_price, grade.difference)}` : ''}
      </span>
    </span>
  );
}

function scopeName(row: FuelPriceComparison, sidoName: string | null | undefined): string {
  if (row.scope === 'nationwide') return '전국';
  if (row.scope === 'sido') return sidoName ?? row.label;
  return row.label;
}

function Ring({
  tone,
  center,
  pill,
  caption,
  diff,
  speech,
  testId,
  scope,
}: {
  tone: FuelGradeTone | 'price';
  center: ReactNode;
  pill: string;
  caption: string;
  diff?: string;
  speech: string;
  testId: string;
  scope?: string;
}) {
  const style = RING_TONE[tone];
  return (
    <li
      className="flex w-[4.75rem] flex-col items-center gap-0.5 text-center"
      data-testid={testId}
      data-tone={tone}
      data-scope={scope}
    >
      <span
        aria-hidden="true"
        className={`inline-flex size-14 items-center justify-center rounded-full border-[3px] text-base font-bold tabular-nums ${style.ring}`}
      >
        {center}
      </span>
      {/* 범위 이름은 링 아래로 — 긴 시군구("창원시 마산합포구")는 두 줄까지 감싸고 전체는 title로. */}
      <span
        aria-hidden="true"
        title={pill}
        className={`relative -mt-2.5 line-clamp-2 max-w-full rounded-md px-1.5 text-xs font-semibold leading-tight [overflow-wrap:anywhere] ${style.pill}`}
        data-testid="fuel-grade-ring-scope"
      >
        {pill}
      </span>
      <span aria-hidden="true" className="text-xs font-semibold text-ink">
        {caption}
      </span>
      {diff && (
        <span aria-hidden="true" className="text-xs tabular-nums text-muted">
          {diff}
        </span>
      )}
      <span className="sr-only">{speech}</span>
    </li>
  );
}

/**
 * 링 네 개: 이 주유소 가격, 그리고 시군구·시도·전국 등급과 평균 대비 차이. 링 모양은 장식이고(aria-hidden)
 * 같은 내용을 링마다 화면 읽기용 문장으로 둔다.
 */
export function FuelGradeRings({
  comparisons,
  price,
  productLabel,
  sidoName,
}: {
  comparisons: readonly FuelPriceComparison[];
  price: number;
  productLabel: string;
  sidoName?: string | null;
}) {
  return (
    <ul
      className="flex flex-wrap items-start justify-around gap-x-2 gap-y-3"
      aria-label={`${productLabel} 가격 비교`}
      data-testid="fuel-grade-rings"
    >
      <Ring
        tone="price"
        center={<span className="text-sm">{Math.round(price).toLocaleString('ko-KR')}</span>}
        pill="원"
        caption={`${productLabel} 값`}
        speech={`이 주유소 ${productLabel} ${formatWon(price)}`}
        testId="fuel-grade-ring-price"
      />
      {comparisons.map((row) => {
        const scope = scopeName(row, sidoName);
        const verdict = fuelGradeVerdict(row.grade, row.grade_label);
        return (
          <Ring
            key={row.scope}
            tone={fuelGradeTone(row.grade)}
            center={row.grade ?? '–'}
            pill={scope}
            caption={row.grade_label ?? '비교 부족'}
            diff={fuelAverageDiffText(row.difference)}
            speech={`${scope} ${row.station_count}곳 중 ${verdict}. ${fuelAverageDiffSpeech(row.average_price, row.difference)}, 낮은 가격부터 ${Math.round(row.percentile)}%.`}
            testId="fuel-grade-ring"
            scope={row.scope}
          />
        );
      })}
    </ul>
  );
}

/** 일시 장애 안내 + "다시 시도". 서버 `Retry-After`가 있으면 그동안 버튼을 잠그고 남은 초를 보인다. */
export function InsightRetry({
  message,
  retryAfter,
  onRetry,
  testId,
  focusAfterRetry,
}: {
  message: string;
  retryAfter: number;
  onRetry: () => void;
  testId: string;
  /** 다시 시도하면 이 영역이 "불러오는 중"으로 바뀌어 버튼이 사라진다 — 초점을 구역 제목으로 옮긴다. */
  focusAfterRetry?: RefObject<HTMLElement | null>;
}) {
  const [left, setLeft] = useState(retryAfter);
  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setLeft((value) => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [left]);
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted"
      role="alert"
      data-testid={testId}
    >
      <p>{message}</p>
      <button
        type="button"
        onClick={() => {
          onRetry();
          focusAfterRetry?.current?.focus();
        }}
        disabled={left > 0}
        className="focus-ring min-h-11 rounded-sm border border-hairline px-3 text-sm font-semibold text-ink hover:bg-surface-soft disabled:cursor-not-allowed disabled:text-muted-soft"
      >
        다시 시도{left > 0 ? ` (${left}초 후)` : ''}
      </button>
    </div>
  );
}
