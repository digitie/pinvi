import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mixedFood, restAreaFood, unmatchedFood } from './fixtures/restAreaFood';
import type { TransportItem } from '@pinvi/schemas';

vi.mock('expo-router', () => ({
  useIsFocused: () => true,
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('../lib/api', () => ({ apiClient: { request: async () => ({ item: FUEL, food: null }) } }));

const { RecommendedMenus } = await import('../components/RecommendedMenus');
const { TransportItemCard } = await import('../components/TransportLayers');

const FUEL: TransportItem = {
  layer: 'fuel_station',
  feature_id: 'f_fuel',
  category: '06020000',
  marker_icon: 'fuel',
  marker_color: 'P-08',
  coord: { lon: 127, lat: 37.5 },
  name: 'PinVi 셀프주유소',
  address: { road: '서울 강남구 테헤란로 1', jibun: null },
  brand_code: 'GSC',
  brand_name: 'GS칼텍스',
  is_self: true,
  has_carwash: false,
  has_cvs: true,
  prices: [
    {
      product_key: 'diesel',
      product_code: 'D047',
      product_name: null,
      price: null,
      collected_at: '2026-10-23T09:00:00+09:00',
    },
    {
      product_key: 'gasoline',
      product_code: 'B027',
      product_name: '휘발유',
      price: 1689,
      collected_at: '2026-10-23T09:00:00+09:00',
    },
    {
      product_key: 'lpg',
      product_code: 'K015',
      product_name: 'LPG',
      price: 0,
      collected_at: '2026-10-23T09:00:00+09:00',
    },
    {
      product_key: 'kerosene',
      product_code: 'C004',
      product_name: null,
      price: 1300,
      collected_at: '2026-10-01T09:00:00+09:00',
    },
  ],
};

afterEach(() => {
  vi.useRealTimers();
});

describe('TransportItemCard — 주유소', () => {
  it('웹 상세와 같은 규칙: 판매 중인 유종만, 원/L, 오래됨, 상표, 편의시설', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-23T12:00:00+09:00'));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <TransportItemCard
          item={FUEL}
          state={{ results: [], receivedAt: null }}
          onClose={vi.fn()}
        />
      </QueryClientProvider>,
    );
    expect(screen.getByText('GS칼텍스')).toBeTruthy();
    expect(screen.getByTestId('transport-fuel-price-B027').textContent).toContain('1,689원/L');
    // 등유는 7일보다 오래 확인되지 않았다.
    expect(screen.getByTestId('transport-fuel-price-C004').textContent).toContain('오래됨');
    expect(screen.getByTestId('transport-fuel-price-B027').textContent).not.toContain('오래됨');
    // 경유(null)·LPG(0)는 행이 없고 "판매 안 함"도 없다.
    expect(screen.queryByTestId('transport-fuel-price-D047')).toBeNull();
    expect(screen.queryByTestId('transport-fuel-price-K015')).toBeNull();
    expect(screen.queryByText(/판매 안 함/)).toBeNull();
    expect(screen.getByText('편의시설 · 셀프 · 편의점')).toBeTruthy();
  });

  it('카드를 열어 둔 채 오래 지나면 그 사이 오래된 가격도 오래됨으로 바뀐다', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-23T12:00:00+09:00'));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <TransportItemCard
          item={FUEL}
          state={{ results: [], receivedAt: null }}
          onClose={vi.fn()}
        />
      </QueryClientProvider>,
    );
    const price = () => screen.getByTestId('transport-fuel-price-B027').textContent;
    expect(price()).not.toContain('오래됨');
    vi.setSystemTime(new Date('2026-11-02T12:00:00+09:00'));
    act(() => void vi.advanceTimersByTime(60_000));
    expect(price()).toContain('오래됨');
  });

  it('판매 중인 유종이 없으면 안내 한 줄', () => {
    const item = {
      ...FUEL,
      prices: FUEL.layer === 'fuel_station' ? FUEL.prices.map((p) => ({ ...p, price: null })) : [],
    };
    render(
      <QueryClientProvider client={new QueryClient()}>
        <TransportItemCard
          item={item}
          state={{ results: [], receivedAt: null }}
          onClose={vi.fn()}
        />
      </QueryClientProvider>,
    );
    expect(screen.getByText('등록된 유효 유가가 없습니다.')).toBeTruthy();
  });
});

describe('AI 추천 메뉴', () => {
  it('판매 목록에 있는 이름을 추천 순서대로 한 번씩만 보여 주고 가격은 붙이지 않는다', () => {
    const food = {
      ...restAreaFood,
      recommended_menus: [
        '다른 방향',
        '황태해장국',
        '황태해장국',
        '돌솥비빔밥',
        '어묵우동',
        '돈가스',
      ],
    };
    const { container } = render(<RecommendedMenus food={food} />);
    expect(screen.getByRole('heading', { name: 'AI 추천 메뉴' })).toBeTruthy();
    expect(container.textContent).toContain('1.황태해장국2.돌솥비빔밥3.어묵우동');
    expect(container.textContent).not.toMatch(/다른 방향|돈가스|원/);
  });

  it('공식 메뉴와 미확인 추천을 분리하고 판매 여부를 안내한다', () => {
    const { container } = render(<RecommendedMenus food={mixedFood} />);
    expect(container.textContent).toContain('AI 추천 메뉴1.황태해장국2.돌솥비빔밥');
    expect(container.textContent).toContain('AI 추천 · 공식 메뉴 미확인•들깨칼국수');
    expect(screen.getByText('판매 여부는 현장에서 확인해 주세요.')).toBeTruthy();
    expect(screen.getAllByText('황태해장국')).toHaveLength(1);
    expect(container.textContent).not.toContain('원');
  });

  it('추천이 전부 미확인이어도 메뉴와 연결된 휴게소 이름을 표시한다', () => {
    const { container } = render(<RecommendedMenus paired food={unmatchedFood} />);
    expect(screen.getByText(unmatchedFood.rest_area_name)).toBeTruthy();
    expect(screen.queryByText('AI 추천 메뉴')).toBeNull();
    expect(screen.getByRole('heading', { name: 'AI 추천 · 공식 메뉴 미확인' })).toBeTruthy();
    expect(container.textContent).toContain('•감자옹심이•곤드레나물밥•메밀전병');
    expect(container.textContent).not.toMatch(/한국도로공사|원/);
  });

  it('기존 응답에 일치하는 메뉴가 없으면 도로공사 추천 태그가 있어도 칸 전체를 숨긴다', () => {
    const { container, rerender } = render(
      <RecommendedMenus paired food={{ ...restAreaFood, recommended_menus: ['다른 방향'] }} />,
    );
    expect(container.childElementCount).toBe(0);
    rerender(<RecommendedMenus food={{ ...restAreaFood, recommended_menus: [] }} />);
    expect(container.childElementCount).toBe(0);
    rerender(<RecommendedMenus food={null} />);
    expect(container.childElementCount).toBe(0);
  });
});
