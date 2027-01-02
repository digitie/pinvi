import { SettingsRow } from '../../../components/SettingsRow';
import type { syncDevice } from '../../../lib/devicePush';
import { OptionRows } from '../../../components/settings/OptionRows';
import { useMapStyle, useScreenTheme } from '../../../lib/useMapStyle';
import { useState } from 'react';
import { Image, Platform, Pressable, Text, View } from 'react-native';
import { skipToken, useQuery } from '@tanstack/react-query';
import { nativeApplicationVersion, nativeBuildVersion } from 'expo-application';
import Constants from 'expo-constants';
import { useRouter, type Href } from 'expo-router';
import {
  CarFront,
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
import { accountProviderLabels, safeExternalUrl, mapStyleOptions } from '@pinvi/domain';
import { useAuth } from '../../../lib/auth';
import { api } from '../../../lib/api';
import { usePalette } from '../../../lib/theme';
import { Body, ErrorBanner, Muted, Screen, Subheading } from '../../../components/ui';

export default function SettingsScreen() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const { ink } = usePalette();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = useDeviceSummary(user?.user_id);
  const telegram = useTelegramSummary(user?.user_id);
  const groups: { label: string; items: [Href, string, LucideIcon, string?][] }[] = [
    {
      label: '알림',
      items: [
        [
          '/settings/notifications',
          '여행 알림',
          Settings2,
          Platform.OS === 'android' ? status : '모든 기기 알림 설정',
        ],
        ['/settings/telegram', 'Telegram 알림', Send, telegram],
      ],
    },
    ...(user?.my_car
      ? [
          {
            label: '연동',
            items: [['/settings/car', '내 차', CarFront] as [Href, string, LucideIcon]],
          },
        ]
      : []),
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
    { label: '기타', items: [['/settings/mcp-tokens', '고급 설정', Settings2, 'MCP 토큰']] },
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
      <ProfileRow />
      {groups.map((group, index) => (
        <View key={group.label} className="gap-2 pt-4">
          <Text accessibilityRole="header" className="px-1 text-sm font-pinvi-semibold text-ink">
            {group.label}
          </Text>
          <View className="gap-pv-seam overflow-hidden rounded-pv-group">
            {group.items.map(([href, title, icon, hint]) => (
              <SettingsRow
                key={title}
                title={title}
                icon={icon}
                hint={hint}
                onPress={() => router.push(href)}
              />
            ))}
          </View>
          {index === 0 && <DisplaySettings />}
        </View>
      ))}
      <View className="mt-5 flex-row flex-wrap items-center justify-between gap-2">
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: busy, busy }}
          disabled={busy}
          onPress={signOut}

          className="min-h-12 overflow-hidden rounded-full bg-surface-strong flex-row items-center gap-2 px-5 active:opacity-60"
        >
          <LogOut size={17} color={ink} />
          <Body>로그아웃</Body>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/settings/withdrawal')}

          className="min-h-12 overflow-hidden rounded-full justify-center px-5 active:bg-surface-soft"
        >
          <Text className="text-sm font-pinvi-medium text-error-text">회원 탈퇴</Text>
        </Pressable>
      </View>
      <ErrorBanner message={error} />
      {Platform.OS !== 'web' && <AppInfo />}
    </Screen>
  );
}

function AppInfo() {
  // 설치본의 일부 값만 있을 때 다른 배포본의 설정값과 섞지 않는다.
  const installed = !!(nativeApplicationVersion || nativeBuildVersion);
  const config = Constants.expoConfig;
  const version = installed ? nativeApplicationVersion : config?.version;
  const build = installed
    ? nativeBuildVersion
    : Platform.OS === 'android'
      ? config?.android?.versionCode
      : config?.ios?.buildNumber;
  return (
    <View className="gap-2 pt-4">
      <Text accessibilityRole="header" className="px-1 text-sm font-pinvi-semibold text-ink">
        앱 정보
      </Text>
      <View className="gap-1 rounded-pv-group bg-surface-soft px-4 py-3">
        <Body>
          {version || build
            ? `${version || '버전 정보 없음'} (빌드 ${build || '정보 없음'})`
            : '버전 정보 없음'}
        </Body>
        {!installed && (version || build) ? <Muted>앱 설정 기준</Muted> : null}
      </View>
    </View>
  );
}

