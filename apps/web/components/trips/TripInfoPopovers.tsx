'use client';

import { BackPopover } from '@/components/ui/BackPopover';
import { PopoverContent, PopoverTrigger } from '@kor-travel/ui/popover';
import { Info } from 'lucide-react';
import { type ReactNode, useState } from 'react';

export interface InfoPopoverButtonProps {
  label: string;
  children: ReactNode;
  /** 아이콘 위 상태 점 색 클래스(실시간 연결 상태). 없으면 점을 그리지 않는다. */
  dotClassName?: string | null;
  testId?: string;
  contentTestId?: string;
}

/** 우선순위가 낮은 정보를 한 단계 안에 두는 ⓘ 버튼 + 팝업(2026-12-12 소유자 요청). */
export function InfoPopoverButton({
  label,
  children,
  dotClassName = null,
  testId,
  contentTestId,
}: InfoPopoverButtonProps) {
  const [open, setOpen] = useState(false);
  return (
    <BackPopover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          title={label}
          className="relative inline-flex size-[48px] shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-soft hover:text-ink data-[state=open]:bg-surface-soft"
          data-testid={testId}
        >
          <Info className="size-[20px]" aria-hidden="true" />
          {dotClassName && (
            <span
              aria-hidden="true"
              className={`absolute right-[calc(50%-14px)] top-[10px] size-[10px] rounded-full border-2 border-canvas ${dotClassName}`}
            />
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={4}
        collisionPadding={12}
        aria-label={label}
        className="z-overlay block w-[min(24rem,calc(100vw-2rem))] rounded-md border border-hairline bg-canvas p-3 text-ink shadow-overlay ring-0"
        data-testid={contentTestId}
      >
        {children}
      </PopoverContent>
    </BackPopover>
  );
}
