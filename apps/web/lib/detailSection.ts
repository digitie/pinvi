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
