import { expect, it } from 'vitest';
import { formatAvatarSize, formatBytes } from '@/lib/fileSize';

it.each([
  [undefined, '—'],
  [null, '—'],
  [0, '0 B'],
  [1023, '1,023 B'],
  [1024, '1 KiB'],
  [1536, '2 KiB'],
  [1048575, '1 MiB'],
  [1048576, '1.0 MiB'],
  [1572864, '1.5 MiB'],
  [10 * 1024 ** 2, '10.0 MiB'],
])('첨부 파일과 업로드 한도 %s 바이트를 %s로 표시한다', (bytes, expected) => {
  expect(formatBytes(bytes)).toBe(expected);
});

it('프로필 사진에서만 크기 0을 기록 없음으로 취급한다', () => {
  expect(formatAvatarSize(undefined)).toBe('크기 기록 없음');
  expect(formatAvatarSize(null)).toBe('크기 기록 없음');
  expect(formatAvatarSize(0)).toBe('크기 기록 없음');
  expect(formatAvatarSize(1024)).toBe('1 KiB');
});
