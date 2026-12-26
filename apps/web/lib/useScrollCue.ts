'use client';

import { hiddenSelectionDirection } from '@kor-travel/ui/selection-direction';
import { useEffect, useState, type RefObject } from 'react';

export interface ScrollCue {
  /** 왼쪽에 가려진 내용이 있다. */
  start: boolean;
  /** 오른쪽에 가려진 내용이 있다. */
  end: boolean;
  /** 왼쪽 밖에 눌린(`aria-pressed=true`) 버튼이 있다. */
  pressedStart: boolean;
  /** 오른쪽 밖에 눌린 버튼이 있다. */
  pressedEnd: boolean;
}

const NONE: ScrollCue = { start: false, end: false, pressedStart: false, pressedEnd: false };
/** 반올림 흔들림(서브픽셀)을 끝으로 보지 않는 여유. */
const EDGE_EPSILON_PX = 2;

function sameCue(a: ScrollCue, b: ScrollCue): boolean {
  return (
    a.start === b.start &&
    a.end === b.end &&
    a.pressedStart === b.pressedStart &&
    a.pressedEnd === b.pressedEnd
  );
}

/** 가로 스크롤 상자의 지금 단서(양 끝에 가려진 내용·가려진 눌린 버튼). */
export function measureScrollCue(el: HTMLElement): ScrollCue {
  const start = el.scrollLeft > EDGE_EPSILON_PX;
  const end = el.scrollLeft + el.clientWidth < el.scrollWidth - EDGE_EPSILON_PX;
  const box = el.getBoundingClientRect();
  const centers: number[] = [];
  for (const button of el.querySelectorAll('[aria-pressed="true"]')) {
    const rect = button.getBoundingClientRect();
    if (rect.width > 0) centers.push(el.scrollLeft + rect.left - box.left + rect.width / 2);
  }
  const side = hiddenSelectionDirection({
    viewportWidth: el.clientWidth,
    contentWidth: el.scrollWidth,
    offset: el.scrollLeft,
    centers,
  });
  return {
    start,
    end,
    pressedStart: side === 'left' || side === 'both',
    pressedEnd: side === 'right' || side === 'both',
  };
}

/**
 * 가로 스크롤 줄의 스크롤 단서. 스크롤·크기 변화·자식/`aria-pressed` 변화 때 다시 잰다. ResizeObserver가 관찰을
 * 시작할 때 한 번 부르므로 첫 측정도 콜백 안에서 일어난다(effect 안 동기 setState 없음).
 */
export function useScrollCue(ref: RefObject<HTMLElement | null>): ScrollCue {
  const [cue, setCue] = useState<ScrollCue>(NONE);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const next = measureScrollCue(el);
      setCue((prev) => (sameCue(prev, next) ? prev : next));
    };
    el.addEventListener('scroll', update, { passive: true });
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    resize?.observe(el);
    const mutation = typeof MutationObserver === 'undefined' ? null : new MutationObserver(update);
    mutation?.observe(el, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['aria-pressed'],
    });
    return () => {
      el.removeEventListener('scroll', update);
      resize?.disconnect();
      mutation?.disconnect();
    };
  }, [ref]);
  return cue;
}
