/**
 * 장소 이용 안내(Map visitor_info 투영 `VisitGuide`) 공용 표시 규칙 — 웹 `VisitGuide`·모바일 `VisitGuide`와
 * 그것을 항목으로 두는 웹 `PlaceInfoPanel`·모바일 `PlaceSheet`이 같은 줄·같은 배지를 쓴다.
 * 원천 문장은 해석하지 않고 그대로 보인다(요금만 원천이 숫자로 준 것을 원 단위로 적는다).
 * 모르는 요금 대상·무장애 분류 값은 보이지 않는다(서버가 값을 늘려도 앱이 깨지지 않게).
 */
import type {
  AccessibilityGroup,
  AccessibilityItem,
  BeachGuide,
  FeeAudience,
  PoiPlaceDetails,
  VisitFee,
  VisitGuide,
} from '@pinvi/schemas';

export const FEE_AUDIENCE_LABEL: Record<FeeAudience, string> = {
  adult: '성인',
  youth: '청소년',
  child: '어린이',
};

export const ACCESSIBILITY_GROUP_LABEL: Record<AccessibilityGroup, string> = {
  physical: '지체장애',
  visual: '시각장애',
  hearing: '청각장애',
  infant_family: '영유아 가족',
};

const ACCESSIBILITY_ORDER: AccessibilityGroup[] = [
  'physical',
  'visual',
  'hearing',
  'infant_family',
];
const FEE_ORDER: FeeAudience[] = ['adult', 'youth', 'child'];

/**
 * 식별자가 없는 표시 목록의 React key — 같은 내용이 반복돼도 구분하고, 내용이 같으면 재정렬해도 key가 유지된다
 * (배열 index를 key로 쓰지 않는다).
 */
export function withDisplayKeys<T>(
  items: readonly T[],
  identify: (item: T) => string,
): { item: T; key: string }[] {
  const occurrences = new Map<string, number>();
  return items.map((item) => {
    const identity = identify(item);
    const occurrence = occurrences.get(identity) ?? 0;
    occurrences.set(identity, occurrence + 1);
    return { item, key: JSON.stringify([identity, occurrence]) };
  });
}

