import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Field } from '../components/ui';

it('입력 뒤에도 라벨이 남고 호출자가 지정한 접근성 이름을 우선한다', () => {
  const { getByLabelText, rerender } = render(<Field label="여행 이름" value="서울" />);
  expect(getByLabelText('여행 이름')).toBeTruthy();
  rerender(<Field label="여행 이름" value="서울" accessibilityLabel="새 여행 이름" />);
  expect(getByLabelText('새 여행 이름')).toBeTruthy();
});
