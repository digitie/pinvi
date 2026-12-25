import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ApiError } from '@pinvi/api-client';
import {
  FeatureDetailCardSchema,
  FerryTimetableResponseSchema,
  type FerryTimetableResponse,
} from '@pinvi/schemas';

const ferryTimetable = vi.fn();
vi.mock('@/lib/api', () => ({ apiClient: {} }));
vi.mock('@pinvi/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@pinvi/api-client')>()),
  transportApi: () => ({ ferryTimetable }),
}));

import { FeatureDetailCardBody } from '@/components/map/FeatureDetailCardBody';

const ID = 'feature-detail-card-body-ferry';
const KEY = 'data_go_kr_maritime:SEA1';
/** 2026-12-23(수) 11:20 KST. */
const NOW = Date.parse('2026-12-23T11:20:00+09:00');

type Stop = [string, number | null];
const boat = (time: string, vessel: string | null, stops: Stop[], day = '2026-12-23') => ({
  departure_time: `${day}T${time}:00+09:00`,
  vessel_name: vessel,
  destinations: stops.map(([port_name, fare_krw]) => ({ port_name, fare_krw })),
});
const BOATS = [
  boat('08:00', '가나호', [['연평도', 60100]]),
  boat('12:00', '마바호', [
    ['덕적도', 23000],
    ['자월도', null],
  ]),
  boat('14:30', null, [['덕적도', 24000]]),
];

/** 배편은 서버가 준 모양 그대로 넣는다. 옛 서버의 답에는 결항 값이 없다. */
type Extra = Omit<Partial<FerryTimetableResponse>, 'departures'> & { departures?: unknown[] };

function timetable(extra: Extra = {}): FerryTimetableResponse {
  return FerryTimetableResponseSchema.parse({
    port_key: KEY,
    service_date: '2026-12-23',
    status: 'available',
    collected_at: '2026-12-23T06:10:00+09:00',
    stale: false,
    source_name: '국내선박운항정보',
    departures: BOATS,
    ...extra,
  });
}

function open(extra: Record<string, unknown> = { ferry_timetable_available: true }) {
  const card = FeatureDetailCardSchema.parse({
    kind: 'place',
    feature_id: 'feat-port',
    name: '인천 여객선터미널',
    category_label: '여객선터미널',
    coord: { lon: 126.6, lat: 37.45 },
    transport_ref: {
      kind: 'ferry_port',
      port_key: KEY,
      source: 'data_go_kr_maritime',
      port_id: '1',
    },
    ...extra,
  });
  return render(<FeatureDetailCardBody card={card} />);
}

const settled = () =>
  waitFor(() => expect(screen.getByTestId(ID)).not.toHaveAttribute('data-state', 'loading'));
const text = () => screen.getByTestId(ID).textContent;
const openFull = () => {
  fireEvent.click(screen.getByRole('button', { name: '전체 시간표' }));
  return screen.getByRole('region', { name: '전체 시간표' });
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: NOW });
  ferryTimetable
    .mockReset()
    .mockImplementation((_key: string, date: string) =>
      Promise.resolve(timetable({ service_date: date })),
    );
});
afterEach(() => vi.useRealTimers());

