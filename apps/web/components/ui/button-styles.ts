export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export type ButtonSize = 'md' | 'sm' | 'lg';

export type ButtonState = 'idle' | 'error' | 'success';

export function buttonClassName({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  className?: string;
} = {}): string {
  const base =
    'focus-ring inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-sm font-semibold ' +
    'transition-[color,background-color,border-color,outline-color] duration-normal ease-pinvi disabled:cursor-not-allowed aria-disabled:cursor-not-allowed ' +
    'aria-busy:cursor-progress data-[state=error]:outline data-[state=error]:outline-2 data-[state=error]:outline-error-text ' +
    'data-[state=success]:outline data-[state=success]:outline-2 data-[state=success]:outline-success-text ' +
    // `traveler:`는 이용자 화면에만 붙는다(globals.css). 앞의 값은 관리 화면의 모양이라 바꾸지 않는다.
    'traveler:rounded-full';
  const sizes: Record<ButtonSize, string> = {
    md: 'min-h-11 px-5 text-base traveler:min-h-12 traveler:px-6',
    sm: 'min-h-9 px-3 text-sm [@media(pointer:coarse)]:min-h-11 traveler:min-h-12 traveler:px-4',
    lg: 'min-h-12 px-6 text-base',
  };
  const variants: Record<ButtonVariant, string> = {
    primary:
      'bg-cta text-on-primary hover:bg-cta-hover active:bg-cta-hover ' +
      // disabled = 옅은 tint + 진한 라벨(white는 1.5:1로 안 읽힘) — 어떤 액션이 잠겼는지 남긴다.
      'disabled:bg-primary-disabled aria-disabled:bg-primary-disabled disabled:text-cta-hover aria-disabled:text-cta-hover',
    secondary:
      'border border-ink bg-canvas text-ink hover:bg-surface-soft active:bg-surface-strong ' +
      'disabled:border-hairline aria-disabled:border-hairline disabled:text-muted-soft aria-disabled:text-muted-soft disabled:bg-canvas aria-disabled:bg-canvas ' +
      'traveler:border-0 traveler:bg-(--secondary-bg,var(--color-surface-strong)) traveler:hover:bg-hairline traveler:active:bg-hairline ' +
      'traveler:disabled:bg-surface-soft traveler:aria-disabled:bg-surface-soft',
    ghost:
      'text-ink hover:bg-surface-soft active:bg-surface-strong disabled:text-muted-soft aria-disabled:text-muted-soft disabled:bg-transparent aria-disabled:bg-transparent',
    danger:
      'bg-error-text text-on-primary hover:bg-error-text-hover active:bg-error-text-hover ' +
      'disabled:bg-error-bg aria-disabled:bg-error-bg disabled:text-muted aria-disabled:text-muted',
  };
  return [base, sizes[size], variants[variant], fullWidth ? 'w-full' : '', className ?? '']
    .filter(Boolean)
    .join(' ');
}
