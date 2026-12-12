/** 메뉴 항목 버튼 클래스 — 누름 영역 44px(WCAG 2.5.5), 위험 동작은 `danger`. */
export function overflowMenuItemClass(danger = false): string {
  return (
    'flex min-h-11 w-full items-center gap-2.5 rounded-sm px-3 text-left text-base font-medium disabled:opacity-50 ' +
    (danger ? 'text-error-text hover:bg-error-bg' : 'text-ink hover:bg-surface-soft')
  );
}
