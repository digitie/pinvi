import { create } from 'zustand';
import { Appearance, useColorScheme } from 'react-native';
import { parseMapStyle, resolveMapStyle, type MapStyleChoice } from '@pinvi/domain';

type ScreenTheme = 'auto' | 'light' | 'dark';
type Preferences = { choice: MapStyleChoice; theme: ScreenTheme };
const usePreferences = create<Preferences>(() => ({ choice: 'auto', theme: 'auto' }));
const keys = { theme: 'pinvi.display.theme.v1', choice: 'pinvi.map.style.v1' };
const changed = new Set<keyof Preferences>();

export async function loadDisplayPreferences() {
  try {
    const { asyncStorageAdapter: storage } = await import('./storage');
    const [choice, theme] = await Promise.all([
      storage.getItem(keys.choice),
      storage.getItem(keys.theme),
    ]);
    if (!changed.has('choice')) usePreferences.setState({ choice: parseMapStyle(choice) });
    if (!changed.has('theme') && (theme === 'dark' || theme === 'light' || theme === 'auto')) {
      usePreferences.setState({ theme });
      Appearance.setColorScheme(theme);
    }
  } catch {
    /* 저장소를 읽을 수 없으면 현재 선택을 유지한다. */
  }
}

let pending = Promise.resolve();
function remember(key: keyof Preferences, value: string) {
  changed.add(key);
  pending = pending
    .then(async () => {
      const { asyncStorageAdapter } = await import('./storage');
      await asyncStorageAdapter.setItem(keys[key], value);
    })
    .catch(() => {
      console.warn('화면 설정을 기기에 저장하지 못했습니다.');
    });
}
function setChoice(choice: MapStyleChoice) {
  usePreferences.setState({ choice });
  remember('choice', choice);
}
function setTheme(theme: ScreenTheme) {
  usePreferences.setState({ theme });
  remember('theme', theme);
  Appearance.setColorScheme(theme);
}
export function useScreenTheme() {
  const theme = usePreferences((s) => s.theme);
  return { theme, setTheme };
}
export function useMapStyle() {
  const choice = usePreferences((s) => s.choice);
  const dark = useColorScheme() === 'dark';
  return { choice, setChoice, mapType: resolveMapStyle(choice, dark) };
}
