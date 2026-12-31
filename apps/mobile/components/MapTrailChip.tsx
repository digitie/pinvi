import { Undo2 } from 'lucide-react-native';
import { Pressable, Text } from 'react-native';
import { usePalette } from '../lib/theme';
import { mapControl } from './mapControl';

/** 앱이 지도를 옮긴 뒤 보던 자리로 돌아간다. 휴대폰의 뒤로 가기와 같다. */
export function MapTrailChip({ onBack }: { onBack: () => void }) {
  const { ink } = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onBack}
      style={{ minHeight: mapControl.height }}
      className="flex-row items-center gap-2 self-start rounded-full bg-pv-raised px-4 shadow-md active:bg-surface-strong"
    >
      <Undo2 size={18} color={ink} />
      <Text className="text-sm font-pinvi-semibold text-ink">이전 위치로</Text>
    </Pressable>
  );
}
