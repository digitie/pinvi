import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { History as HistoryIcon, Clock, List, Check, RefreshCw } from 'lucide-react-native';
import { usePalette } from '../../../lib/theme';
import { SettingsRow } from '../../../components/SettingsRow';
import type { ReactNode } from 'react';
import { TelegramTimeField } from '../../../components/TelegramTimeField';
import { useState, useEffect } from 'react';
import { Platform, Linking, View, Switch, Pressable, Text } from 'react-native';
import {
  skipToken,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type {
  TravelNotificationPreferences,
  TravelNotificationPreferencesPatch,
} from '@pinvi/schemas';
import { useAuth } from '../../../lib/auth';
import { api } from '../../../lib/api';
import { syncDevice } from '../../../lib/devicePush';
import { kinds } from '../../../lib/travelAlerts';
import {
  Screen,
  Subheading,
  Card,
  Button,
  Muted,
  Body,
  Loading,
  ErrorView,
  Heading,
  ErrorBanner,
} from '../../../components/ui';

export default function Notifications() {
  const { user } = useAuth();
  return user ? <Settings key={user.user_id} owner={user.user_id} /> : null;
}
function Settings({ owner }: { owner: string }) {
  const { section } = useLocalSearchParams<{ section?: string }>();
  const router = useRouter();
  const { ink } = usePalette();
  const title =
    section === 'categories'
      ? '알림 종류'
      : section === 'schedule'
        ? '발송 시각과 요일'
        : section === 'history'
          ? '발송 내역'
          : '여행 알림';
  return (
    <Screen hasHeader>
      <Stack.Screen
        options={{
          title,
          headerRight: () =>
            !section ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="발송 내역"
                className="h-12 w-12 items-center justify-center rounded-full active:bg-surface-soft"
                onPress={() => router.push('/settings/notifications?section=history')}
              >
                <HistoryIcon color={ink} size={22} />
              </Pressable>
            ) : null,
        }}
      />
      <View className="gap-4">
        <SettingsContent owner={owner} section={section} />
      </View>
    </Screen>
  );
}