describe('여객선 항구 — 오늘 탈 수 있는 배', () => {
  it('목적지마다 다음 배와 남은 배, 다음 배의 요금을 이른 순으로 보인다', async () => {
    open();
    await settled();
    const cards = within(screen.getByRole('list', { name: '목적지별 다음 배' }));
    expect(cards.getAllByRole('listitem').map((card) => card.textContent)).toEqual([
      '덕적도12:00 40분 뒤이후 14:3023,000원',
      '자월도12:00 40분 뒤오늘 마지막 배요금 정보 없음',
      '연평도오늘 남은 배가 없어요.',
    ]);
    expect(text()).toContain('결항은 출발 전에 선사에 확인해 주세요.');
    expect(text()).toContain('예정 시각 · 실시간 아님 · 오늘 06:10 수집 · 출처: 공공데이터포털');
    expect(ferryTimetable.mock.calls.map(([key, date]) => [key, date])).toEqual([
      [KEY, '2026-12-23'],
    ]);
  });

  it('시간이 지나면 다시 부르지 않고 떠난 배를 내린다', async () => {
    open();
    await settled();
    act(() => void vi.advanceTimersByTime(41 * 60_000));
    const first = within(screen.getByRole('list', { name: '목적지별 다음 배' })).getAllByRole(
      'listitem',
    )[0]!;
    expect(first).toHaveTextContent('덕적도14:30 2시간 29분 뒤오늘 마지막 배24,000원');
    expect(ferryTimetable).toHaveBeenCalledTimes(1);
  });

  it('목적지는 여섯 곳을 먼저 보이고 남은 배는 세 편까지 적는다', async () => {
    const stops = Array.from({ length: 8 }, (_, i): Stop => [`섬${i}`, 1000]);
    ferryTimetable.mockResolvedValue(
      timetable({
        departures: ['12:00', '13:00', '14:00', '15:00', '16:00', '17:00'].map((time) =>
          boat(time, null, stops),
        ),
      }),
    );
    open();
    await settled();
    const cards = () => within(screen.getByRole('list', { name: '목적지별 다음 배' }));
    expect(cards().getAllByRole('listitem')).toHaveLength(6);
    expect(cards().getAllByText('이후 13:00 · 14:00 · 15:00 외 2편')).toHaveLength(6);
    fireEvent.click(screen.getByRole('button', { name: '목적지 2곳 더 보기' }));
    expect(cards().getAllByRole('listitem')).toHaveLength(8);
  });

  it.each([
    [
      '모두 떠남',
      { departures: [BOATS[0]!] },
      '오늘 배가 모두 떠났어요. 다른 날은 전체 시간표에서 볼 수 있어요.',
      true,
    ],
    [
      '등록된 배 없음',
      { status: 'no_departures' as const, departures: [] },
      '오늘은 등록된 배편이 없어요. 다른 날은 전체 시간표에서 볼 수 있어요.',
      true,
    ],
    [
      '받지 못함',
      { status: 'not_collected' as const, departures: [], collected_at: null },
      '오늘 시간표를 아직 받지 못했어요. 배가 있는지는 선사에 확인해 주세요.',
      false,
    ],
  ])('%s — 서로 다른 말로 적고 다른 날을 볼 수 있다', async (_name, extra, message, meta) => {
    ferryTimetable.mockResolvedValue(timetable(extra));
    open();
    await settled();
    expect(text()).toContain(message);
    expect(text()?.includes('출처: 공공데이터포털')).toBe(meta);
    expect(screen.getByRole('button', { name: '전체 시간표' })).toBeInTheDocument();
  });

  it('오래된 시간표는 받은 날을 적는다', async () => {
    ferryTimetable.mockResolvedValue(
      timetable({ stale: true, collected_at: '2026-12-20T06:10:00+09:00' }),
    );
    open();
    await settled();
    expect(text()).toContain('3일 전에 받은 시간표(12월 20일)');
  });
});

describe('여객선 항구 — 결항', () => {
  const off = (source: ReturnType<typeof boat>, reason: string | null = '풍랑주의보') => ({
    ...source,
    forecast_status: 'not_operating',
    forecast_reason: reason,
  });
  const FORECAST = { forecast_collected_at: '2026-12-23T07:07:00+09:00' };
  const cards = () =>
    within(screen.getByRole('list', { name: '목적지별 다음 배' }))
      .getAllByRole('listitem')
      .map((card) => card.textContent);
  const show = async (departures: unknown[], extra: Record<string, unknown> = FORECAST) => {
    ferryTimetable.mockResolvedValue(timetable({ ...extra, departures } as never));
    open();
    await settled();
  };

  it('결항한 배는 다음 배로 세지 않고 시각과 사유를 글자로 적는다', async () => {
    await show([BOATS[0]!, off(BOATS[1]!), BOATS[2]!]);
    expect(cards()).toEqual([
      '덕적도14:30 3시간 10분 뒤오늘 마지막 배24,000원결항 12:00 (풍랑주의보)',
      '자월도결항 12:00 (풍랑주의보)',
      '연평도오늘 남은 배가 없어요.',
    ]);
    expect(text()).toContain('결항 표시가 없는 배도 출발 전에 선사에 확인해 주세요.');
    expect(text()).toContain('오늘 06:10 수집 · 결항은 오늘 07:07에 받은 예보 · 출처');
    const rows = within(within(openFull()).getByRole('list', { name: '배 시간표' }));
    expect(rows.getAllByText('결항')).toHaveLength(1);
    expect(rows.getByText('결항').parentElement).toHaveTextContent('결항 · 풍랑주의보');
  });

  it.each([
    ['전편 결항', BOATS.map((b) => off(b)), '오늘 배가 모두 결항이에요.', 3],
    ['남은 배만 결항', [BOATS[0]!, off(BOATS[1]!)], '오늘 남은 배가 모두 결항이에요.', 3],
    [
      '지난 배만 있고 하나가 결항',
      [off(BOATS[0]!), boat('09:00', null, [['연평도', 1]])],
      '오늘 남은 배가 없어요.',
      0,
    ],
    ['지난 배가 모두 결항', [off(BOATS[0]!)], '오늘 배가 모두 결항이에요.', 0],
  ])('%s — 떠났다고 적지 않는다', async (_name, departures, message, count) => {
    await show(departures);
    expect(text()).toContain(`${message} 다른 날은 전체 시간표에서 볼 수 있어요.`);
    expect(text()).not.toContain('모두 떠났어요');
    expect(text()?.includes('다시 운항하는지는 선사에 확인해 주세요.')).toBe(
      message === '오늘 배가 모두 결항이에요.',
    );
    if (count) expect(cards()).toHaveLength(count);
    else expect(screen.queryByRole('list', { name: '목적지별 다음 배' })).toBeNull();
  });

  it('사유나 예보 시각이 없어도 결항은 적는다', async () => {
    await show([off(BOATS[1]!, null)], {});
    expect(cards()[0]).toBe('덕적도결항 12:00');
    expect(text()).toContain('결항은 운항예보 기준');
  });

  it('모르는 배와 운항 예보인 배, 옛 서버의 답은 화면이 같다', async () => {
    const seen = [];
    for (const status of [undefined, 'unknown', 'operating', 'delayed']) {
      ferryTimetable.mockResolvedValue(
        timetable({
          ...(status && FORECAST),
          departures: BOATS.map((b) => (status ? { ...b, forecast_status: status } : b)),
        } as never),
      );
      const { container, unmount } = open();
      await settled();
      openFull();
      seen.push(container.innerHTML.replaceAll(/_r_\w+_|«\w+»/g, 'id'));
      unmount();
    }
    expect(new Set(seen).size).toBe(1);
    expect(seen[0]).toContain('결항은 출발 전에 선사에 확인해 주세요.');
    expect(seen[0]!.match(/결항/g)).toHaveLength(1);
  });
});

