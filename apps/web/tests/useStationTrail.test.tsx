import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { useStationTrail } from '@/lib/useStationTrail';

const stop = (id: string | null) => ({
  station_name: `${id}역`,
  identity_key: id,
  place: id === null ? null : { feature_id: id, coord: { lon: 127, lat: 37.5 } },
});

it('옮긴 순서의 반대로 하나씩 돌아가고, 장소가 바뀌면 지운다', () => {
  const { result, rerender } = renderHook(({ root }) => useStationTrail(root), {
    initialProps: { root: 'a' as string | null },
  });
  act(() => result.current.open(stop('b')));
  act(() => result.current.open(stop('a')));
  act(() => result.current.open(stop(null)));
  expect(result.current.stations.map((station) => station.featureId)).toEqual(['b', 'a']);
  act(() => result.current.back());
  expect(result.current.current).toEqual({ featureId: 'b', name: 'b역', lngLat: [127, 37.5] });
  rerender({ root: null });
  expect(result.current.current).toBeNull();
  rerender({ root: 'a' });
  expect(result.current.stations).toEqual([]);
});
