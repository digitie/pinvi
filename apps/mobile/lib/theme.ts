import { useColorScheme } from 'react-native';
import { colors } from '@pinvi/design-tokens';

/** className을 받지 않는 아이콘·네이티브 속성용 색. 값은 mobile.css의 역할 색과 같다. */
export function usePalette() {
  const dark = useColorScheme() === 'dark';
  return {
    dark,
    canvas: dark ? '#19191c' : colors.canvas,
    ink: dark ? '#f5f5f7' : colors.ink,
    muted: dark ? '#bcbcc6' : colors.muted,
    accent: dark ? '#ffb2be' : colors.cta,
    onAccent: dark ? '#66001e' : colors['on-primary'],
    indicator: dark ? '#7a1532' : '#ffd9df',
    onSelected: dark ? '#ffd9df' : '#5c0018',
    /** 주의 글자(warning-text). */
    warning: dark ? '#ffd18c' : colors['warning-text'],
    danger: dark ? '#ffb4ab' : '#b3261e',
    outline: dark ? '#81818c' : colors['border-strong'],
  };
}
