import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useHeritageZones } from '../lib/heritageZones';
import { MapSurface } from '../components/MapSurface';
import type { PlatformVWorldMapProps } from '../components/VWorldMap.types';
import { nextViewport, type MapCamera } from '../lib/cameraBbox';

const draw = vi.hoisted(() => vi.fn((_props: PlatformVWorldMapProps) => null));
vi.mock('../components/VWorldMap', () => ({ VWorldMapView: draw }));

it('핀 값이 같으면 지도를 유지하고 최신 이벤트만 전달하며 해제 후에는 무시한다', () => {
  const original = vi.fn();
  const latest = vi.fn();
  const surface = (press: () => void, selected = false) => (
    <MapSurface
      mapRef={null}
      apiKey="test"
      initialCenter={[127, 37]}
      initialZoom={12}
      markers={[{ id: 'poi', coordinate: [127, 37], selected }]}
      onFeaturePress={press}
    />
  );
  const { rerender, unmount } = render(surface(original));
  const tap = draw.mock.calls[0]![0].onFeaturePress!;
  rerender(surface(latest));
  expect(draw).toHaveBeenCalledTimes(1);
  tap({ id: 'poi' });
  expect(original).not.toHaveBeenCalled();
  expect(latest).toHaveBeenCalledOnce();
  rerender(surface(latest, true));
  expect(draw).toHaveBeenCalledTimes(2);
  unmount();
  tap({ id: 'poi' });
  expect(latest).toHaveBeenCalledOnce();
});

it('국가유산 구역은 상세 창에 가리지 않는 위쪽에 모두 들어오게 옮긴다', async () => {
  const size = vi
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockReturnValue({ left: 0, top: 24, width: 390, height: 760 } as DOMRect);
  const flyTo = vi.fn();
  const { unmount } = render(
    <MapSurface mapRef={{ current: { flyTo } as never }} apiKey="test" markers={[]} />,
  );
  const line = {
    type: 'Feature' as const,
    properties: {},
    geometry: {
      type: 'MultiLineString' as const,
      coordinates: [
        [
          [126.97, 37.57],
          [126.98, 37.57],
          [126.98, 37.58],
          [126.97, 37.57],
        ] as [number, number][],
      ],
    },
  };
  act(() => useHeritageZones.getState().map?.fit({ designated: line, buffer: null }));
  await vi.waitFor(() => expect(flyTo).toHaveBeenCalledOnce());
  const { center, zoom } = flyTo.mock.calls[0]![0] as { center: [number, number]; zoom: number };
  /** 화면(390×844) 맨 위에서의 거리. 지도는 24부터 760만큼이다. */
  const yOf = (lat: number) => {
    const y = (value: number) => Math.asinh(Math.tan((value * Math.PI) / 180)) / (2 * Math.PI);
    return 24 + 760 / 2 - (y(lat) - y(center[1])) * 512 * 2 ** zoom;
  };
  const sheetTop = 844 - Math.round(844 * 0.54);
  expect(yOf(37.58)).toBeGreaterThan(24);
  expect(yOf(37.57)).toBeLessThan(sheetTop - 20); // 아래에 이름이 놓일 자리.
  expect(yOf(37.57) - yOf(37.58)).toBeGreaterThan(64);
  unmount();
  expect(useHeritageZones.getState().map).toBeNull();
  size.mockRestore();
});

it('동일한 카메라 이벤트는 무시하고 중심과 줌이 같아도 경계 변경은 반영한다', () => {
  const state = (): MapCamera => ({
    center: [127, 37],
    zoom: 12,
    bounds: { ne: [128, 38], sw: [126, 36] },
  });
  const first = state();
  expect(nextViewport(first, state())).toBe(first);
  const resized = state();
  resized.bounds!.sw[0] = 125;
  expect(nextViewport(first, resized)).toBe(resized);
});

