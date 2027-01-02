import { describe, expect, it } from 'vitest';
import { alertCheckLine, alertCheckSection } from './placeInfo';

describe('기상특보 확인 안 됨', () => {
  const check = { last_success_at: '2027-01-01T21:10:00Z', last_alerts: ['강풍주의보'] };

  it('접힌 줄에 마지막으로 확인한 한국 시각과 특보 이름을 적는다', () => {
    expect(alertCheckLine(check)).toBe('마지막 확인 1월 2일 06:10 · 강풍주의보');
    expect(alertCheckLine({ ...check, last_alerts: [] })).toBe('마지막 확인 1월 2일 06:10');
  });

  it('남은 특보를 지금 유효하다고 적지 않는다', () => {
    const text = alertCheckSection(check).blocks[0]!.text;
    expect(text).toContain('마지막으로 확인했을 때는 강풍주의보가 있었습니다.');
    expect(alertCheckSection({ ...check, last_alerts: [] }).blocks[0]!.text).toBe(
      '그 뒤에 새로 발표되거나 해제된 특보는 확인하지 못했습니다.',
    );
  });
});
