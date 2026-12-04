'use client';

import type { MouseEvent } from 'react';

/**
 * 지도 표식 키보드 보조(#860) — 탐색 지도·여행 지도 공용.
 *
 * 지도 표식(장소·묶음·교통·날씨 마커)은 하나하나 키보드로 누를 수 있는 버튼이라, 줄인 화면에서는 Tab을 수십 번 눌러야 지도 뒤로
 * 넘어간다. `MapMarkerSkipLink`는 표식 층 **바로 앞**에 두는 건너뛰기 링크(평소 숨김, 포커스를 받으면 지도 왼쪽 아래에 보인다)이고,
 * `MapMarkerSkipTarget`은 표식 층 **바로 뒤**의 도착점이다 — 다음 Tab은 지도 뒤의 첫 요소(목록·범례 등)로 간다.
 */
export function MapMarkerSkipLink({ targetId }: { targetId: string }) {
  const skip = (event: MouseEvent<HTMLAnchorElement>) => {
    const target = document.getElementById(targetId);
    if (!target) return;
    // 주소창 해시를 바꾸지 않고(뒤로 가기 기록·스크롤 점프 없음) 도착점으로 포커스만 옮긴다.
    event.preventDefault();
    target.focus({ preventScroll: true });
  };
  return (
    <a
      href={`#${targetId}`}
      onClick={skip}
      data-testid="map-marker-skip-link"
      className="focus-ring sr-only focus:not-sr-only focus:absolute focus:bottom-4 focus:left-4 focus:z-overlay focus:rounded-sm focus:bg-canvas focus:px-4 focus:py-3 focus:text-sm focus:text-ink focus:shadow-card"
    >
      지도 표식 건너뛰기
    </a>
  );
}

/**
 * 건너뛰기 도착점 — 프로그램 포커스만 받는다(`tabIndex=-1`, Tab 순서에는 들지 않는다). 평소 숨김이지만 포커스를 받으면
 * 링크와 같은 자리에 보여, 눈으로 키보드를 쓰는 사람이 포커스 위치를 잃지 않는다(#860 UX 리뷰).
 */
export function MapMarkerSkipTarget({ id }: { id: string }) {
  return (
    <span
      id={id}
      tabIndex={-1}
      className="focus-ring sr-only focus:not-sr-only focus:absolute focus:bottom-4 focus:left-4 focus:z-overlay focus:rounded-sm focus:bg-canvas focus:px-4 focus:py-3 focus:text-sm focus:text-ink focus:shadow-card"
      data-testid="map-marker-skip-target"
    >
      지도 표식 끝
    </span>
  );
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
