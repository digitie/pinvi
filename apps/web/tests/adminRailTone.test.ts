import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ADMIN_RAIL_SERVICE } from '@/lib/admin-brand';

const CSS = readFileSync(join(process.cwd(), 'app/globals.css'), 'utf8');
const SCREENS = ['layout', 'login/page', 'password/page'].map((name) =>
  readFileSync(join(process.cwd(), `app/(admin)/admin/${name}.tsx`), 'utf8'),
);
const tokens = ['node_modules', '../../node_modules']
  .map((dir) => join(process.cwd(), dir, '@kor-travel/tokens/tokens.css'))
  .find((path) => existsSync(path));
if (!tokens) throw new Error('공용 색상 토큰을 설치해 주세요.');
const source = readFileSync(tokens, 'utf8');
const palette = new Map<string, string>();
for (const selector of ['[data-kt-service]', `[data-kt-service="${ADMIN_RAIL_SERVICE}"]`]) {
  const block = source.split('[data-kt-surface="rail"]' + selector + ' {')[1]?.split('}')[0];
  if (!block) throw new Error('공용 메뉴 색상 누락 ' + selector);
  for (const [, key, value] of block.matchAll(/--kt-rail-([a-z-]+):\s*(#[a-f0-9]{6});/gi)) {
    palette.set(key!, value!);
  }
}
function rail(name: string) {
  const value = palette.get(name);
  if (!value) throw new Error('색상 누락 ' + name);
  return value;
}

function luminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`#rrggbb가 아니다: ${hex}`);
  const channel = (i: number) => {
    const v = parseInt(m[1]!.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

describe('PinVi 관리자 메뉴', () => {
  it('메뉴, 로그인, 첫 비밀번호 화면이 공용 프로필을 사용하고 로컬에 색상 계약을 복제하지 않는다', () => {
    for (const screen of SCREENS) expect(screen).toContain('railService={ADMIN_RAIL_SERVICE}');
    expect(CSS).not.toMatch(/--kt-rail-[a-z-]+\s*:/);
    expect(CSS).toContain('--primary: var(--color-primary)');
    expect(rail('bg')).toBe('#59132f');
  });

  it('기본, 선택, 위험, 초점 상태에서 대비를 유지한다', () => {
    for (const bg of ['bg', 'hover', 'press']) {
      expect(contrast(rail('fg'), rail(bg))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(rail('focus'), rail(bg))).toBeGreaterThanOrEqual(3);
    }
    for (const bg of ['bg', 'destructive-tint']) {
      expect(contrast(rail('destructive'), rail(bg))).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(rail('active-fg'), rail('active-bg'))).toBeGreaterThanOrEqual(4.5);
  });
});
