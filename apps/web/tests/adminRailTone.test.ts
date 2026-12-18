import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * 관리자 rail·drawer 색 톤을 잠근다.
 *
 * 공통 `AdminShell railTone="brand"`(kor-travel-common AC-7)는 `--kt-rail-*`가 비어 있으면
 * `--kt-brand` 색상(hue)에서 밝기 0.29의 어두운 면을 만든다. PinVi cta(hue≈18)와 Docker Manager
 * Ember(hue≈41)는 그 식에서 둘 다 어두운 적갈색 rail이 되어, common 1.6.1 채택(#915/#916) 뒤
 * PinVi 관리자 화면이 Manager와 같은 톤으로 보였다. PinVi는 AC-7이 허용한 `--kt-rail-*`로
 * 예전 모습(흰 면 + Rausch 단색 선택)을 지정한다. 이 파일은 그 지정이 빠지거나 다른 값으로
 * 바뀌어 공통 기본 톤으로 조용히 돌아가는 것을 막고, 각 글자·배경 쌍이 AA를 지키는지 계산한다.
 */
const CWD = process.cwd();
const CSS = readFileSync(join(CWD, 'app/globals.css'), 'utf8');
const PINVI_THEME = readFileSync(join(CWD, '../../packages/design-tokens/theme.css'), 'utf8');
const LAYOUT = readFileSync(join(CWD, 'app/(admin)/admin/layout.tsx'), 'utf8');
/** 설치된 공통 셸(npm workspace는 root에 끌어올리지만 중첩 설치도 본다). */
const COMMON_SHELL = (() => {
  const candidates = ['node_modules', '../../node_modules'].map((dir) =>
    join(CWD, dir, '@kor-travel/ui/dist/admin-shell.js'),
  );
  const found = candidates.find((path) => existsSync(path));
  if (!found)
    throw new Error(`@kor-travel/ui admin-shell.js를 찾지 못했다: ${candidates.join(', ')}`);
  return readFileSync(found, 'utf8');
})();
const RAIL_INPUTS = [
  'bg',
  'fg',
  'muted',
  'hover',
  'press',
  'active-bg',
  'active-fg',
  'border',
  'focus',
  'disabled',
] as const;

/** `--name: value;` 선언을 모은다. 같은 이름은 먼저 나온 값을 쓴다(@theme 정의는 한 번뿐이다). */
function declarations(source: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of source.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    const [, name, value] = m;
    if (name && value && !out.has(name)) out.set(name, value.trim());
  }
  return out;
}

const PALETTE = new Map([...declarations(PINVI_THEME), ...declarations(CSS)]);

function resolve(value: string, depth = 0): string {
  const ref = /^var\((--[\w-]+)\)$/.exec(value);
  if (!ref) return value;
  const next = PALETTE.get(ref[1]!);
  if (next === undefined || depth > 8) throw new Error(`풀 수 없는 변수: ${value}`);
  return resolve(next, depth + 1);
}

