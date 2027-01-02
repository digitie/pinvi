import type { LandslideNotice, LandslideNoticeResponse } from '@pinvi/schemas';
import { kstDayClock } from './placeInfo';
import { kstClock, kstDate } from './transportClock';

export const LANDSLIDE_SITE_URL = 'https://sansatai.forest.go.kr';

/** 발령이 있는데 전부 읽지 못했거나 오래됐을 때 덧붙이는 문장. */
export const LANDSLIDE_NOTES: Record<LandslideNoticeResponse['status'], string | null> = {
  ok: null,
  partial: '읽지 못한 발령이 더 있을 수 있습니다.',
  stale: '그 뒤의 발령과 해제는 확인하지 못했습니다.',
  unknown: '그 뒤의 발령과 해제는 확인하지 못했습니다.',
};

/** 발령이 없고 끝까지 읽지도 못했을 때의 문장. 읽었으면 `null`이고 아무것도 보이지 않는다. */
export function landslideUnknownText(status: LandslideNoticeResponse['status']): string | null {
  if (status === 'ok') return null;
  return status === 'partial'
    ? '산사태 예보 일부를 읽지 못했습니다.'
    : '산사태 정보를 확인하지 못했습니다.';
}

/** 발령 시각 줄. `asOf`를 주면 출처와 기준 시각을 붙인다(오늘이면 시각만, 모르면 출처만). */
export function landslideTimeLine(
  notice: LandslideNotice,
  asOf?: string | null,
  nowMs: number = Date.now(),
): string {
  const line = [kstDayClock(notice.issued_at)];
  if (asOf !== undefined) line.push('산림청');
  if (asOf) {
    const today = kstDate(Date.parse(asOf)) === kstDate(nowMs);
    line.push(`${today ? kstClock(asOf) : kstDayClock(asOf)} 기준`);
  }
  return line.join(' · ');
}
