import { ArrowLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { leaveSeen } from '../lib/lastSeen';
import { goBack } from '../lib/useBack';
import { usePalette } from '../lib/theme';

/** 여행 상세의 위쪽 막대. 왼쪽 단추는 휴대폰의 뒤로 가기와 같이 열린 것부터 닫는다. */
export function BackBar({ children }: { children?: ReactNode }) {
  const router = useRouter();
  const { ink } = usePalette();
  return (
    <View className="min-h-16 flex-row items-center bg-canvas px-1 gap-1">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="뒤로"
        className="size-12 items-center justify-center active:opacity-50"
        onPress={() =>
          goBack(() =>
            router.canGoBack() ? router.back() : router.replace(leaveSeen() ? '/' : '/trips'),
          )
        }
      >
        <ArrowLeft size={24} color={ink} />
      </Pressable>
      {children}
    </View>
  );
}
