import { Check } from 'lucide-react-native';
import { View } from 'react-native';
import { usePalette } from '../lib/theme';

/** Material 3 스위치 모양. 누르는 동작과 이름은 감싼 줄(`role=switch`)이 맡는다. */
export function Toggle({ value, disabled = false }: { value: boolean; disabled?: boolean }) {
  const { accent } = usePalette();
  // 앱의 1rem은 14px이라 Material 크기(52×32, 손잡이 24·16)를 직접 적는다.
  const thumb = value ? 24 : 16;
  return (
    <View
      accessible={false}
      style={{ width: 52, height: 32 }}
      className={` flex-row items-center rounded-full border-2 ${value ? 'px-0.5' : 'px-1.5'} ${value ? 'justify-end border-pv-accent bg-pv-accent' : 'justify-start border-muted bg-surface-strong'} ${disabled ? 'opacity-40' : ''}`}
    >
      <View
        style={{ width: thumb, height: thumb }}
        className={`items-center justify-center rounded-full ${value ? 'bg-pv-on-accent' : 'bg-muted'}`}
      >
        {value && <Check size={16} color={accent} />}
      </View>
    </View>
  );
}