function SettingsContent({ owner, section }: { owner: string; section?: string }) {
  if (section === 'history') return <History owner={owner} />;
  const account = <AccountSettings owner={owner} section={section} />;
  if (section === 'categories' || section === 'schedule') return account;
  if (Platform.OS === 'android') return <Device owner={owner}>{account}</Device>;
  return (
    <>
      <Muted>기기 등록은 Android 앱에서 할 수 있어요.</Muted>
      {account}
    </>
  );
}
function AccountSettings({ owner, section }: { owner: string; section?: string }) {
  const prefs = useQuery({
    queryKey: ['alerts', owner],
    queryFn: () => api.user.getTravelNotificationPreferences(),
  });
  return prefs.data ? (
    <Preferences owner={owner} prefs={prefs.data} section={section} />
  ) : prefs.isError ? (
    <ErrorView message="설정을 불러오지 못했어요." onRetry={() => void prefs.refetch()} />
  ) : (
    <Loading />
  );
}
function deviceSummary(
  failed: boolean,
  pending: boolean,
  data?: Awaited<ReturnType<typeof syncDevice>>,
) {
  if (failed) return '기기 연결을 확인하지 못했어요.';
  if (pending) return '기기 확인 중…';
  if (data?.message) return data.message;
  return data?.enabled
    ? '✓  알림 허용됨 · 기기 연결됨'
    : '출발 전 예보와 일정 변경 등 선택한 소식을 받아요.';
}
function useDevice(owner: string) {
  const client = useQueryClient();
  const queryKey = ['push-device', owner];
  const device = useQuery({ queryKey, queryFn: () => syncDevice(owner), retry: false });
  const change = useMutation({
    mutationFn: (input: NonNullable<Parameters<typeof syncDevice>[1]>) => syncDevice(owner, input),
    onSuccess: (status) => {
      if (status.testAfter) client.setQueryData(['push-test-after', owner], status.testAfter);
      client.setQueryData(queryKey, status);
    },
  });
  const failed = device.isError || change.isError;
  const active = device.data?.enabled && !failed;
  const busy = device.isFetching || change.isPending;
  const message = device.data?.message;
  const blocked = !!message && (!active || message.includes('차단'));
  function retry() {
    if (change.isError && change.variables?.enable !== undefined)
      change.mutate({ enable: change.variables.enable });
    else {
      change.reset();
      void device.refetch();
    }
  }
  return { device, change, failed, active, busy, blocked, retry };
}
function Device({ owner, children }: { owner: string; children: ReactNode }) {
  const { device, change, failed, active, busy, blocked, retry } = useDevice(owner);
  const connected = active && !blocked;
  const system = (
    <Button
      label="시스템 알림 설정 열기"
      variant={blocked ? 'primary' : 'ghost'}
      onPress={() => void Linking.openSettings()}
    />
  );
  return (
    <>
      <View
        className={
          connected
            ? 'rounded-pv-highlight bg-success-bg px-4 py-3'
            : 'rounded-pv-highlight bg-surface-soft px-4 py-3'
        }
      >
        <Toggle
          label="이 휴대폰에서 받기"
          checked={!!device.data?.enabled}
          disabled={!device.data || busy}
          onToggle={(enable) => change.mutate({ enable })}
        />
        <Text
          accessibilityLiveRegion="polite"
          className={connected ? 'text-sm text-success-text' : 'text-sm text-body'}
        >
          {deviceSummary(failed, device.isPending, device.data)}
        </Text>
      </View>
      {failed ? (
        <View className="gap-3">
          <Heading>기기 연결이 필요해요</Heading>
          <View className="rounded-pv-lots bg-surface-soft p-4 gap-1">
            <Subheading>기기 등록</Subheading>
            <Body>연결 상태와 Google Play 서비스를 확인해 주세요.</Body>
            <Muted>연결 후 기존에 선택한 알림을 그대로 받을 수 있어요.</Muted>
          </View>
          <Button label="다시 연결" icon={RefreshCw} loading={busy} onPress={retry} />
        </View>
      ) : blocked ? (
        system
      ) : null}
      {children}
      {active && (
        <>
          <Subheading>이 휴대폰의 잠금 화면</Subheading>
          <View className="rounded-lg bg-surface-soft px-4 py-1">
            <Toggle
              checked={!!device.data?.preview}
              disabled={busy}
              label="일정 상세 표시"
              onToggle={(preview) => change.mutate({ preview })}
            />
          </View>
          <TestNotification
            owner={owner}
            pending={busy}
            send={() => change.mutate({ test: true })}
          />
        </>
      )}
      {(!blocked || failed) && system}
    </>
  );
}
function TestNotification({
  owner,
  pending,
  send,
}: {
  owner: string;
  pending: boolean;
  send: () => void;
}) {
  const { data: deadline = 0 } = useQuery<number>({
    queryKey: ['push-test-after', owner],
    queryFn: skipToken,
  });
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!deadline) return;
    const timer = setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= deadline) clearInterval(timer);
    }, 500);
    return () => clearInterval(timer);
  }, [deadline]);
  const seconds = Math.min(60, Math.max(0, Math.ceil((deadline - now) / 1000)));
  return (
    <Button
      disabled={pending || seconds > 0}
      label={seconds ? '테스트 다시 보내기 · ' + seconds + '초' : '테스트 알림 보내기'}
      onPress={send}
    />
  );
}
function Toggle({
  label,
  checked,
  onToggle,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onToggle: (next: boolean) => void;
  disabled?: boolean;
}) {
  const { dark } = usePalette();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={() => onToggle(!checked)}
      style={{ minHeight: 48 }}
      className="flex-row items-center justify-between gap-3"
    >
      <Text className="flex-1 text-base text-ink">{label}</Text>
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants">
        <Switch
          trackColor={{ true: dark ? '#ffb1c5' : '#a91046', false: dark ? '#cfbec4' : '#6c5962' }}
          thumbColor={dark ? '#38202b' : '#fff6f8'}
          accessible={false}
          value={checked}
          disabled={disabled}
        />
      </View>
    </Pressable>
  );
}
const switches = {
  daily: '일간 일정',
  weekly: '주간 요약',
  weather: '여행 중 기상특보',
  trip_created: '여행 생성',
  trip_invitation: '동행 초대',
  trip_join: '참여 요청 결과',
};
const groups = [
  { title: '일정과 날씨', keys: ['daily', 'weekly', 'weather'] },
  { title: '여행과 동행', keys: ['trip_created', 'trip_invitation', 'trip_join'] },
] as const;
const weekdays = Array.from('월화수목금토일');
function Preferences({
  owner,
  prefs,
  section,
}: {
  owner: string;
  prefs: TravelNotificationPreferences;
  section?: string;
}) {
  const client = useQueryClient();
  const router = useRouter();
  const categories = section === 'categories';
  const schedule = section === 'schedule';
  const subview = categories || schedule;
  const [draft, setDraft] = useState<TravelNotificationPreferencesPatch>({});
  const save = useMutation({
    mutationFn: () => api.user.patchTravelNotificationPreferences(draft),
    onSuccess: (data) => {
      client.setQueryData(['alerts', owner], data);
      setDraft({});
      if (subview && router.canGoBack()) router.back();
    },
  });
  const push = { ...prefs.push, ...draft.push };
  const edit = (patch: TravelNotificationPreferencesPatch['push']) =>
    setDraft({ ...draft, push: { ...draft.push, ...patch } });
  const valid = !schedule || /^([01]\d|2[0-3]):[0-5]\d$/.test(push.send_time);
  const count = groups.flatMap((g) => [...g.keys]).filter((k) => push[k]).length;
  const dirty = Object.keys(draft).length > 0;
  return (
    <View pointerEvents={save.isPending ? 'none' : 'auto'} className="gap-3">
      {subview ? (
        <Text className="rounded-pv-group bg-success-bg p-4 text-sm font-pinvi-semibold text-success-text">
          저장하면 모든 기기에 적용돼요.
        </Text>
      ) : null}
      {categories ? (
        <Categories push={push} edit={edit} pending={save.isPending} />
      ) : schedule ? (
        <Schedule push={push} edit={edit} pending={save.isPending} valid={valid} />
      ) : (
        <Overview
          prefs={prefs}
          draft={draft}
          setDraft={setDraft}
          push={push}
          count={count}
          edit={edit}
        />
      )}
      {save.isError && <ErrorBanner message="저장하지 못했어요. 다시 시도해 주세요." />}
      {save.isSuccess && !dirty && <Body>저장했어요.</Body>}
      {(dirty || subview) && (
        <Button
          icon={Check}
          label={categories ? count + '개 항목 켜기 · 저장' : '설정 저장'}
          loading={save.isPending}
          disabled={!valid || !dirty}
          onPress={() => save.mutate()}
        />
      )}
    </View>
  );
}
type PushEditor = {
  push: TravelNotificationPreferences['push'];
  edit: (patch: TravelNotificationPreferencesPatch['push']) => void;
};
function Categories({ push, edit, pending }: PushEditor & { pending: boolean }) {
  return groups.map((group) => (
    <View key={group.title} className="gap-2">
      <Subheading>{group.title}</Subheading>
      <View className="gap-0.5 overflow-hidden rounded-pv-group">
        {group.keys.map((key) => (
          <View key={key} className="bg-surface-soft rounded-md px-4 py-2">
            <Toggle
              label={switches[key]}
              checked={!!push[key]}
              disabled={pending}
              onToggle={(v) => edit({ [key]: v })}
            />
          </View>
        ))}
      </View>
    </View>
  ));
}
function Schedule({
  push,
  edit,
  pending,
  valid,
}: PushEditor & { pending: boolean; valid: boolean }) {
  return (
    <>
      <TelegramTimeField
        value={push.send_time}
        disabled={pending}
        onChange={(send_time) => edit({ send_time })}
      />
      {!valid && <ErrorBanner message="08:00 형식으로 입력해 주세요." />}
      <Subheading>주간 요약 요일</Subheading>
      <View className="flex-row flex-wrap gap-1">
        {weekdays.map((day, weekday) => (
          <Pressable
            key={day}
            accessibilityRole="radio"
            accessibilityState={{ checked: weekday === push.weekday }}
            className={
              weekday === push.weekday
                ? 'min-h-12 min-w-12 items-center justify-center rounded-full bg-primary-tint'
                : 'min-h-12 min-w-12 items-center justify-center rounded-full bg-surface-soft'
            }
            onPress={() => edit({ weekday })}
          >
            <Body>{day}</Body>
          </Pressable>
        ))}
      </View>
    </>
  );
}
function Overview({
  prefs,
  draft,
  setDraft,
  push,
  count,
  edit,
}: PushEditor & {
  prefs: TravelNotificationPreferences;
  draft: TravelNotificationPreferencesPatch;
  setDraft: (draft: TravelNotificationPreferencesPatch) => void;
  count: number;
}) {
  const router = useRouter();
  const [showExtra, setShowExtra] = useState(false);
  function departures(channel: 'push' | 'telegram') {
    const days = draft[channel]?.departure_days ?? prefs[channel].departure_days;
    return (
      <View className="flex-row gap-1.5">
        {[7, 2, 1].map((day) => {
          const selected = days.includes(day);
          const label = day === 1 ? '하루 전' : day + '일 전';
          return (
            <Pressable
              key={day}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={(channel === 'push' ? '앱 알림 ' : 'Telegram ') + label}
              className={
                selected
                  ? 'min-h-12 flex-1 items-center justify-center rounded-pv-control bg-primary-tint'
                  : 'min-h-12 flex-1 items-center justify-center rounded-pv-control bg-surface-soft'
              }
              onPress={() =>
                setDraft({
                  ...draft,
                  [channel]: {
                    ...draft[channel],
                    departure_days: selected ? days.filter((d) => d !== day) : [...days, day],
                  },
                })
              }
            >
              <Text className="text-sm font-pinvi-semibold text-ink">
                {selected ? '✓  ' : ''}
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    );
  }
  return (
    <>
      <Subheading>출발 전 날씨 · 모든 기기</Subheading>
      {departures('push')}
      <Muted>출발일이 있는 여행에 적용돼요.</Muted>
      <Subheading>모든 기기에 적용</Subheading>
      <View className="gap-0.5 overflow-hidden rounded-pv-group">
        <SettingsRow
          title="알림 종류"
          icon={List}
          hint={'6개 중 ' + count + '개 켜짐'}
          onPress={() => router.push('/settings/notifications?section=categories')}
        />
        <SettingsRow
          title="발송 시각과 요일"
          icon={Clock}
          hint={push.send_time + ' (KST) · 매주 ' + weekdays[push.weekday] + '요일'}
          onPress={() => router.push('/settings/notifications?section=schedule')}
        />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: showExtra }}
        onPress={() => setShowExtra(!showExtra)}
        className="min-h-12 flex-row items-center justify-between px-2 active:opacity-70"
      >
        <Body>Telegram 및 자동 알림 관리</Body>
        <Body>{showExtra ? '−' : '＋'}</Body>
      </Pressable>
      {showExtra && (
        <>
          <Subheading>출발 전 날씨 · Telegram</Subheading>
          {departures('telegram')}
          <Muted>여행에 연결한 대화방으로 보내요.</Muted>
          <Button
            variant="ghost"
            label="앱 자동 알림 모두 끄기"
            onPress={() =>
              edit({
                departure_days: [],
                daily: false,
                weekly: false,
                weather: false,
                trip_created: false,
                trip_join: false,
                trip_invitation: false,
              })
            }
          />
        </>
      )}
    </>
  );
}
const statuses: Record<string, string> = {
  pending: '대기 중',
  queued: '대기 중',
  sending: '발송 중',
  partial: '일부 처리',
  unknown: '결과 미확인',
  sent: '발송 접수',
  accepted: '발송 접수',
  failed: '실패',
  skipped: '건너뜀',
  expired: '만료',
};
function History({ owner }: { owner: string }) {
  const query = useInfiniteQuery({
    queryKey: ['alert-history', owner],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => api.user.listTravelNotifications({ cursor: pageParam }),
    getNextPageParam: (last) => last.next_cursor,
    staleTime: 0,
  });
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <Card className="gap-3">
      <Subheading>발송 내역</Subheading>
      <Muted>발송 접수는 기기에서 읽었다는 뜻이 아니에요.</Muted>
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <ErrorView message="내역을 확인할 수 없어요." onRetry={() => void query.refetch()} />
      ) : !items.length ? (
        <Body>아직 내역이 없어요.</Body>
      ) : null}
      {items.map((item) => (
        <View key={item.id}>
          <Body>
            {kinds[item.kind] ?? item.kind} · {statuses[item.status] ?? item.status}
          </Body>
          <Muted>{new Date(item.created_at).toLocaleString('ko-KR')}</Muted>
        </View>
      ))}
      {query.hasNextPage && (
        <Button
          label="더 보기"
          loading={query.isFetchingNextPage}
          onPress={() => void query.fetchNextPage()}
        />
      )}
    </Card>
  );
}
