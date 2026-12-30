import { fireEvent, render, screen } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
import type { UserHome } from '@pinvi/schemas';
import { HomeSummary } from '../components/PersonalHome';
const push = vi.hoisted(() => vi.fn());
vi.mock('lucide-react-native', () => ({
  ArrowUpRight: () => null,
  CalendarDays: () => null,
  ChevronRight: () => null,
  MapPin: () => null,
  Plus: () => <span data-testid="add-trip" />,
}));
vi.mock('expo-router', () => ({ useRouter: () => ({ push }) }));
vi.mock('../lib/api', () => ({ api: {} }));
const home: UserHome = {
  today: '2026-12-28',
  stats: {
    trip_count: 1,
    upcoming_trip_count: 1,
    ongoing_trip_count: 0,
    completed_trip_count: 0,
    undated_trip_count: 0,
    travel_day_count: 0,
    visited_place_count: 0,
    region_count: 0,
  },
  next_trip: {
    trip_id: '11111111-1111-4111-8111-111111111111',
    title: '새해여행',
    region_hint: '청송',
    region_name: null,
    start_date: '2026-12-31',
    end_date: '2027-01-01',
    phase: 'upcoming',
    days_until: 3,
    place_count: 2,
    joined: true,
  },
  recent_trips: [],
  upcoming_trips: [],
  recent_places: [],
  regions: [],
};
it('다음 동행 여행을 열고 출발일까지 표시한다', () => {
  render(<HomeSummary home={home} />);
  expect(screen.getByText(/1박 2일/)).toBeTruthy();
  expect(screen.getByText('D-3')).toBeTruthy();
  expect(screen.getByText('동행')).toBeTruthy();
  expect(screen.getByText('새해여행')).toBeTruthy();
  fireEvent.click(screen.getByText('일정 열기'));
  expect(push).toHaveBeenCalledWith('/trips/' + home.next_trip?.trip_id);
});
it('일정이 없으면 여행 만들기로 연결한다', () => {
  render(<HomeSummary home={{ ...home, next_trip: null }} />);
  fireEvent.click(screen.getByText('새 여행 만들기'));
  expect(push).toHaveBeenCalledWith('/trips/new');
});

it('날짜 미정 여행은 예정 수에 더하지 않고 지역 앞에 계획 중으로 표시한다', () => {
  const undated = {
    ...home.next_trip!,
    phase: 'undated' as const,
    start_date: null,
    end_date: null,
    days_until: null,
  };
  render(
    <HomeSummary
      home={{
        ...home,
        stats: { ...home.stats, upcoming_trip_count: 0, undated_trip_count: 1 },
        next_trip: null,
        upcoming_trips: [undated],
        regions: [{ code: '11', name: '서울', place_count: 2, trip_count: 1 }],
      }}
    />,
  );
  fireEvent.click(screen.getByText('모두 보기'));
  expect(push).toHaveBeenCalledWith('/trips');
  expect(screen.getByText('다음 여행을 계획해 볼까요?')).toBeTruthy();
  expect(screen.getByText('전체 여행 1개 · 예정 0개 · 날짜 미정 1개')).toBeTruthy();
  expect(screen.getByText('날짜 미정 · 청송 · 장소 2곳')).toBeTruthy();
  expect(
    screen.getByText('서울').compareDocumentPosition(screen.getByText('계획 중인 여행')) &
      Node.DOCUMENT_POSITION_PRECEDING,
  ).toBeTruthy();
});
