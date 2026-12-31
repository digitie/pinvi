import { chatIdLabel, chatName } from './TelegramTargetLabel';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Toggle } from './Toggle';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TelegramPreferences, TelegramTarget } from '@pinvi/schemas';
import { friendlyErrorText } from '@pinvi/domain';
import { TelegramTimeField } from './TelegramTimeField';
import { api } from '../lib/api';
import { useDiscardPage } from '../lib/useBack';
import { Button, Body, ChipGroup, ErrorBanner, ErrorView, Loading, Muted, Subheading } from './ui';

const weekdays = ['월', '화', '수', '목', '금', '토', '일'].map((label, index) => ({
  value: String(index),
  label: label + '요일',
}));

function NotificationSwitch({
  checked,
  label,
  summary,
  onToggle,
  disabled,
}: {
  checked: boolean;
  label: string;
  summary?: string;
  onToggle: (next: boolean) => void;
  disabled: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={summary}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={() => onToggle(!checked)}
      className="min-h-14 flex-row items-center gap-3 overflow-hidden rounded-md bg-surface-soft px-4 py-3 active:bg-surface-strong"
    >
      <View className="flex-1 gap-1">
        <Body>{label}</Body>
        {summary && <Muted>{summary}</Muted>}
      </View>
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants">
        <Toggle value={checked} disabled={disabled} />
      </View>
    </Pressable>
  );
}

export function TelegramPreferencesCard({
  userId,
  targets,
}: {
  userId: string;
  targets: TelegramTarget[];
}) {
  const preferencesKey = ['telegram', userId, 'settings', 'preferences'] as const;
  const client = useQueryClient();
  const query = useQuery({ queryKey: preferencesKey, queryFn: () => api.telegram.preferences() });
  const [draft, setDraft] = useState<Partial<TelegramPreferences>>({});
  const save = useMutation({
    mutationFn: (changes: Partial<TelegramPreferences>) => api.telegram.patchPreferences(changes),
    // 로그아웃으로 비운 캐시를 늦게 도착한 응답으로 다시 만들지 않는다.
    onSuccess: () => client.invalidateQueries({ queryKey: preferencesKey, exact: true }),
  });
  const original = query.data && {
    ...query.data,
    trip_created_enabled: query.data.trip_created_enabled ?? true,
    companion_invited_enabled: query.data.companion_invited_enabled ?? true,
  };
  const changes = Object.fromEntries(
    Object.entries(draft).filter(([key, v]) => v !== original?.[key as keyof TelegramPreferences]),
  );
  useDiscardPage({ dirty: Object.keys(changes).length > 0, busy: save.isPending });
  if (query.isPending) return <Loading />;
  if (query.isError || !original)
    return <ErrorView message={friendlyErrorText(query.error)} onRetry={() => query.refetch()} />;
  const value = { ...original, ...draft };
  const edit = (change: Partial<TelegramPreferences>) => {
    if (save.isPending) return;
    save.reset();
    setDraft((prev) => ({ ...prev, ...change }));
  };
  const weekly = weeklyTargetState(original, value, targets);
  const invalidTime = !/^([01]\d|2[0-3]):[0-5]\d$/.test(value.send_time);
  return (
    <>
      <View className="gap-1">
        <View pointerEvents={save.isPending ? 'none' : 'auto'} className="gap-2">
          <Subheading>기본 알림</Subheading>
          <Muted>기본 대화방에서 받습니다. 그룹이나 채널에서는 다른 사람도 볼 수 있습니다.</Muted>
          <View className="gap-pv-seam overflow-hidden rounded-pv-group">
            <NotificationSwitch
              disabled={save.isPending}
              label="새 여행 생성"
              checked={value.trip_created_enabled}
              onToggle={(trip_created_enabled) => edit({ trip_created_enabled })}
            />
            <NotificationSwitch
              disabled={save.isPending}
              label="동행 초대"
              checked={value.companion_invited_enabled}
              onToggle={(companion_invited_enabled) => edit({ companion_invited_enabled })}
            />
          </View>
        </View>
      </View>
      <View className="gap-3">
        <View pointerEvents={save.isPending ? 'none' : 'auto'} className="gap-2">
          <Subheading>예약 알림</Subheading>
          <View className="gap-pv-seam overflow-hidden rounded-pv-group">
            <NotificationSwitch
              disabled={save.isPending}
              label="여행 중 기상 특보 발표"
              checked={value.weather_enabled}
              onToggle={(weather_enabled) => edit({ weather_enabled })}
              summary="예약 시각과 별개로 여행 기간과 대표 지역이 확인되면 연결된 대화방으로 알립니다. 일부 지역은 누락될 수 있으며 안전을 보장하지 않습니다."
            />
            <NotificationSwitch
              disabled={save.isPending}
              label="일간 브리프"
              checked={value.daily_enabled}
              onToggle={(daily_enabled) => edit({ daily_enabled })}
              summary="내가 만든 여행의 전날·당일 일정을 여행에 연결된 검증된 대화방으로 보냅니다."
            />
            <NotificationSwitch
              disabled={save.isPending}
              label="주간 여행 요약"
              checked={value.weekly_enabled}
              onToggle={(weekly_enabled) => edit({ weekly_enabled })}
              summary="앞으로 7일 안에 시작하는 여행 목록을 보냅니다."
            />
          </View>
          {value.weekly_enabled && <WeeklySummaryFields value={value} edit={edit} state={weekly} />}
        </View>
        <View className="gap-2 pt-2">
          <TelegramTimeField
            disabled={save.isPending}
            value={value.send_time}
            onChange={(send_time) => edit({ send_time })}
          />
          {invalidTime && <ErrorBanner message="시각을 00:00부터 23:59 사이로 입력하세요." />}
          <Muted>일간 브리프와 주간 여행 요약은 한국 시간 기준으로 발송합니다.</Muted>
        </View>
      </View>
      {save.isError && <ErrorBanner message={friendlyErrorText(save.error)} />}
      <Button
        label="알림 설정 저장"
        loading={save.isPending}
        disabled={invalidTime || weekly.needsTarget || !Object.keys(changes).length}
        onPress={() => save.mutate(changes, { onSuccess: () => setDraft({}) })}
      />
      {save.isSuccess && <Muted>알림 설정을 저장했습니다.</Muted>}
    </>
  );
}

