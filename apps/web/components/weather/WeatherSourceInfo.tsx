'use client';

import { formatKstStamp } from '@/lib/weatherDay';
import { BackPopover } from '@/components/ui/BackPopover';
import { PopoverContent, PopoverTrigger } from '@kor-travel/ui/popover';
import { AlertTriangle, Info } from 'lucide-react';
import { useId } from 'react';

export interface WeatherSourceInfoProps {
  /** 무엇의 출처인지(예: "예보") — 버튼 이름·팝업 제목에 쓴다. */
  subject: string;
  /** 실제로 보인 값의 출처 이름(이미 사람이 읽는 라벨). */
  providers: readonly string[];
  /** 카드의 가장 최근 갱신 시각(ISO). */
  latestAt?: string | null;
  /** 카드 일부가 늦게 갱신됐는가(서버 `is_stale`). */
  stale?: boolean;
  testId?: string;
}

/**
 * 날씨 값 옆의 작은 출처 아이콘. 누르면 작은 팝업으로 출처·갱신 시각·"오래된 정보" 여부를 보인다 — 출처를
 * 본문에 늘어놓지 않으면서도 한 번에 확인할 수 있게 한다(소유자 요청 2026-11-29). 오래된 정보가 섞이면
 * 아이콘이 경고 색으로 바뀌고 이름·툴팁에도 적는다(색만으로 전하지 않는다).
 */
export function WeatherSourceInfo({
  subject,
  providers,
  latestAt = null,
  stale = false,
  testId = 'trip-weather-source',
}: WeatherSourceInfoProps) {
  const bodyId = useId();
  const updated = formatKstStamp(latestAt);
  const sourceText = providers.length > 0 ? providers.join(', ') : '알 수 없음';
  const name = `${subject} 출처·갱신 정보${stale ? ' (오래된 정보 포함)' : ''}`;
  return (
    <BackPopover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={name}
          title={`출처: ${sourceText}${stale ? ' · 오래된 정보 포함' : ''}`}
          className={`focus-ring relative inline-flex size-6 shrink-0 items-center justify-center rounded-sm before:absolute before:-inset-2.5 before:content-[''] hover:bg-surface-soft ${
            stale ? 'text-warning-text' : 'text-muted hover:text-ink'
          }`}
          data-testid={`${testId}-trigger`}
          data-stale={stale ? 'true' : 'false'}
        >
          {stale ? (
            <AlertTriangle className="size-3.5" aria-hidden="true" />
          ) : (
            <Info className="size-3.5" aria-hidden="true" />
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        collisionPadding={16}
        aria-label={`${subject} 출처`}
        // 안에 누를 것이 없어 열면 팝업 자체가 초점을 받는다 — 내용 전체를 설명으로 묶어 바로 읽힌다.
        aria-describedby={bodyId}
        className="z-overlay block w-60 rounded-sm border border-hairline bg-canvas p-3 text-xs text-body shadow-overlay ring-0"
        data-testid={`${testId}-popover`}
      >
        <div id={bodyId}>
          <p className="mb-1.5 font-semibold text-ink">{subject} 출처</p>
          <dl className="space-y-1">
            <div className="flex gap-2">
              <dt className="w-10 shrink-0 text-muted">출처</dt>
              <dd className="min-w-0 break-words" data-testid={`${testId}-providers`}>
                {sourceText}
              </dd>
            </div>
            {updated && (
              <div className="flex gap-2">
                <dt className="w-10 shrink-0 text-muted">갱신</dt>
                <dd className="tabular-nums" data-testid={`${testId}-updated`}>
                  {updated}
                </dd>
              </div>
            )}
          </dl>
          {stale && (
            <p
              className="mt-2 flex items-start gap-1 rounded-sm bg-warning-bg px-2 py-1 text-warning-text"
              data-testid={`${testId}-stale`}
            >
              <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
              <span>
                오래된 정보 포함 — 이 장소 날씨의 일부 값이 늦게 갱신되었습니다(원천이 어느 값인지는
                구분해 주지 않습니다).
              </span>
            </p>
          )}
        </div>
      </PopoverContent>
    </BackPopover>
  );
}
