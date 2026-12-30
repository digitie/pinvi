import { MARKER_PALETTE as common } from '@kor-travel/ui/map-markers';
import { MARKER_PALETTE } from '@pinvi/design-tokens';
import { expect, it } from 'vitest';

it('웹·모바일 마커의 순서, 배경색, 글자색과 이름이 공용 색표와 같다', () => {
  // 순서는 색 선택기와 일자별 기본색에도 쓰인다.
  expect(Object.keys(MARKER_PALETTE)).toEqual(Object.keys(common));
  for (const code of Object.keys(MARKER_PALETTE) as (keyof typeof MARKER_PALETTE)[]) {
    const { hex, name, labelColor } = common[code];
    expect(MARKER_PALETTE[code]).toEqual({ hex, name, label_color: labelColor });
  }
});
