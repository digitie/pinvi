import { TelegramTimeField } from '../../../components/TelegramTimeField';
import { useState, useEffect } from 'react';
import { Platform, Linking, View, Switch, Pressable, Text } from 'react-native';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
  ChipGroup,
  ErrorBanner,
} from '../../../components/ui';

export default function Notifications() {
  const { user } = useAuth();
  return user ? <Settings key={user.user_id} owner={user.user_id} /> : null;
}
function Settings({ owner }: { owner: string }) {
  const [tab, setTab] = useState('prefs');
  const prefs = useQuery({
    queryKey: ['alerts', owner],
    queryFn: () => api.user.getTravelNotificationPreferences(),
  });
  return (
    <Screen hasHeader>
      <View className="gap-4 py-3">
        <ChipGroup
          options={[
            { value: 'prefs', label: '알림 설정' },
            { value: 'history', label: '발송 내역' },
          ]}
          value={tab}
          onChange={setTab}
        />
        {tab === 'history' ? (
          <History owner={owner} />
        ) : (
          <>
            {Platform.OS === 'android' ? (
              <Device owner={owner} />
            ) : (
              <Muted>기기 등록은 Android 앱에서 할 수 있어요.</Muted>
            )}
            {prefs.data ? (
              <Preferences owner={owner} prefs={prefs.data} />
            ) : prefs.isError ? (
              <ErrorView message="설정을 불러오지 못했어요." onRetry={() => void prefs.refetch()} />
            ) : (
              <Loading />
            )}
          </>
        )}
      </View>
    </Screen>
  );
}

function Device({ owner }: { owner: string }) {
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
  const active = device.data?.enabled;
  return (
    <Card className="gap-3">
      <Subheading>이 휴대폰</Subheading>
      <Muted>
        출발 전 예보와 일정 변경 등 선택한 소식을 받아요. 기본 알림에는 상세 내용을 숨겨요.
      </Muted>
      <Toggle
        label="이 기기에서 알림 받기"
        checked={!!active}
        disabled={!device.data || device.isFetching || change.isPending}
        onToggle={(enable) => change.mutate({ enable })}
      />
      {active && (
        <>
          <Toggle
            checked={!!device.data?.preview}
            label="잠금 화면에 일정 상세 표시 허용"
            onToggle={(preview) => {
              if (!change.isPending) change.mutate({ preview });
            }}
          />
          <TestNotification
            owner={owner}
            pending={change.isPending}
            send={() => change.mutate({ test: true })}
          />
        </>
      )}
      {device.data?.message ? <Body>{device.data.message}</Body> : null}
      {(device.isError || change.isError) && (
        <ErrorBanner message="기기 동기화에 실패했어요. 연결 상태와 Google Play 서비스를 확인해 주세요." />
      )}
      <Button
        label="시스템 알림 설정 열기"
        variant="ghost"
        onPress={() => void Linking.openSettings()}
      />
    </Card>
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
    enabled: false,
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
      variant="secondary"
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
        <Switch accessible={false} value={checked} disabled={disabled} />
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
function Preferences({ owner, prefs }: { owner: string; prefs: TravelNotificationPreferences }) {
  const client = useQueryClient();
  const [draft, setDraft] = useState<TravelNotificationPreferencesPatch>({});
  const save = useMutation({
    mutationFn: () => api.user.patchTravelNotificationPreferences(draft),
    onSuccess: (data) => {
      client.setQueryData(['alerts', owner], data);
      setDraft({});
    },
  });
  const push = { ...prefs.push, ...draft.push };
  const edit = (patch: TravelNotificationPreferencesPatch['push']) =>
    setDraft({ ...draft, push: { ...draft.push, ...patch } });
  const valid = /^([01]\d|2[0-3]):[0-5]\d$/.test(push.send_time);
  return (
    <View pointerEvents={save.isPending ? 'none' : 'auto'} className="gap-4">
      <Card className="gap-2">
        <Subheading>카테고리별 앱 알림</Subheading>
        <Muted>저장하면 모든 기기에 적용돼요.</Muted>
        {(Object.keys(switches) as (keyof typeof switches)[]).map((key) => (
          <Toggle
            key={key}
            label={switches[key]}
            checked={push[key]}
            onToggle={(v) => edit({ [key]: v })}
          />
        ))}
        <TelegramTimeField
          value={push.send_time}
          disabled={save.isPending}
          onChange={(send_time) => edit({ send_time })}
        />
        {!valid && <ErrorBanner message="08:00 형식으로 입력해 주세요." />}
        <ChipGroup
          label="주간 요약 요일"
          value={String(push.weekday)}
          options={Array.from('월화수목금토일', (label, i) => ({ label, value: String(i) }))}
          onChange={(day) => edit({ weekday: Number(day) })}
        />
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
      </Card>
      <Card className="gap-2">
        <Subheading>출발 전 여행 날씨</Subheading>
        <Muted>출발일이 있는 여행에 적용돼요. Telegram은 여행에 연결한 대화방으로 보내요.</Muted>
        {(['push', 'telegram'] as const).map((channel) => {
          const days = draft[channel]?.departure_days ?? prefs[channel].departure_days;
          return (
            <View key={channel}>
              <Body>{channel === 'push' ? '앱 알림' : 'Telegram'}</Body>
              {[7, 2, 1].map((day) => (
                <Toggle
                  key={day}
                  label={day + '일 전'}
                  checked={days.includes(day)}
                  onToggle={(on) =>
                    setDraft({
                      ...draft,
                      [channel]: {
                        ...draft[channel],
                        departure_days: on ? [...days, day] : days.filter((d) => d !== day),
                      },
                    })
                  }
                />
              ))}
            </View>
          );
        })}
      </Card>
      {save.isError && <ErrorBanner message="저장하지 못했어요. 다시 시도해 주세요." />}
      {save.isSuccess && !Object.keys(draft).length && <Body>저장했어요.</Body>}
      <Button
        label="설정 저장"
        loading={save.isPending}
        disabled={!valid || !Object.keys(draft).length}
        onPress={() => save.mutate()}
      />
    </View>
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
