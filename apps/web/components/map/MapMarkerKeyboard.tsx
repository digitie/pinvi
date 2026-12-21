'use client';

import {
  MapMarkerSkipLink as CommonSkipLink,
  MapMarkerSkipTarget as CommonSkipTarget,
} from '@kor-travel/ui/map-marker-skip';

// 탐색·여행 지도의 표식 층 앞뒤에 둔다. 위치와 색은 기존 Pinvi 지도와 맞춘다.
const skipStyle =
  'focus:start-4 focus:bottom-4 focus:z-overlay focus:rounded-sm focus:bg-canvas focus:text-sm focus:font-normal focus:text-ink focus:shadow-card! focus:outline-focus';

export function MapMarkerSkipLink({ targetId }: { targetId: string }) {
  return <CommonSkipLink targetId={targetId} className={skipStyle} />;
}

export function MapMarkerSkipTarget({ id }: { id: string }) {
  return <CommonSkipTarget id={id} className={skipStyle} />;
}

/**
 * 묶음 확대 뒤 알림(화면 읽기 프로그램, polite). 누른 거품은 확대하면 사라지므로 포커스는 지도 캔버스로 옮기고
 * (`useClusterZoomAnnouncement`), 새 상태("확대됨 — N곳 표시")는 여기서 읽힌다. `seq`가 바뀌면 같은 문구도 다시 읽힌다.
 */
export function MapZoomAnnouncement({ message, seq }: { message: string; seq: number }) {
  return (
    <p role="status" aria-live="polite" className="sr-only" data-testid="map-zoom-announcement">
      <span key={seq}>{message}</span>
    </p>
  );
}