function weeklyTargetState(
  original: TelegramPreferences,
  value: TelegramPreferences,
  targets: TelegramTarget[],
) {
  const available = targets.filter((t) => t.is_enabled && t.last_verified_at);
  const selected = available.find((t) => t.id === value.weekly_target_id);
  // 기존 대상이 일시적으로 보이지 않아도 다른 알림 설정은 저장할 수 있다.
  const needsTarget =
    value.weekly_enabled &&
    (!original.weekly_enabled || value.weekly_target_id !== original.weekly_target_id) &&
    !selected;
  return { available, selected, needsTarget };
}

function WeeklySummaryFields({
  value,
  edit,
  state,
}: {
  value: TelegramPreferences;
  edit: (change: Partial<TelegramPreferences>) => void;
  state: ReturnType<typeof weeklyTargetState>;
}) {
  const { available, selected, needsTarget } = state;
  return (
    <>
      <ChipGroup
        label="주간 요약 요일"
        options={weekdays}
        value={String(value.weekly_day)}
        onChange={(day) => edit({ weekly_day: Number(day) })}
      />
      <ChipGroup
        label="주간 요약 대상"
        value={value.weekly_target_id ?? ''}
        options={[
          { value: '', label: '선택 안 함' },
          ...available.map((t) => ({
            value: t.id,
            label: [
              t.telegram_label || t.title_snapshot,
              chatIdLabel(t.telegram_chat_id),
              t.telegram_message_thread_id && '주제 ' + t.telegram_message_thread_id,
            ]
              .filter(Boolean)
              .join(' · '),
          })),
        ]}
        onChange={(id) => edit({ weekly_target_id: id || null })}
      />
      {selected && (
        <Muted>
          매주 {weekdays[value.weekly_day]?.label} {value.send_time} · {chatName(selected)}
        </Muted>
      )}
      {value.weekly_target_id && !selected && (
        <Muted>저장된 대상을 목록에서 확인할 수 없습니다.</Muted>
      )}
      {needsTarget && <ErrorBanner message="검증된 주간 요약 대상을 선택하세요." />}
    </>
  );
}
