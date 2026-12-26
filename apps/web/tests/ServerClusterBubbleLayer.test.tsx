import { Fragment, type ReactNode } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// 서버 묶음 거품 층(탐색 지도·여행 지도 공용, #857 후속 리뷰): 서버 묶음끼리만 화면 충돌을 합치고, 합친 거품에는 묶음 수가
// 아니라 장소 수 합을 단다. 누르면 합침이 풀리는 줌을 호출부에 넘긴다. CI에는 지도가 없어 `ClusterLayer`를 대역으로 세운다 —
// `h.merge`가 켜지면 모든 점을 supercluster처럼 한 묶음으로 넘긴다.

const h = vi.hoisted(() => ({
  merge: false,
  layerProps: null as { radius?: number; maxZoom?: number } | null,
  getLeaves: vi.fn(),
  markerProps: [] as Record<string, unknown>[],
}));

vi.mock('@/components/map/vworldPrimitives', () => ({
  ClusterLayer: ({
    points,
    renderMarker,
    renderCluster,
    radius,
    maxZoom,
  }: {
    points: { id: string }[];
    renderMarker: (point: unknown) => ReactNode;
    renderCluster?: (cluster: unknown, count: number, index: unknown) => ReactNode;
    radius?: number;
    maxZoom?: number;
  }) => {
    h.layerProps = { radius, maxZoom };
    if (h.merge && renderCluster) {
      h.getLeaves.mockImplementation(() => points.map((point) => ({ properties: point })));
      const index = { getLeaves: h.getLeaves, getClusterExpansionZoom: () => 11 };
      const merged = {
        properties: { cluster: true, cluster_id: 3, point_count: points.length },
        geometry: { type: 'Point', coordinates: [127.0, 37.5] },
      };
      return <>{renderCluster(merged, points.length, index)}</>;
    }
    return (
      <>
        {points.map((point) => (
          <Fragment key={point.id}>{renderMarker(point)}</Fragment>
        ))}
      </>
    );
  },
  Marker: ({
    ariaLabel,
    zIndex,
    onClick,
    children,
    ...rest
  }: {
    ariaLabel?: string;
    zIndex?: number;
    onClick?: () => void;
    children?: ReactNode;
    [key: string]: unknown;
  }) => {
    h.markerProps.push(rest);
    return (
      <button type="button" aria-label={ariaLabel} data-z={zIndex} onClick={onClick}>
        {children}
      </button>
    );
  },
  ClusterMarker: ({
    count,
    zIndex,
    onClick,
  }: {
    count: number;
    zIndex?: number;
    onClick?: () => void;
  }) => (
    <button
      type="button"
      aria-label={`${count}개 위치 묶음 펼치기`}
      data-z={zIndex}
      onClick={onClick}
    />
  ),
  MakiMarker: ({
    ariaLabel,
    label,
    zIndex,
    onClick,
  }: {
    ariaLabel?: string;
    label?: string;
    zIndex?: number;
    onClick?: () => void;
  }) => (
    <button
      type="button"
      aria-label={ariaLabel}
      data-label={label}
      data-z={zIndex}
      onClick={onClick}
    />
  ),
}));

import {
  ClientClusterBubble,
  ServerClusterBubbleLayer,
  type ServerClusterBubblePoint,
} from '@/components/map/ServerClusterBubble';
import {
  MAP_MARKERS,
  clusterBubbleFontSize,
  clusterBubbleText,
  clusterFlyZoom,
} from '@kor-travel/ui/map-markers';
import { TransportMarkers } from '@/components/map/TransportMarkers';
import type { TransportMapPoint } from '@/lib/useTransportLayers';
import { sumServerClusterLeaves } from '@/lib/exploreMapPoints';
import {
  MARKER_Z_CLIENT_CLUSTER,
  MARKER_Z_SELECTED,
  serverClusterZIndex,
} from '@/lib/markerStacking';

const SEOUL_GU: ServerClusterBubblePoint[] = [
  { id: 'cluster:11110', lngLat: [126.98, 37.57], count: 31 },
  { id: 'cluster:11140', lngLat: [126.99, 37.56], count: 12 },
  { id: 'cluster:11170', lngLat: [126.97, 37.53], count: 2 },
];

afterEach(() => {
  h.merge = false;
  h.layerProps = null;
  h.getLeaves.mockReset();
});

