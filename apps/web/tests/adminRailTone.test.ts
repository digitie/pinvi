import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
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

/** `--kt-rail-bg`를 가진 규칙 블록의 선택자와 본문. */
function railBlock(): { selector: string; body: string } {
  const at = CSS.indexOf('--kt-rail-bg:');
  if (at < 0) throw new Error('--kt-rail-bg 선언이 없다');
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

const { selector, body } = railBlock();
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
    expect(contrast(rail('focus'), rail('bg')), 'focus/bg').toBeGreaterThanOrEqual(3);
  });
});
