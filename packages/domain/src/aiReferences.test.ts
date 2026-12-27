import { expect, it } from 'vitest';
import { compactAiHours } from './aiReferences';

it('주간 운영시간이 같은 날만 묶고 알 수 없는 날은 휴무로 간주하지 않는다', () => {
  const week = [...'월화수목금토일'].map((day) => day + '요일: 09:00~18:00');
  expect(compactAiHours(week.join(' · '))).toBe('09:00~18:00');
  week[0] = '월요일: 정보 없음';
  week[6] = '일요일: 09:00~13:00';
  expect(compactAiHours(week.join(' · '))).toBe(
    '월 정보 없음 · 화~토 09:00~18:00 · 일 09:00~13:00',
  );
  for (const raw of [week.slice(1).join(' · '), '연휴 기간은 변동', undefined, null])
    expect(compactAiHours(raw)).toBe(raw);
});
