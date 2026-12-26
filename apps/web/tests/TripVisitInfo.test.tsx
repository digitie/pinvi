import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { TripViewPoi } from '@pinvi/schemas';
import { TripVisitInfo } from '@/components/trips/TripVisitInfo';

const load = vi.hoisted(() => vi.fn());
vi.mock('@/lib/useVisitCard', () => ({ useVisitCard: (id: string | null) => load(id).card }));
const poi = {
  title: '정원',
  feature_id: 'garden',
  feature_resolution_state: 'found',
} as TripViewPoi;
const base = {
  kind: 'place',
  homepage_url: 'https://example.org/garden',
  hours_summary: {
    as_of: '2026-12-20 01:00',
    status: 'open',
    carry_until: '02:00',
    text: '휴무',
    week: ['월요일: 09:00~18:00', '화요일: 10:00~17:00'],
    exceptions: ['2026-12-22: 휴무'],
    source_text: [],
  },
};

describe('여행 일정 방문 정보', () => {
  it('방문일 시간표를 쓰고 당일 예외를 우선하며 모르는 요일은 비운다', () => {
    load.mockReturnValue({ card: base });
    const { rerender } = render(<TripVisitInfo poi={poi} date="2026-12-21" />);
    expect(screen.getByTestId('trip-visit-hours')).toHaveTextContent('운영시간 09:00~18:00');
    expect(screen.getByRole('link')).toHaveAttribute('href', base.homepage_url);
    rerender(<TripVisitInfo poi={poi} date="2026-12-22" />);
    expect(screen.getByTestId('trip-visit-hours')).toHaveTextContent('운영시간 휴무');
    rerender(<TripVisitInfo poi={poi} date="2026-12-23" />);
    expect(screen.queryByTestId('trip-visit-hours')).toBeNull();
  });
  it('공휴일은 전용 시간이 있을 때만 보이고 날짜별 예외를 먼저 적용한다', () => {
    load.mockReturnValue({ card: base });
    const { rerender } = render(<TripVisitInfo poi={poi} date="2026-12-21" isHoliday />);
    expect(screen.queryByTestId('trip-visit-hours')).toBeNull();
    load.mockReturnValue({
      card: {
        ...base,
        hours_summary: {
          ...base.hours_summary,
          source_text: ['명절 별도 공지', '공휴일: 1100~1200'],
        },
      },
    });
    rerender(<TripVisitInfo poi={poi} date="2026-12-21" isHoliday />);
    expect(screen.getByTestId('trip-visit-hours')).toHaveTextContent('운영시간 11:00~12:00');
    rerender(<TripVisitInfo poi={poi} date="2026-12-22" isHoliday />);
    expect(screen.getByTestId('trip-visit-hours')).toHaveTextContent('운영시간 휴무');
  });
  it('휴장은 기준일과 함께 보이고 사용자 링크를 우선한다', () => {
    load.mockReturnValue({
      card: {
        ...base,
        operating_status: 'temporarily_closed',
        operating_status_as_of: '2026-12-10',
      },
    });
    render(
      <TripVisitInfo poi={{ ...poi, user_url: 'https://example.org/booking' }} date="2026-12-21" />,
    );
    expect(screen.getByTestId('trip-visit-hours')).toHaveTextContent('현재 휴장 · 2026-12-10 기준');
    expect(screen.getByRole('link')).toHaveAttribute('href', 'https://example.org/booking');
  });
  it('유가 자료에 오래 없는 주유소는 운영 여부 확인 필요를 보인다', () => {
    load.mockReturnValue({ card: { ...base, operation_unconfirmed: true } });
    const { rerender } = render(<TripVisitInfo poi={poi} date="2026-12-21" />);
    expect(screen.getByText('운영 여부 확인 필요')).toBeInTheDocument();
    load.mockReturnValue({ card: base });
    rerender(<TripVisitInfo poi={poi} date="2026-12-21" />);
    expect(screen.queryByText('운영 여부 확인 필요')).toBeNull();
    // 상세 카드를 읽지 못하는 공유 화면에서도 여행 조회가 준 값으로 보인다.
    load.mockReturnValue({ card: null });
    rerender(<TripVisitInfo poi={{ ...poi, operation_unconfirmed: true }} date={null} />);
    expect(screen.getByText('운영 여부 확인 필요')).toBeInTheDocument();
  });
  it('일반 시간표가 없으면 확인된 이용 안내 원문만 쓴다', () => {
    load.mockReturnValue({
      card: {
        kind: 'place',
        visit_guide: { provider: 'tourapi', usage_hours: '체크인 15:00 · 체크아웃 11:00' },
      },
    });
    render(<TripVisitInfo poi={poi} date={null} />);
    expect(screen.getByTestId('trip-visit-hours')).toHaveTextContent(
      /^체크인 15:00 · 체크아웃 11:00$/,
    );
  });
  it('장소 일부(야영장)의 이용시간은 쓰지 않는다', () => {
    load.mockReturnValue({
      card: {
        kind: 'place',
        visit_guide: { provider: 'gocamping', usage_hours: '14:00~11:00', hours_apply: false },
      },
    });
    render(<TripVisitInfo poi={poi} date={null} />);
    expect(screen.queryByTestId('trip-visit-hours')).toBeNull();
  });
  it('장소 연결이 끊기면 조회하지 않으며 위험 링크를 숨기고 메모는 보인다', () => {
    load.mockReturnValue({ card: null });
    const { rerender } = render(
      <TripVisitInfo
        poi={{
          ...poi,
          feature_resolution_state: 'missing',
          user_note: '  정문에서 만나요  ',
          user_url: 'javascript:alert(1)',
        }}
        date={null}
      />,
    );
    expect(load).toHaveBeenLastCalledWith(null);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByTestId('trip-visit-note')).toHaveTextContent('정문에서 만나요');
    rerender(<TripVisitInfo poi={{ ...poi, user_note: '  ' }} date={null} />);
    expect(screen.getByTestId('trip-visit-info')).toBeEmptyDOMElement();
  });
});
