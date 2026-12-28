import { useColorScheme } from 'react-native';
import { colors } from '@pinvi/design-tokens';

export function usePalette() {
  const dark = useColorScheme() === 'dark';
  return {
    dark,
    canvas: dark ? '#19191c' : colors.canvas,
    ink: dark ? '#f5f5f7' : colors.ink,
  };
}
