import { cn } from '@/lib/admin/cn';
import { createEmptyFilter } from '@kor-travel/ui/empty-filter';
export const { EmptyState } = createEmptyFilter({
  cn,
  classes: {
    frame: 'rounded-panel border border-admin-line px-4',
    title: 'flex items-center gap-2 text-sm font-medium text-ink',
    icon: 'shrink-0 text-muted [&_svg]:size-4',
    description: 'max-w-prose text-xs text-body',
  },
});
export type { EmptyStateProps } from '@kor-travel/ui/empty-filter';
