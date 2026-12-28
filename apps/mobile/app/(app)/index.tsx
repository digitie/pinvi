import { PersonalHome } from '../../components/PersonalHome';
import { Pressable, View } from 'react-native';
import { Redirect, useRouter, type Href } from 'expo-router';
import { useAuth } from '../../lib/auth';
import { invitePath } from '../../lib/invites';
import { tripScopes } from '../../lib/tripScope';
import { Body, Button, Heading, Muted, Screen, Subheading } from '../../components/ui';

/**
 * 홈(`/`) — 인증 후 진입점. 주요 화면으로의 네비게이션 타일.
 * 지도는 /map에서 maplibre-vworld-react의 공개 어댑터를 사용한다.
 * 네이티브는 RN, 웹은 SSR 로딩을 분리한 web 어댑터로 연결한다.
 */
const TILES: { href: Href; title: string; description: string }[] = [
  { href: '/notice-plans', title: '추천 여행', description: '큐레이션 일정 둘러보기' },
  { href: '/map', title: '지도', description: '주변 장소 탐색' },
];

export default function HomeScreen() {
  const router = useRouter();
  const { user, offline, pendingInvite } = useAuth();
  if (pendingInvite) return <Redirect href={invitePath(pendingInvite)} />;

  return (
    <Screen hasHeader>
      <View className="gap-6 py-2">
        <View className="gap-1">
          <Heading>안녕하세요{user?.nickname ? `, ${user.nickname}님` : ''}</Heading>
          <Body>오늘은 어떤 여행을 준비할까요?</Body>
          {offline ? <Muted>오프라인 — 저장된 정보로 표시 중</Muted> : null}
        </View>

        <View className="gap-3">
          {user && !offline ? <PersonalHome userId={user.user_id} /> : null}
          <Subheading>내 여행</Subheading>
          <View className="flex-row flex-wrap gap-2">
            {tripScopes.map(({ value, label }) => (
              <Button
                key={value}
                label={label}
                variant={value === 'all' ? 'primary' : 'secondary'}
                onPress={() => router.push({ pathname: '/trips', params: { scope: value } })}
              />
            ))}
          </View>
          {TILES.map((tile) => (
            <Pressable
              key={String(tile.href)}
              accessibilityRole="button"
              onPress={() => router.push(tile.href)}
              className="rounded-md border border-hairline-soft bg-canvas p-4 active:opacity-80"
            >
              <Subheading>{tile.title}</Subheading>
              <Muted>{tile.description}</Muted>
            </Pressable>
          ))}
        </View>
      </View>
    </Screen>
  );
}
