/**
 * 장소 정보 패널(웹 `PlaceInfoPanel`·모바일 장소 시트) 공용 문구·판정.
 */
import { ApiError } from '@pinvi/api-client';
import { cardTemporarilyClosed } from './sourceIntroduction';
import type { FeatureDetailCard, PoiPlaceDetails } from '@pinvi/schemas';
import { contactSegments } from './visitGuide';
import { kstDateKey } from './weatherNow';

const SOURCE_LABELS: Record<string, string> = {
  kor_travel_map: '공공데이터(한국 여행 지도)',
  // Map visitor_info(ADR-126)의 이용시간·휴무를 쓴 필드는 그 원천을 출처로 적는다.
  tourapi: '한국관광공사',
  krheritage: '국가유산청, www.khs.go.kr',
  datagokr_museum: '공공데이터포털 전국박물관미술관정보표준데이터',
  krforest_recreation_forest: '공공데이터포털 전국휴양림표준데이터',
  // 2차 원천(ADR-085) — 서버 `SOURCE_ATTRIBUTION`과 같은 문구.
  tourapi_photo_gallery: '한국관광공사 관광사진 갤러리',
  gocamping: '한국관광공사 고캠핑',
  mof_beach: '해양수산부',
};
const WEEKDAYS = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];

/** 지도·여행 화면이 같은 조회 결과를 쓴다. 상태 시각과 시간표의 영업일은 다를 수 있다. */
export function cardHours(card: FeatureDetailCard | null | undefined, fresh: boolean) {
  if (card?.kind !== 'place' || !card.hours_summary) return null;
  const hours = card.hours_summary;
  const status = { open: '영업 중', closed: '영업 외 시간', unknown: '영업 여부 미확인' }[
    hours.status
  ];
  const schedule = hours.carry_until ? `${hours.carry_until}까지` : hours.text;
  const historical = !fresh && hours.status !== 'unknown';
  const title = historical ? `조회 당시 ${status}` : status;
  const headline = cardTemporarilyClosed(card)
    ? null
    : hours.status === 'unknown'
      ? title
      : `${title} · ${schedule}`;
  const localDay = WEEKDAYS[new Date(hours.as_of.slice(0, 10)).getUTCDay()];
  const week = hours.week.map((line) => {
    const split = line.indexOf(': ');
    const day = split < 0 ? '' : line.slice(0, split);
    const text = split < 0 ? line : line.slice(split + 2);
    return {
      day,
      text,
      today: fresh && day === localDay,
      timed: text.includes('~') || text === '24시간',
    };
  });
  const groups = [
    { label: '예외일', lines: hours.exceptions },
    { label: '원문', lines: hours.source_text },
  ].filter((group) => group.lines.length > 0);
  return {
    headline,
    active: fresh && hours.status === 'open',
    asOf: `${hours.carry_until ? '전날 영업 · ' : ''}${hours.as_of} 기준`,
    week,
    groups,
    source: `출처: ${SOURCE_LABELS.kor_travel_map}`,
  };
}

export type CardHours = NonNullable<ReturnType<typeof cardHours>>;

/** 상세 카드가 대체한 Map 시간만 생략한다. 다른 원천과 저장된 연락처는 유지한다. */
export function remainingPlaceDetails(details: PoiPlaceDetails | null, hours: CardHours | null) {
  if (!details || !hours) return details;
  const sources = { ...details.sources };
  const result = { ...details, sources };
  if (sources.opening_hours === 'kor_travel_map') {
    result.opening_hours = [];
    delete sources.opening_hours;
  }
  if (sources.closed_days === 'kor_travel_map') {
    result.closed_days = null;
    delete sources.closed_days;
  }
  return result;
}

/** 구버전·원문 응답은 다른 요일 한 줄을 오늘 안내로 올리지 않는다. */
export function todayHoursLine(hours: readonly string[], now: number): string | null {
  if (hours.length === 0) return null;
  if (hours.length === 1 && !WEEKDAYS.some((day) => hours[0]!.startsWith(day))) return hours[0]!;
  const weekday = WEEKDAYS[new Date(Date.parse(`${kstDateKey(now)}T00:00:00Z`)).getUTCDay()]!;
  return hours.find((line) => line.startsWith(weekday)) ?? null;
}

/** 보일 영업 정보(영업시간·휴무일·전화·웹사이트)가 하나라도 있는가. */
export function hasAnyPlaceDetail(details: PoiPlaceDetails | null): details is PoiPlaceDetails {
  return (
    details != null &&
    (details.opening_hours.length > 0 ||
      details.closed_days != null ||
      details.phone != null ||
      details.website != null)
  );
}

/** "출처: 공공데이터(한국 여행 지도) · 2026-11-17 확인". */
export function placeDetailsSourceLine(details: PoiPlaceDetails | null): string {
  if (!details) return '';
  const sources = Array.from(
    new Set(Object.values(details.sources).map((key) => SOURCE_LABELS[key] ?? key)),
  );
  return [
    sources.length > 0 ? `출처: ${sources.join(', ')}` : null,
    details.fetched_at ? `${kstDateKey(Date.parse(details.fetched_at))} 확인` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * `tel:` 주소(숫자·+만). 원문에 번호가 여럿이면("033-640-4531, 4532") 첫 번호만 쓴다. 걸 번호가 없으면 null이고
 * 화면은 원문을 글자로만 보인다.
 */
export function telHref(phone: string): string | null {
  for (const segment of contactSegments(phone)) if (segment.kind === 'tel') return segment.href;
  // 국내 전화 꼴이 아닌 값(국번 괄호, +82, 120 같은 짧은 번호)은 구분자 앞 조각의 숫자를 모은다.
  for (const part of phone.split(/[,/;~\n]|또는|내선/)) {
    const number = part.replace(/[^0-9+]/g, '');
    if (/^\+?[0-9]{3,}$/.test(number)) return `tel:${number}`;
  }
  return null;
}

/** "다시 읽어오기" 실패 문구 — 429는 기다릴 시간, 403은 편집 권한 안내. */
export function placeDetailsRefreshErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 429) {
    const wait = error.retryAfterSeconds ?? null;
    return wait ? `${wait}초 뒤에 다시 읽어올 수 있습니다.` : '잠시 뒤에 다시 읽어올 수 있습니다.';
  }
  if (error instanceof ApiError && error.status === 403) {
    return '이 여행을 편집할 수 있는 사람만 다시 읽어올 수 있습니다.';
  }
  return '장소 정보를 다시 읽어오지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
}

/** 장소 정보 출처 이름표(원천 → 화면 문구). 데이터 출처 고지 대조 시험(web `dataSourcesCoverage.test.ts`)이 읽는다. */
export const PLACE_DETAIL_SOURCE_LABELS: Readonly<Record<string, string>> = SOURCE_LABELS;

/** 한 장소에 실패 시 재시도 한 번까지 청구될 수 있다. 접수 결과는 다시 확인을 요구하지 않는다. */
export function aiBackfillNotice(count: number, submitted: boolean) {
  if (!count) return { maximum: null, message: '새로 검색할 장소가 없습니다.' };
  if (submitted)
    return {
      maximum: null,
      message: `${count}곳을 대기열에 추가했습니다. 조사가 끝나는 대로 장소 상세에 표시됩니다.`,
    };
  return {
    maximum: count,
    message: `미검색 장소 ${count}곳을 확인합니다. 중복 장소를 제외하고 실패 시 1회 재시도를 포함해 최대 ${count * 2}회의 유료 검색이 발생합니다. 지원하지 않는 장소는 제외됩니다.`,
  };
}
