'use client';

import { type PoiDrag, rowInsertIndex } from '@/lib/usePoiDrag';
import { useBackDismiss } from '@kor-travel/ui/back-dismiss';
import type { PoiDayOrder, PoiMoveTarget } from '@pinvi/domain';
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';

/** 들어 올린 장소 줄 — 손가락을 따라다니는 복제 줄의 자리. */
export interface PoiLift {
  poiId: string;
  dayIndex: number;
  left: number;
  width: number;
  y: number;
}

const HANDLE_DELAY = 120;
const ROW_DELAY = 380;
const SLOP = 8;
const EDGE = 72;

/**
 * 손가락·펜으로 장소 줄을 끈다. HTML5 끌어 놓기는 휴대폰 브라우저에서 시작되지 않아 포인터 이벤트를 쓴다.
 * 손잡이는 누르면 바로, 줄은 길게 누르면 들린다. 놓을 자리는 `usePoiDrag`의 표시를 그대로 쓴다.
 */
export function usePoiTouchDrag({
  enabled,
  containerRef,
  drag,
  dayOrders,
  onMove,
}: {
  enabled: boolean;
  containerRef: RefObject<HTMLElement | null>;
  drag: PoiDrag;
  dayOrders: PoiDayOrder[];
  onMove: (source: { poiId: string; dayIndex: number }, target: PoiMoveTarget) => void;
}) {
  const [lift, setLift] = useState<PoiLift | null>(null);
  const latest = useRef({ enabled, drag, dayOrders, onMove });
  useEffect(() => {
    latest.current = { enabled, drag, dayOrders, onMove };
  });
  const cancelRef = useRef<() => void>(() => undefined);
  const cancel = useCallback(() => cancelRef.current(), []);
  // 끄는 중의 뒤로 가기는 끌기만 취소한다.
  useBackDismiss({ open: lift != null, onDismiss: cancel });

  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    let pointer: number | null = null;
    let handleRow: HTMLElement | null = null;
    let timer = 0;
    let frame = 0;
    let start = { x: 0, y: 0 };
    let at = { x: 0, y: 0 };
    let active: PoiLift | null = null;
    let target: PoiMoveTarget | null = null;
    let quietUntil = 0;
    const scroller = root.closest<HTMLElement>('[data-testid="trip-detail-panel-scroll"]') ?? root;

    const aim = () => {
      const box = scroller.getBoundingClientRect();
      if (at.x < box.left || at.x > box.right) return null;
      if (at.y < box.top - 28 || at.y > box.bottom + 28) return null;
      const days = [...root.querySelectorAll<HTMLElement>('[data-day-index]')];
      const day =
        days.find((item) => at.y < item.getBoundingClientRect().bottom) ?? days[days.length - 1];
      if (!day) return null;
      const dayIndex = Number(day.dataset.dayIndex);
      const order = latest.current.dayOrders.find((item) => item.dayIndex === dayIndex);
      // 날짜 머리글에 놓으면 마우스로 놓을 때와 같이 그날 맨 뒤로 보낸다.
      const list = day.querySelector('[data-testid="trip-poi-list"]');
      if (!list || at.y < list.getBoundingClientRect().top) return { dayIndex, beforePoiId: null };
      const rows = list.querySelectorAll('[data-poi-row]');
      const index = rowInsertIndex(rows, at.y);
      return {
        dayIndex,
        beforePoiId: index < rows.length ? (order?.poiIds[index] ?? null) : null,
      };
    };
    const tick = () => {
      if (!active) return;
      const box = scroller.getBoundingClientRect();
      const up = box.top + EDGE - at.y;
      const down = at.y - (box.bottom - EDGE);
      if (up > 0) scroller.scrollTop -= Math.min(14, 2 + up / 6);
      else if (down > 0) scroller.scrollTop += Math.min(14, 2 + down / 6);
      target = aim();
      latest.current.drag.aim(target);
      setLift((current) => (current && current.y !== at.y ? { ...current, y: at.y } : current));
      frame = requestAnimationFrame(tick);
    };
    const reset = () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      pointer = null;
      handleRow = null;
      if (active) quietUntil = Date.now() + 400;
      active = null;
      target = null;
      setLift(null);
      latest.current.drag.end();
    };
    cancelRef.current = reset;
    const raise = (row: HTMLElement) => {
      const box = row.getBoundingClientRect();
      active = {
        poiId: row.dataset.poiRow!,
        dayIndex: Number(row.closest<HTMLElement>('[data-day-index]')?.dataset.dayIndex),
        left: box.left,
        width: box.width,
        y: at.y,
      };
      latest.current.drag.begin({ poiId: active.poiId, dayIndex: active.dayIndex });
      setLift(active);
      navigator.vibrate?.(12);
      frame = requestAnimationFrame(tick);
    };
    const onDown = (event: PointerEvent) => {
      quietUntil = 0;
      if (event.pointerType === 'mouse' || !latest.current.enabled) return;
      if (pointer != null) return reset();
      const from = event.target as HTMLElement;
      const handle = from.closest('[data-poi-drag-handle]');
      const row = from.closest<HTMLElement>('[data-poi-row]');
      if (!row || (!handle && !from.closest('[data-poi-press]'))) return;
      handleRow = handle ? row : null;
      pointer = event.pointerId;
      start = at = { x: event.clientX, y: event.clientY };
      window.clearTimeout(timer);
      timer = window.setTimeout(() => raise(row), handle ? HANDLE_DELAY : ROW_DELAY);
    };
    const onMovePointer = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return;
      at = { x: event.clientX, y: event.clientY };
      if (active) return;
      // 줄에서는 먼저 움직이면 스크롤이다. 손잡이에서는 움직여도 들린다(touch-action: none).
      if (Math.hypot(at.x - start.x, at.y - start.y) <= SLOP) return;
      if (!handleRow) return reset();
      // 손잡이는 대기 시간 안에 움직여도 처음 누른 줄을 즉시 들어 올린다.
      window.clearTimeout(timer);
      raise(handleRow);
    };
    const onUp = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return;
      at = { x: event.clientX, y: event.clientY };
      const source = active;
      const to = active && latest.current.enabled ? aim() : null;
      reset();
      if (source && to) {
        latest.current.onMove({ poiId: source.poiId, dayIndex: source.dayIndex }, to);
      }
    };
    const onCancel = (event: PointerEvent) => {
      if (event.pointerId === pointer) reset();
    };
    const holdScroll = (event: TouchEvent) => {
      if (active && event.cancelable) event.preventDefault();
    };
    // 시트가 이 손짓을 밀기로 가져갔으면 길게 누르기를 그만둔다(시트가 먼저 움직임을 막는다).
    const yieldToSheet = (event: TouchEvent) => {
      if (pointer != null && !active && event.defaultPrevented) reset();
    };
    const holdMenu = (event: Event) => {
      if (pointer != null) event.preventDefault();
    };
    const holdClick = (event: Event) => {
      if (Date.now() >= quietUntil) return;
      event.preventDefault();
      event.stopPropagation();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && active) reset();
    };
    root.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMovePointer);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    root.addEventListener('touchmove', holdScroll, { passive: false });
    window.addEventListener('touchmove', yieldToSheet, { passive: true });
    root.addEventListener('contextmenu', holdMenu);
    root.addEventListener('click', holdClick, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      root.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMovePointer);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      root.removeEventListener('touchmove', holdScroll);
      window.removeEventListener('touchmove', yieldToSheet);
      root.removeEventListener('contextmenu', holdMenu);
      root.removeEventListener('click', holdClick, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [containerRef]);

  return lift;
}
