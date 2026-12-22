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

/** 머리글의 날씨 버튼이 부르는 이동 — 같은 상세 안에 펼쳐 둔 날씨로 옮기고 초점도 준다. */
export function revealSection(ref: RefObject<HTMLElement | null>) {
  const section = ref.current;
  if (!section) return;
  section.focus({ preventScroll: true });
  // `scrollIntoView`는 지도 화면 전체까지 밀어 올린다. 상세 안의 스크롤만 움직인다.
  let scroller = section.parentElement;
  while (scroller && !/auto|scroll/.test(getComputedStyle(scroller).overflowY)) {
    scroller = scroller.parentElement;
  }
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  scroller?.scrollBy?.({
    top: section.getBoundingClientRect().top - scroller.getBoundingClientRect().top,
    behavior: reduced ? 'auto' : 'smooth',
  });
}
