import { render, screen, fireEvent } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { AirportParkingResponse } from '@pinvi/schemas';
import { AirportParking } from '../components/AirportParking';
import { occupancy, comparisonDetail } from '../lib/AirportParking';

vi.mock('@pinvi/hooks', () => ({ useMinuteNow: () => Date.parse('2026-12-27T15:05:00Z') }));
const observed_at = '2026-12-27T14:55:00Z';
const lot = {
  parking_lot_name: '동편',
  terminal: '제1터미널',
  category: '일반',
  fresh: true,
  observed_at,
  available_spaces: 50,
  total_spaces: 200,
  occupied_spaces: 150,
  comparison: 'busier',
} as const;
const typical = {
  weekday: 0,
  hour: 0,
  history_days: 28,
  threshold_points: 5,
  lot_count: 1,
  occupancy_ratio: 75,
  typical_occupancy_ratio: 62.5,
  difference_points: 12.5,
  comparison: 'busier',
} as const;
function row(weekday: number, weekday_name: string) {
  return {
    weekday,
    weekday_name,
    observations: 42,
    average_available_spaces: Array.from({ length: 24 }, (_, i) =>
      i === 2 ? null : i * 2 + weekday,
    ),
  };
}
const data: AirportParkingResponse = {
  iata_code: 'GMP',
  airport_name: '김포',
  stale: false,
  totals: { available_spaces: 50, total_spaces: 200, lot_count: 1, observed_at },
  typical_now: typical,
  lots: [
    lot,
    {
      ...lot,
      parking_lot_name: '서편',
      observed_at: '2026-12-27T12:05:00Z',
      fresh: false,
      comparison: 'insufficient',
    },
  ],
  weekday_hour_available: true,
  weekday_hour: { history_days: 28, rows: [row(6, '일'), row(0, '월')] },
};

it('최신 합계만 표시하고 점유율과 평소 대비, 한국 관측 시각과 출처를 보인다', () => {
  render(<AirportParking data={data} />);
  expect(screen.getByText('여유 50면')).toBeTruthy();
  expect(screen.getByText('전체 200면')).toBeTruthy();
  expect(screen.getByText(/최근 30분 내 관측한 주차장 1곳/)).toBeTruthy();
  expect(screen.getByText('지금 75% · 평소 63% · +12.5%p')).toBeTruthy();
  expect(screen.getAllByText('평소보다 붐빔')).toHaveLength(2);
  expect(screen.getAllByText('점유 75%')).toHaveLength(2);
  expect(screen.getAllByText(/23:55 KST · 10분 전/)).toHaveLength(2);
  expect(screen.getByText(/21:05 KST · 3시간 전 · 오래된 정보/)).toBeTruthy();
  expect(screen.getByText(/한국공항공사·인천국제공항공사/)).toBeTruthy();
});

it('한국 자정의 요일을 열고 0과 관측 공백을 구분하며 요일별 24시간을 제공한다', () => {
  render(<AirportParking data={data} />);
  const button = screen.getByRole('button', { name: '요일·시간대 통계' });
  expect(screen.queryByText(/시간대별 평균 여유/)).toBeNull();
  fireEvent.click(button);
  expect(screen.getByText('월요일 시간대별 평균 여유')).toBeTruthy();
  expect(screen.getByText(/주차장 관측 1건당 평균/)).toBeTruthy();
  expect(screen.getByLabelText('0시 지금, 0면')).toBeTruthy();
  expect(screen.getByLabelText('2시, 관측 없음')).toBeTruthy();
  expect(screen.getAllByLabelText(/^\d+시( 지금)?, /)).toHaveLength(24);
  fireEvent.click(screen.getByRole('button', { name: '일요일' }));
  expect(screen.getByLabelText('23시, 52면')).toBeTruthy();
  expect(screen.queryByLabelText(/시 지금,/)).toBeNull();
  fireEvent.click(button);
  expect(screen.queryByText('일요일 시간대별 평균 여유')).toBeNull();
});

it('점유율 경계와 증감 부호를 처리한다', () => {
  expect(occupancy({ ...lot, occupancy_ratio: 120 })).toBe(100);
  expect(occupancy({ ...lot, total_spaces: 0 })).toBeNull();
  expect(occupancy({ ...lot, occupancy_ratio: 0 })).toBe(0);
  expect(comparisonDetail({ ...typical, difference_points: -3 })).toContain('-3%p');
  expect(comparisonDetail({ ...typical, difference_points: 0 })).toContain('±0%p');
});

it('요일별 비교는 시각을 맞추고 빈 관측과 여유 0면을 구별한다', () => {
  render(<AirportParking data={data} />);
  fireEvent.click(screen.getByRole('button', { name: '요일·시간대 통계' }));
  fireEvent.click(screen.getByRole('button', { name: '요일별' }));
  expect(screen.getByLabelText('월요일 0시, 0면')).toBeTruthy();
  expect(screen.getByLabelText('일요일 0시, 6면')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /비교 시각/ }));
  fireEvent.click(screen.getByText('2시'));
  fireEvent.click(screen.getByRole('button', { name: '선택 완료' }));
  expect(screen.getByLabelText('일요일 2시, 관측 없음')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '시간대별' }));
  expect(screen.getByText('월요일 시간대별 평균 여유')).toBeTruthy();
});
