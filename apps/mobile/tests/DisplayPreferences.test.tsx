import { act, renderHook, waitFor } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
import { loadDisplayPreferences, useScreenTheme, useMapStyle } from '../lib/useMapStyle';
const storage = vi.hoisted(() => ({ getItem: vi.fn(), setItem: vi.fn() }));
const appearance = vi.hoisted(() => ({ setColorScheme: vi.fn() }));
vi.mock('../lib/storage', () => ({ asyncStorageAdapter: storage }));
vi.mock('react-native', () => ({ Appearance: appearance, useColorScheme: () => 'dark' }));
it('화면은 다크, 지도는 밝게 설정하고 저장과 복원 중에도 서로 덮어쓰지 않는다', async () => {
  storage.getItem.mockResolvedValueOnce('base').mockResolvedValueOnce('dark');
  const { result } = renderHook(() => ({ map: useMapStyle(), ui: useScreenTheme() }));
  expect(result.current.map.mapType).toBe('midnight');
  await act(async () => {
    await loadDisplayPreferences();
  });
  expect(result.current.map.mapType).toBe('base');
  expect(result.current.ui.theme).toBe('dark');
  expect(appearance.setColorScheme).toHaveBeenCalledWith('dark');
  act(() => result.current.ui.setTheme('light'));
  expect(result.current.map.choice).toBe('base');
  act(() => result.current.map.setChoice('midnight'));
  expect(result.current.ui.theme).toBe('light');
  expect(appearance.setColorScheme).toHaveBeenCalledTimes(2);
  await waitFor(() => expect(storage.setItem).toHaveBeenCalledTimes(2));
  expect(storage.setItem).toHaveBeenCalledWith('pinvi.display.theme.v1', 'light');
  expect(storage.setItem).toHaveBeenCalledWith('pinvi.map.style.v1', 'midnight');
  storage.getItem.mockResolvedValue('auto');
  await act(async () => {
    await loadDisplayPreferences();
  });
  expect(result.current.map.choice).toBe('midnight');
  expect(result.current.ui.theme).toBe('light');
});
