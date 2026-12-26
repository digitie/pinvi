import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useServerSort } from '@/lib/admin/use-server-sort';

describe('useServerSort', () => {
  it('고르기 전에는 기본 차례를 표시만 하고, 고르면 요청과 1쪽 이동에 쓴다', () => {
    const onSorted = vi.fn();
    const { result } = renderHook(() =>
      useServerSort('users', { key: 'created_at', order: 'desc' }, onSorted),
    );
    expect(result.current.params).toEqual({});
    expect(result.current.serverSort).toMatchObject({ key: 'created_at', order: 'desc' });

    act(() => result.current.serverSort.onChange('email', 'asc'));
    expect(result.current.params).toEqual({ sort: 'email', order: 'asc' });
    expect(result.current.serverSort).toMatchObject({ key: 'email', order: 'asc' });
    expect(onSorted).toHaveBeenCalledExactlyOnceWith({ sort: 'email', order: 'asc' });
  });

  it('서버가 모르는 이름이면 차례를 그대로 둔다', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const onSorted = vi.fn();
    const { result } = renderHook(() => useServerSort('rateLimitOverrides', null, onSorted));
    act(() => result.current.serverSort.onChange('reason', 'asc'));
    expect(result.current.params).toEqual({});
    expect(result.current.serverSort.key).toBe('');
    expect(onSorted).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
