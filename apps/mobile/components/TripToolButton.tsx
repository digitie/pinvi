import type { ReactNode } from 'react';
import { Button } from './ui';
import { View, useWindowDimensions } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';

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
  return (
    <Button
      icon={Icon}
      label={label}
      loading={loading}
      disabled={disabled}
      expanded={expanded}
      variant={primary ? 'primary' : 'secondary'}
      className="px-2!"
      onPress={onPress}
    />
  );
}
