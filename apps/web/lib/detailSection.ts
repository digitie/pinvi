'use client';

import { useEffect, useState, type RefObject } from 'react';

/** 요소가 화면에 한 번이라도 들어왔는지. `ready` 전에는 보지 않는다(위 내용이 늦게 와 밀려나는 동안의 오판 방지). */
export function useSeen(ref: RefObject<HTMLElement | null>, ready: boolean): boolean {
  const [seen, setSeen] = useState(typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (seen || !ready || !ref.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setSeen(true);
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref, ready, seen]);
  return seen && ready;
}

/** 요소를 담은 스크롤 상자. `scrollIntoView`는 지도 화면 전체까지 밀어 올려서 상세 안만 움직인다. */
function scrollerOf(section: HTMLElement): HTMLElement | null {
  let scroller = section.parentElement;
  while (scroller && !/auto|scroll/.test(getComputedStyle(scroller).overflowY)) {
    scroller = scroller.parentElement;
  }
  return scroller;
}

function scrollBehavior(): ScrollBehavior {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}

/**
 * 머리글의 날씨 버튼이 부르는 이동 — 같은 상세 안에 펼쳐 둔 날씨로 옮기고 초점도 준다. 스크롤할 것이 없으면 `false`.
 */
export function revealSection(ref: RefObject<HTMLElement | null>): boolean {
  const section = ref.current;
  if (!section) return false;
  section.focus({ preventScroll: true });
  const scroller = scrollerOf(section);
  scroller?.scrollBy?.({
    top: section.getBoundingClientRect().top - scroller.getBoundingClientRect().top,
    behavior: scrollBehavior(),
  });
  return scroller != null && scroller.scrollHeight - scroller.clientHeight > 1;
}

const HAND_MOVES = ['wheel', 'touchmove', 'pointerdown', 'keydown'] as const;

/**
 * 옮겨 온 자리를 지킨다. 상자나 내용의 크기가 바뀔 때마다 다시 맞추고, 사용자가 직접 움직이면 `movedRef`에 적고 그만둔다.
 * 처음에는 스크롤할 것이 없다가 생기면 `onScrollable`로 알린다.
 */
export function followSection(
  ref: RefObject<HTMLElement | null>,
  movedRef: RefObject<boolean>,
  onScrollable: () => void,
): (() => void) | undefined {
  const section = ref.current;
  const scroller = section && scrollerOf(section);
  if (!section || !scroller || typeof ResizeObserver === 'undefined') return undefined;
  const onMove = () => {
    movedRef.current = true;
  };
  for (const type of HAND_MOVES) scroller.addEventListener(type, onMove, { passive: true });
  const size = () => `${scroller.clientHeight}/${scroller.scrollHeight}`;
  let last = size();
  const observer = new ResizeObserver(() => {
    // 관찰을 시작할 때의 첫 알림은 부드러운 이동을 끊지 않게 넘긴다.
    if (movedRef.current || size() === last) return;
    last = size();
    if (scroller.scrollHeight - scroller.clientHeight > 1) onScrollable();
    scroller.scrollTo({
      top:
        scroller.scrollTop +
        section.getBoundingClientRect().top -
        scroller.getBoundingClientRect().top,
      behavior: 'instant',
    });
  });
  observer.observe(scroller);
  for (const child of scroller.children) observer.observe(child);
  return () => {
    observer.disconnect();
    for (const type of HAND_MOVES) scroller.removeEventListener(type, onMove);
  };
}

/** 날씨 닫기 — 상세는 그대로 두고 맨 위 요약으로 돌아가며, 초점은 날씨로 보낸 버튼에 돌려준다. */
export function leaveSection(
  ref: RefObject<HTMLElement | null>,
  triggerRef: RefObject<HTMLElement | null>,
) {
  const section = ref.current;
  if (!section) return;
  triggerRef.current?.focus({ preventScroll: true });
  scrollerOf(section)?.scrollTo?.({ top: 0, behavior: scrollBehavior() });
}
