import { useState } from 'react';
import { Alert, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TelegramTarget } from '@pinvi/schemas';
import { friendlyErrorText } from '@pinvi/domain';
import { useAuth } from '../../../lib/auth';
import { api } from '../../../lib/api';
import { TelegramPreferencesCard } from '../../../components/TelegramPreferencesCard';
import { TelegramPreview, TelegramHistory } from '../../../components/TelegramPreview';
import { confirmDestructive } from '../../../lib/confirm';
import {
  Badge,
  Body,
  Button,
  Card,
  Checkbox,
  ChipGroup,
  EmptyState,
  ErrorBanner,
  ErrorView,
  Field,
  Heading,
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
  const queryClient = useQueryClient();
  const settingsKey = ['telegram', userId, 'settings'] as const;
  const targetsKey = [...settingsKey, 'targets'] as const;
  const [chatId, setChatId] = useState('');
  const [label, setLabel] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [section, setSection] = useState('settings');
  const [formError, setFormError] = useState<string | null>(null);

  const targetsQuery = useQuery({
    queryKey: targetsKey,
    queryFn: () => api.telegram.listTargets(),
  });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: targetsKey });

  const createMutation = useMutation({
    mutationFn: () =>
      api.telegram.createTarget({
        telegram_chat_id: chatId.trim(),
        telegram_label: label.trim() || null,
        is_default: isDefault,
      }),
    onSuccess: () => {
      setChatId('');
      setLabel('');
      setIsDefault(false);
      setFormError(null);
      void invalidate();
    },
    onError: (err) => setFormError(friendlyErrorText(err)),
  });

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
  const onCreate = () => {
    if (!chatId.trim()) {
      setFormError('chat ID를 입력하세요.');
      return;
    }
    createMutation.mutate();
  };

  const onDelete = (t: TelegramTarget) => {
    confirmDestructive({
      title: 'Telegram 연결 해제',
      message: `"${t.telegram_label ?? t.telegram_chat_id}" 연결을 해제할까요? 이 chat으로는 더 이상 알림이 가지 않습니다.`,
      confirmLabel: '해제',
      onConfirm: () => deleteMutation.mutate(t.id),
    });
  };

  const busy =
    test.isPending ||
    createMutation.isPending ||
    verifyMutation.isPending ||
    defaultMutation.isPending ||
    deleteMutation.isPending;

  return (
    <Screen hasHeader>
      <View className="gap-5 py-2">
        <View className="gap-1">
          <Heading>Telegram 알림</Heading>
          <ChipGroup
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
        <View style={{ display: section === 'settings' ? 'flex' : 'none' }} className="gap-5">
          <TelegramPreferencesCard userId={userId} targets={targetsQuery.data ?? []} />
          <Body>
            Pinvi 봇을 대화방에 추가하고 Chat ID를 등록하세요. 그룹이나 채널에서는 다른 사람도
            알림을 볼 수 있습니다.
          </Body>
          <Card className="gap-3">
            <Subheading>새 대상 연결</Subheading>
            <ErrorBanner message={formError} />
            <Field
              label="Chat ID"
              value={chatId}
              onChangeText={setChatId}
              autoCapitalize="none"
              keyboardType="numbers-and-punctuation"
              maxLength={64}
              placeholder="예: -1001234567890 또는 123456789"
            />
            <Field
              label="별칭 (선택)"
              value={label}
              onChangeText={setLabel}
              maxLength={80}
              placeholder="예: 가족 여행방"
            />
            <Checkbox checked={isDefault} onToggle={setIsDefault} label="기본 대상으로 설정" />
            <Button
              disabled={busy}
              label="연결"
              onPress={onCreate}
              loading={createMutation.isPending}
            />
          </Card>

          {targetsQuery.isPending ? (
            <Loading />
          ) : targetsQuery.isError ? (
            <ErrorView
              message={friendlyErrorText(targetsQuery.error)}
              onRetry={() => targetsQuery.refetch()}
            />
          ) : targetsQuery.data.length === 0 ? (
            <EmptyState
              title="연결된 대상이 없습니다"
              description="위에서 chat ID를 등록해 보세요."
            />
          ) : (
            <View className="gap-3">
              {targetsQuery.data.map((t) => (
                <Card key={t.id} className="gap-2">
                  <View className="flex-row items-start justify-between gap-2">
                    <Subheading className="flex-1">
                      {t.telegram_label ?? t.telegram_chat_id}
                    </Subheading>
                    <View className="flex-row gap-1.5">
                      {t.is_default ? <Badge label="기본" /> : null}
                      <Badge label={statusOf(t)} />
                    </View>
                  </View>
                  <Muted>
                    {t.telegram_chat_id}
                    {t.title_snapshot ? ` · ${t.title_snapshot}` : ''}
                    {t.telegram_chat_type ? ` · ${t.telegram_chat_type}` : ''}
                    {t.telegram_message_thread_id && ' · 주제 ' + t.telegram_message_thread_id}
                    {t.last_send_status?.startsWith('failed') && ' · 최근 발송 실패'}
                  </Muted>
                  {t.is_enabled && t.last_verified_at && (
                    <Button
                      label="테스트 전송"
                      variant="secondary"
                      disabled={busy}
                      onPress={() =>
                        Alert.alert(
                          '테스트 메시지를 보낼까요?',
                          t.telegram_label || t.title_snapshot || t.telegram_chat_id,
                          [
                            { text: '취소', style: 'cancel' },
                            { text: '전송', onPress: () => test.mutate(t.id) },
                          ],
                        )
                      }
                    />
                  )}
                  {!t.is_default && t.is_enabled && t.last_verified_at && (
                    <Button
                      label="기본으로 지정"
                      variant="secondary"
                      disabled={busy}
                      loading={defaultMutation.isPending && defaultMutation.variables === t.id}
                      onPress={() =>
                        Alert.alert(
                          '기본 대화방을 바꿀까요?',
                          `${t.telegram_label ?? t.title_snapshot ?? t.telegram_chat_id}에서 여행 생성과 동행 초대 알림을 받습니다. 그룹이나 채널에서는 다른 사람도 볼 수 있습니다.`,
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
                      label="재검증"
                      variant="secondary"
                      className="flex-1"
                      loading={verifyMutation.isPending && verifyMutation.variables === t.id}
                      disabled={busy}
                      onPress={() => verifyMutation.mutate(t.id)}
                    />
                    <Button
                      label="삭제"
                      variant="danger"
                      className="flex-1"
                      loading={deleteMutation.isPending && deleteMutation.variables === t.id}
                      disabled={busy}
                      onPress={() => onDelete(t)}
                    />
                  </View>
                </Card>
              ))}
            </View>
          )}
        </View>
      </View>
    </Screen>
  );
}
