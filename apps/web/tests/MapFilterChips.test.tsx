import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { TransportLayer } from '@pinvi/schemas';
import { describe, expect, it, vi } from 'vitest';
import { MapFilterChips } from '@/components/map/MapFilterChips';
import { MapLayerControls } from '@/components/map/MapLayerControls';
import { orderedExploreKinds, type ExploreKindFilter } from '@/lib/exploreKindFilters';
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
