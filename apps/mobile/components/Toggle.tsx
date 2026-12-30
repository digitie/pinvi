import { Check } from 'lucide-react-native';
import { View } from 'react-native';
import { usePalette } from '../lib/theme';

/** Material 3 스위치 모양. 누르는 동작과 이름은 감싼 줄(`role=switch`)이 맡는다. */
export function Toggle({ value, disabled = false }: { value: boolean; disabled?: boolean }) {
  const { accent } = usePalette();
  return (
    <View
      accessible={false}
      className={`h-8 w-13 flex-row items-center rounded-full border-2 px-1 ${value ? 'justify-end border-pv-accent bg-pv-accent' : 'justify-start border-muted bg-surface-strong'} ${disabled ? 'opacity-40' : ''}`}
    >
      <View
        className={`items-center justify-center rounded-full ${value ? 'size-6 bg-pv-on-accent' : 'size-4 bg-muted'}`}
      >
        {value && <Check size={16} color={accent} />}
      </View>
    </View>
  );
}
