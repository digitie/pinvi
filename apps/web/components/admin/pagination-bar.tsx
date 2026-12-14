'use client';

import { createPaginationBar } from '@kor-travel/ui/pagination-bar';

import { Button } from '@/components/admin/ui/button';
import { cn } from '@/lib/admin/cn';
import { NULL_GLYPH, formatCount } from '@/lib/admin/format';

export const { CursorPager, OffsetPager } = createPaginationBar({
  Button,
  cn,
  formatCount,
  nullGlyph: NULL_GLYPH,
  frameClassName: 'rounded-panel border border-admin-line bg-canvas px-3 py-2',
  summaryClassName: 'text-xs text-body tabular-nums',
});

export type { CursorPagerProps, OffsetPagerProps } from '@kor-travel/ui/pagination-bar';
