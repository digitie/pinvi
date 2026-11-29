import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { TransportLayer } from '@pinvi/schemas';
import { describe, expect, it, vi } from 'vitest';
import { MapFilterChips } from '@/components/map/MapFilterChips';
import { MapLayerControls } from '@/components/map/MapLayerControls';
import {
  EXPLORE_KIND_FILTERS,
  TRANSPORT_CHIP_COLOR,
  orderedExploreKinds,
  type ExploreKindFilter,
} from '@/lib/exploreKindFilters';
import { KIND_MARKER, paletteHex } from '@pinvi/domain';
import type { TransportLayersState } from '@/lib/useTransportLayers';

function transport(over: Partial<TransportLayersState> = {}): TransportLayersState {
  return {
    visible: true,
    status: { enabled: true, layers: [] },
    enabled: new Set<TransportLayer>(['fuel_station']),
    hasMap: true,
    nearMode: false,
    radiusM: null,
    zoom: 12,
    results: [],
    receivedAt: 1_000,
    nowMs: 1_000,
    points: [],
    selectedId: null,
    toggle: vi.fn(),
    onViewportChange: vi.fn(),
    detail: null,
    openDetail: vi.fn(),
    closeDetail: vi.fn(),
    ...over,
  };
}

/** 탐색 지도 검색창 아래 분류 칩 줄(소유자 요청 2026-11-29). */
describe('MapFilterChips', () => {
  it('분류 칩과 교통 레이어 칩이 aria-pressed 토글 버튼으로 한 줄에 놓인다', () => {
    render(
      <MapFilterChips
        kinds={new Set<ExploreKindFilter>(['event'])}
        onToggleKind={vi.fn()}
        transport={transport()}
      />,
    );
    const kinds = screen.getByRole('group', { name: '장소 분류' });
    expect(
      within(kinds)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['장소', '축제·행사', '공지']);
    expect(within(kinds).getByRole('button', { name: '장소' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(within(kinds).getByRole('button', { name: '축제·행사' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const layers = screen.getByRole('group', { name: '지도 레이어 표시' });
    expect(within(layers).getByRole('button', { name: '주유소' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(layers).getByRole('button', { name: '교통 돌발' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('칩을 누르면(마우스·키보드) 분류 필터와 기존 교통 레이어 토글을 그대로 부른다', async () => {
    const user = userEvent.setup();
    const onToggleKind = vi.fn();
    const state = transport();
    render(<MapFilterChips kinds={new Set()} onToggleKind={onToggleKind} transport={state} />);

    await user.click(screen.getByRole('button', { name: '공지' }));
    expect(onToggleKind).toHaveBeenLastCalledWith('notice');

    // Tab으로 차례로 닿고 Space/Enter로 토글된다(가로 스크롤 줄의 키보드 접근). 누른 칩(공지)에서 출발한다.
    expect(screen.getByRole('button', { name: '공지' })).toHaveFocus();
    await user.tab();
    await user.tab();
    expect(screen.getByRole('button', { name: '교통 돌발' })).toHaveFocus();
    await user.keyboard(' ');
    expect(state.toggle).toHaveBeenLastCalledWith('highway_incident');
    await user.keyboard('{Shift>}{Tab}{/Shift}{Enter}');
    expect(state.toggle).toHaveBeenLastCalledWith('fuel_station');
  });

  it('교통 레이어 기능이 꺼져 있으면 교통 칩 없이 분류 칩만 그린다', () => {
    render(
      <MapFilterChips
        kinds={new Set()}
        onToggleKind={vi.fn()}
        transport={transport({ visible: false })}
      />,
    );
    expect(screen.getByRole('group', { name: '장소 분류' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: '지도 레이어 표시' })).toBeNull();
    expect(screen.queryByTestId('transport-layer-toggle-fuel_station')).toBeNull();
  });
});

/** WCAG 상대 휘도 대비. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

// 소유자 결정 2026-11-30 B안 — 칩 아이콘은 지도 마커와 같은 팔레트 색이다.
describe('칩 아이콘 분류별 색', () => {
  it('kind 칩은 마커 kind 기본색, 교통 돌발은 Map 돌발 마커 색과 같다', () => {
    render(<MapFilterChips kinds={new Set()} onToggleKind={vi.fn()} transport={transport()} />);
    const colorOf = (testId: string) =>
      within(screen.getByTestId(testId)).getByTestId('map-chip-icon').dataset.markerColor;
    expect(colorOf('map-kind-chip-place')).toBe(KIND_MARKER.place!.color);
    expect(colorOf('map-kind-chip-event')).toBe(KIND_MARKER.event!.color);
    expect(colorOf('map-kind-chip-notice')).toBe(KIND_MARKER.notice!.color);
    expect(colorOf('transport-layer-toggle-highway_incident')).toBe('P-13');
    expect(
      within(screen.getByTestId('map-kind-chip-event')).getByTestId('map-chip-icon'),
    ).toHaveClass('text-marker-p-11');
  });

  it('모든 칩 아이콘 색은 흰 바탕(안 눌림 칩·눌린 칩의 흰 원) 위 비텍스트 대비 3:1 이상이다', () => {
    const colors = [
      ...EXPLORE_KIND_FILTERS.map((f) => f.color),
      ...Object.values(TRANSPORT_CHIP_COLOR),
    ];
    for (const color of colors) {
      expect(contrast(paletteHex(color), '#ffffff'), color).toBeGreaterThanOrEqual(3);
    }
  });

  it('눌린 칩은 색이 아니라 채움·aria-pressed로 구분하고, 아이콘은 흰 원 위에 남는다', () => {
    render(
      <MapFilterChips
        kinds={new Set<ExploreKindFilter>(['place'])}
        onToggleKind={vi.fn()}
        transport={transport()}
      />,
    );
    const pressed = screen.getByTestId('map-kind-chip-place');
    expect(pressed).toHaveAttribute('aria-pressed', 'true');
    expect(pressed).toHaveClass('bg-ink');
    expect(within(pressed).getByTestId('map-chip-icon')).toHaveClass('bg-canvas');
    const idle = screen.getByTestId('map-kind-chip-event');
    expect(idle).toHaveClass('bg-canvas');
    expect(within(idle).getByTestId('map-chip-icon')).not.toHaveClass('bg-canvas');
  });
});

describe('orderedExploreKinds', () => {
  it('고른 순서와 무관하게 칩 순서로 고정한다(같은 조합 = 같은 캐시 키·쿼리)', () => {
    expect(orderedExploreKinds(new Set<ExploreKindFilter>(['notice', 'place']))).toEqual([
      'place',
      'notice',
    ]);
    expect(orderedExploreKinds(new Set())).toEqual([]);
  });
});

/** 여행 지도 레이어 패널은 그대로 체크박스다(탐색 지도만 칩으로 바꿨다). */
describe('MapLayerControls (여행 지도)', () => {
  it('체크박스 줄이고 접기 버튼이 없다', () => {
    render(<MapLayerControls transport={transport()} onOpenTransportDetail={vi.fn()} />);
    expect(screen.getByRole('checkbox', { name: '주유소' })).toBeChecked();
    expect(screen.queryByRole('button', { name: '지도 레이어 접기' })).toBeNull();
  });

  it('교통 레이어 기능이 꺼져 있으면 패널을 그리지 않는다', () => {
    const { container } = render(
      <MapLayerControls
        transport={transport({ visible: false })}
        onOpenTransportDetail={vi.fn()}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
