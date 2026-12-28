import type { ReactNode } from 'react';
import { usePalette } from '../lib/theme';
import { ActivityIndicator, Pressable, Text, View, useWindowDimensions } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { colors } from '@pinvi/design-tokens';

// 두 칸이 들어가지 않는 화면이나 큰 글자 설정에서는 다음 줄로 보낸다.
export function TripToolCell({ children }: { children: ReactNode }) {
  const { fontScale } = useWindowDimensions();
  return (
    <View
      style={{ flexBasis: 138 * Math.max(1, fontScale), flexGrow: 1, flexShrink: 1 }}
      className="min-w-0 gap-2"
    >
      {children}
    </View>
  );
}

type Props = {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
  loading?: boolean;
  expanded?: boolean;
};

/** 여행 상세 도구. 큰 글자는 줄바꿈을 허용하고 작업 중에도 이름과 터치 영역을 유지한다. */
export function TripToolButton({
  icon: Icon,
  label,
  onPress,
  primary = false,
  disabled = false,
  loading = false,
  expanded,
}: Props) {
  const inactive = disabled || loading;
  const { ink } = usePalette();
  const color = primary ? colors['on-primary'] : ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: loading, expanded }}
      disabled={inactive}
      onPress={onPress}
      style={{ minHeight: 44 }}
      className={`flex-row items-center justify-center gap-1.5 rounded-md border px-2 py-2 ${primary ? 'border-cta bg-cta' : 'border-hairline bg-canvas'} ${inactive ? 'opacity-60' : 'active:opacity-70'}`}
    >
      {loading ? (
        <ActivityIndicator color={color} size="small" />
      ) : (
        <Icon size={17} strokeWidth={1.8} color={color} />
      )}
      <Text
        className={`shrink text-center font-pinvi-semibold text-sm ${primary ? 'text-white' : 'text-body'}`}
      >
        {label}
      </Text>
    </Pressable>
  );
}
