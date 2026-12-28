import { PersonalHome } from '../../components/PersonalHome';
import { Pressable, Text, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { Redirect, useRouter } from 'expo-router';
import { useAuth } from '../../lib/auth';
import { usePalette } from '../../lib/theme';
import { invitePath } from '../../lib/invites';
import { Heading, Muted, Screen } from '../../components/ui';

export default function HomeScreen() {
  const router = useRouter();
  const palette = usePalette();
  const { user, offline, pendingInvite } = useAuth();
  if (pendingInvite) return <Redirect href={invitePath(pendingInvite)} />;

  return (
    <Screen hasHeader contentClassName="px-4! pt-6!">
      <View className="gap-8">
        <View className="flex-row items-end justify-between">
          <Heading>내 여행</Heading>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/trips')}
            className="min-h-11 flex-row items-center gap-1 active:opacity-60"
          >
            <Text className="text-sm font-semibold text-muted">모든 여행</Text>
            <ChevronRight size={16} color={palette.ink} opacity={0.65} />
          </Pressable>
        </View>
        {offline ? (
          <Muted>오프라인 — 저장된 정보로 표시 중</Muted>
        ) : user ? (
          <PersonalHome userId={user.user_id} />
        ) : null}
      </View>
    </Screen>
  );
}
