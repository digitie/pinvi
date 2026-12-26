'use client';

import type { PoiLift } from '@/lib/usePoiTouchDrag';
import { GripVertical } from 'lucide-react';
import { createPortal } from 'react-dom';

/** 끄는 동안 손가락 위로 떠 보이는 장소 줄과, 어디에 놓이는지 알리는 위쪽 안내. */
export function PoiDragLayer({
  lift,
  title,
  number,
  color,
  labelColor,
  message,
  otherDay,
}: {
  lift: PoiLift;
  title: string;
  number: number;
  color: string;
  labelColor: string;
  message: string;
  otherDay: boolean;
}) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-modal" data-testid="poi-drag-layer">
      <p
        className={`absolute inset-x-4 top-16 mx-auto w-fit max-w-[calc(100%-2rem)] rounded-full px-5 py-3 text-center text-base font-bold shadow-overlay ${otherDay ? 'bg-primary text-on-primary' : 'bg-ink text-on-primary'}`}
        data-testid="poi-drag-message"
      >
        {message}
      </p>
      <div
        className="absolute flex min-h-13 items-center gap-2 rounded-md border-2 border-primary bg-canvas px-3 py-2 shadow-overlay"
        style={{
          left: lift.left,
          width: lift.width,
          // 손가락에 가리지 않게 손끝보다 위에 띄운다.
          top: lift.y - 64,
          transform: 'scale(1.03) rotate(-1deg)',
        }}
      >
        <GripVertical className="size-5 shrink-0 text-ink" aria-hidden="true" />
        <span
          className="flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold"
          style={{ backgroundColor: color, color: labelColor }}
        >
          {number}
        </span>
        <span className="min-w-0 flex-1 truncate text-base font-bold text-ink">{title}</span>
      </div>
    </div>,
    document.body,
  );
}