describe('여객선 항구 — 전체 시간표', () => {
  it('오늘부터 7일 가운데 하루를 고르고, 오늘은 다시 부르지 않는다', async () => {
    open();
    await settled();
    const full = openFull();
    const days = within(within(full).getByRole('group', { name: '날짜' })).getAllByRole('button');
    expect(days.map((day) => day.textContent)).toEqual([
      '오늘 23일(수)',
      '내일 24일(목)',
      '25일(금)',
      '26일(토)',
      '27일(일)',
      '28일(월)',
      '29일(화)',
    ]);
    expect(within(full).getByText('08:00')).toHaveTextContent('08:00 지난 배');
    expect(within(full).getByText('12:00')).not.toHaveTextContent('지난 배');
    expect(ferryTimetable).toHaveBeenCalledTimes(1);

    ferryTimetable.mockResolvedValue(
      timetable({ service_date: '2026-12-25', status: 'no_departures', departures: [] }),
    );
    fireEvent.click(days[2]!);
    expect(days[2]).toHaveAttribute('aria-pressed', 'true');
    expect(await within(full).findByText('이날은 등록된 배편이 없어요.')).toBeInTheDocument();
    expect(ferryTimetable.mock.calls.at(-1)!.slice(0, 2)).toEqual([KEY, '2026-12-25']);
    // 위의 오늘 카드는 그대로다.
    expect(screen.getByRole('list', { name: '목적지별 다음 배' })).toBeInTheDocument();
  });

  it('배 한 편의 목적지는 네 곳을 먼저 보인다', async () => {
    const stops = Array.from({ length: 6 }, (_, i): Stop => [`섬${i}`, 1000]);
    ferryTimetable.mockResolvedValue(timetable({ departures: [boat('12:00', '가호', stops)] }));
    open();
    await settled();
    const full = openFull();
    const list = () => within(full).getByRole('list', { name: '목적지와 요금' });
    expect(within(list()).getAllByRole('listitem')).toHaveLength(4);
    fireEvent.click(within(full).getByRole('button', { name: '목적지 2곳 더 보기' }));
    expect(within(list()).getAllByRole('listitem')).toHaveLength(6);
  });
});

describe('여객선 항구 — 받지 못할 때', () => {
  it('옛 transport이거나 없는 항구이면 받지 못했다고 적고 고를 날도 두지 않는다', async () => {
    ferryTimetable.mockRejectedValue(
      new ApiError('FERRY_TIMETABLE_UNAVAILABLE', '시간표 없음', 404),
    );
    open();
    await settled();
    expect(text()).toContain('시간표를 받지 못했어요. 배가 있는지는 선사에 확인해 주세요.');
    expect(screen.queryByRole('button', { name: '전체 시간표' })).toBeNull();
    expect(screen.getByRole('button', { name: '길찾기' })).toBeInTheDocument();
  });

  it('일시 장애는 다시 시도할 수 있다', async () => {
    ferryTimetable.mockRejectedValueOnce(
      new ApiError('TRANSPORT_EXPORT_UNAVAILABLE', '일시 장애', 503),
    );
    open();
    await settled();
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(screen.getByRole('heading', { name: '배 시간표' })).toHaveFocus();
    expect(await screen.findByRole('list', { name: '목적지별 다음 배' })).toBeInTheDocument();
  });

  it('기능이 꺼졌거나 옛 서버면 부르지 않고 예전 카드 그대로다', async () => {
    for (const extra of [{}, { ferry_timetable_available: false }]) {
      const { unmount } = open(extra);
      expect(screen.queryByTestId(ID)).toBeNull();
      unmount();
    }
    expect(ferryTimetable).not.toHaveBeenCalled();
  });
});
