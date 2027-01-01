import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { destinationOf, moveMap } from '@/lib/mapDestination';
import { useMapTrail } from '@/lib/useMapTrail';
import type { MapLibreMap } from '@/components/map/vworldPrimitives';

/** 한 번에 옮겨 가는 지도. 1도를 1000픽셀로 본다. */
function open() {
  let at = { lng: 127, lat: 37 };
  let zoom = 10;
  let start: ((event: { originalEvent?: unknown }) => void) | undefined;
  let moving = false;
  let arrive: (() => void) | undefined;
  const map = {
    getCenter: () => at,
    getZoom: () => zoom,
    isMoving: () => moving,
    project: (to: { lng: number; lat: number } | [number, number]) => {
      const [lng, lat] = Array.isArray(to) ? to : [to.lng, to.lat];
      return { x: lng * 1000, y: lat * 1000 };
    },
    easeTo: vi.fn((to: { center: [number, number]; zoom: number }) => go(...to.center, to.zoom)),
    on: (_: string, listener: typeof start) => (start = listener),
    off: vi.fn(),
    once: (_: string, listener: () => void) => (arrive = listener),
  };
  const go = (lng: number, lat: number, to = zoom, byHand = false) => {
    start?.(byHand ? { originalEvent: {} } : {});
    at = { lng, lat };
    zoom = to;
  };
  const onReturn = vi.fn();
  const getMap = () => map as unknown as MapLibreMap;
  const { result } = renderHook(() => useMapTrail(getMap, onReturn));
  return {
    map: getMap(),
    trail: () => result.current,
    run: (action: () => void) => act(action),
    go,
    onReturn,
    easeTo: map.easeTo,
    here: () => [at.lng, at.lat, zoom],
    owners: () => result.current.spots.map((spot) => spot.owner),
    /** `to`로 날아가는 중 `at`을 지나고 있다. */
    fly: (to: [number, number], at: [number, number]) => {
      map.easeTo.mockImplementationOnce(() => {
        moving = true;
        go(...at);
      });
      moveMap(getMap(), 'easeTo', { center: to, zoom });
    },
    land: (...to: [number, number]) => {
      go(...to);
      moving = false;
      arrive?.();
    },
  };
}

it('옮기기 전 자리로 한 단계씩 돌아가고, 돌아가기 직전에 따라가기를 끄게 알린다', () => {
  const map = open();
  map.run(() => map.trail().leave());
  map.go(128, 37, 14);
  map.run(() => map.trail().leave());
  map.go(129, 37, 16);
  map.run(() => map.trail().back());
  expect(map.here()).toEqual([128, 37, 14]);
  map.run(() => map.trail().back());
  expect(map.here()).toEqual([127, 37, 10]);
  expect(map.onReturn).toHaveBeenCalledTimes(2);
  expect(map.owners()).toEqual([]);
});

it('이미 그 자리면 남기지 않고, 옮기는 도중이면 지나가던 자리 대신 도착할 자리를 남긴다', () => {
  const map = open();
  map.run(() => map.trail().leave({ to: { center: [127.001, 37], zoom: 10 } }));
  expect(map.owners()).toEqual([]);
  map.run(() => map.trail().leave());
  map.run(() => map.fly([129, 37], [128, 37]));
  // 날아가는 중에 장소를 눌렀다.
  map.run(() => map.trail().sync({ popup: true, detail: false }));
  map.run(() => map.land(129, 37));
  map.go(130, 37);
  map.run(() => map.trail().close());
  expect(map.here()).toEqual([129, 37, 10]);
  map.run(() => map.trail().back());
  expect(map.here()).toEqual([127, 37, 10]);
});

it('손으로 잡아 이동이 끊긴 뒤에는 옛 도착지가 아니라 지금 보는 자리를 남긴다', () => {
  const map = open();
  map.run(() => map.fly([129, 37], [128, 37]));
  map.run(() => map.land(128.5, 37));
  map.run(() => map.trail().leave());
  map.go(131, 37);
  map.run(() => map.trail().back());
  expect(map.here()).toEqual([128.5, 37, 10]);
});

