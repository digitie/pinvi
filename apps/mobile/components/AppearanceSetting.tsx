import { Text, View } from 'react-native';
import { useScreenTheme } from '../lib/useMapStyle';
import { SegmentedChoice } from './SegmentedChoice';
const options = [
  { value: 'auto', label: '기기 설정' },
  { value: 'light', label: '라이트' },
  { value: 'dark', label: '다크' },
] as const;
export function AppearanceSetting() {
  const { theme, setTheme } = useScreenTheme();
  return (
    <View className="gap-2">
      <Text className="text-base font-semibold text-ink">화면 테마</Text>
      <SegmentedChoice options={options} value={theme} onChange={setTheme} />
    </View>
  );
}
