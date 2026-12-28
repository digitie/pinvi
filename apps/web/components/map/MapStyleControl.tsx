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
        className="focus-ring min-h-11 rounded-sm border border-hairline bg-canvas px-2 text-sm text-ink"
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

export function MapStyleControl() {
  const [open, setOpen] = useState(false);
  const choice = useMapStyleChoice();
  return (
    <div className="maplibregl-ctrl pinvi-map-style" data-map-overlay="">
      <BackPopover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="지도 종류"
            className="focus-ring grid size-11 place-items-center rounded-full"
          >
            <span className="grid size-6 place-items-center rounded-full bg-canvas text-ink shadow-card">
              <Layers size={16} aria-hidden />
            </span>
          </button>
        </PopoverTrigger>
        <PopoverContent
          aria-label="지도 종류"
          side="top"
          align="center"
          collisionPadding={8}
          sideOffset={4}
          className="z-panel max-h-(--radix-popover-content-available-height) w-48 overflow-y-auto overscroll-contain rounded-md border border-hairline bg-canvas p-2 text-ink shadow-overlay"
        >
          {mapStyleOptions.map(({ value, label }) => (
            <button
              type="button"
              key={value}
              aria-pressed={value === choice}
              className="focus-ring flex min-h-11 w-full items-center justify-between rounded-sm px-3 text-sm hover:bg-surface-soft aria-pressed:bg-surface-soft aria-pressed:font-bold"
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