it('같은 상표와 유가는 재사용하고 가격·행 순서·상표·주유소 여부가 바뀌면 다시 그린다', () => {
  draw.mockClear();
  const surface = (priceLines: string[], logo = 'sk.gif', fuel = true) => (
    <MapSurface
      mapRef={null}
      apiKey="test"
      initialCenter={[127, 37]}
      initialZoom={12}
      markers={[
        {
          id: 'station',
          coordinate: [127, 37],
          fuel: fuel ? { brand: { code: 'SKE', name: 'SK에너지', logo }, priceLines } : undefined,
        },
      ]}
    />
  );
  const { rerender } = render(surface(['휘 1,797', '경 1,797']));
  rerender(surface(['휘 1,797', '경 1,797']));
  expect(draw).toHaveBeenCalledTimes(1);
  rerender(surface(['휘 1,794', '경 1,797']));
  rerender(surface(['경 1,797', '휘 1,794']));
  rerender(surface([]));
  rerender(surface([], 'gs.gif'));
  rerender(surface([], 'gs.gif', false));
  expect(draw).toHaveBeenCalledTimes(6);
});

it('묶음을 누르면 확대하고 늦은 탭은 무시하며 겹친 장소를 개별 선택한다', () => {
  const mapRef = { current: { flyTo: vi.fn(), fitBounds: vi.fn(), zoomTo: vi.fn() } };
  const press = vi.fn();
  const move = vi.fn();
  const pins = ['강구항', '영덕시장'].map((label, index) => ({
    id: 'poi:' + index,
    coordinate: [129, 36] as [number, number],
    label,
  }));
  render(
    <MapSurface
      apiKey="test"
      mapRef={mapRef}
      initialZoom={8}
      markers={pins}
      onFeaturePress={press}
      onCameraChanged={move}
    />,
  );
  const initial = draw.mock.calls.at(-1)![0];
  expect(initial.markers).toHaveLength(1);
  expect(screen.queryByText('장소 선택')).toBeNull();
  const group = initial.markers![0]!;
  act(() => initial.onFeaturePress!(group));
  expect(mapRef.current.flyTo).toHaveBeenCalledWith({
    center: [129, 36],
    zoom: 15,
    durationMs: 200,
  });
  const camera = { center: [129, 36] as [number, number], zoom: 15 };
  act(() => initial.onCameraChanged!(camera));
  expect(move).toHaveBeenCalledWith(camera);
  expect(draw.mock.calls.at(-1)![0].markers).toEqual(pins);
  act(() => initial.onFeaturePress!(group));
  expect(mapRef.current.flyTo).toHaveBeenCalledOnce();
  act(() => initial.onFeaturePress!(pins[0]));
  expect(press).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('영덕시장'));
  expect(press).toHaveBeenCalledWith(pins[1]);
  expect(screen.queryByText('장소 선택')).toBeNull();
});

it('가까운 핀을 확대할 때 선택 핀을 남기고 분류가 바뀌면 이전 묶음 탭을 무시한다', () => {
  const mapRef = { current: { flyTo: vi.fn(), fitBounds: vi.fn(), zoomTo: vi.fn() } };
  const selected = {
    id: 'poi:active',
    coordinate: [128, 37] as [number, number],
    selected: true,
    label: '선택한 장소',
  };
  const nearby = { id: 'feature:a', coordinate: [127, 37] as [number, number] };
  const other = { id: 'feature:b', coordinate: [127.005, 37] as [number, number] };
  const press = vi.fn();
  const surface = (both: boolean) => (
    <MapSurface
      mapRef={mapRef}
      apiKey="test"
      initialZoom={12}
      markers={both ? [selected, nearby, other] : [selected, nearby]}
      onFeaturePress={press}
    />
  );
  const { rerender } = render(surface(true));
  const initial = draw.mock.calls.at(-1)![0];
  expect(initial.markers).toEqual([selected, expect.objectContaining({ groupCount: 2 })]);
  const tap = () => initial.onFeaturePress!(initial.markers![1]!);
  act(tap);
  expect(mapRef.current.flyTo.mock.calls[0]![0].zoom).toBeGreaterThan(12);
  expect(press).not.toHaveBeenCalled();
  rerender(surface(false));
  act(tap);
  expect(mapRef.current.flyTo).toHaveBeenCalledOnce();
  act(() => initial.onFeaturePress!(selected));
  expect(press).toHaveBeenCalledWith(selected);
});
