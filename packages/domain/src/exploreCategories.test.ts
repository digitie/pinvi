import { expect, it } from 'vitest';
import { exploreCategoryCodes } from './exploreCategories';

it('탐색 분류는 선택 순서와 무관하게 역 두 종류와 고속도로 휴게소를 포함한다', () => {
  expect(exploreCategoryCodes(false, () => true)).toEqual([
    '01000000',
    '02010000',
    '02020000',
    '03000000',
    '06030300',
    '06030200',
    '06050000',
    '06040100',
  ]);
  const labels = new Set(['휴게소', '역']);
  const selected = ({ label }: { label: string }) => labels.has(label);
  expect(exploreCategoryCodes(true, selected)).toEqual([]);
  expect(exploreCategoryCodes(false, selected)).toEqual(['06030300', '06030200', '06040100']);
});
