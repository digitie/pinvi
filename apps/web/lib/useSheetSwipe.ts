'use client';

import { type RefObject, useEffect, useRef } from 'react';

const DECIDE = 6;
const FLING = 0.5;
const SETTLE_MS = 180;
/** 미는 동안과 놓은 뒤에 시트에 직접 적는 값. 끝나면 모두 지운다. */
const MOVED = [
  'transform',
  'height',
  'transition-property',
  'transition-timing-function',
  'transition-duration',
];

/**
 * 아래에서 올라온 시트를 손가락으로 민다. 위로 밀면 펼치고 아래로 밀면 닫는다.
 * 머리(`[data-sheet-grab]`)는 언제나, 내용은 맨 위에 있을 때 시작한 밀기만 아래로 받는다. 앱의 다른 코드에 기대지 않는다.
 */
export function useSheetSwipe({
  sheet,
  scrollSelector,
  enabled,
  expanded,
  fullHeight,
  onExpand,
  onDown,
}: {
  sheet: HTMLElement | null;
  scrollSelector: string;
  enabled: boolean;
  expanded: boolean;
  /** 다 펼쳤을 때의 높이(px). */
  fullHeight: () => number;
  onExpand: () => void;
  onDown: () => void;
}): RefObject<boolean> {
  // 밀고 있는 동안 true — 공용 시트의 머리글 끌기가 같은 손짓을 한 번 더 처리하지 않게 한다.
  const swiping = useRef(false);
  const latest = useRef({ expanded, fullHeight, onExpand, onDown });
  useEffect(() => {
    latest.current = { expanded, fullHeight, onExpand, onDown };
  });
  useEffect(() => {
    if (!sheet || !enabled) return;
    const quick = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : SETTLE_MS;
    let touch: {
      x: number;
      y: number;
      grab: boolean;
      atTop: boolean;
      height: number;
      scroller: HTMLElement | null;
      /** 밀기 전 내용의 자리. */
      scrolled: number;
      mode: 'wait' | 'swipe' | 'off';
      dy: number;
      trail: { y: number; at: number }[];
    } | null = null;
    let timer = 0;
    const clear = () => {
      for (const name of MOVED) sheet.style.removeProperty(name);
    };
    const settle = (style: Record<string, string>, done?: () => void) => {
      sheet.style.transitionProperty = 'transform, height';
      sheet.style.transitionTimingFunction = 'ease-out';
      sheet.style.transitionDuration = `${quick}ms`;
      for (const [name, value] of Object.entries(style)) sheet.style.setProperty(name, value);
      timer = window.setTimeout(() => {
        done?.();
        requestAnimationFrame(clear);
      }, quick);
    };
    const start = (event: TouchEvent) => {
      if (event.touches.length !== 1) {
        if (touch?.mode === 'swipe') settle({ transform: 'none', height: `${touch.height}px` });
        touch = null;
        swiping.current = false;
        return;
      }
      window.clearTimeout(timer);
      clear();
      const target = event.target as HTMLElement;
      const scroller = sheet.querySelector<HTMLElement>(scrollSelector);
      const typing = document.activeElement?.matches('input, textarea, [contenteditable]');
      let atTop = true;
      for (let node: HTMLElement | null = target; node && node !== sheet; node = node.parentElement)
        if (node.scrollTop > 0) atTop = false;
      const at = event.touches[0]!;
      touch = {
        x: at.clientX,
        y: at.clientY,
        grab: target.closest('[data-sheet-grab]') != null,
        atTop,
        height: sheet.offsetHeight,
        scroller,
        scrolled: scroller?.scrollTop ?? 0,
        // 입력 중(자판이 열린 때), `⋯` 같은 작은 창이 열린 때, 장소 끌기 손잡이에서는 밀지 않는다.
        mode:
          typing ||
          sheet.querySelector('[aria-haspopup][data-state="open"]') ||
          target.closest('[data-poi-drag-handle]')
            ? 'off'
            : 'wait',
        dy: 0,
        trail: [],
      };
    };
    const move = (event: TouchEvent) => {
      const state = touch;
      if (!state || state.mode === 'off') return;
      // 안쪽(장소 끌기)이 이미 가져간 움직임이다.
      if (state.mode === 'wait' && event.defaultPrevented) return void (state.mode = 'off');
      const at = event.touches[0]!;
      const dx = at.clientX - state.x;
      const dy = at.clientY - state.y;
      if (state.mode === 'wait') {
        if (Math.hypot(dx, dy) < DECIDE) return;
        const down = dy > 0 && (state.grab || state.atTop);
        const up = dy < 0 && !latest.current.expanded;
        if (Math.abs(dx) > Math.abs(dy) || !(down || up) || !event.cancelable) {
          state.mode = 'off';
          return;
        }
        state.mode = 'swipe';
        swiping.current = true;
        sheet.style.transitionDuration = '0s';
      }
      event.preventDefault();
      state.dy = dy;
      state.trail = [
        ...state.trail.filter((p) => event.timeStamp - p.at < 80),
        { y: at.clientY, at: event.timeStamp },
      ];
      if (dy >= 0) {
        sheet.style.height = `${state.height}px`;
        sheet.style.transform = `translateY(${dy}px)`;
      } else if (!latest.current.expanded) {
        const full = latest.current.fullHeight();
        const height = Math.min(full, state.height - dy);
        sheet.style.transform = 'none';
        sheet.style.height = `${height}px`;
        // 다 펼친 뒤 남은 만큼은 그대로 내용 스크롤로 이어진다.
        if (!state.grab && state.scroller)
          state.scroller.scrollTop = state.scrolled + Math.max(0, state.height - dy - full);
      }
    };
    const end = (event: TouchEvent) => {
      const state = touch;
      touch = null;
      swiping.current = false;
      if (state?.mode !== 'swipe') return;
      const first = state.trail[0];
      const last = state.trail[state.trail.length - 1];
      const speed =
        first && last && last.at > first.at && event.timeStamp - last.at < 100
          ? (last.y - first.y) / (last.at - first.at)
          : 0;
      const { onDown: down, onExpand: expand, fullHeight: full } = latest.current;
      if (event.type === 'touchcancel')
        return settle({ transform: 'none', height: `${state.height}px` });
      if (
        state.dy > 0 &&
        speed > -FLING &&
        (state.dy > Math.min(120, state.height / 4) || (speed > FLING && state.dy > 24))
      )
        return settle({ transform: 'translateY(100%)' }, down);
      if (state.dy < 0 && speed < FLING && (state.dy < -48 || speed < -FLING))
        return settle({ height: `${full()}px` }, expand);
      settle({ transform: 'none', height: `${state.height}px` });
    };
    sheet.addEventListener('touchstart', start, { passive: true });
    sheet.addEventListener('touchmove', move, { passive: false });
    sheet.addEventListener('touchend', end);
    sheet.addEventListener('touchcancel', end);
    return () => {
      window.clearTimeout(timer);
      clear();
      sheet.removeEventListener('touchstart', start);
      sheet.removeEventListener('touchmove', move);
      sheet.removeEventListener('touchend', end);
      sheet.removeEventListener('touchcancel', end);
    };
  }, [sheet, enabled, scrollSelector]);
  return swiping;
}
