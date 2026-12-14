import { createDetailList } from '@kor-travel/ui/detail-list';
import { CopyButton } from '@/components/admin/copy-button';
import { NULL_GLYPH } from '@/lib/admin/format';
import Link from 'next/link';
import { HelpTip } from '@/components/admin/ui/help-tip';
import { cn } from '@/lib/admin/cn';
export const DetailList = createDetailList({
  CopyButton,
  NULL_GLYPH,
  Link,
  HelpTip,
  cn,
  classes: {
    link: 'rounded-control text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
    title: 'flex items-center gap-1 text-2xs font-medium text-body',
    value: 'flex min-h-5 min-w-0 items-center gap-1 text-sm break-all tabular-nums text-ink',
    empty: 'text-muted',
  },
});
export type { DetailItem, DetailListProps } from '@kor-travel/ui/detail-list';
