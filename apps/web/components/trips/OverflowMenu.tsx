'use client';

import { useBackDismiss } from '@kor-travel/ui/back-dismiss';
import { BackPopover } from '@/components/ui/BackPopover';
import { PopoverContent, PopoverTrigger } from '@kor-travel/ui/popover';
import { MoreHorizontal } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';

export interface OverflowMenuControls {
  /** 메뉴만 닫는다. */
  close: () => void;
  /**
   * 메뉴를 닫고 포커스가 "⋯" 버튼으로 돌아간 **뒤에** `action`을 부른다 — 대화상자를 여는 항목은 이것을 쓴다.
   * 대화상자가 사라질 메뉴 항목이 아니라 "⋯" 버튼을 되돌아갈 포커스로 기억하게 하기 위해서다(적대 리뷰 2026-12-12).
   */
  closeThen: (action: () => void) => void;
}

export interface OverflowMenuProps {
  /** 트리거 버튼 이름(예: "여행 메뉴", "3일차 메뉴"). */
  label: string;
  children: (controls: OverflowMenuControls) => ReactNode;
  /** 열림/닫힘을 알린다 — 메뉴 안 임시 상태(삭제 확인 등)를 닫을 때 지우는 데 쓴다. */
  onOpenChange?: (open: boolean) => void;
  /** 메뉴 안의 다음 단계를 보는 중이면 앞 단계로 돌아가는 동작. 뒤로 가기·Escape·바깥 누르기가 이것부터 한다. */
  onStepBack?: (() => void) | null;
  triggerClassName?: string;
  /** "⋯" 아래에 붙는 작은 표시(파일 수). */
  mark?: ReactNode;
  testId?: string;
}

/**
 * 자주 쓰지 않는 동작(편집·복사·삭제)을 모아 두는 "⋯" 메뉴(2026-12-12 소유자 요청 — 필수 정보만
 * 겉에 두고 나머지는 한 단계 안으로).
 */
export function OverflowMenu({
  label,
  children,
  onOpenChange,
  onStepBack,
  triggerClassName,
  mark,
  testId,
}: OverflowMenuProps) {
  const [open, setOpen] = useState(false);
  const stepBack = open ? onStepBack : null;
  useBackDismiss({ open: stepBack != null, onDismiss: () => stepBack?.() });
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  // 닫은 뒤 부를 동작 — Radix가 포커스를 "⋯"로 돌린(setTimeout 0) 다음 차례에 부른다.
  const [pending, setPending] = useState<{ run: () => void } | null>(null);
  useEffect(() => {
    if (open || !pending) return;
    const timer = window.setTimeout(() => {
      setPending(null);
      triggerRef.current?.focus();
      pending.run();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, pending]);
  const changeOpen = useCallback(
    (next: boolean) => {
      setOpen(next);
      onOpenChange?.(next);
    },
    [onOpenChange],
  );
  const close = useCallback(() => changeOpen(false), [changeOpen]);
  const closeThen = useCallback(
    (action: () => void) => {
      setPending({ run: action });
      changeOpen(false);
    },
    [changeOpen],
  );
  return (
    <BackPopover open={open} onOpenChange={changeOpen}>
      <PopoverTrigger asChild>
        <button
          ref={triggerRef}
          type="button"
          aria-label={label}
          title={label}
          className={
            triggerClassName ??
            'inline-flex size-[48px] shrink-0 items-center justify-center rounded-full text-ink hover:bg-surface-soft data-[state=open]:bg-surface-soft data-[state=open]:text-ink'
          }
          data-testid={testId}
        >
          <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
          {mark}
        </button>
      </PopoverTrigger>
      {/* 항목을 고르면 메뉴를 바로 없앤다. 사라지는 동안 남아 있으면 이어서 누른 Escape를 가로챈다. */}
      {!pending && (
        <PopoverContent
          align="end"
          sideOffset={4}
          collisionPadding={12}
          aria-label={label}
          onEscapeKeyDown={(event) => {
            if (!stepBack) return;
            event.preventDefault();
            stepBack();
          }}
          onInteractOutside={(event) => {
            if (!stepBack) return;
            event.preventDefault();
            // "⋯"를 누른 것은 메뉴를 닫는 것이다. 사라지는 동안 앞 단계로 바뀌어 보이지 않게 한다.
            if (event.target instanceof Node && triggerRef.current?.contains(event.target)) return;
            // 누를 때 한 번만 돌아간다. 이어지는 초점 이동은 메뉴를 닫지 않게만 한다.
            if (event.detail.originalEvent.type.startsWith('pointer')) stepBack();
          }}
          onCloseAutoFocus={(event) => {
            // 사라지는 동안 사용자가 다른 입력을 쓰기 시작했으면 초점을 "⋯"로 빼앗지 않는다.
            const active = document.activeElement;
            const own = event.currentTarget instanceof Node && event.currentTarget.contains(active);
            if (active && active !== document.body && active !== triggerRef.current && !own) {
              event.preventDefault();
            }
          }}
          className="z-overlay flex max-h-(--radix-popover-content-available-height) w-56 flex-col gap-0 overflow-y-auto overscroll-contain rounded-md border border-hairline bg-canvas p-1 text-ink shadow-overlay ring-0"
        >
          {children({ close, closeThen })}
        </PopoverContent>
      )}
    </BackPopover>
  );
}
