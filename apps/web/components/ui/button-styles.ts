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
    'focus-ring inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-(--control-radius) font-semibold ' +
    'transition-[color,background-color,border-color,outline-color] duration-normal ease-pinvi disabled:cursor-not-allowed aria-disabled:cursor-not-allowed ' +
    'aria-busy:cursor-progress data-[state=error]:outline data-[state=error]:outline-2 data-[state=error]:outline-error-text ' +
    'data-[state=success]:outline data-[state=success]:outline-2 data-[state=success]:outline-success-text';
  const sizes: Record<ButtonSize, string> = {
    md: 'min-h-(--control-h) px-6 text-base',
    sm: 'min-h-(--control-h) px-4 text-sm in-data-[pv-surface=admin]:min-h-9 in-data-[pv-surface=admin]:px-3',
    lg: 'min-h-12 px-6 text-base',
  };
  const variants: Record<ButtonVariant, string> = {
    primary:
      'bg-cta text-on-primary hover:bg-cta-hover active:bg-cta-hover ' +
      // disabled = 옅은 tint + 진한 라벨(white는 1.5:1로 안 읽힘) — 어떤 액션이 잠겼는지 남긴다.
      'disabled:bg-primary-disabled aria-disabled:bg-primary-disabled disabled:text-cta-hover aria-disabled:text-cta-hover',
    secondary:
      'bg-(--secondary-bg,var(--color-surface-strong)) text-ink hover:bg-hairline active:bg-hairline ' +
      'disabled:bg-surface-soft aria-disabled:bg-surface-soft disabled:text-muted-soft aria-disabled:text-muted-soft ' +
      // 관리 화면은 밀도 규칙이 달라 테두리 모양을 그대로 쓴다.
      'in-data-[pv-surface=admin]:border in-data-[pv-surface=admin]:border-ink in-data-[pv-surface=admin]:bg-canvas',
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
