'use client';

import { Popover, PopoverContent, PopoverTrigger } from '@kor-travel/ui/popover';
import { MoreHorizontal } from 'lucide-react';
import { type ReactNode, useState } from 'react';

/** 메뉴 항목 버튼 클래스 — 누름 영역 44px(WCAG 2.5.5), 위험 동작은 `danger`. */
export function overflowMenuItemClass(danger = false): string {
  return (
    'flex min-h-11 w-full items-center gap-2.5 rounded-sm px-3 text-left text-base font-medium disabled:opacity-50 ' +
    (danger ? 'text-error-text hover:bg-error-bg' : 'text-ink hover:bg-surface-soft')
  );
}

export interface OverflowMenuProps {
  /** 트리거 버튼 이름(예: "여행 메뉴", "3일차 메뉴"). */
  label: string;
  /** 항목 렌더 — `close()`로 메뉴를 닫는다(대화상자를 열기 전에 닫아 포커스가 엉키지 않게). */
  children: (close: () => void) => ReactNode;
  triggerClassName?: string;
  testId?: string;
}

/**
 * 자주 쓰지 않는 동작(편집·복사·삭제)을 모아 두는 "⋯" 메뉴(2026-12-12 소유자 요청 — 필수 정보만
 * 겉에 두고 나머지는 한 단계 안으로).
 */
export function OverflowMenu({ label, children, triggerClassName, testId }: OverflowMenuProps) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          title={label}
          className={
            triggerClassName ??
            'inline-flex size-11 shrink-0 items-center justify-center rounded-sm text-muted hover:bg-surface-soft hover:text-ink data-[state=open]:bg-surface-soft data-[state=open]:text-ink'
          }
          data-testid={testId}
        >
          <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={4}
        collisionPadding={12}
        aria-label={label}
        className="z-overlay flex w-48 flex-col rounded-sm border border-hairline bg-canvas p-1 text-ink shadow-overlay ring-0"
      >
        {children(() => setOpen(false))}
      </PopoverContent>
    </Popover>
  );
}
