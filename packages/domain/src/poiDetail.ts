/**
 * POI 상세 편집 폼 ↔ `PoiUpdate` 변환 — `docs/api/pois.md`.
 */

import type { PoiUpdate, TripViewPoi } from '@pinvi/schemas';
import { safeExternalUrl } from './visitGuide';
import { MARKER_ICON_OPTIONS, type MarkerIconOption } from './markerIcons';
import { MARKER_PALETTE, type MarkerColorKey } from '@pinvi/design-tokens';

export interface PoiDetailForm {
  color: MarkerColorKey;
  icon: string;
  /** datetime-local 값(`YYYY-MM-DDTHH:mm`) 또는 ''. */
  arrival: string;
  departure: string;
  /** 숫자 문자열 또는 ''. */
  budget: string;
  actual: string;
  note: string;
  url: string;
}

/** 금액 입력 → 음수/비숫자/빈값은 null. */
export function parseAmount(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0) return null;
  return value;
}

export type AmountInputResult = { ok: true; value: number | null } | { ok: false; message: string };

/**
 * 금액 입력을 **사용자에게 이유를 알려주며** 검증한다(`parseAmount`는 잘못된 값을 조용히 null로
 * 삼켜 모바일 자유 텍스트 입력에는 부적합 — issue #215/#206). 빈값은 null(미정)로 통과,
 * 그 외는 0 이상의 십진수만 허용(`PoiUpdate.budget_amount` = nonnegative number).
 */
export function validateAmountInput(raw: string): AmountInputResult {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return { ok: false, message: '금액은 0 이상의 숫자로만 입력해 주세요. (예: 30000)' };
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value > Number.MAX_SAFE_INTEGER) {
    return { ok: false, message: '금액이 너무 큽니다.' };
  }
  return { ok: true, value };
}

/** datetime-local 입력 → ISO(UTC) 또는 null. */
export function datetimeLocalToIso(local: string): string | null {
  if (!local) return null;
  const date = new Date(local);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** ISO → datetime-local 값(로컬 시간 기준). */
export function isoToDatetimeLocal(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

export function buildPoiDetailPatch(form: PoiDetailForm): PoiUpdate {
  return {
    custom_marker_color: form.color,
    custom_marker_icon: form.icon.trim() || 'marker',
    planned_arrival_at: datetimeLocalToIso(form.arrival),
    planned_departure_at: datetimeLocalToIso(form.departure),
    budget_amount: parseAmount(form.budget),
    actual_amount: parseAmount(form.actual),
    user_note: form.note.trim() || null,
    user_url: form.url.trim() || null,
  };
}

/** 고르기 목록 + (목록에 없으면) 지금 아이콘을 맨 앞에 — 카테고리가 준 아이콘을 저장으로 잃지 않게. */
export function poiIconOptions(current: string): readonly MarkerIconOption[] {
  if (MARKER_ICON_OPTIONS.some((option) => option.icon === current)) return MARKER_ICON_OPTIONS;
  return [{ icon: current, label: '지금 아이콘' }, ...MARKER_ICON_OPTIONS];
}

function colorKeyOf(value: string | null): MarkerColorKey {
  return value != null && Object.hasOwn(MARKER_PALETTE, value) ? (value as MarkerColorKey) : 'P-13';
}

export function poiDetailForm(poi: TripViewPoi): PoiDetailForm {
  return {
    color: colorKeyOf(poi.marker_color),
    icon: poi.marker_icon ?? 'marker',
    arrival: isoToDatetimeLocal(poi.planned_arrival_at),
    departure: isoToDatetimeLocal(poi.planned_departure_at),
    budget: poi.budget_amount ?? '',
    actual: poi.actual_amount ?? '',
    note: poi.user_note ?? '',
    url: poi.user_url ?? '',
  };
}

export * from './manualPoi';

/** 자유 입력은 날짜 자동 보정이나 잘못된 비용의 null 변환 전에 검사한다. */
export function validatePoiDetails(form: PoiDetailForm): string | null {
  const budget = validateAmountInput(form.budget);
  if (!budget.ok) return '예산: ' + budget.message;
  const actual = validateAmountInput(form.actual);
  if (!actual.ok) return '실제 비용: ' + actual.message;
  if (form.url.trim() && !safeExternalUrl(form.url.trim()))
    return 'http 또는 https 주소를 입력하세요.';
  for (const value of [form.arrival, form.departure]) {
    if (value && isoToDatetimeLocal(datetimeLocalToIso(value)) !== value)
      return '유효한 날짜와 시간을 YYYY-MM-DD HH:mm 형식으로 입력하세요.';
  }
  if (form.arrival && form.departure && form.departure < form.arrival)
    return '출발 예정 시각은 도착 예정 시각보다 빠를 수 없습니다.';
  return null;
}
