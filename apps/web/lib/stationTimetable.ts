import type {
  RailDestinationGroup,
  RailStationLineRef,
  RailStationTimetableResponse,
} from '@pinvi/schemas';

/** 지하철역 시간표 칸(ADR-086)의 화면 계산. */

/** 한 역에서 시간표를 그리는 노선 상한 — 큰 환승역도 이 안이다(요청 폭주 방지). */
export const MAX_TIMETABLE_LINES = 8;

/** 시간표를 부를 노선 — 서버가 `timetable_supported`로 일반철도·KTX를 이미 걸렀다. */
export function timetableLines(lines: readonly RailStationLineRef[]): RailStationLineRef[] {
  return lines.filter((line) => line.timetable_supported).slice(0, MAX_TIMETABLE_LINES);
}

/** 노선 제목 — "서울교통공사 2호선". 운영기관이 노선 이름에 이미 들어 있으면 한 번만. */
export function lineTitle(line: RailStationLineRef): string {
  const operator = line.operator_name?.trim() ?? '';
  const name = line.line_name?.trim() ?? '';
  if (!name) return operator || '노선';
  if (!operator || name.includes(operator)) return name;
  return `${operator} ${name}`;
}

/** 행선지 묶음 제목 — "시청 방면", 도착 전용이면 "종착(도착)". */
export function groupTitle(group: RailDestinationGroup): string {
  if (group.arrival_only) return '이 역 종착(도착)';
  return group.destination_name ? `${group.destination_name} 방면` : '행선지 미상';
}

/** 시간표가 없는 상태의 안내 문구. 시간표가 있으면 null. */
export function timetableNotice(data: RailStationTimetableResponse): string | null {
  if (data.status === 'not_collected') return '아직 이 노선의 시간표를 수집하지 않았습니다.';
  if (data.status === 'unlinked') return '이 노선은 공식 시간표와 연결되지 않았습니다.';
  if (data.status === 'day_unresolved' || data.basis === 'calendar_unavailable')
    return '오늘 운행 요일(평일·토요일·휴일)을 확인하지 못했습니다.';
  if (data.basis === 'overnight_unresolved') return '심야 시간에는 시간표를 보여 주지 않습니다.';
  if (data.groups.length === 0) {
    return data.collection_status === 'no_data'
      ? '제공기관이 이 노선의 시간표를 주지 않습니다.'
      : '오늘 시간표가 없습니다.';
  }
  return null;
}
