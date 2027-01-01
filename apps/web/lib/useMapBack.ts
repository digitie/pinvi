import { useCallback, useEffect, useRef } from 'react';
import { useMyLocationControl } from '@/components/map/MyLocationControl';
import type { MapLibreMap } from '@/components/map/vworldPrimitives';
import { useMapTrail } from '@/lib/useMapTrail';

/**
 * 탐색 지도와 여행 지도가 함께 쓰는 것: 돌아갈 자리, 내 위치, 앱이 옮기기 직전의 알림. `markMoved`는 화면의 자동 맞춤이 그
 * 뒤로 지도를 당기지 않게 적어 둔다.
 */
export function useMapBack(getMap: () => MapLibreMap | null, markMoved: () => void) {
  const beforeReturn = useRef(() => {});
  const trail = useMapTrail(getMap, () => beforeReturn.current());
  const { leave } = trail;
  const leaveForLocation = useCallback(
    (to: NonNullable<Parameters<typeof leave>[0]>['to']) => leave({ to }),
    [leave],
  );
  const myLocation = useMyLocationControl(getMap, leaveForLocation);
  const { notifyUserMove } = myLocation;
  const mark = useRef(markMoved);
  /** 사용자가 고른 이동의 직전. 따라가기를 끄고 자동 맞춤도 멈춘다. */
  const beginMarkerMove = useCallback(() => {
    notifyUserMove();
    mark.current();
  }, [notifyUserMove]);
  useEffect(() => {
    mark.current = markMoved;
    beforeReturn.current = beginMarkerMove;
  }, [beginMarkerMove, markMoved]);
  return { trail, myLocation, beginMarkerMove };
}

/** 내 위치를 기다리는 동안 장소나 지도 메뉴를 열거나 바꿨으면 도착한 위치는 점만 찍는다. `open`은 지금 연 것들이다. */
export function useHoldWhileOpen(
  hold: () => void,
  open: readonly (string | number | null | undefined)[],
) {
  const key = open.filter(Boolean).join();
  useEffect(() => {
    if (key) hold();
  }, [hold, key]);
}
