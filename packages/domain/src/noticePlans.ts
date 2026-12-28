import {
  CoordSchema,
  type NoticePlan,
  type NoticePlanCuratedPick,
  type NoticePlanEventPick,
} from '@pinvi/schemas';

export const noticePlanFilters = [
  { value: 'all', label: '전체' },
  { value: 'recommended', label: '추천' },
  { value: 'seasonal', label: '시즌' },
  { value: 'festival', label: '축제' },
] as const;

export function filterNoticePlans(plans: NoticePlan[], search: string) {
  const words = search.trim().toLowerCase().split(/\s+/);
  if (!words[0]) return plans;
  return plans.filter((plan) => {
    const text = [plan.title, plan.destination, plan.summary, plan.source_name]
      .join(' ')
      .toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

export interface AddablePlace {
  feature_id: string;
  name: string;
  kind: string;
  category: string | null;
  lon: number;
  lat: number;
  marker_color?: string | null;
  marker_icon?: string | null;
  /** 이 날짜와 같은 일자를 기본 선택한다(행사 시작일). */
  preferred_date?: string | null;
}

export const noticePickLimit = 3;

export const noticeStatusLabel: Record<NoticePlanEventPick['status'], string | null> = {
  ongoing: '진행 중',
  scheduled: '예정',
  ended: null,
  unknown: null,
};

export function eventToPlace(event: NoticePlanEventPick): AddablePlace | null {
  const coord = CoordSchema.safeParse({ lon: event.lon, lat: event.lat });
  if (!coord.success) return null;
  return {
    feature_id: event.feature_id,
    name: event.name,
    kind: 'event',
    category: null,
    ...coord.data,
    marker_color: event.marker_color,
    marker_icon: event.marker_icon,
    preferred_date: event.start_date,
  };
}

export function curatedToPlace(pick: NoticePlanCuratedPick): AddablePlace | null {
  const coord = CoordSchema.safeParse({ lon: pick.lon, lat: pick.lat });
  if (!coord.success) return null;
  return {
    feature_id: pick.feature_id,
    name: pick.name,
    kind: pick.kind,
    category: pick.category,
    ...coord.data,
  };
}

/** 추천 여행 주변 정보(축제·큐레이션) 표시용 포맷터 — `components/notice-plans/NoticePlanHighlights.tsx`. */

const dateFormatter = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: 'short',
  day: 'numeric',
});

function formatDay(value: string): string {
  // date-only 값을 서울 자정으로 고정해 표시 시간대와 상관없이 같은 날짜가 나오게 한다.
  return dateFormatter.format(new Date(`${value}T00:00:00+09:00`));
}

export function formatEventPeriod(start: string | null, end: string | null): string {
  if (!start && !end) return '일정 미정';
  if (!start || !end || start === end) return formatDay((start ?? end) as string);
  return `${formatDay(start)} – ${formatDay(end)}`;
}

export function formatNearDistance(meters: number | null): string | null {
  if (meters == null) return null;
  if (meters < 1000) return `일정 장소에서 ${Math.round(meters)}m`;
  return `일정 장소에서 ${(meters / 1000).toFixed(1)}km`;
}
