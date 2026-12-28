import { render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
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
