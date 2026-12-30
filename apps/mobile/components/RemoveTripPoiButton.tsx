import { Trash2 } from 'lucide-react-native';
import { Pressable } from 'react-native';
import { usePalette } from '../lib/theme';

export function RemoveTripPoiButton({
  title,
  onRemove,
  disabled,
}: {
  title: string;
  onRemove: () => void;
  disabled?: boolean;
}) {
  const { ink } = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title + ' 일정에서 삭제'}
      disabled={disabled}
      onPress={onRemove}
      className="min-h-12 min-w-12 items-center justify-center rounded-full bg-surface-soft active:bg-surface-strong disabled:opacity-40"
    >
      <Trash2 size={18} color={ink} />
    </Pressable>
  );
}