/** 1234567 → "1,234,567" (런타임 Intl 차이에 기대지 않는다). */
function groupThousands(amount: number): string {
  return String(Math.trunc(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export interface FormatFeesOptions {
  /**
   * 0원을 "무료"로 적을지(기본 true). 요금 원문(`fee_text`)이 함께 있으면 0원이 조건부(예: 일부 대상만 무료)일 수
   * 있어 해석하지 않고 "0원"으로 적는다.
   */
  zeroAsFree?: boolean;
}

/** 구조화 요금 → "성인 2,000원 · 청소년 1,000원 · 어린이 무료". 비어 있으면 null. */
export function formatFees(
  fees: readonly VisitFee[],
  { zeroAsFree = true }: FormatFeesOptions = {},
): string | null {
  const sorted = FEE_ORDER.flatMap((audience) => fees.filter((fee) => fee.audience === audience));
  if (sorted.length === 0) return null;
  return sorted
    .map((fee) => {
      const label = FEE_AUDIENCE_LABEL[fee.audience as FeeAudience];
      const amount =
        fee.amount_krw === 0 && zeroAsFree ? '무료' : `${groupThousands(fee.amount_krw)}원`;
      return `${label} ${amount}`;
    })
    .join(' · ');
}

export interface VisitGuideRow {
  key: string;
  label: string;
  /** 표시할 줄들 — 각 줄은 원천 문장 그대로(줄바꿈 포함 가능, 텍스트로만 그린다). */
  lines: string[];
}

/** 표에서 뺄 줄 — 같은 화면의 영업 정보 항목이 이미 이용시간·휴무를 보이면 겹쳐 보이지 않게 뺀다. */
export type VisitGuideOmittable = 'usage_hours' | 'rest_days';

export interface VisitGuideOptions {
  omit?: readonly VisitGuideOmittable[];
}

/** 이용 안내 표 줄(값이 있는 것만, 고정 순서). 배지(무장애·반려동물 상세)는 따로 그린다. */
export function visitGuideRows(
  guide: VisitGuide,
  options: VisitGuideOptions = {},
): VisitGuideRow[] {
  const omit = new Set(options.omit ?? []);
  const rows: VisitGuideRow[] = [];
  const push = (key: string, label: string, ...values: (string | null | undefined)[]) => {
    const lines = values.filter((value): value is string => Boolean(value?.trim()));
    if (lines.length > 0) rows.push({ key, label, lines });
  };
  if (!omit.has('usage_hours')) push('usage_hours', '이용시간', guide.usage_hours);
  if (!omit.has('rest_days')) push('rest_days', '휴무일', guide.rest_days);
  push('fees', '요금', formatFees(guide.fees, { zeroAsFree: !guide.fee_text }), guide.fee_text);
  push('discount', '할인', guide.discount);
  push('parking', '주차', guide.parking);
  push('parking_fee', '주차 요금', guide.parking_fee);
  push('reservation', '예약', guide.reservation);
  push('inquiry', '문의', guide.inquiry);
  push('transport', '교통', guide.transport);
  push('facilities', '시설', guide.facilities);
  push('capacity', '수용 인원', guide.capacity);
  if (guide.accommodation_available !== null) {
    push('accommodation', '숙박', guide.accommodation_available ? '가능' : '불가');
  }
  push('pet_note', '반려동물', guide.pet_note);
  return rows;
}

export interface AccessibilityGroupView {
  group: AccessibilityGroup;
  label: string;
  items: AccessibilityItem[];
}

/** 무장애 안내를 분류별로 묶는다(고정 순서, 빈 분류·모르는 분류 없음). */
export function groupAccessibility(items: readonly AccessibilityItem[]): AccessibilityGroupView[] {
  return ACCESSIBILITY_ORDER.map((group) => ({
    group,
    label: ACCESSIBILITY_GROUP_LABEL[group],
    items: items.filter((item) => item.group === group),
  })).filter((view) => view.items.length > 0);
}

/** 무장애 배지 — 원문을 해석하지 않고 아는 분류의 항목이 하나라도 있으면 보인다. */
export function hasAccessibilityBadge(guide: VisitGuide): boolean {
  return groupAccessibility(guide.accessibility).length > 0;
}

/** 보여 줄 이용 안내가 있는가 — 없으면 블록·항목을 만들지 않는다(뺄 줄을 뺀 뒤 기준). */
export function visitGuideHasContent(
  guide: VisitGuide | null | undefined,
  options: VisitGuideOptions = {},
): guide is VisitGuide {
  if (!guide) return false;
  return (
    visitGuideRows(guide, options).length > 0 ||
    hasAccessibilityBadge(guide) ||
    beachGuideView(guide) !== null
  );
}

// ── 해수욕장 안내(해양수산부 해수욕장정보, Map ADR-129 · PinVi ADR-085) ─────────────

/** 해수욕장 칸 제목(웹 h4·모바일 header 공용). */
export const BEACH_GUIDE_TITLE = '해수욕장 안내';

/**
 * 값이 아닌 자리표시 — 서버·Map이 이미 거르지만 화면도 한 번 더 거른다(서버 `_PLACEHOLDER_RE`와 같은 규칙, 대소문자
 * 무시, 전체 일치). "해당사항 없음"·"정보 없음"·"미정"·"-"·"없음(문의 바람)"처럼 자리표시 뒤에 괄호 덧붙임만 있는 값도.
 */
const PLACEHOLDER_RE =
  /^(?:없음|미상|미정|미확인|확인\s*불가|해당\s*(?:사항\s*)?없음|(?:정보|자료|내용)\s*없음|-+|\.+|x|null|none|n\/?a)(?:\s*\(.*\))?$/i;

/** 값이 아닌 자리표시인지(앞뒤 공백 무시). */
export function isPlaceholderText(text: string): boolean {
  return PLACEHOLDER_RE.test(text.trim());
}

function meaningful(value: string | null | undefined): string | null {
  const text = value?.trim();
  return text && !isPlaceholderText(text) ? text : null;
}

/**
 * 60 → "60m", 1800 → "1,800m", 12.5 → "12.5m"(소수 첫째 자리까지). 0.05 m 미만은 "0m"로 반올림하지 않고 "0.1m 미만".
 * 0 이하·비정상·100 km 초과는 null.
 */
export function formatMeters(value: number | null | undefined): string | null {
  if (value == null || !Number.isFinite(value) || value <= 0 || value > 100_000) return null;
  const rounded = Math.round(value * 10) / 10;
  if (rounded === 0) return '0.1m 미만';
  const [whole, fraction] = String(rounded).split('.');
  return `${groupThousands(Number(whole))}${fraction ? `.${fraction}` : ''}m`;
}

/**
 * 사용자가 눌러 가는 외부 링크 — `http://`·`https://`로 시작하고, 계정·공백·백슬래시 없음, 호스트 있음. 그 밖은
 * null(링크를 만들지 않는다). 서버(`external_link_url`)도 같은 규칙으로 거른다(이중 확인 — WHATWG가 고쳐 읽는
 * `http:\\evil.com`·`https:evil.com`도 서버처럼 거부). 이미지가 아니라 링크라 https로 올리지 않는다.
 */
export function safeExternalUrl(url: string | null | undefined): string | null {
  if (!url || url.length > 2048 || /\s/.test(url) || url.includes('\\')) return null;
  if (!/^https?:\/\//i.test(url)) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password || !parsed.hostname) return null;
    return url;
  } catch {
    return null;
  }
}

/** 링크 목적지 호스트("www.gn.go.kr") — 원천이 단 이름과 목적지가 다를 수 있어 함께 보인다. */
function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

/** 원문 한 조각 — 글자 그대로 또는 전화번호(tel 링크). */
export type ContactSegment =
  { kind: 'text'; text: string } | { kind: 'tel'; text: string; href: string };

/**
 * 국내 전화번호 꼴만 — 지역번호(02·0[3-6][1-5])·이동통신(01[016-9])·인터넷/평생(070·050)·수신자 부담(080)으로
 * 시작하는 9~11자리, 그리고 하이픈이 있는 대표번호(15xx·16xx·18xx-xxxx). 숫자열이 우연히 대표번호 꼴인 값("1999 2000",
 * 하이픈 없는 8자리)은 전화로 보지 않는다. 앞뒤가 숫자면 맞지 않는다(긴 숫자열의 일부). 3자리 긴급번호(119 등)는 원문
 * 그대로 둔다.
 */
const PHONE_RE =
  /(?:02|0[3-6][1-5]|01[016-9]|0[57]0|080)[-. ]?[0-9]{3,4}[-. ]?[0-9]{4}|1[568][0-9]{2}-[0-9]{4}/g;
const DIGIT_RE = /[0-9]/;

/**
 * 비상연락처 원문("OO보건지소(033-640-4531)")을 글자·전화번호 조각으로 나눈다 — 원문은 바꾸지 않고(조각을 이으면
 * 원문 그대로), 전화번호 꼴만 `tel:` 링크로 만든다. (앞뒤 숫자 검사는 lookbehind 없이 — 모바일 JS 엔진 호환.)
 */
export function contactSegments(text: string): ContactSegment[] {
  const segments: ContactSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(PHONE_RE)) {
    const start = match.index ?? 0;
    const number = match[0];
    const end = start + number.length;
    if (DIGIT_RE.test(text.charAt(start - 1)) || DIGIT_RE.test(text.charAt(end))) continue;
    const digits = number.replace(/[^0-9]/g, '');
    if (start > last) segments.push({ kind: 'text', text: text.slice(last, start) });
    segments.push({ kind: 'tel', text: number, href: `tel:${digits}` });
    last = end;
  }
  if (last < text.length) segments.push({ kind: 'text', text: text.slice(last) });
  return segments;
}

/** 해수욕장 안내 한 줄(고정 순서). 관련 사이트는 링크 글자·목적지 호스트, 비상연락처는 조각. */
export type BeachGuideRow =
  | { key: 'characteristics' | 'width' | 'length'; label: string; text: string }
  | { key: 'related_site'; label: string; text: string; href: string; host: string }
  | { key: 'emergency_contact'; label: string; text: string; segments: ContactSegment[] };

export interface BeachGuideView {
  rows: BeachGuideRow[];
}

/**
 * 이용 안내의 해수욕장 칸 — 보일 줄(값이 있는 것만, 고정 순서). 해수욕장 원천(`mof_beach`)이 아니거나 보일 줄이
 * 없으면 null. 폭·총연장은 단위(m)를 붙여 적고, 관련 사이트는 안전한 http(s) 링크일 때만(글자는 원천 이름, 없으면 호스트 —
 * 목적지 호스트를 함께 보인다), 비상연락처는 원문 그대로 두되 전화번호만 tel 링크다.
 */
export function beachGuideView(guide: VisitGuide | null | undefined): BeachGuideView | null {
  const beach: BeachGuide | null | undefined = guide?.provider === 'mof_beach' ? guide.beach : null;
  if (!beach) return null;
  const rows: BeachGuideRow[] = [];
  const characteristics = meaningful(beach.characteristics);
  if (characteristics) rows.push({ key: 'characteristics', label: '특징', text: characteristics });
  const width = formatMeters(beach.width_m);
  if (width) rows.push({ key: 'width', label: '해변 폭', text: width });
  const length = formatMeters(beach.length_m);
  if (length) rows.push({ key: 'length', label: '해변 길이(총연장)', text: length });
  const href = safeExternalUrl(beach.related_site_url);
  if (href) {
    const host = hostOf(href);
    rows.push({
      key: 'related_site',
      label: '관련 사이트',
      text: meaningful(beach.related_site_name) ?? host,
      href,
      host,
    });
  }
  const contact = meaningful(beach.emergency_contact);
  if (contact) {
    rows.push({
      key: 'emergency_contact',
      label: '비상연락처',
      text: contact,
      segments: contactSegments(contact),
    });
  }
  return rows.length > 0 ? { rows } : null;
}

/**
 * 장소 정보 패널·시트의 영업 정보 항목이 이미 보이는 줄 — 이용 안내에서 겹치지 않게 뺀다.
 * 저장된 영업 정보의 그 필드 출처(`sources`)가 이 이용 안내의 원천과 같을 때만 뺀다 — 출처가 다르면(구조화
 * 영업시간·옛 값·다른 원천) 서로 다른 내용일 수 있어 둘 다 보인다.
 * (지도 상세 카드는 영업 정보 항목이 없으므로 빼지 않는다.)
 */
export function omitShownHours(
  details:
    | {
        opening_hours: readonly string[];
        closed_days: string | null;
        sources: Readonly<Record<string, string>>;
      }
    | null
    | undefined,
  provider: string | null | undefined,
): VisitGuideOmittable[] {
  if (!details || !provider) return [];
  const omit: VisitGuideOmittable[] = [];
  if (details.opening_hours.length > 0 && details.sources.opening_hours === provider) {
    omit.push('usage_hours');
  }
  if (details.closed_days && details.sources.closed_days === provider) omit.push('rest_days');
  return omit;
}

/** 원천에 이미 표시하는 항목은 보강본에서 다시 노출하지 않는다. */
export function visitCoverage(
  details: PoiPlaceDetails | null | undefined,
  guides: readonly VisitGuide[] = [],
) {
  const rows = new Set(guides.flatMap((guide) => visitGuideRows(guide).map((row) => row.key)));
  return {
    hours: Boolean(details?.opening_hours.some((line) => line.trim())) || rows.has('usage_hours'),
    closed_days: Boolean(details?.closed_days?.trim()) || rows.has('rest_days'),
    parking: rows.has('parking'),
    parkingFees: guides.map((g) => g.parking_fee?.trim() ?? '').filter(Boolean),
    admission: rows.has('fees'),
    reservations: rows.has('reservation'),
    homepage: Boolean(details?.website?.trim()),
  };
}
