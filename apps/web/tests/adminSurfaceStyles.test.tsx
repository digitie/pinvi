import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FormField } from '@/components/forms/FormField';
import { inputClassName } from '@/components/forms/input-styles';
import { buttonClassName } from '@/components/ui/button-styles';

/**
 * 단추와 입력은 이용자 화면과 관리 화면이 함께 쓴다. 이용자 화면만의 모양은 `traveler:`로만 더하고,
 * 그것을 뺀 나머지(관리 화면에 실제로 걸리는 클래스)는 아래 값에서 달라지지 않아야 한다.
 */
const adminClasses = (value: string) =>
  value.split(/\s+/).filter((name) => name && !name.startsWith('traveler:'));

const BASE =
  'focus-ring inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-sm font-semibold ' +
  'transition-[color,background-color,border-color,outline-color] duration-normal ease-pinvi disabled:cursor-not-allowed aria-disabled:cursor-not-allowed ' +
  'aria-busy:cursor-progress data-[state=error]:outline data-[state=error]:outline-2 data-[state=error]:outline-error-text ' +
  'data-[state=success]:outline data-[state=success]:outline-2 data-[state=success]:outline-success-text';

const SIZES = {
  md: 'min-h-11 px-5 text-base',
  sm: 'min-h-9 px-3 text-sm [@media(pointer:coarse)]:min-h-11',
  lg: 'min-h-12 px-6 text-base',
} as const;

const VARIANTS = {
  primary:
    'bg-cta text-on-primary hover:bg-cta-hover active:bg-cta-hover ' +
    'disabled:bg-primary-disabled aria-disabled:bg-primary-disabled disabled:text-cta-hover aria-disabled:text-cta-hover',
  secondary:
    'border border-ink bg-canvas text-ink hover:bg-surface-soft active:bg-surface-strong ' +
    'disabled:border-hairline aria-disabled:border-hairline disabled:text-muted-soft aria-disabled:text-muted-soft disabled:bg-canvas aria-disabled:bg-canvas',
  ghost:
    'text-ink hover:bg-surface-soft active:bg-surface-strong disabled:text-muted-soft aria-disabled:text-muted-soft disabled:bg-transparent aria-disabled:bg-transparent',
  danger:
    'bg-error-text text-on-primary hover:bg-error-text-hover active:bg-error-text-hover ' +
    'disabled:bg-error-bg aria-disabled:bg-error-bg disabled:text-muted aria-disabled:text-muted',
} as const;

const INPUT =
  'focus-ring w-full min-h-11 rounded-sm border bg-canvas px-3 py-2 text-base text-ink placeholder:text-muted ' +
  'transition-[color,background-color,border-color,outline-color] duration-normal ease-pinvi ' +
  'hover:border-border-strong disabled:cursor-not-allowed disabled:bg-surface-soft disabled:text-muted ';

describe('관리 화면의 단추와 입력 모양', () => {
  for (const variant of Object.keys(VARIANTS) as (keyof typeof VARIANTS)[]) {
    for (const size of Object.keys(SIZES) as (keyof typeof SIZES)[]) {
      it(`단추 ${variant} ${size}`, () => {
        for (const fullWidth of [false, true]) {
          expect(adminClasses(buttonClassName({ variant, size, fullWidth })).sort()).toEqual(
            `${BASE} ${SIZES[size]} ${VARIANTS[variant]}${fullWidth ? ' w-full' : ''}`
              .split(' ')
              .sort(),
          );
        }
      });
    }
  }

  it('입력', () => {
    for (const [error, border] of [
      [false, 'border-(--input-border,var(--color-muted))'],
      [true, 'border-error-text'],
    ] as const) {
      expect(adminClasses(inputClassName({ error })).sort()).toEqual(
        (INPUT + border).split(' ').sort(),
      );
    }
  });

  it('안쪽 단추가 없는 입력은 상자를 하나 더 두지 않는다', () => {
    render(<FormField id="name" label="이름" />);
    const input = screen.getByRole('textbox', { name: '이름' });
    expect(input.previousElementSibling?.tagName).toBe('LABEL');
  });
});

describe('`traveler:`가 붙는 곳', () => {
  const css = readFileSync(join(__dirname, '../app/globals.css'), 'utf8');
  const variant = /@custom-variant traveler \(&([\s\S]*?)\);\s*\n/.exec(css)?.[1];
  const matches = (html: string) => {
    document.body.innerHTML = html;
    return document.querySelector('button')!.matches(`button${variant}`);
  };

  it('이용자 화면과 그 창에는 붙고, 관리 화면과 그 화면이 여는 창에는 붙지 않는다', () => {
    expect(variant).toBeTruthy();
    expect(matches('<main><button></button></main>')).toBe(true);
    expect(matches('<div role="dialog" class="bg-canvas"><button></button></div>')).toBe(true);
    for (const admin of [
      '<div data-pv-surface="admin"><main><button></button></main></div>',
      '<div data-slot="admin-shell-drawer"><button></button></div>',
      '<div data-slot="dialog-content" class="bg-popover"><button></button></div>',
      '<div data-slot="alert-dialog-content" class="bg-popover"><button></button></div>',
    ])
      expect(matches(admin)).toBe(false);
  });
});
