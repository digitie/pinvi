import { ChevronDown, ChevronRight } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { usePalette } from '../lib/theme';

/** 이어진 줄 묶음. 줄 사이는 가는 틈으로 나누고 바깥 모서리만 둥글다. */
export function RowGroup({ children }: { children: ReactNode }) {
  return <View className="gap-pv-seam overflow-hidden rounded-pv-option">{children}</View>;
}

/** 이름과 값을 왼쪽에 적고, 누르면 그 자리에서 펼치거나 다른 화면을 여는 줄. */
export function DisclosureRow({
  label,
  value,
  expanded,
  disabled = false,
  onPress,
  children,
}: {
  label: string;
  value?: string;
  /** 정하지 않으면 다른 화면을 여는 줄이다. */
  expanded?: boolean;
  disabled?: boolean;
  onPress: () => void;
  children?: ReactNode;
}) {
  const { ink } = usePalette();
  return (
    <View className="overflow-hidden rounded-checkbox bg-surface-soft">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[label, value].filter(Boolean).join(' · ')}
        accessibilityState={{ expanded, disabled }}
        disabled={disabled}
        aria-expanded={expanded}
        android_ripple={{ foreground: true }}
        onPress={onPress}
        style={{ minHeight: 56 }}
        className="flex-row items-center gap-3 px-4 py-2 active:bg-surface-strong"
      >
        <View className="flex-1 gap-0.5">
          <Text className="text-base text-ink">{label}</Text>
          {value ? <Text className="text-sm text-muted">{value}</Text> : null}
        </View>
        {expanded ? <ChevronDown size={20} color={ink} /> : <ChevronRight size={20} color={ink} />}
      </Pressable>
      {expanded && children ? <View className="gap-2 px-4 pb-4">{children}</View> : null}
    </View>
  );
}

/** 펼칠 것이 없는 줄. */
export function StaticRow({ label, value }: { label: string; value: string }) {
  return (
    <View
      accessible
      accessibilityLabel={label + ' · ' + value}
      style={{ minHeight: 56 }}
      className="justify-center gap-0.5 rounded-checkbox bg-surface-soft px-4 py-2"
    >
      <Text className="text-base text-ink">{label}</Text>
      <Text className="text-sm text-muted">{value}</Text>
    </View>
  );
}
