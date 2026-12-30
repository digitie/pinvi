import { TelegramTripTargets } from './TelegramTripTargets';
import { chatName } from './TelegramTargetLabel';
import { useTelegramDelivery } from '../lib/useTelegramDelivery';
import { canReceive, telegramDeliveryScope } from '@pinvi/domain';
import { useState } from 'react';

import { View } from 'react-native';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { TelegramTarget, TripResponse } from '@pinvi/schemas';
import { friendlyErrorText } from '@pinvi/domain';
import { api } from '../lib/api';
import { Body, Button, Card, ChipGroup, ErrorView, Loading, Muted, Subheading } from './ui';

type TripScope = { userId: string; tripId: string };

export function TelegramPreview({ userId }: { userId: string }) {
  const [trip, setTrip] = useState<TripResponse>();
  const trips = useInfiniteQuery({
    queryKey: ['telegram', userId, 'ownedTrips'],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      api.trips.listPage({ scope: 'owned', bucket: 'all', limit: 20, cursor: pageParam }),
    getNextPageParam: (page) => (page.has_more ? page.cursor : undefined),
    enabled: !trip,
  });
  if (trip)
    return (
      <View className="gap-4">
        <View className="gap-2 rounded-pv-highlight bg-success-bg p-4">
          <Subheading>{trip.title}</Subheading>
          <Button variant="secondary" label="다른 여행 선택" onPress={() => setTrip(undefined)} />
          <Muted>보낼 일정과 수신 대화방을 확인하세요.</Muted>
        </View>
        <TelegramTripTargets userId={userId} tripId={trip.trip_id} />
        <TripRecipients userId={userId} tripId={trip.trip_id} />
        <Itinerary userId={userId} key={trip.trip_id} tripId={trip.trip_id} />
      </View>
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
          variant="secondary"
          loading={trips.isFetchingNextPage}
          onPress={() => trips.fetchNextPage()}
        />
      )}
    </Card>
  );
}

function useLinked({ userId, tripId }: TripScope) {
  return useQuery({
    queryKey: ['telegram', userId, 'tripTargets', tripId],
    queryFn: () => api.telegram.listTripTargets(tripId),
    staleTime: 0,
  });
}
function TripRecipients(props: TripScope) {
  const linked = useLinked(props);
  if (linked.isPending) return <Loading />;
  if (linked.isError)
    return <ErrorView message={friendlyErrorText(linked.error)} onRetry={() => linked.refetch()} />;
  const recipients = linked.data.filter(canReceive);
  if (!recipients.length) return <Muted>이 여행에 연결된 검증된 대화방이 없습니다.</Muted>;
  return (
    <Muted className="rounded-pv-control bg-success-bg p-3 text-success-text">
      수신 대상 {recipients.length}곳 · {recipients.map(chatName).join(', ')}
    </Muted>
  );
}

