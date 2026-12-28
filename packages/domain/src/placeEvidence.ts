import type { ContainingArea } from '@pinvi/schemas';
/** 제목에 든 회차 연도 — "2025~2026 한국관광 100선", "한국관광 100선 2025-2026", "2026년 …". */
const ROUND = /\d{4}(?:\s*[-~–]\s*\d{2,4})?년?/;
export function videoTimestamp(seconds: number) {
  const h = Math.floor(seconds / 3600);
  return [...(h ? [h] : []), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

/** 회차만 다른 같은 추천을 한 묶음으로 만든다. 회차가 없는 제목은 그대로 한 묶음이다. */
export function recommendationGroups(titles: readonly string[]) {
  const groups = new Map<string, { title: string; round: string }[]>();
  for (const title of titles) {
    const round = ROUND.exec(title)?.[0] ?? '';
    const name = title.replace(round, '').replace(/\s+/g, ' ').trim() || title;
    groups.set(name, [...(groups.get(name) ?? []), { title, round: round || title }]);
  }
  return [...groups].map(([name, rounds]) => ({ name, rounds }));
}

/**
 * 구역 이름 → "○○ 안" 문구. 국립공원·위험지역은 종류어가 없으면 덧붙인다(“지리산” → “지리산 국립공원 안”).
 * 보호지역은 지정 종류가 제각각(도립공원·명승·천연기념물·습지보호지역…)이라 일괄 "보호지역"을 붙이지 않고
 * 서버가 준 지정 종류 이름을 괄호로 곁에 둔다(“남한산성(도립·군립공원) 안”). 모르는 종류는 이름만 쓴다.
 */
export function containingAreaLabel(area: ContainingArea): string {
  const name = area.name.trim();
  if (area.area_kind === 'national_park') {
    return name.includes('국립공원') ? `${name} 안` : `${name} 국립공원 안`;
  }
  if (area.area_kind === 'hazard_zone') {
    return name.includes('위험') ? `${name} 안` : `${name} 위험지역 안`;
  }
  const kind = area.category_label?.trim();
  if (area.area_kind === 'protected_area' && kind && !name.includes(kind)) {
    return `${name}(${kind}) 안`;
  }
  return `${name} 안`;
}
