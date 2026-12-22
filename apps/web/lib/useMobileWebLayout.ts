'use client';

import { useSyncExternalStore } from 'react';

/**
 * 모바일 웹 레이아웃 판정 — **뷰포트·포인터 능력만** 본다(UA 스니핑 없음, Hallmark audit Mj9).
 * 폭 ≤1023px이거나, 터치 가능한 coarse pointer 기기면 모바일 레이아웃.
 * UA 정규식은 태블릿/데스크톱 터치 기기를 오분류하고 SSR과 클라이언트 판정이 갈라져 제거했다.
 */
const MOBILE_LAYOUT_QUERY = '(max-width: 1023px), (pointer: coarse) and (hover: none)';
/** 위 조건의 반대. 상세 틀이 데스크톱 패널로 붙는 조건으로 쓴다. */
export const DESKTOP_LAYOUT_QUERY = ['(hover: hover)', '(pointer: fine)', '(pointer: none)']
  .map((input) => `(min-width: 1023.02px) and ${input}`)
  .join(', ');

function subscribe(notify: () => void) {
  const media = window.matchMedia(MOBILE_LAYOUT_QUERY);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
}

/**
 * SSR과 hydration은 데스크톱 레이아웃(false)으로 시작해 화면을 그리기 전에 보정한다. 나중에 열리는 창과 상세는 첫 렌더부터
 * 맞는 값을 받는다. 지도가 상세를 피하는 계산이 그 첫 렌더 직후에 돌기 때문이다.
 */
export function useMobileWebLayout() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(MOBILE_LAYOUT_QUERY).matches,
    () => false,
  );
}
