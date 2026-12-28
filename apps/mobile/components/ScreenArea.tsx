import { usePalette } from '../lib/theme';
import { SafeAreaView, type SafeAreaViewProps } from 'react-native-safe-area-context';

// NativeWind 5의 SafeAreaView는 className을 변환하지 않는다.
// 자식 ScrollView가 높이 0으로 접히지 않도록 네이티브 부모의 크기를 직접 정한다.
export function ScreenArea({ style, ...props }: SafeAreaViewProps) {
  const colors = usePalette();
  return <SafeAreaView {...props} style={[{ flex: 1, backgroundColor: colors.canvas }, style]} />;
}