function Itinerary({ userId, tripId }: TripScope) {
  const [day, setDay] = useState<number>();
  const [indexes, setIndexes] = useState<number[]>([]);
  const preview = useQuery({
    queryKey: ['telegram', userId, 'preview', tripId, day],
    queryFn: ({ signal }) => api.telegram.previewItinerary(tripId, day, { signal }),
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
  const days = preview.data?.day_indexes ?? indexes;
  function selectDay(next: number | undefined, available: number[]) {
    setIndexes(available);
    setDay(next);
  }
  if (
    day === undefined &&
    preview.isError &&
    'code' in preview.error &&
    preview.error.code === 'TELEGRAM_MESSAGE_TOO_LARGE'
  ) {
    return <LongItinerary userId={userId} tripId={tripId} onSelect={selectDay} />;
  }
  return (
    <>
      <ItineraryDays days={days} day={day} onSelect={selectDay} />
      {preview.isFetching || preview.isPending ? (
        <Loading />
      ) : preview.isError ? (
        <ErrorView message={friendlyErrorText(preview.error)} onRetry={() => preview.refetch()} />
      ) : !days.length || (day !== undefined && !days.includes(day)) ? (
        <Muted>보낼 일정이 없습니다.</Muted>
      ) : (
        <>
          <View className="rounded-pv-card bg-surface-soft p-4">
            <Body>{preview.data.message}</Body>
          </View>
          {preview.data.content_digest && (
            <SendItinerary
              key={preview.data.content_digest + String(day)}
              userId={userId}
              tripId={tripId}
              day={day}
              digest={preview.data.content_digest}
            />
          )}
        </>
      )}
    </>
  );
}

type SelectDay = (day: number | undefined, indexes: number[]) => void;

// 전체 메시지가 길이 제한을 넘으면 응답에 일차 목록도 없어 여행 상세에서 가져온다.
function LongItinerary({ userId, tripId, onSelect }: TripScope & { onSelect: SelectDay }) {
  const fallback = useQuery({
    queryKey: ['telegram', userId, 'dayIndexes', tripId],
    queryFn: async () => (await api.trips.get(tripId)).days.map((item) => item.day_index),
    retry: false,
    gcTime: 0,
  });
  if (fallback.isPending) return <Loading />;
  if (fallback.isError)
    return (
      <ErrorView message={friendlyErrorText(fallback.error)} onRetry={() => fallback.refetch()} />
    );
  if (!fallback.data.length) return <Muted>보낼 일정이 없습니다.</Muted>;
  return (
    <>
      <ItineraryDays days={fallback.data} day={undefined} onSelect={onSelect} />
      <Muted>전체 일정이 너무 깁니다. 미리볼 일차를 선택하세요.</Muted>
    </>
  );
}

function ItineraryDays({
  days,
  day,
  onSelect,
}: {
  days: number[];
  day: number | undefined;
  onSelect: SelectDay;
}) {
  return (
    <ChipGroup
      label="미리볼 일정"
      value={day === undefined ? 'all' : String(day)}
      options={[
        { value: 'all', label: '여행 전체' },
        ...days.map((index) => ({ value: String(index), label: index + '일차' })),
      ]}
      onChange={(next) => onSelect(next === 'all' ? undefined : Number(next), days)}
    />
  );
}

export { TelegramHistory } from './TelegramHistory';
type SendProps = TripScope & { digest: string; day: number | undefined };

function SendItinerary(props: SendProps) {
  const linked = useLinked(props);
  if (linked.isError || linked.isFetching || !linked.data) return null;
  const recipients = linked.data.filter(canReceive);
  const delivery = telegramDeliveryScope(recipients, props.digest, props.day);
  // 수신자 변경 전 시작한 요청은 기존 범위의 결과만 갱신한다.
  return <DeliveryActions key={delivery.scope} {...props} {...delivery} recipients={recipients} />;
}

function DeliveryActions({
  recipients,
  ...request
}: SendProps & ReturnType<typeof telegramDeliveryScope> & { recipients: TelegramTarget[] }) {
  const delivery = useTelegramDelivery(request);
  if (delivery.status === 'accepted')
    return <Muted>전송 요청을 접수했습니다. 발송 결과에서 확인하세요.</Muted>;
  if (delivery.status === 'pending') return <Muted>전송 요청 중…</Muted>;
  return (
    <>
      {delivery.conflict && <Muted>{delivery.conflict}</Muted>}
      {delivery.status === 'uncertain' && (
        <>
          <Muted>발송 결과를 먼저 확인하세요. 다시 확인하면 같은 요청 번호로 재시도합니다.</Muted>
          {delivery.error && <Muted>{friendlyErrorText(delivery.error)}</Muted>}
        </>
      )}
      {recipients.length > 0 && <ConfirmSend recipients={recipients} submit={delivery.submit} />}
    </>
  );
}

function ConfirmSend({ recipients, submit }: { recipients: TelegramTarget[]; submit: () => void }) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) return <Button label="일정 보내기" onPress={() => setConfirming(true)} />;
  return (
    <>
      <Body>
        {recipients.map(chatName).join(', ')}에 위 일정을 보냅니다. 대화방의 모든 참여자가 볼 수
        있습니다.
      </Body>
      <Button
        label="전송 확인"
        onPress={() => {
          setConfirming(false);
          submit();
        }}
      />
      <Button label="취소" variant="secondary" onPress={() => setConfirming(false)} />
    </>
  );
}
