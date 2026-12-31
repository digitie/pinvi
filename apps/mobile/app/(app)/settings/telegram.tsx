import { useBack, useDiscard, useDiscardPage } from '../../../lib/useBack';
import { TabPanel } from '../../../components/TabPanel';
import { address, chatName, chatIdLabel } from '../../../components/TelegramTargetLabel';
import { SegmentedChoice } from '../../../components/SegmentedChoice';
import { LegalLinks } from '../../../components/settings/LegalLinks';
import { useState } from 'react';
import { Platform, View } from 'react-native';
import { Alert } from '../../../lib/alert';
import { type UseQueryResult, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TelegramTarget } from '@pinvi/schemas';
import { friendlyErrorText } from '@pinvi/domain';
import { useAuth } from '../../../lib/auth';
import { api } from '../../../lib/api';
import { TelegramPreferencesCard } from '../../../components/TelegramPreferencesCard';
import { TelegramPreview, TelegramHistory } from '../../../components/TelegramPreview';
import { confirmDestructive } from '../../../lib/confirm';
import {
  Badge,
  Button,
  Checkbox,
  ErrorBanner,
  ErrorView,
  Field,
  Loading,
  Muted,
  Screen,
  Subheading,
} from '../../../components/ui';

function statusOf(t: TelegramTarget): string {
  if (!t.is_enabled) return '비활성';
  if (!t.last_verified_at) return '미검증';
  return '연결 확인됨';
}

/** Telegram 알림 대상 관리 — 웹 `(app)/settings/telegram` 대응. */
export default function TelegramSettingsScreen() {
  const { user } = useAuth();
  // 계정이 바뀌면 입력 중인 대화방과 선택한 여행, 저장 상태도 함께 비운다.
  return user ? <TelegramSettings key={user.user_id} userId={user.user_id} /> : null;
}

function TelegramSettings({ userId }: { userId: string }) {
  const [section, setSection] = useState('settings');
  const targetsQuery = useQuery({
    queryKey: telegramTargetsKey(userId),
    queryFn: () => api.telegram.listTargets(),
  });
  return (
    <Screen hasHeader>
      <View className="gap-5 py-2">
        <View className="gap-3">
          <SegmentedChoice
            tabs
            value={section}
            onChange={setSection}
            options={[
              { value: 'settings', label: '알림 설정' },
              { value: 'preview', label: '일정 미리보기' },
              { value: 'history', label: '발송 결과' },
            ]}
          />
        </View>
        {section === 'preview' && <TelegramPreview userId={userId} />}
        {section === 'history' && (
          <TelegramHistory userId={userId} targets={targetsQuery.data ?? []} />
        )}
        <TabPanel visible={section === 'settings'} className="gap-5">
          <TargetSettings userId={userId} targetsQuery={targetsQuery} />
          <TelegramPreferencesCard userId={userId} targets={targetsQuery.data ?? []} />
        </TabPanel>
      </View>
      <LegalLinks />
    </Screen>
  );
}

