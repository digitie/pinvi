// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/postcss';
import postcss from 'postcss';
import { expect, it } from 'vitest';

it('CSS 테마만으로 기존 유틸리티를 생성한다', async () => {
  const from = resolve('app/globals.css');
  const source = readFileSync(from, 'utf8');
  expect(source).not.toMatch(/@config\s/);
  const probe = '.theme-probe { @apply duration-normal z-modal bg-primary; }';
  const result = await postcss([tailwindcss({ optimize: false })]).process(source + probe, {
    from,
  });
  const rule = result.root.nodes.find(
    (node) => node.type === 'rule' && node.selector === '.theme-probe',
  );
  expect(rule?.toString()).toContain('transition-duration: 200ms;');
  expect(rule?.toString()).toContain('z-index: 60;');
  expect(rule?.toString()).toContain('background-color: var(--color-primary);');

  // 관리자 버튼의 대비를 높여도 공개 화면의 기본 브랜드색은 유지한다.
  const primary: string[] = [];
  result.root.walkRules(/^:root\b/, (root) => {
    root.walkDecls('--color-primary', ({ value }) => {
      primary.push(value);
    });
  });
  expect(primary).toEqual(['#ff385c']);
});