function ProfileRow() {
  const { user } = useAuth();
  const router = useRouter();
  const { ink } = usePalette();
  const avatar = useQuery({
    queryKey: ['profile-photo', user?.user_id, user?.avatar_updated_at],
    queryFn: () => api.auth.getAvatarDownloadUrl(),
    enabled: !!user?.has_avatar,
    retry: false,
  });
  const uri = safeExternalUrl(
    avatar.data?.public_url ?? avatar.data?.download_url ?? user?.avatar_url,
  );
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push('/profile')}

      className="mt-3 min-h-20 overflow-hidden rounded-pv-highlight bg-primary-tint flex-row items-center gap-4 px-4 py-4 active:bg-surface-strong"
    >
      {user?.has_avatar && uri ? (
        <Image source={{ uri }} className="h-12 w-12 rounded-full" />
      ) : (
        <View className="h-12 w-12 items-center justify-center rounded-full bg-surface-strong">
          <Subheading>
            {Array.from(user?.nickname || user?.email || 'P')[0]?.toUpperCase()}
          </Subheading>
        </View>
      )}
      <View className="flex-1 gap-1">
        <Subheading>{user?.nickname ?? '프로필'}</Subheading>
        <Muted>{user?.email}</Muted>
      </View>
      <Muted>프로필 편집</Muted>
      <ChevronRight size={18} color={ink} />
    </Pressable>
  );
}
function useDeviceSummary(owner?: string) {
  const device = useQuery<Awaited<ReturnType<typeof syncDevice>>>({
    queryKey: ['push-device', owner],
    queryFn: skipToken,
  });
  return device.isError
    ? '기기 연결 확인 필요'
    : device.data?.message?.includes('차단')
      ? '알림 채널 확인 필요'
      : device.data?.enabled
        ? '이 휴대폰에서 받는 중'
        : device.data?.message || (device.data ? '이 휴대폰에서 꺼짐' : '수신 상태 확인');
}
function useTelegramSummary(owner?: string) {
  const targets = useQuery({
    queryKey: ['telegram', owner, 'settings', 'targets'],
    queryFn: () => api.telegram.listTargets(),
    enabled: !!owner,
    retry: false,
  });
  const connected = targets.data?.filter((t) => t.is_enabled && t.last_verified_at).length;
  return targets.isError
    ? '연결 확인 필요'
    : connected === undefined
      ? '확인 중'
      : connected
        ? connected + '개 연결됨'
        : '미연결';
}

const themes = [
  { value: 'auto', label: '기기 설정 따름' },
  { value: 'light', label: '밝게' },
  { value: 'dark', label: '어둡게' },
] as const;

function DisplaySettings() {
  const maps = mapStyleOptions.map((option) => ({
    ...option,
    label:
      option.value === 'auto'
        ? Platform.OS === 'web'
          ? '기기 설정 따름'
          : '앱 테마 따름'
        : option.label,
  }));
  const { theme, setTheme } = useScreenTheme();
  const { choice, setChoice } = useMapStyle();
  return (
    <>
      {Platform.OS !== 'web' && (
        <>
          <Text
            accessibilityRole="header"
            className="mt-3 px-1 text-sm font-pinvi-semibold text-ink"
          >
            앱 테마
          </Text>
          <OptionRows label="앱 테마" value={theme} options={themes} onChange={setTheme} />
        </>
      )}
      <Text accessibilityRole="header" className="mt-3 px-1 text-sm font-pinvi-semibold text-ink">
        지도 배경
      </Text>
      <OptionRows label="지도 배경" value={choice} options={maps} onChange={setChoice} />
      <Muted>지도를 직접 선택하면 테마를 바꿔도 지도 배경이 유지돼요.</Muted>
    </>
  );
}
