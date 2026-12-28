import { expect, it } from 'vitest';
import { mapStyleOptions, parseMapStyle, resolveMapStyle } from './mapStyle';

it('자동만 화면 테마를 따르고 직접 고른 지도는 유지한다', () => {
  expect(resolveMapStyle('auto', true)).toBe('midnight');
  expect(resolveMapStyle('auto', false)).toBe('base');
  for (const { value } of mapStyleOptions) {
    expect(parseMapStyle(value)).toBe(value);
    if (value !== 'auto')
      for (const dark of [true, false]) expect(resolveMapStyle(value, dark)).toBe(value);
  }
  for (const invalid of [null, undefined, 'dark', {}, 'constructor'])
    expect(parseMapStyle(invalid)).toBe('auto');
});
