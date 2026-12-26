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
