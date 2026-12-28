import { useIsFocused } from 'expo-router';
import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import type { TelegramNotification, TelegramTarget } from '@pinvi/schemas';
import { friendlyErrorText } from '@pinvi/domain';
import { api } from '../lib/api';
import { chatName } from './TelegramTargetLabel';
import { Body, Button, ErrorView, Loading, Muted, Subheading } from './ui';
const categories: Record<string, string> = {
  itinerary: '일정 보내기',
  planning_error: '예약 알림 실패',
  daily_brief: '일간 브리프',
  weekly_summary: '주간 요약',
  weather_alert: '기상 특보 발표',
  weather_alert_error: '기상 특보 확인 실패',
};
const statuses = {
  pending: '대기 중',
  sent: '전송 완료',
  skipped: '전송 생략',
  failed: '전송 실패',
};
const dateFormat = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  dateStyle: 'short',
  timeStyle: 'short',
});

export function TelegramHistory({
  userId,
  targets,
}: {
  userId: string;
  targets: TelegramTarget[];
}) {
  const history = useTelegramHistory(userId);
  return (
    <View className="gap-3">
      <Subheading>최근 발송 내역</Subheading>
      <Button
        label="새로고침"
        variant="secondary"
        loading={history.isFetching}
        onPress={() => history.refetch()}
      />
      {history.isPending ? (
        <Loading />
      ) : history.isError ? (
        <ErrorView message={friendlyErrorText(history.error)} />
      ) : history.data.length === 0 ? (
        <Muted>발송 내역이 없습니다.</Muted>
      ) : (
        history.data.map((row) => <TelegramHistoryRow key={row.id} row={row} targets={targets} />)
      )}
    </View>
  );
}

export function useTelegramHistory(userId: string, enabled = true) {
  const focused = useIsFocused();
  return useQuery({
    queryKey: ['telegram', userId, 'notifications'],
    queryFn: () => api.telegram.notifications(),
    enabled: enabled && focused,
    staleTime: 0,
    refetchInterval: (query) =>
      enabled &&
      focused &&
      query.state.data?.some((row) => row.deliveries.some((d) => d.status === 'pending'))
        ? 5000
        : false,
  });
}
export function TelegramHistoryRow({
  row,
  targets,
  onSettings,
}: {
  row: TelegramNotification;
  targets: TelegramTarget[];
  onSettings?: () => void;
}) {
  const failed =
    !!row.error_code ||
    !!row.error_message ||
    row.deliveries.some((item) => item.status === 'failed');
  return (
    <View className="rounded-pv-control gap-2 bg-surface-soft p-4">
      <Subheading>{categories[row.category] ?? '알림'}</Subheading>
      <Muted>Telegram · {dateFormat.format(new Date(row.created_at))} (KST)</Muted>
      {row.error_message && <Muted>{row.error_message}</Muted>}
      {!row.deliveries.length && !row.error_message && <Muted>발송 대상 없음</Muted>}
      {row.deliveries.map((d) => {
        const target = targets.find((t) => t.id === d.target_id);
        return (
          <View
            key={d.id}
            className={d.status === 'failed' ? 'rounded-pv-label bg-error-bg p-3' : 'gap-1'}
          >
            <Body>
              {target ? chatName(target) : '대상 정보 없음'} · {statuses[d.status]}
            </Body>
            <Muted>
              {d.sent_chunks}/{d.total_chunks}건 · 시도 {d.attempts}회
            </Muted>
            {d.status === 'pending' && d.retry_at && (
              <Muted>재시도 예정 {dateFormat.format(new Date(d.retry_at))} (KST)</Muted>
            )}
            {d.error_message && <Muted>{d.error_message}</Muted>}
          </View>
        );
      })}
      {failed && onSettings && (
        <Button label="대화방 설정" variant="secondary" onPress={onSettings} />
      )}
    </View>
  );
}
