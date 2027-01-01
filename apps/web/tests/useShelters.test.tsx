import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { useShelters } from '@/lib/mobility';

it('지도에서 사라졌다 다시 보인 졸음쉼터는 저절로 열리지 않는다', () => {
  const { result, rerender } = renderHook(({ visible }) => useShelters(visible, null), {
    initialProps: { visible: true },
  });
  act(() => result.current.select('shelters:1'));
  expect(result.current.saved.id).toBe('shelters:1');
  rerender({ visible: false });
  expect(result.current.saved.id).toBeNull();
  rerender({ visible: true });
  expect(result.current.saved.id).toBeNull();
});
