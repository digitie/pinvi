'use client';

import { OverflowMenu } from '@/components/trips/OverflowMenu';
import { overflowMenuItemClass } from '@/components/trips/overflowMenuItemClass';
import { ArrowDown, ArrowUp, CalendarDays, Paperclip, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';

/** 장소 줄의 ⋯ — 끌기를 쓰지 않고도 순서와 날짜를 바꿀 수 있다. */
export function PoiRowMenu({
  name,
  files,
  days,
  onEdit,
  onFiles,
  onStep,
  onMoveDay,
  onDelete,
}: {
  name: string;
  files: number;
  days: { day_index: number; title: string | null }[];
  /** 없으면 볼 수만 있는 동행이다. 그때는 파일만 남는다. */
  onEdit?: () => void;
  onFiles?: () => void;
  onStep?: (direction: 'up' | 'down') => void;
  onMoveDay?: (dayIndex: number) => void;
  onDelete?: () => void;
}) {
  const [pickDay, setPickDay] = useState(false);
  const item = overflowMenuItemClass();
  return (
    <OverflowMenu
      label={`${name} 메뉴${files > 0 ? `, 파일 ${files}개` : ''}`}
      mark={
        files > 0 && (
          <span className="-mt-0.5 flex items-center text-xs font-semibold leading-4 text-ink">
            <Paperclip className="size-3" aria-hidden="true" />
            {files}
          </span>
        )
      }
      testId="trip-poi-menu"
      onOpenChange={() => setPickDay(false)}
      triggerClassName="relative -mr-2 inline-flex h-11 w-10 shrink-0 flex-col items-center justify-center rounded-sm text-muted before:absolute before:-inset-x-1 before:inset-y-0 before:content-[''] hover:bg-surface-soft data-[state=open]:bg-surface-soft data-[state=open]:text-ink"
    >
      {({ closeThen }) => (
        <>
          <p className="truncate px-3 py-1.5 text-sm font-bold text-ink">{name}</p>
          {pickDay ? (
            days.map((day) => (
              <button
                key={day.day_index}
                type="button"
                className={item}
                onClick={() => closeThen(() => onMoveDay?.(day.day_index))}
              >
                {day.title ?? `${day.day_index}일차`}로
              </button>
            ))
          ) : (
            <>
              {onEdit && (
                <button type="button" className={item} onClick={() => closeThen(onEdit)}>
                  <Pencil className="size-4" aria-hidden="true" />
                  장소 편집
                </button>
              )}
              {onStep && (
                <>
                  <button
                    type="button"
                    className={item}
                    onClick={() => closeThen(() => onStep('up'))}
                  >
                    <ArrowUp className="size-4" aria-hidden="true" />
                    위로
                  </button>
                  <button
                    type="button"
                    className={item}
                    onClick={() => closeThen(() => onStep('down'))}
                  >
                    <ArrowDown className="size-4" aria-hidden="true" />
                    아래로
                  </button>
                </>
              )}
              {onMoveDay && days.length > 0 && (
                <button type="button" className={item} onClick={() => setPickDay(true)}>
                  <CalendarDays className="size-4" aria-hidden="true" />
                  다른 날짜로
                </button>
              )}
              {onFiles && (
                <button type="button" className={item} onClick={() => closeThen(onFiles)}>
                  <Paperclip className="size-4" aria-hidden="true" />
                  파일{files > 0 ? ` ${files}개` : onEdit ? ' 추가' : ''}
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  className={overflowMenuItemClass(true)}
                  onClick={() => closeThen(onDelete)}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  장소 삭제
                </button>
              )}
            </>
          )}
        </>
      )}
    </OverflowMenu>
  );
}
