import { render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { expect, it } from 'vitest';

import { FormField } from '@/components/forms/FormField';
import { FormSelect } from '@/components/forms/FormSelect';
import { FormTextArea } from '@/components/forms/FormTextArea';

it('관리자 입력의 기본 검증·ref·외부 설명을 유지하고 오류가 안내를 대체한다', () => {
  const ref = createRef<HTMLInputElement>();
  const field = (error?: string) => (
    <FormField
      id="token"
      label="토큰 이름"
      aria-describedby="policy"
      ref={ref}
      required
      hint="이름 안내"
      className="custom-control"
      error={error}
    />
  );
  const { rerender } = render(field());
  const input = screen.getByLabelText('토큰 이름');
  expect(input).toBe(ref.current);
  expect(input).toHaveAttribute('required');
  expect(input).toHaveClass('custom-control');
  expect(input).toHaveAttribute('aria-describedby', 'policy token-hint');
  rerender(field('필수 입력'));
  expect(input).toHaveAttribute('aria-describedby', 'policy token-error');
  expect(input).toHaveAttribute('aria-invalid', 'true');
  expect(screen.queryByText('이름 안내')).toBeNull();
  expect(screen.getByRole('alert')).toHaveAttribute('id', 'token-error');
});

it('선택과 본문은 각자 다른 오류와 안내만 연결한다', () => {
  render(
    <>
      <FormSelect id="scope" label="범위" error="선택" aria-describedby="policy">
        <option>전체</option>
      </FormSelect>
      <FormTextArea id="reason" label="사유" hint="검토 내용" required />
    </>,
  );
  expect(screen.getByLabelText('범위')).toHaveAttribute('aria-describedby', 'policy scope-error');
  const note = screen.getByLabelText('사유');
  expect(note).toHaveAttribute('aria-describedby', 'reason-hint');
  expect(note).toHaveAttribute('required');
  expect(note).not.toHaveAttribute('aria-invalid');
});
