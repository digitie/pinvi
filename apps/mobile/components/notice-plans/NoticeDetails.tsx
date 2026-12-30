import { useState, type ReactNode } from 'react';
import { Linking, View } from 'react-native';
import { Alert } from '../../lib/alert';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@pinvi/api-client';
import {
  curatedToPlace,
  eventToPlace,
  formatEventPeriod,
  formatNearDistance,
  friendlyErrorText,
  noticePickLimit,
  noticeStatusLabel,
  type AddablePlace,
} from '@pinvi/domain';
import type { NoticePlan, NoticePlanEventPick, NoticePlanCuratedPick } from '@pinvi/schemas';
import { api } from '../../lib/api';
import { AddToItinerary } from '../AddMapPlace';
import { Body, Button, Card, ErrorView, Loading, Muted, Subheading } from '../ui';

export function NoticeDetails({ id, copy }: { id: string; copy: (plan: NoticePlan) => void }) {
  const detail = useQuery({
    queryKey: queryKeys.noticePlans.detail(id),
    queryFn: () => api.noticePlans.get(id),
  });
  if (detail.isPending) return <Loading />;
  if (detail.isError)
    return <ErrorView message={friendlyErrorText(detail.error)} onRetry={() => detail.refetch()} />;
  const plan = detail.data;
  return (
    <>
      <Muted>
        {[plan.destination, plan.source_name, formatEventPeriod(plan.starts_on, plan.ends_on)]
          .filter(Boolean)
          .join(' · ')}
      </Muted>
      {plan.summary && <Body>{plan.summary}</Body>}
      <Subheading>추천 일정 · 장소 {plan.pois.length}곳</Subheading>
      {plan.pois.map((poi) => {
        const snapshot = poi.feature_snapshot;
        const title = [snapshot.name, snapshot.title, poi.feature_id].find(
          (text): text is string => typeof text === 'string' && !!text.trim(),
        );
        return (
          <Card key={poi.notice_poi_id} className="gap-1">
            <Body>
              {poi.day_index}일차 · {title ?? '장소'}
            </Body>
            {poi.memo && <Muted>{poi.memo}</Muted>}
            {poi.budget_amount != null && (
              <Muted>
                예산 {poi.budget_amount} {poi.currency}
              </Muted>
            )}
          </Card>
        );
      })}
      <Button label="내 여행으로 복사" disabled={!plan.pois.length} onPress={() => copy(plan)} />
      <Highlights id={id} />
    </>
  );
}

function Highlights({ id }: { id: string }) {
  const query = useQuery({
    queryKey: [...queryKeys.noticePlans.detail(id), 'highlights'],
    queryFn: ({ signal }) => api.noticePlans.highlights(id, { signal }),
    retry: false,
  });
  if (query.isPending) return <Loading />;
  if (query.isError)
    return <ErrorView message={friendlyErrorText(query.error)} onRetry={() => query.refetch()} />;
  const data = query.data;
  return (
    <>
      <Subheading>주변 축제·큐레이션</Subheading>
      <Muted>
        {data.window_basis === 'plan' ? '여행 기간' : '앞으로 30일'} ·{' '}
        {formatEventPeriod(data.window_start, data.window_end)} ·{' '}
        {data.region_scope === 'sido' ? '같은 시도' : '전국'}
      </Muted>
      <Section
        title="기간 중 축제·행사"
        unavailable={data.unavailable.includes('events')}
        rows={data.events.map((event) => (
          <EventItem key={event.feature_id} event={event} />
        ))}
      />
      <Section
        title="주변 큐레이션"
        unavailable={data.unavailable.includes('curated')}
        rows={data.curated.map((item) => (
          <CuratedItem key={item.feature_id} item={item} />
        ))}
      />
      {data.unavailable.length > 0 && (
        <Button label="주변 정보 다시 시도" variant="secondary" onPress={() => query.refetch()} />
      )}
    </>
  );
}

function Section({
  title,
  unavailable,
  rows,
}: {
  title: string;
  unavailable: boolean;
  rows: ReactNode[];
}) {
  const [expanded, setExpanded] = useState(false);
  const more = rows.length - noticePickLimit;
  return (
    <View className="gap-2">
      <Subheading>{title}</Subheading>
      {unavailable ? (
        <Muted>지금은 불러올 수 없습니다.</Muted>
      ) : !rows.length ? (
        <Muted>표시할 정보가 없습니다.</Muted>
      ) : (
        <>
          {expanded ? rows : rows.slice(0, noticePickLimit)}
          {more > 0 && (
            <Button
              label={expanded ? '접기' : more + '곳 더 보기'}
              variant="secondary"
              onPress={() => setExpanded(!expanded)}
            />
          )}
        </>
      )}
    </View>
  );
}

function AddPick({ place }: { place: AddablePlace | null }) {
  if (!place) return null;
  return (
    <AddToItinerary
      item={{
        ...place,
        coord: { lon: place.lon, lat: place.lat },
        marker_color: place.marker_color ?? null,
        marker_icon: place.marker_icon ?? null,
        preferredDate: place.preferred_date,
      }}
    />
  );
}

function EventItem({ event }: { event: NoticePlanEventPick }) {
  const url = event.homepage_url;
  return (
    <Card className="gap-2">
      <Body>{[event.name, noticeStatusLabel[event.status]].filter(Boolean).join(' · ')}</Body>
      <Muted>
        {[
          formatEventPeriod(event.start_date, event.end_date),
          event.venue_name ?? event.address,
          formatNearDistance(event.distance_m),
        ]
          .filter(Boolean)
          .join(' · ')}
      </Muted>
      {event.summary && <Body>{event.summary}</Body>}
      {url && /^https?:\/\//i.test(url) && (
        <Button
          label="홈페이지"
          variant="secondary"
          onPress={() =>
            void Linking.openURL(url).catch(() => Alert.alert('홈페이지를 열 수 없습니다.'))
          }
        />
      )}
      <AddPick place={eventToPlace(event)} />
    </Card>
  );
}

function CuratedItem({ item }: { item: NoticePlanCuratedPick }) {
  const summary = item.themes.find((theme) => theme.summary)?.summary;
  return (
    <Card className="gap-2">
      <Body>{item.name}</Body>
      <Muted>
        {item.themes
          .map((theme) => [theme.collection_title, theme.edition_key].filter(Boolean).join(' '))
          .join(' · ')}
      </Muted>
      <Muted>
        {[item.address ?? '주소 미상', formatNearDistance(item.distance_m)]
          .filter(Boolean)
          .join(' · ')}
      </Muted>
      {summary && <Body>{summary}</Body>}
      <AddPick place={curatedToPlace(item)} />
    </Card>
  );
}
