import { useState } from 'react';
import { View } from 'react-native';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { TelegramTarget, TripResponse } from '@pinvi/schemas';
import { friendlyErrorText } from '@pinvi/domain';
import { api } from '../lib/api';
import { Body, Button, Card, ChipGroup, ErrorView, Loading, Muted, Subheading } from './ui';

export function TelegramPreview() {
  const [trip, setTrip] = useState<TripResponse>();
  const trips = useInfiniteQuery({
    queryKey: ['telegram', 'ownedTrips'],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      api.trips.listPage({ scope: 'owned', bucket: 'all', limit: 20, cursor: pageParam }),
    getNextPageParam: (page) => (page.has_more ? page.cursor : undefined),
    enabled: !trip,
  });
  if (trip)
    return (
      <Card className="gap-3">
        <Subheading>{trip.title}</Subheading>
        <Button variant="secondary" label="다른 여행 선택" onPress={() => setTrip(undefined)} />
        <Muted>미리보기만 표시하며 메시지를 발송하지 않습니다.</Muted>
        <TripRecipients tripId={trip.trip_id} />
        <Itinerary key={trip.trip_id} tripId={trip.trip_id} />
      </Card>
    );
  const items = trips.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <Card className="gap-3">
      <Subheading>여행 일정 미리보기</Subheading>
      <Muted>내가 만든 여행을 선택하세요. 메시지는 발송되지 않습니다.</Muted>
      {trips.isPending ? (
        <Loading />
      ) : trips.isError ? (
        <ErrorView message={friendlyErrorText(trips.error)} onRetry={() => trips.refetch()} />
      ) : !items.length ? (
        <Muted>내가 만든 여행이 없습니다.</Muted>
      ) : (
        items.map((item) => (
          <Button
            key={item.trip_id}
            variant="secondary"
            label={[item.title, item.start_date].filter(Boolean).join(' · ')}
            onPress={() => setTrip(item)}
          />
        ))
      )}
      {trips.hasNextPage && (
        <Button
          label="여행 더 보기"
          loading={trips.isFetchingNextPage}
          onPress={() => trips.fetchNextPage()}
        />
      )}
    </Card>
  );
}

function TripRecipients({ tripId }: { tripId: string }) {
  const linked = useQuery({
    queryKey: ['telegram', 'tripTargets', tripId],
    queryFn: () => api.telegram.listTripTargets(tripId),
    staleTime: 0,
  });
  if (linked.isPending) return <Loading />;
  if (linked.isError)
    return <ErrorView message={friendlyErrorText(linked.error)} onRetry={() => linked.refetch()} />;
  const recipients = linked.data.filter((t) => t.is_enabled && t.last_verified_at);
  if (!recipients.length) return <Muted>이 여행에 연결된 검증된 대화방이 없습니다.</Muted>;
  return (
    <Muted>
      수신 대상 {recipients.length}곳 ·{' '}
      {recipients.map((t) => t.telegram_label || t.title_snapshot || t.telegram_chat_id).join(', ')}
    </Muted>
  );
}

function Itinerary({ tripId }: { tripId: string }) {
  const [day, setDay] = useState<number>();
  const [indexes, setIndexes] = useState<number[]>([]);
  const preview = useQuery({
    queryKey: ['telegram', 'preview', tripId, day],
    queryFn: ({ signal }) => api.telegram.previewItinerary(tripId, day, { signal }),
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
  const days = preview.data?.day_indexes ?? indexes;
  return (
    <>
      <ChipGroup
        label="미리볼 일정"
        value={day === undefined ? 'all' : String(day)}
        options={[
          { value: 'all', label: '여행 전체' },
          ...days.map((index) => ({ value: String(index), label: index + '일차' })),
        ]}
        onChange={(next) => {
          setIndexes(days);
          setDay(next === 'all' ? undefined : Number(next));
        }}
      />
      {preview.isFetching || preview.isPending ? (
        <Loading />
      ) : preview.isError ? (
        <ErrorView message={friendlyErrorText(preview.error)} onRetry={() => preview.refetch()} />
      ) : !days.length || (day !== undefined && !days.includes(day)) ? (
        <Muted>보낼 일정이 없습니다.</Muted>
      ) : (
        <Body>{preview.data.message}</Body>
      )}
    </>
  );
}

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

export function TelegramHistory({ targets }: { targets: TelegramTarget[] }) {
  const history = useQuery({
    queryKey: ['telegram', 'notifications'],
    queryFn: () => api.telegram.notifications(),
    refetchInterval: (query) =>
      query.state.data?.some((row) => row.deliveries.some((d) => d.status === 'pending'))
        ? 5000
        : false,
  });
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
        history.data.map((row) => (
          <Card key={row.id} className="gap-2">
            <Body>{categories[row.category] ?? '알림'}</Body>
            <Muted>{dateFormat.format(new Date(row.created_at))} (KST)</Muted>
            {row.error_message && <Muted>{row.error_message}</Muted>}
            {!row.deliveries.length && !row.error_message && <Muted>발송 대상 없음</Muted>}
            {row.deliveries.map((d) => {
              const target = targets.find((t) => t.id === d.target_id);
              return (
                <View key={d.id}>
                  <Body>
                    {target?.telegram_label ||
                      target?.title_snapshot ||
                      target?.telegram_chat_id ||
                      '대상 정보 없음'}{' '}
                    · {statuses[d.status]}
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
          </Card>
        ))
      )}
    </View>
  );
}
