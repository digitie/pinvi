import { cn } from '@/lib/admin/cn';
import { createEmptyFilter } from '@kor-travel/ui/empty-filter';
export const { FilterBar, FilterField, FilterActions } = createEmptyFilter({
  cn,
  classes: { caption: 'text-2xs leading-none font-medium text-body', hint: 'text-2xs text-muted' },
});
