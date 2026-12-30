import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { colors } from '@pinvi/design-tokens';
import { renderHook } from '@testing-library/react';
import * as ReactNative from 'react-native';
import { afterEach, expect, it, vi } from 'vitest';
import { usePalette } from '../lib/theme';

const read = (path: string) => readFileSync(resolve(__dirname, '..', path), 'utf8');
const css = (text: string) =>
  Object.fromEntries(
    [...text.matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6})/gi)].map(([, name, value]) => [
      name,
      value!.toLowerCase(),
    ]),
  );
const xml = (path: string) =>
  Object.fromEntries(
    [...read(path).matchAll(/name="pinvi_range_(\w+)">(#[0-9A-F]{6})/gi)].map(([, name, value]) => [
      name,
      value!.toLowerCase(),
    ]),
  );
const light = { ...colors, ...css(read('../../packages/design-tokens/mobile.css')) } as Record<
  string,
  string
>;
const dark = css(read('../../packages/design-tokens/mobile-dark.css'));
const roles = {
  canvas: 'canvas',
  ink: 'ink',
  muted: 'muted',
  accent: 'pv-accent',
  onAccent: 'pv-on-accent',
  indicator: 'pv-selected',
  onSelected: 'pv-on-selected',
  danger: 'pv-danger',
  outline: 'border-strong',
} as const;
const range = {
  primary: 'pv-accent',
  on_primary: 'pv-on-accent',
  canvas: 'canvas',
  ink: 'ink',
  muted: 'muted',
  outline: 'border-strong',
  selected: 'pv-selected',
  on_selected: 'pv-on-selected',
  strong: 'surface-strong',
};

afterEach(() => {
  vi.restoreAllMocks();
});

it.each([
  ['light', light, 'values'],
  ['dark', dark, 'values-night'],
] as const)('%s 색은 CSS와 아이콘, 날짜 창에서 같다', (scheme, tokens, folder) => {
  vi.spyOn(ReactNative, 'useColorScheme').mockReturnValue(scheme);
  const { result } = renderHook(() => usePalette());
  for (const [key, token] of Object.entries(roles))
    expect([key, result.current[key as keyof typeof roles].toLowerCase()]).toEqual([
      key,
      tokens[token]!.toLowerCase(),
    ]);
  const strokes = read('components/FuelTrend.tsx').match(/dark: \[(.*?)\]/s)![1]!;
  if (scheme === 'dark')
    expect([...strokes.matchAll(/#\w{6}/g)].map(([value]) => value)).toEqual(
      ['pv-accent', 'success-text', 'warning-text', 'error-text', 'muted'].map(
        (token) => tokens[token],
      ),
    );
  const system = read('plugins/withAndroidAccent.js').match(
    scheme === 'dark'
      ? /ColorsNight\(config, color\('(#\w{6})'/
      : /Colors\(config, color\('(#\w{6})'/,
  );
  expect(system?.[1]?.toLowerCase()).toBe(tokens['pv-accent']!.toLowerCase());
  const native = xml(`modules/pinvi-range/android/src/main/res/${folder}/colors.xml`);
  expect(native).toEqual(
    Object.fromEntries(
      Object.entries(range).map(([key, token]) => [key, tokens[token]!.toLowerCase()]),
    ),
  );
});
