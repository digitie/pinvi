import type { ReactNode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MarkerItem, VWorldMapViewProps } from 'vworld-map-core';

/** 네이티브 어댑터가 `vworld-map-rn`에 무엇을 넘기는지 본다(패키지는 mock — 네이티브 모듈을 jsdom에서 띄우지 않는다). */
const rn = vi.hoisted(() => ({ props: null as VWorldMapViewProps | null }));

vi.mock('vworld-map-rn', () => ({
  VWorldMapView: (props: VWorldMapViewProps) => {
    rn.props = props;
    return <section data-testid="rn-map">{props.children}</section>;
  },
  Marker: (props: {
    id: string;
    lngLat: [number, number];
    anchor?: string;
    offset?: [number, number];
    ariaLabel?: string;
    onPress?: () => void;
    children?: ReactNode;
  }) => (
    <button
      type="button"
      data-rn-marker={props.id}
      data-lnglat={props.lngLat.join(',')}
      data-anchor={props.anchor ?? 'default'}
      data-offset={props.offset?.join(',') ?? ''}
      aria-label={props.ariaLabel}
      onClick={props.onPress}
    >
      {props.children}
    </button>
  ),
}));

vi.mock('@maplibre/maplibre-react-native', () => ({
  GeoJSONSource: ({ id, data, children }: { id: string; data: object; children?: ReactNode }) => (
    <div data-testid={id.replace('pinvi-', '')} data-json={JSON.stringify(data)}>
      {children}
    </div>
  ),
  Layer: ({ type, paint }: { type: string; paint: object }) => (
    <i data-testid={type === 'line' ? 'zone-line' : 'heading-layer'} data-type={type}>
      {JSON.stringify(paint)}
    </i>
  ),
}));

const { useHeading } = await import('../lib/heading');
const { useHeritageZones } = await import('../lib/heritageZones');
const { VWorldMapView } = await import('../components/VWorldMap.native');

beforeEach(() => {
  rn.props = null;
});

describe('VWorldMap.native — vworld-map-rn 어댑터', () => {
  it('보는 방향은 지도에 붙은 그림으로 그려 지도를 돌려도 맞고, 바뀌어도 지도를 다시 그리지 않는다', () => {
    useHeading.setState({ angle: null });
    render(
      <VWorldMapView
        apiKey="k"
        initialCenter={[127, 37.5]}
        initialZoom={12}
        heading={[127.1, 37.6]}
        drawing={{ coordinate: [127.2, 37.7], content: <b>하늘 그림</b> }}
      />,
    );
    // 아직 방향을 모르면 아무 쪽도 가리키지 않는다.
    expect(screen.queryByTestId('heading-layer')).toBeNull();
    const before = rn.props;
    act(() => useHeading.setState({ angle: 75 }));
    expect(screen.getByTestId('heading-layer').dataset.type).toBe('fill');
    /** 내 위치에서 본 부채꼴 바깥 끝의 방위와 화면 거리 */
    const tip = (zoom: number) => {
      const { features } = JSON.parse(screen.getByTestId('heading-source').dataset.json!);
      const ring: [number, number][] = features.at(-1).geometry.coordinates[0].slice(1);
      const x = ring.reduce((sum, [lon]) => sum + lon - 127.1, 0);
      const y = ring.reduce((sum, [, lat]) => sum + lat - 37.6, 0);
      const scale = (512 * 2 ** zoom) / 360;
      const far = Math.max(
        ...ring.map(([lon, lat]) =>
          Math.hypot(lon - 127.1, (lat - 37.6) / Math.cos((37.6 * Math.PI) / 180)),
        ),
      );
      return {
        azimuth: (Math.atan2(x, y / Math.cos((37.6 * Math.PI) / 180)) * 180) / Math.PI,
        size: far * scale,
      };
    };
    expect(tip(12).azimuth).toBeCloseTo(75, 0);
    expect(tip(12).size).toBeCloseTo(44, 1);
    // 지도를 확대해도 화면에서의 크기는 같다.
    act(() => rn.props?.onCameraChanged?.({ center: [127, 37.5], zoom: 16 }));
    expect(tip(16).size).toBeCloseTo(44, 1);
    expect(rn.props).toBe(before);
    expect(screen.getByText('하늘 그림').closest('button')?.dataset.lnglat).toBe('127.2,37.7');
    act(() => useHeading.setState({ angle: null }));
  });

  it('국가유산 구역은 상세가 알려 준 동안만 그리고, 보호구역은 점선이다', () => {
    const line = {
      type: 'Feature' as const,
      properties: {},
      geometry: {
        type: 'MultiLineString' as const,
        coordinates: [
          [
            [127, 37.6],
            [127.1, 37.5],
            [127, 37.6],
          ] as [number, number][],
        ],
      },
    };
    render(<VWorldMapView apiKey="k" initialCenter={[127, 37.5]} initialZoom={12} />);
    expect(screen.queryAllByTestId('zone-line')).toHaveLength(0);
    const lines = { designated: line, buffer: line };
    act(() =>
      useHeritageZones.setState({ shown: { owner: Symbol(), lines, retry: () => undefined } }),
    );
    expect(screen.getAllByTestId('zone-line')).toHaveLength(4);
    const text = (zone: string) => screen.getByTestId(`heritage-${zone}-source`).textContent;
    expect(text('buffer')).toContain('line-dasharray');
    expect(text('designated')).not.toContain('dasharray');
    // 이름은 지정구역이 남쪽 아래, 보호구역이 북쪽 위다.
    const name = (text: string) => screen.queryByText(text)?.closest('button')?.dataset;
    expect(name('지정구역')).toMatchObject({ lnglat: '127.1,37.5', anchor: 'top' });
    expect(name('보호구역')).toMatchObject({ lnglat: '127,37.6', anchor: 'bottom' });
    // 구역이 작게 보이면 이름만 숨긴다.
    act(() => rn.props?.onCameraChanged?.({ center: [127, 37.5], zoom: 8 }));
    expect(name('지정구역')).toBeUndefined();
    expect(screen.getAllByTestId('zone-line')).toHaveLength(4);
    act(() => useHeritageZones.setState({ shown: null }));
    expect(screen.queryAllByTestId('zone-line')).toHaveLength(0);
  });

  it('기본 마커는 패키지 markers로, 이름·작은 원 마커는 패키지 Marker 자식으로 그린다', () => {
    const onFeaturePress = vi.fn();
    render(
      <VWorldMapView
        apiKey="k"
        initialCenter={[127, 37.5]}
        initialZoom={12}
        onFeaturePress={onFeaturePress}
        markers={[
          { id: 'me', coordinate: [127, 37.5], color: '#1E88E5' },
          { id: 'poi:a', coordinate: [127.1, 37.6], color: '#E53935', label: '경포대' },
          { id: 'transport:fuel_station:f', coordinate: [127.2, 37.7], compact: true },
        ]}
      />,
    );
    expect(rn.props?.markers?.map((m: MarkerItem) => m.id)).toEqual(['me']);
    expect(rn.props?.initialCenter).toEqual([127, 37.5]);

    const poi = screen.getByRole('button', { name: '경포대' });
    expect(poi.getAttribute('data-rn-marker')).toBe('poi:a');
    expect(poi.getAttribute('data-lnglat')).toBe('127.1,37.6');
    expect(poi.textContent).toContain('경포대');
    // 이름 핀은 위 끝을 좌표에 두고 원 반지름(16/2)만큼 올린다 — 원 중심이 좌표(rn ≥ 1.0.2 Marker anchor/offset).
    expect(poi.getAttribute('data-anchor')).toBe('top');
    expect(poi.getAttribute('data-offset')).toBe('0,-8');

    fireEvent.click(poi);
    expect(onFeaturePress).toHaveBeenCalledWith(expect.objectContaining({ id: 'poi:a' }));
    const compact = document.querySelector('[data-rn-marker="transport:fuel_station:f"]');
    // 원만 있는 핀은 기본(가운데) 자리가 원 중심이다.
    expect(compact?.getAttribute('data-anchor')).toBe('default');
  });
});

