'use client';

import { InsightRetry } from '@/components/map/FuelStationGrades';
import type { InsightState } from '@/lib/useFuelStationInsights';
import { useId, useRef, type ReactNode } from 'react';

/**
 * 장소 상세 카드의 원천 직결 칸 하나(ADR-086 — 공항 운항·주차, 역 시간표). 다른 상세 칸(이용 안내·위키백과)과 같은
 * 틀: 위 hairline + 제목(h3) + 본문.
 *
 * 상태: 불러오는 중이면 제목과 "불러오는 중", 일시 장애면 제목과 "다시 시도"(서버 `Retry-After` 동안 잠김). 기능
 * 꺼짐(`disabled`)·이 장소에 없음(`unavailable`)이면 칸 전체가 없다 — 빈 제목을 남기지 않는다.
 */
export function InsightSection<T>({
  title,
  state,
  loadingText,
  errorText,
  onRetry,
  testId,
  children,
}: {
  title: string;
  state: InsightState<T> | undefined;
  loadingText: string;
  errorText: string;
  onRetry: () => void;
  testId: string;
  children: (data: T) => ReactNode;
}) {
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  if (state?.state === 'disabled' || state?.state === 'unavailable') return null;
  return (
    <section
      aria-labelledby={headingId}
      className="border-t border-hairline pt-3"
      data-testid={testId}
      data-state={state?.state ?? 'loading'}
      aria-busy={state === undefined || undefined}
    >
      <h3
        id={headingId}
        ref={headingRef}
        tabIndex={-1}
        className="mb-2 text-sm font-semibold text-ink focus:outline-hidden"
      >
        {title}
      </h3>
      {state === undefined && (
        <p className="text-sm text-muted" role="status" data-testid={`${testId}-loading`}>
          {loadingText}
        </p>
      )}
      {state?.state === 'error' && (
        <InsightRetry
          message={errorText}
          retryAfter={state.retryAfter}
          onRetry={onRetry}
          testId={`${testId}-error`}
          focusAfterRetry={headingRef}
        />
      )}
      {state?.state === 'ok' && children(state.data)}
    </section>
  );
}
