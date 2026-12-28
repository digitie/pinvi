import { AppearanceSetting } from '../../../components/AppearanceSetting';
import { MapStyleSetting } from '../../../components/MapStyleMenu';
import { useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import {
  ChevronRight,
  KeyRound,
  Link2,
  Send,
  ShieldCheck,
  FileLock2,
  MessageCircleQuestionMark,
  ScrollText,
  Settings2,
  LogOut,
  type LucideIcon,
} from 'lucide-react-native';
import { accountProviderLabels, safeExternalUrl } from '@pinvi/domain';
import { useAuth } from '../../../lib/auth';
import { api } from '../../../lib/api';
import { usePalette } from '../../../lib/theme';
import { Body, ErrorBanner, Heading, Muted, Screen, Subheading } from '../../../components/ui';

export default function SettingsScreen() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const { ink } = usePalette();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const targets = useQuery({
    queryKey: ['telegram', user?.user_id, 'settings', 'targets'],
    queryFn: () => api.telegram.listTargets(),
    enabled: !!user,
    retry: false,
  });
  const avatar = useQuery({
    queryKey: ['profile-photo', user?.user_id, user?.avatar_updated_at],
    queryFn: () => api.auth.getAvatarDownloadUrl(),
    enabled: !!user?.has_avatar,
    retry: false,
  });
  const uri = safeExternalUrl(
    avatar.data?.public_url ?? avatar.data?.download_url ?? user?.avatar_url,
  );
  const connected = targets.data?.some((t) => t.is_enabled && t.last_verified_at);
  const groups: { label: string; items: [Href, string, LucideIcon, string?][] }[] = [
    {
      label: '계정 및 보안',
      items: [
        ['/profile?section=password', '비밀번호 변경', KeyRound],
        [
          '/profile?section=social',
          '소셜 계정 연결',
          Link2,
          user?.oauth_identities.map((i) => accountProviderLabels[i.provider]).join(', '),
        ],
      ],
    },
    {
      label: '알림 및 연동',
      items: [
        ['/settings/notifications', '여행 알림', Settings2],
        [
          '/settings/telegram',
          'Telegram 알림',
          Send,
          connected === undefined ? '' : connected ? '연결됨' : '미연결',
        ],
      ],
    },
    {
      label: '개인정보',
      items: [
        ['/settings/consents', '동의 관리', ShieldCheck],
        ['/settings/dsr', '개인정보 요청', FileLock2],
      ],
    },
    {
      label: '고객지원',
      items: [
        ['/settings/moderation', '신고 및 이의제기', MessageCircleQuestionMark],
        ['/settings/legal', '약관 및 정책', ScrollText],
      ],
    },
    { label: '', items: [['/settings/mcp-tokens', '고급 설정', Settings2, 'MCP 토큰']] },
  ];
  async function signOut() {
    setBusy(true);
    try {
      await logout();
    } catch {
      setError('로그아웃하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Screen hasHeader>
      <Heading className="mt-2">내 정보</Heading>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/profile')}
        className="flex-row items-center gap-3 py-4 active:opacity-60"
      >
        {user?.has_avatar && uri ? (
          <Image source={{ uri }} className="h-12 w-12 rounded-full" />
        ) : (
          <View className="h-12 w-12 items-center justify-center rounded-full bg-error-bg">
            <Subheading className="text-primary">
              {Array.from(user?.nickname || user?.email || 'P')[0]?.toUpperCase()}
            </Subheading>
          </View>
        )}
        <View className="flex-1 gap-1">
          <Subheading>{user?.nickname ?? '프로필'}</Subheading>
          <Muted>{user?.email}</Muted>
        </View>
        <ChevronRight size={18} color={ink} />
      </Pressable>
      <View className="gap-3 border-t border-hairline py-4">
        <AppearanceSetting />
        <MapStyleSetting />
        <Muted>
          지도를 자동으로 설정하면 화면 테마에 따라 밝은 지도와 어두운 지도가 전환됩니다.
        </Muted>
      </View>
      {groups.map((group) => (
        <View key={group.label} className="border-t border-hairline py-2">
          {group.label ? <Muted className="pt-1">{group.label}</Muted> : null}
          {group.items.map(([href, title, Icon, hint]) => (
            <Pressable
              key={title}
              accessibilityRole="button"
              onPress={() => router.push(href)}
              className="min-h-[48px] flex-row items-center gap-3 active:bg-surface-strong"
            >
              <Icon size={18} color={ink} />
              <Body className="flex-1 text-ink">{title}</Body>
              {hint ? (
                <Muted
                  className={
                    hint === '연결됨'
                      ? 'rounded-sm bg-success-bg px-2 py-1 text-success-text'
                      : 'max-w-[42%]'
                  }
                >
                  {hint}
                </Muted>
              ) : null}
              <ChevronRight size={16} color={ink} />
            </Pressable>
          ))}
        </View>
      ))}
      <View className="flex-row items-center justify-between border-t border-hairline py-1">
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={signOut}
          className="min-h-[48px] flex-row items-center gap-2 active:opacity-60"
        >
          <LogOut size={17} color={ink} />
          <Body>로그아웃</Body>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/settings/withdrawal')}
          className="min-h-[48px] justify-center active:opacity-60"
        >
          <Muted>회원 탈퇴</Muted>
        </Pressable>
      </View>
      <ErrorBanner message={error} />
    </Screen>
  );
}