/** `marker` 선언을 가진 규칙 블록의 선택자와 본문. */
function ruleWith(marker: string): { selector: string; body: string } {
  const at = CSS.indexOf(marker);
  if (at < 0) throw new Error(`${marker} 선언이 없다`);
  const open = CSS.lastIndexOf('{', at);
  const prevClose = CSS.lastIndexOf('}', open);
  const close = CSS.indexOf('\n}', at);
  return {
    selector: CSS.slice(prevClose + 1, open)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .trim(),
    body: CSS.slice(open + 1, close),
  };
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

const { selector, body } = ruleWith('--kt-rail-bg:');
const DANGER = ruleWith('--kt-destructive: var(--color-admin-danger);');
const DANGER_DECL = declarations(DANGER.body);
const danger = (name: string) => resolve(DANGER_DECL.get(name) ?? '').toLowerCase();
const RAIL = declarations(body);
const rail = (name: string) => {
  const value = RAIL.get(`--kt-rail-${name}`);
  if (value === undefined) throw new Error(`--kt-rail-${name} 선언이 없다`);
  return resolve(value).toLowerCase();
};

describe('관리자 rail 색 톤', () => {
  it('공통 AC-7대로 brand rail을 쓴다', () => {
    expect(LAYOUT).toContain('railTone="brand"');
  });

  it('공통 셸이 PinVi가 지정한 입력을 그대로 읽는다 (common 올림에서 이름이 바뀌면 실패)', () => {
    for (const name of RAIL_INPUTS) {
      expect(COMMON_SHELL, `--kt-rail-${name}`).toContain(`var(--kt-rail-${name},`);
    }
    // rail class가 입력 없이 고정하는 토큰은 destructive 쌍뿐이어야 한다 — 새 고정값이 생기면 흰 rail
    // 위 대비를 다시 따져야 한다.
    const fixed = [...COMMON_SHELL.matchAll(/\[(--kt-[\w-]+):oklch\(/g)].map((m) => m[1]).sort();
    expect(fixed).toEqual(['--kt-destructive', '--kt-destructive-tint']);
  });

  it('공통이 어두운 면 전제로 고정한 destructive 쌍을 rail·drawer 요소에서 PinVi 값으로 되돌린다', () => {
    expect(DANGER.selector).toContain("[data-slot='admin-shell-rail']");
    expect(DANGER.selector).toContain("[data-slot='admin-shell-drawer']");
    expect(DANGER.selector).not.toContain('@layer');
    expect(danger('--kt-destructive')).toBe('#c13515');
    expect(danger('--kt-destructive-tint')).toBe('#fdecea');
  });

  it('관리자 범위의 shadcn `--primary` 재묶음을 같은 블록에 유지한다 (눌림 버튼 inset = 테두리 색)', () => {
    expect(RAIL.get('--primary')).toBe('var(--color-primary)');
    expect(DANGER_DECL.has('--primary')).toBe(false);
  });

  it('Portal로 scope 밖에 붙는 drawer에도 같은 입력을 건다', () => {
    expect(selector).toContain("[data-pv-surface='admin']");
    expect(selector).toContain("[data-slot='admin-shell-drawer']");
  });

  it('공통 기본(브랜드 hue의 어두운 면)이 아니라 PinVi 팔레트 값으로 풀린다', () => {
    expect({
      bg: rail('bg'),
      fg: rail('fg'),
      muted: rail('muted'),
      hover: rail('hover'),
      press: rail('press'),
      activeBg: rail('active-bg'),
      activeFg: rail('active-fg'),
      border: rail('border'),
      focus: rail('focus'),
      disabled: rail('disabled'),
    }).toEqual({
      bg: '#ffffff',
      fg: '#222222',
      muted: '#6a6a6a',
      hover: '#f7f7f7',
      press: '#f2f2f2',
      activeBg: '#e00b41',
      activeFg: '#ffffff',
      border: '#dddddd',
      focus: '#e00b41',
      disabled: '#6a6a6a',
    });
  });

  it('글자·배경 쌍은 AA(4.5:1), 포커스 표시는 3:1을 넘는다', () => {
    const text: [string, string, string][] = [
      ['fg/bg', rail('fg'), rail('bg')],
      ['muted/bg', rail('muted'), rail('bg')],
      ['muted/hover', rail('muted'), rail('hover')],
      ['muted/press', rail('muted'), rail('press')],
      ['fg/hover', rail('fg'), rail('hover')],
      ['active-fg/active-bg', rail('active-fg'), rail('active-bg')],
    ];
    for (const [pair, fg, bg] of text) {
      expect(contrast(fg, bg), pair).toBeGreaterThanOrEqual(4.5);
    }
    expect(
      contrast(danger('--kt-destructive'), rail('bg')),
      'destructive/bg',
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrast(danger('--kt-destructive'), danger('--kt-destructive-tint')),
      'destructive/destructive-tint',
    ).toBeGreaterThanOrEqual(4.5);
    expect(contrast(rail('focus'), rail('bg')), 'focus/bg').toBeGreaterThanOrEqual(3);
    expect(contrast(rail('focus'), rail('hover')), 'focus/hover').toBeGreaterThanOrEqual(3);
  });
});