function TargetSettings({
  userId,
  targetsQuery,
}: {
  userId: string;
  targetsQuery: UseQueryResult<TelegramTarget[]>;
}) {
  const [adding, setAdding] = useState(false);
  const [chatId, setChatId] = useState('');
  const [label, setLabel] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  function resetForm() {
    setAdding(false);
    setChatId('');
    setLabel('');
    setIsDefault(false);
    setFormError(null);
  }

  const queryClient = useQueryClient();
  const createMutation = useMutation({
    mutationFn: () =>
      api.telegram.createTarget({
        telegram_chat_id: chatId.trim(),
        telegram_label: label.trim() || null,
        is_default: isDefault,
      }),
    onSuccess: () => {
      resetForm();
      void queryClient.invalidateQueries({ queryKey: telegramTargetsKey(userId) });
    },
    onError: (err) => setFormError(friendlyErrorText(err)),
  });

  const draft = {
    dirty: !!(chatId.trim() || label.trim() || isDefault),
    busy: createMutation.isPending,
  };
  const guard = useDiscard(draft);
  const cancel = () => guard(resetForm);
  useBack(adding, cancel);
  useDiscardPage(draft);

  const actions = useTargetActions(userId);
  const busy = actions.busy || createMutation.isPending;

  const onCreate = () => {
    if (!chatId.trim()) {
      setFormError('chat ID를 입력하세요.');
      return;
    }
    createMutation.mutate();
  };

  return (
    <>
      <Muted>
        기본 대화방에서 여행 생성과 동행 초대 알림을 받아요. 여행별 대화방은 일정 미리보기에서
        연결하세요.
      </Muted>
      <Subheading>연결된 대화방{targetsQuery.data && ' ' + targetsQuery.data.length}</Subheading>
      {targetsQuery.isPending ? (
        <Loading />
      ) : targetsQuery.isError ? (
        <ErrorView
          message={friendlyErrorText(targetsQuery.error)}
          onRetry={() => targetsQuery.refetch()}
        />
      ) : targetsQuery.data.length === 0 ? (
        <Muted className="py-1">연결된 대상이 없습니다</Muted>
      ) : (
        <View className="gap-3">
          {targetsQuery.data.map((t) => (
            <TargetCard key={t.id} target={t} busy={busy} actions={actions} />
          ))}
        </View>
      )}
      {targetsQuery.data?.length && !adding ? (
        <Button label="새 대화방 연결" variant="secondary" onPress={() => setAdding(true)} />
      ) : null}
      {(adding || targetsQuery.data?.length === 0 || targetsQuery.isError) && (
        <View className="gap-3 rounded-pv-panel bg-surface-soft p-4">
          <Subheading>새 대화방 연결</Subheading>
          <Muted>
            Pinvi 봇을 초대한 뒤 Chat ID를 입력하세요. 그룹과 채널에서는 참여자 모두가 알림을 볼 수
            있습니다.
          </Muted>
          <ErrorBanner message={formError} />
          <Field
            label="Chat ID"
            editable={!busy}
            value={chatId}
            onChangeText={setChatId}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType={Platform.OS === 'android' ? 'numeric' : 'numbers-and-punctuation'}
            selectTextOnFocus
            maxLength={64}
          />
          <Muted>예: -1001234567890 (그룹) 또는 123456789 (개인)</Muted>
          <Field
            label="별칭 (선택)"
            editable={!busy}
            value={label}
            onChangeText={setLabel}
            maxLength={80}
            placeholder="가족 단톡"
          />
          <Checkbox checked={isDefault} onToggle={setIsDefault} label="계정 기본 대화방으로 지정" />
          <Button
            disabled={busy}
            label="연결 저장"
            onPress={onCreate}
            loading={createMutation.isPending}
          />
          {!!targetsQuery.data?.length && (
            <Button label="취소" variant="secondary" disabled={busy} onPress={cancel} />
          )}
        </View>
      )}
    </>
  );
}

const telegramSettingsKey = (userId: string) => ['telegram', userId, 'settings'] as const;
const telegramTargetsKey = (userId: string) => [...telegramSettingsKey(userId), 'targets'] as const;

