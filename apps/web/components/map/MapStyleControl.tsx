'use client';

import { mapStyleOptions, parseMapStyle } from '@pinvi/domain';
import { Check, Layers } from 'lucide-react';
import { PopoverContent, PopoverTrigger } from '@kor-travel/ui/popover';
import { useState } from 'react';
import { BackPopover } from '@/components/ui/BackPopover';
import { setMapStyle, useMapStyleChoice } from '@/lib/useMapStyle';

export function MapStyleSelect() {
  const choice = useMapStyleChoice();
  return (
    <label className="flex min-h-12 items-center justify-between gap-2 text-sm font-semibold">
      지도 종류
      <select
        className="focus-ring min-h-12 rounded-sm border border-hairline bg-canvas px-2 text-sm text-ink"
        value={choice}
        onChange={(event) => setMapStyle(parseMapStyle(event.target.value))}
      >
        {mapStyleOptions.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** 지도 위 원형 단추 하나의 모양. 글자색은 쓰는 쪽이 정한다. */
export const MAP_BUTTON_CLASS =
  'focus-ring pointer-events-auto flex size-12 shrink-0 items-center justify-center rounded-full bg-canvas shadow-card hover:bg-surface-soft';

export function MapStyleControl() {
  const [open, setOpen] = useState(false);
  const choice = useMapStyleChoice();
  return (
    <div className="pinvi-map-style" data-map-overlay="">
      <BackPopover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="지도 종류"
            className={`${MAP_BUTTON_CLASS} text-ink`}
          >
            <Layers size={20} aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent
          aria-label="지도 종류"
          side="left"
          align="end"
          collisionPadding={8}
          sideOffset={8}
          className="z-panel max-h-(--radix-popover-content-available-height) w-48 overflow-y-auto overscroll-contain rounded-md border border-hairline bg-canvas p-2 text-ink shadow-overlay"
        >
          {mapStyleOptions.map(({ value, label }) => (
            <button
              type="button"
              key={value}
              aria-pressed={value === choice}
              className="focus-ring flex min-h-12 w-full items-center justify-between rounded-sm px-3 text-sm hover:bg-surface-soft aria-pressed:bg-surface-soft aria-pressed:font-bold"
              onClick={() => {
                setMapStyle(value);
                setOpen(false);
              }}
            >
              {label}
              {value === choice && <Check aria-hidden size={16} />}
            </button>
          ))}
        </PopoverContent>
      </BackPopover>
    </div>
  );
}
