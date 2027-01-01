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
  Images: () => null,
  GeoJSONSource: ({ data, children }: { data: object; children?: ReactNode }) => (
    <div data-testid="heading-source" data-json={JSON.stringify(data)}>
      {children}
    </div>
  ),
  Layer: ({ layout }: { layout: Record<string, unknown> }) => (
    <i data-testid="heading-layer" data-json={JSON.stringify(layout)} />
  ),
}));

const { useHeading } = await import('../lib/heading');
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
    const layout = JSON.parse(screen.getByTestId('heading-layer').dataset.json!);
    expect(layout).toMatchObject({ 'icon-rotate': 75, 'icon-rotation-alignment': 'map' });
    expect(
      JSON.parse(screen.getByTestId('heading-source').dataset.json!).geometry.coordinates,
    ).toEqual([127.1, 37.6]);
    expect(rn.props).toBe(before);
    expect(screen.getByText('하늘 그림').closest('button')?.dataset.lnglat).toBe('127.2,37.7');
    act(() => useHeading.setState({ angle: null }));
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