function useTargetActions(userId: string) {
  const queryClient = useQueryClient();
  const settingsKey = telegramSettingsKey(userId);
  const invalidate = () => queryClient.invalidateQueries({ queryKey: telegramTargetsKey(userId) });
  const verifyMutation = useMutation({
    mutationFn: (targetId: string) => api.telegram.verifyTarget(targetId),
    onSuccess: () => invalidate(),
    onError: (err) => Alert.alert('검증 실패', friendlyErrorText(err)),
  });

  const defaultMutation = useMutation({
    mutationFn: (id: string) => api.telegram.setDefaultTarget(id),
    onSuccess: () => invalidate(),
    onError: (err) => Alert.alert('기본 대화방 변경 실패', friendlyErrorText(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (targetId: string) => api.telegram.deleteTarget(targetId),
    // 연결 해제 시 주간 요약 대상도 바뀔 수 있어 두 설정을 함께 갱신한다.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: settingsKey }),
    onError: (err) => Alert.alert('삭제 실패', friendlyErrorText(err)),
  });

  const test = useMutation({
    mutationFn: (id: string) => api.telegram.testTarget(id),
    onSuccess: () => Alert.alert('테스트 메시지를 보냈습니다.'),
    onError: (err) => Alert.alert('전송 실패', friendlyErrorText(err)),
  });
  const onDelete = (t: TelegramTarget) => {
    confirmDestructive({
      title: 'Telegram 연결 해제',
      message: `"${chatName(t)}" 연결을 해제할까요? 이 chat으로는 더 이상 알림이 가지 않습니다.`,
      confirmLabel: '해제',
      onConfirm: () => deleteMutation.mutate(t.id),
    });
  };

  const busy =
    test.isPending ||
    verifyMutation.isPending ||
    defaultMutation.isPending ||
    deleteMutation.isPending;

  return { test, verifyMutation, defaultMutation, deleteMutation, onDelete, busy };
}

function TargetCard({
  target: t,
  busy,
  actions,
}: {
  target: TelegramTarget;
  busy: boolean;
  actions: ReturnType<typeof useTargetActions>;
}) {
  const { test, verifyMutation, defaultMutation, deleteMutation, onDelete } = actions;
  const connected = t.is_enabled && !!t.last_verified_at;

  return (
    <View
      className={
        connected
          ? 'rounded-pv-highlight bg-success-bg gap-2 p-4'
          : 'rounded-pv-highlight bg-surface-soft gap-2 p-4'
      }
    >
      <TargetIdentity target={t} />
      <View className="flex-row flex-wrap gap-2">
        {connected && (
          <Button
            className="min-w-28 flex-1"
            loading={test.isPending && test.variables === t.id}
            label="테스트 전송"
            variant="secondary"
            disabled={busy}
            onPress={() =>
              Alert.alert('테스트 메시지를 보낼까요?', address(t), [
                { text: '취소', style: 'cancel' },
                { text: '전송', onPress: () => test.mutate(t.id) },
              ])
            }
          />
        )}
        <Button
          label="재검증"
          variant="secondary"
          className="min-w-28 flex-1"
          loading={verifyMutation.isPending && verifyMutation.variables === t.id}
          disabled={busy}
          onPress={() => verifyMutation.mutate(t.id)}
        />
      </View>
      {!t.is_default && connected && (
        <Button
          label="기본으로 지정"
          variant="secondary"
          disabled={busy}
          loading={defaultMutation.isPending && defaultMutation.variables === t.id}
          onPress={() =>
            Alert.alert(
              '기본 대화방을 바꿀까요?',
              `${address(t)}에서 여행 생성과 동행 초대 알림을 받습니다. 그룹이나 채널에서는 다른 사람도 볼 수 있습니다.`,
              [
                { text: '취소', style: 'cancel' },
                { text: '기본으로 지정', onPress: () => defaultMutation.mutate(t.id) },
              ],
            )
          }
        />
      )}
      <View className="flex-row gap-2 pt-1">
        <Button
          label="삭제"
          variant="danger"
          className="flex-1"
          loading={deleteMutation.isPending && deleteMutation.variables === t.id}
          disabled={busy}
          onPress={() => onDelete(t)}
        />
      </View>
    </View>
  );
}

function TargetIdentity({ target: t }: { target: TelegramTarget }) {
  const [showId, setShowId] = useState(false);
  return (
    <>
      {' '}
      <View className="flex-row flex-wrap items-start justify-between gap-2">
        <Subheading className="min-w-24 flex-1">{chatName(t)}</Subheading>
        <View className="flex-row gap-1.5">
          {t.is_default ? <Badge label="기본" /> : null}
          <Badge label={statusOf(t)} />
        </View>
      </View>
      <Muted>
        {showId ? t.telegram_chat_id : chatIdLabel(t.telegram_chat_id)}
        {t.title_snapshot ? ` · ${t.title_snapshot}` : ''}
        {t.telegram_chat_type ? ` · ${t.telegram_chat_type}` : ''}
        {t.telegram_message_thread_id && ' · 주제 ' + t.telegram_message_thread_id}
        {t.last_send_status?.startsWith('failed') && ' · 최근 발송 실패'}
      </Muted>
      {t.telegram_chat_id.length > 4 && (
        <Button
          label={showId ? 'Chat ID 숨기기' : 'Chat ID 보기'}
          variant="ghost"
          onPress={() => setShowId(!showId)}
        />
      )}
    </>
  );
}
