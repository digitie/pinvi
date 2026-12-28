import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { ScreenArea } from '../components/ScreenArea';

it('스타일 변환 없이도 루트가 남은 높이를 채우고 별도 여백을 유지한다', () => {
  const { getByTestId } = render(<ScreenArea testID="area" style={{ padding: 16 }} />);
  const style = getComputedStyle(getByTestId('area'));
  expect(style.flexGrow).toBe('1');
  expect(style.paddingTop).toBe('16px');
});
