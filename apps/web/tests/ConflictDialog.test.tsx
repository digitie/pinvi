import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { ConflictDialog } from '@/components/trips/ConflictDialog';

it.each(['내 값 전체', '선택값 저장'])(
  '%s으로 시작한 저장만 진행 중으로 표시한다',
  async (label) => {
    const apply = vi.fn();
    function Fixture() {
      const [saving, setSaving] = useState(false);
      return (
        <ConflictDialog
          title="충돌"
          description="버전을 선택합니다"
          saving={saving}
          fields={[{ key: 'title', label: '제목', serverValue: '원래', myValue: '새 제목' }]}
          onKeepEditing={vi.fn()}
          onUseServer={vi.fn()}
          onApply={(keys) => {
            setSaving(true);
            apply(keys);
          }}
        />
      );
    }
    render(<Fixture />);
    const user = userEvent.setup();
    const button = await screen.findByRole('button', { name: label });
    await user.click(button);
    expect(button).toHaveFocus();
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    const other = screen.getByRole('button', {
      name: label === '내 값 전체' ? '선택값 저장' : '내 값 전체',
    });
    expect(other).toBeDisabled();
    expect(other).not.toHaveAttribute('aria-busy');
    await user.keyboard('{Enter} ');
    await user.click(button);
    expect(apply).toHaveBeenCalledTimes(1);
  },
);