it('가격표 너비와 무관하게 상표 중심을 좌표에 두고 가격을 눌러도 주유소를 선택한다', () => {
  const onFeaturePress = vi.fn();
  const marker = {
    id: 'transport:fuel_station:gas',
    coordinate: [127, 37] as [number, number],
    color: '#007aff',
    ariaLabel: '주유소 가족 SK에너지 휘발유 1,797원 상세 보기',
    fuel: {
      brand: { code: 'SKE', name: 'SK에너지', logo: 'sk.gif' },
      priceLines: ['휘 1,797', '경 1,797', '고 2,297'],
    },
  };
  render(
    <VWorldMapView
      apiKey="k"
      initialCenter={[127, 37]}
      initialZoom={13}
      markers={[marker]}
      onFeaturePress={onFeaturePress}
    />,
  );
  const button = screen.getByRole('button', { name: marker.ariaLabel });
  expect(button.dataset.anchor).toBe('left');
  expect(button.dataset.offset).toBe('-33,0');
  expect(screen.getByTestId('fuel-brand-icon')).toBeTruthy();
  const prices = screen.getByTestId('fuel-station-marker-price');
  expect(prices.textContent).toBe('휘 1,797\n경 1,797\n고 2,297');
  fireEvent.click(prices);
  expect(onFeaturePress).toHaveBeenCalledWith(marker);
});

it('묶음은 좌표 중심에 숫자만 표시하며 48dp 영역에서 확대 동작을 전달한다', () => {
  const onFeaturePress = vi.fn();
  const group = {
    id: 'cluster:a',
    coordinate: [127, 37] as [number, number],
    label: '12곳',
    ariaLabel: '12곳 확대',
    groupCount: 12,
  };
  render(<VWorldMapView apiKey="k" markers={[group]} onFeaturePress={onFeaturePress} />);
  const button = screen.getByRole('button', { name: '12곳 확대' });
  expect(button.dataset.anchor).toBe('default');
  expect(button.textContent).toBe('12');
  const box = button.firstElementChild as HTMLElement;
  expect(box.style.width).toBe('48px');
  expect(box.style.height).toBe('48px');
  fireEvent.click(button);
  expect(onFeaturePress).toHaveBeenCalledWith(group);
});