describe('sumServerClusterLeaves', () => {
  it('합친 거품의 개수는 그 안 서버 묶음들의 장소 수 합이다(묶음 수가 아니다)', () => {
    expect(sumServerClusterLeaves(SEOUL_GU.map((point) => ({ properties: point })))).toBe(45);
  });

  it('개수가 숫자가 아닌 잎은 0으로 센다', () => {
    expect(
      sumServerClusterLeaves([
        { properties: { count: 5 } },
        { properties: { count: Number.NaN } },
        { properties: {} },
        {},
      ]),
    ).toBe(5);
  });
});

describe('ServerClusterBubbleLayer', () => {
  it('서버 묶음끼리만 반경 44px·z11까지 합친다', () => {
    render(<ServerClusterBubbleLayer clusters={SEOUL_GU} onZoomInto={() => {}} />);
    expect(h.layerProps).toEqual({
      radius: MAP_MARKERS.clusterRadius,
      maxZoom: MAP_MARKERS.clusterMaxZoom,
    });
    expect(MAP_MARKERS.clusterRadius).toBe(44);
    expect(MAP_MARKERS.clusterMaxZoom).toBe(11);
  });

  it('합쳐지지 않은 묶음은 묶음마다 거품 하나, 누르면 풀림 줌 없이(null) 그 자리를 넘긴다', () => {
    const onZoomInto = vi.fn();
    render(<ServerClusterBubbleLayer clusters={SEOUL_GU} onZoomInto={onZoomInto} />);
    const bubbles = screen.getAllByRole('button', { name: /곳 묶음 — 눌러 확대$/ });
    expect(bubbles.map((el) => el.textContent)).toEqual(['31곳', '12곳', '2곳']);
    fireEvent.click(screen.getByRole('button', { name: '12곳 묶음 — 눌러 확대' }));
    expect(onZoomInto).toHaveBeenCalledWith([126.99, 37.56], null);
  });

  it('합친 거품은 장소 수 합(45곳)을 달고, 누르면 합침이 풀리는 줌을 넘긴다', () => {
    h.merge = true;
    const onZoomInto = vi.fn();
    render(<ServerClusterBubbleLayer clusters={SEOUL_GU} onZoomInto={onZoomInto} />);
    const merged = screen.getByRole('button', { name: '45곳 묶음 — 눌러 확대' });
    expect(merged).toHaveTextContent('45곳');
    expect(merged.querySelector('[data-slot="map-cluster-bubble"]')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    expect(screen.getAllByRole('button')).toHaveLength(1);
    // 잎은 모두 센다(기본 10개 제한이면 합이 모자란다).
    expect(h.getLeaves).toHaveBeenCalledWith(3, Infinity);
    fireEvent.click(merged);
    expect(onZoomInto).toHaveBeenCalledWith([127.0, 37.5], 11);
  });

  it('겹치면 큰 묶음이 위다 — z-index가 개수 순이고 선택보다 아래', () => {
    render(<ServerClusterBubbleLayer clusters={SEOUL_GU} onZoomInto={() => {}} />);
    const z = (count: number) =>
      Number(screen.getByRole('button', { name: `${count}곳 묶음 — 눌러 확대` }).dataset.z);
    expect(z(31)).toBeGreaterThan(z(12));
    expect(z(12)).toBeGreaterThan(z(2));
    expect(serverClusterZIndex(1)).toBe(0);
    expect(serverClusterZIndex(1_000_000)).toBeLessThan(MARKER_Z_SELECTED);
    for (let count = 1; count < 5000; count += 1) {
      expect(serverClusterZIndex(count + 1)).toBeGreaterThanOrEqual(serverClusterZIndex(count));
    }
  });
});

describe('교통 마커와 묶음', () => {
  const incident: TransportMapPoint = {
    id: 'incident',
    lngLat: [127, 37],
    layer: 'highway_incident',
    featureId: 'incident',
    title: '차로 통제',
    icon: 'roadblock',
    color: '#37404a',
    markerColor: 'P-01',
  };
  const station: TransportMapPoint = {
    ...incident,
    id: 'fuel',
    featureId: 'fuel',
    layer: 'fuel_station',
    title: '테스트 주유소',
    icon: 'fuel',
    priceLines: ['휘 1,650', '경 1,520'],
    priceSpeech: '휘발유 1650원, 경유 1520원',
  };

  it('돌발 배지와 주유소 가격·상세 선택은 서로 구분한다', () => {
    const select = vi.fn();
    render(
      <TransportMarkers points={[incident, station]} onSelect={select} onZoomInto={vi.fn()} />,
    );
    expect(h.layerProps).toEqual({ radius: 60, maxZoom: 10 });
    expect(screen.getByTestId('circle-place-marker-dot')).toHaveStyle({
      width: '36px',
      height: '36px',
    });
    expect(screen.getByTestId('trip-map-maki-icon')).toHaveAttribute('width', '21');
    expect(screen.getByTestId('fuel-station-marker-price').textContent).toBe('휘 1,650\n경 1,520');
    fireEvent.click(screen.getByRole('button', { name: /휘발유 1650원, 경유 1520원/ }));
    expect(select).toHaveBeenCalledWith({
      layer: 'fuel_station',
      featureId: 'fuel',
      title: '테스트 주유소',
    });
  });

  it.each([
    { point: incident, label: '2건' },
    { point: station, label: '2곳' },
  ])('같은 좌표의 두 항목은 $label 단위로 표시하고 읽는다', ({ point, label }) => {
    h.merge = true;
    const points = [point, { ...point, id: 'second', featureId: 'second' }];
    render(<TransportMarkers points={points} onSelect={vi.fn()} onZoomInto={vi.fn()} />);
    expect(screen.getByRole('button', { name: label + ' 묶음 — 눌러 확대' })).toHaveTextContent(
      label,
    );
    expect(h.getLeaves).toHaveBeenCalledWith(3, 2);
  });

  it('교통 묶음은 개별 상세를 열지 않고 공용 거품에서 풀림 줌을 넘긴다', () => {
    h.merge = true;
    const zoom = vi.fn();
    const select = vi.fn();
    render(<TransportMarkers points={[incident, station]} onSelect={select} onZoomInto={zoom} />);
    const bubble = screen.getByRole('button', { name: '2건 묶음 — 눌러 확대' });
    expect(screen.getByText('2건')).toHaveStyle({ width: '44px', height: '44px' });
    fireEvent.click(bubble);
    expect(zoom).toHaveBeenCalledWith([127, 37.5], 11);
    expect(select).not.toHaveBeenCalled();
  });
});

describe('clusterFlyZoom — 풀림 줌', () => {
  it('지금 줌 + 3와 풀림 줌 중 큰 쪽, 상한 17', () => {
    expect(clusterFlyZoom(8)).toBe(11);
    expect(clusterFlyZoom(8, null)).toBe(11);
    expect(clusterFlyZoom(8, 9)).toBe(11);
    expect(clusterFlyZoom(8, 12)).toBe(12);
    expect(clusterFlyZoom(16, 14)).toBe(17);
  });
});

// #860 P3: 세로 이웃 거품 겹침 — 거품은 좌표 가운데 원(지름 44px, 터치 목표)이고 합치기 반경이 지름 이상이라, 합쳐지지 않은 두
// 거품(중심 거리 ≥ 반경)은 방향과 무관하게 겹치지 않는다 — 겹침을 크게 줄인다(가중 중심 이동 때문에 완전히 없애지는 못한다).
// 예전 핀(끝이 좌표)+아래 라벨은 세로로 ~84px이라 45~84px 이웃이 겹쳤다.
describe('서버 묶음 거품 모양 — 가운데 원', () => {
  it('지름은 터치 목표 44px 이상, 합치기 반경 ≥ 지름 — 반경 밖 이웃과의 겹침은 방향과 무관하게 없다', () => {
    expect(MAP_MARKERS.clusterSize).toBeGreaterThanOrEqual(44);
    expect(MAP_MARKERS.clusterRadius).toBeGreaterThanOrEqual(MAP_MARKERS.clusterSize);
    // 두 원(지름 D)이 겹치지 않을 조건은 중심 거리 ≥ D — 방향(각도)과 무관하다. 합쳐지지 않았다면 거리 ≥ 반경 ≥ D.
    const d = MAP_MARKERS.clusterSize;
    for (let deg = 0; deg < 360; deg += 15) {
      const rad = (deg * Math.PI) / 180;
      const dist = Math.hypot(
        Math.cos(rad) * MAP_MARKERS.clusterRadius,
        Math.sin(rad) * MAP_MARKERS.clusterRadius,
      );
      expect(dist).toBeGreaterThanOrEqual(d - 1e-9);
    }
  });

  it('거품은 좌표 가운데(anchor 기본 center)에 놓고, 개수 글자는 원 안에 있다', () => {
    render(<ServerClusterBubbleLayer clusters={SEOUL_GU.slice(0, 1)} onZoomInto={() => {}} />);
    const bubble = screen.getByRole('button', { name: '31곳 묶음 — 눌러 확대' });
    expect(bubble).toHaveTextContent('31곳');
    expect(bubble.querySelector('[data-feature-count="31"]')).not.toBeNull();
    expect(h.markerProps.at(-1)?.anchor).toBeUndefined();
  });

  it('큰 개수는 원 안에 들어가게 줄이고(5자 이하), 정확한 개수는 화면 읽기 이름에 있다', () => {
    expect(clusterBubbleText(79)).toBe('79곳');
    expect(clusterBubbleText(9_999)).toBe('9999곳');
    expect(clusterBubbleText(12_345)).toBe('1.2만곳');
    expect(clusterBubbleText(30_000)).toBe('3만곳');
    expect(clusterBubbleText(234_567)).toBe('23만곳');
    expect(clusterBubbleText(9_999_999)).toBe('999만곳');
    // 굵은 글자 폭 어림(숫자·점 0.6em, 한글 1em) — 가장 긴 글자도 44px 원 안, 글자는 11px 이상.
    const width = (text: string) => {
      const size = clusterBubbleFontSize(text);
      return [...text].reduce((w, ch) => w + (/[0-9.]/.test(ch) ? 0.6 : 1) * size, 0);
    };
    for (const count of [1, 99, 999, 9_999, 10_000, 99_999, 100_000, 9_999_999]) {
      const text = clusterBubbleText(count);
      expect(text.length).toBeLessThanOrEqual(5);
      expect(width(text)).toBeLessThanOrEqual(MAP_MARKERS.clusterSize);
      expect(clusterBubbleFontSize(text)).toBeGreaterThanOrEqual(11);
    }
    render(
      <ServerClusterBubbleLayer
        clusters={[{ id: 'c', lngLat: [127, 37], count: 12_345 }]}
        onZoomInto={() => {}}
      />,
    );
    expect(screen.getByRole('button', { name: '12345곳 묶음 — 눌러 확대' })).toHaveTextContent(
      '1.2만곳',
    );
  });
});

describe('ClientClusterBubble — 장소·날씨·일정 핀 묶음', () => {
  it('보통 층(z)에 놓고, 누르면 자리와 풀림 줌을 넘긴다(라이브러리 기본 확대가 아니다)', () => {
    const onZoomInto = vi.fn();
    render(
      <ClientClusterBubble
        cluster={{
          type: 'Feature',
          properties: { cluster: true, cluster_id: 4, point_count: 6 },
          geometry: { type: 'Point', coordinates: [127.1, 37.2] },
        }}
        count={6}
        index={{ getClusterExpansionZoom: () => 14, getLeaves: () => [{ properties: {} }] }}
        onZoomInto={onZoomInto}
      />,
    );
    const bubble = screen.getByRole('button', { name: '6곳 묶음 — 눌러 확대' });
    expect(Number(bubble.dataset.z)).toBe(MARKER_Z_CLIENT_CLUSTER);
    expect(MARKER_Z_CLIENT_CLUSTER).toBeGreaterThan(serverClusterZIndex(1_000_000));
    fireEvent.click(bubble);
    expect(onZoomInto).toHaveBeenCalledWith([127.1, 37.2], 14);
  });

  it.each([
    [['06040101', '06040101'], '휴게소 2곳 — 눌러 확대'],
    [['06040101', '02010100'], '2곳 묶음 — 눌러 확대'],
  ])('휴게소만 모였을 때만 휴게소 아이콘이다(%s)', (categories, name) => {
    render(
      <ClientClusterBubble
        cluster={{
          type: 'Feature',
          properties: { cluster: true, cluster_id: 4, point_count: 2 },
          geometry: { type: 'Point', coordinates: [127.1, 37.2] },
        }}
        count={2}
        index={{
          getClusterExpansionZoom: () => 14,
          getLeaves: () => categories.map((category) => ({ properties: { category } })),
        }}
        onZoomInto={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name })).toBeInTheDocument();
    expect(screen.queryAllByTestId('rest-area-cluster')).toHaveLength(
      name.startsWith('휴게소') ? 1 : 0,
    );
  });
});
