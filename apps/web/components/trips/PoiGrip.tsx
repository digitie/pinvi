import { GripVertical } from 'lucide-react';

/** 놓일 자리의 굵은 선 — 자리를 밀지 않게 의사 요소로 그린다. */
export const DROP_BEFORE_CLASS =
  'relative before:absolute before:inset-x-0 before:-top-1 before:z-10 before:h-1.5 before:rounded-full before:bg-primary';
export const DROP_AFTER_CLASS =
  'relative after:absolute after:inset-x-0 after:-bottom-1 after:z-10 after:h-1.5 after:rounded-full after:bg-primary';

/** 끌기 손잡이. 보이는 점은 20px, 잡히는 자리는 가로세로 44px이다(화면 왼쪽 끝 24px은 뒤로 밀기 자리로 비운다). */
export function PoiGrip() {
  return (
    <span
      data-poi-drag-handle=""
      className="relative -ml-1 flex size-6 shrink-0 cursor-grab touch-none items-center justify-center text-ink before:absolute before:-inset-y-2.5 before:-left-3 before:-right-2 before:content-['']"
      aria-hidden="true"
      title="끌어서 순서 변경"
    >
      <GripVertical className="size-5" />
    </span>
  );
}
