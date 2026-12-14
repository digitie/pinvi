import { createStatStrip } from '@kor-travel/ui/stat-strip';
import Link from 'next/link';
import { HelpTip } from '@/components/admin/ui/help-tip';
import { formatCount } from '@/lib/admin/format';
import { cn } from '@/lib/admin/cn';
export const StatStrip = createStatStrip({
  Link,
  HelpTip,
  formatCount,
  cn,
  dots: {
    success: 'bg-admin-success',
    warning: 'bg-admin-warning',
    destructive: 'bg-admin-danger',
    info: 'bg-admin-info',
    neutral: 'bg-muted',
  },
  classes: {
    grid: 'grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-y-4 [&>*:not(:first-child)]:border-l [&>*:not(:first-child)]:border-admin-line',
    frame: 'rounded-panel border border-admin-line bg-canvas px-2 py-4',
    link: 'rounded-control underline-offset-4 hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
    title: 'flex items-center gap-1.5 text-xs font-medium text-body',
    value: 'flex items-baseline gap-1 font-semibold tabular-nums text-ink',
    loading: 'text-muted',
    unit: 'text-xs font-medium text-body',
    caption: 'text-2xs text-body',
  },
});
export type { StatStripItem, StatStripProps } from '@kor-travel/ui/stat-strip';
