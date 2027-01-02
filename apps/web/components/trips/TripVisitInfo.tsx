'use client';

import { OperationUnconfirmedBadge } from '@/components/map/OperationUnconfirmedBadge';
import { TimeText } from '@/components/map/TimeText';
import { useVisitCard } from '@/lib/useVisitCard';
import {
  cardOperationUnconfirmed,
  cardTemporarilyClosed,
  cardVisitGuides,
  closureAsOfLabel,
  safeExternalUrl,
  todayHoursLine,
} from '@pinvi/domain';
import type { FeatureDetailCard, TripViewPoi } from '@pinvi/schemas';
import { ChevronDown, Clock3, ExternalLink, StickyNote } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

// 조회 당시 영업 상태·전날 연장 마감과 방문일 운영시간은 구분한다.
function visitHours(card: FeatureDetailCard | null, day: string | null, isHoliday: boolean) {
  if (card?.kind !== 'place') return null;
  if (cardTemporarilyClosed(card))
    return ['현재 휴장', closureAsOfLabel(card)].filter(Boolean).join(' · ');
  const summary = card.hours_summary;
  const exception = summary?.exceptions.find((line) => line.startsWith(day + ': '));
  if (day && exception) return exception.slice(day.length + 2);
  // 여행 일자의 공휴일은 서버에서 is_holiday로 거른다. 주간표에 포함되지 않는 별도 원문이다.
  if (isHoliday) {
    const holiday = summary?.source_text.find((line) => line.startsWith('공휴일: '));
    const times = holiday?.match(/^공휴일: (\d\d):?(\d\d)~(\d\d):?(\d\d)$/);
    if (times) return times[1] + ':' + times[2] + '~' + times[3] + ':' + times[4];
    if (holiday === '공휴일: 휴무') return '휴무';
    return null;
  }
  const week = summary?.week.length
    ? summary.week
    : (card.business_hours
        ?.split('\n')
        .map((line) => line.trim())
        .filter(Boolean) ?? []);
  const line = day
    ? todayHoursLine(week, Date.parse(day + 'T12:00:00+09:00'))
    : week.length === 1 && !/^[월화수목금토일]요일/.test(week[0]!)
      ? week[0]
      : null;
  if (line) {
    const text = line.replace(/^[월화수목금토일]요일:\s*/, '');
    return text === '정보 없음' ? null : text;
  }
  if (week.length || summary?.exceptions.length) return null;
  return (
    cardVisitGuides(card)
      .filter((guide) => guide.hours_apply !== false)
      .map((guide) => guide.usage_hours?.trim())
      .find(Boolean) || null
  );
}

function VisitNote({ note }: { note: string }) {
  const text = useRef<HTMLSpanElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [clipped, setClipped] = useState(false);
  useEffect(() => {
    const element = text.current;
    if (!element || expanded) return;
    const measure = () => setClipped(element.scrollHeight > element.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [expanded, note]);
  return (
    <div className="flex items-start gap-1.5 text-body" data-testid="trip-visit-note">
      <StickyNote className="mt-0.5 size-3.5 shrink-0 text-muted" aria-label="메모" />
      <span
        ref={text}
        className={
          'min-w-0 flex-1 whitespace-pre-wrap break-words ' + (expanded ? '' : 'line-clamp-2')
        }
      >
        {note}
      </span>
      {(expanded || clipped) && (
        <button
          type="button"
          className="focus-ring -my-2 grid size-9 shrink-0 place-items-center rounded-sm text-muted"
          aria-label={expanded ? '메모 접기' : '메모 펼치기'}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          <ChevronDown className={expanded ? 'size-4 rotate-180' : 'size-4'} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

// 일정에 나타난 장소만 지도와 같은 기본 카드를 읽는다. 저장·외부 보강 요청은 하지 않는다.
export function TripVisitInfo({
  poi,
  date,
  isHoliday = false,
}: {
  poi: TripViewPoi;
  date: string | null;
  isHoliday?: boolean;
}) {
  const anchor = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(typeof IntersectionObserver === 'undefined');
  const id = poi.feature_resolution_state === 'found' ? poi.feature_id : null;
  const card = useVisitCard(seen ? id : null);
  // 받은 시간표는 스크롤해도 자리를 유지한다. 아직 대기 중인 행만 화면에서 사라지면 취소한다.
  useEffect(() => {
    if (card || typeof IntersectionObserver === 'undefined' || !id || !anchor.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      setSeen(!!entry?.isIntersecting);
    });
    observer.observe(anchor.current);
    return () => observer.disconnect();
  }, [card, id]);
  const hours = visitHours(card, date, isHoliday);
  const href = safeExternalUrl(poi.user_url) ?? safeExternalUrl(card?.homepage_url);
  const note = poi.user_note?.trim();
  return (
    <div
      ref={anchor}
      className="ml-8 space-y-1.5 text-sm leading-5 [&:not(:empty)]:mt-1.5"
      data-testid="trip-visit-info"
    >
      {(poi.operation_unconfirmed || cardOperationUnconfirmed(card)) && (
        <OperationUnconfirmedBadge testId="trip-visit-unconfirmed" />
      )}
      {(hours || href) && (
        <div className="flex items-center gap-1.5">
          {hours && (
            <>
              <Clock3 className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
              <span
                className="min-w-0 break-words break-keep text-ink"
                data-testid="trip-visit-hours"
              >
                {!/^(체크인|입실|운영시간|이용시간|현재 휴장)/.test(hours) && (
                  <span className="text-muted">운영시간 </span>
                )}
                <TimeText>{hours}</TimeText>
              </span>
            </>
          )}
          {href && (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="focus-ring -my-2 inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 rounded-sm text-cta"
              title="추가 정보 (새 창)"
              aria-label={(poi.title ?? '장소') + ' 추가 정보 (새 창)'}
            >
              <ExternalLink className="size-4" aria-hidden="true" />
              {!hours && '추가 정보'}
            </a>
          )}
        </div>
      )}
      {note && <VisitNote note={note} />}
    </div>
  );
}
