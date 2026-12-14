'use client';
import { createHelpTip } from '@kor-travel/ui/help-tip';
import { cn } from '@/lib/admin/cn';
import { PopoverContent } from './popover';
import { TooltipContent } from './tooltip';
export const HelpTip = createHelpTip({
  suppressReturn: false,
  cn,
  Content: PopoverContent,
  Tip: TooltipContent,
  triggerClass:
    'relative inline-flex size-6 shrink-0 items-center justify-center rounded-control text-body transition-[color,background-color] duration-fast ease-out before:absolute before:-inset-2 hover:bg-admin-subtle hover:text-ink active:bg-admin-muted aria-expanded:bg-admin-subtle aria-expanded:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:pointer-events-none disabled:text-muted-soft',
});
export type { HelpTipProps } from '@kor-travel/ui/help-tip';