it('패널을 비켜 옮기면 이미 그 자리인지를 비킨 도착지로 본다', () => {
  const map = open();
  const to = {
    center: [127, 37] as [number, number],
    zoom: 10,
    offset: [200, 0] as [number, number],
  };
  const [lng, lat] = destinationOf(map.map, to).center;
  map.go(lng, lat);
  map.run(() => map.trail().leave({ to }));
  expect(map.owners()).toEqual([]);
});

it('연 채로 다른 장소로 바꾸거나 손으로 옮겼어도 처음 자리로 한 번에 돌아간다', () => {
  const map = open();
  const popup = () => map.run(() => map.trail().sync({ popup: true, detail: false }));
  popup();
  map.go(128, 37);
  map.run(() => map.trail().enter('popup'));
  map.go(129, 37, 15);
  popup();
  map.run(() => map.go(130, 38, 12, true));
  expect(map.owners()).toEqual(['popup']);
  map.run(() => map.trail().close());
  expect(map.here()).toEqual([127, 37, 10]);
  expect(map.owners()).toEqual([]);
});

it('팝업에서 연 상세는 한 단계 더이고, 상세를 연 뒤 옮긴 자리는 닫을 때 함께 버린다', () => {
  const map = open();
  map.run(() => map.trail().sync({ popup: true, detail: false }));
  map.go(128, 37);
  map.run(() => map.trail().sync({ popup: true, detail: true }));
  map.go(129, 37);
  map.run(() => map.trail().leave());
  map.go(131, 37);
  expect(map.owners()).toEqual(['popup', 'detail', null]);
  map.run(() => map.trail().close());
  expect(map.here()).toEqual([128, 37, 10]);
  expect(map.owners()).toEqual(['popup']);
  map.run(() => map.trail().close());
  expect(map.here()).toEqual([127, 37, 10]);
});

it('닫지 않고 사라진 것은 지금 보는 곳을 새 자리로 두고, 움직이지 않았으면 지도도 그대로다', () => {
  const map = open();
  map.run(() => map.trail().sync({ popup: false, detail: true }));
  map.go(128, 37);
  map.run(() => map.trail().sync({ popup: false, detail: false }));
  expect(map.owners()).toEqual([]);
  map.run(() => map.trail().sync({ popup: true, detail: false }));
  map.run(() => map.trail().close());
  expect(map.onReturn).toHaveBeenCalledOnce();
  expect(map.here()).toEqual([128, 37, 10]);
  expect(map.easeTo).not.toHaveBeenCalled();
});

it('상세를 연 동안 아래 팝업만 사라져도 첫 자리로 한 번에 돌아간다', () => {
  const map = open();
  map.run(() => map.trail().sync({ popup: true, detail: false }));
  map.go(128, 37);
  map.run(() => map.trail().sync({ popup: true, detail: true }));
  map.go(129, 37);
  map.run(() => map.trail().sync({ popup: false, detail: true }));
  expect(map.owners()).toEqual(['detail']);
  map.run(() => map.trail().close());
  expect(map.here()).toEqual([127, 37, 10]);
});

it('해·달 화면은 상세 위의 한 단계다. 닫으면 열기 전 지도로, 상세를 닫으면 장소를 누르기 전으로 간다', () => {
  const map = open();
  map.run(() => map.trail().enter('detail'));
  map.go(128, 37, 14);
  map.run(() => map.trail().hold());
  // 개발 모드에서 두 번 불려도 한 단계다.
  map.run(() => map.trail().hold());
  map.go(128, 36.9, 14);
  map.run(() => map.trail().sync({ popup: false, detail: true }));
  expect(map.owners()).toEqual(['detail', 'sky']);
  // 그 위에서 내 위치로 옮겼어도 한 번에 닫힌다.
  map.run(() => map.trail().leave());
  map.go(126, 33, 15);
  map.run(() => map.trail().release());
  expect(map.here()).toEqual([128, 37, 14]);
  // 연 채로 다른 장소를 고르면 첫 자리만 남고, 해·달 화면이 닫히며 그것까지 버리지 않는다.
  map.run(() => map.trail().hold());
  map.run(() => map.trail().enter('detail'));
  map.go(129, 37, 14);
  map.run(() => map.trail().release());
  expect(map.here()).toEqual([129, 37, 14]);
  map.run(() => map.trail().close());
  expect(map.here()).toEqual([127, 37, 10]);
});
