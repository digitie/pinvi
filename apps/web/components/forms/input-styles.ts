export function inputClassName({ error, className }: { error?: boolean; className?: string } = {}) {
  return [
    'focus-ring w-full min-h-(--control-h) rounded-md border bg-canvas px-3 py-2 text-base text-ink placeholder:text-muted',
    'transition-[color,background-color,border-color,outline-color] duration-normal ease-pinvi',
    'hover:border-border-strong disabled:cursor-not-allowed disabled:bg-surface-soft disabled:text-muted',
    error ? 'border-error-text' : 'border-(--input-border,var(--color-muted))',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');
}
