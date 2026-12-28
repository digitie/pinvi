import { Download, PencilLine } from 'lucide-react-native';
import { TripToolButton, TripToolCell } from '../../../../components/TripToolButton';
import { TripAttachments } from '../../../../components/TripAttachments';
import { TripDayWeatherSummary } from '../../../../components/TripDayWeatherSummary';
import { TripActions } from '../../../../components/TripActions';
import { TripOutput } from '../../../../components/TripOutput';
import { DayOptimize } from '../../../../components/DayOptimize';
import type { TripView } from '@pinvi/schemas';
import { useMemo, useState } from 'react';
import { ChipButton, ChipStrip } from '../../../../components/ChipStrip';
import { ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { ScreenArea } from '../../../../components/ScreenArea';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@pinvi/api-client';
import {
  friendlyErrorText,
  plannedFeatureIds,
  placeWeatherCards,
  tripDaysToMapPoints,
} from '@pinvi/domain';
import { api } from '../../../../lib/api';
import { useAuth } from '../../../../lib/auth';
import { useTripMapLinking } from '../../../../lib/useTripMapLinking';
import { useTripTransport } from '../../../../lib/useTripTransport';
import { useVWorldToken } from '../../../../lib/vworldToken';
import {
  Badge,
  Body,
  Card,
  ErrorView,
  Heading,
  Loading,
  Muted,
  Screen,
} from '../../../../components/ui';
import { TripDayHeader } from '../../../../components/TripDayHeader';
import { TripMapPanel } from '../../../../components/TripMap';
import { TripPoiRow } from '../../../../components/TripPoiRow';
import { OwnerSharing } from '../../../../components/OwnerSharing';
import { TripComments } from '../../../../components/TripComments';
import { TripLive } from '../../../../components/TripLive';
import { invitePath, validSegment, roleLabels, tripAccess } from '../../../../lib/invites';
import { LeaveTrip } from '../../../../components/LeaveTrip';
import { PlaceSheet } from '../../../../components/PlaceSheet';

const STATUS_LABELS: Record<string, string> = {
  draft: '초안',
  planned: '계획됨',
  in_progress: '진행 중',
  completed: '완료',
  archived: '보관',
};

/** 지도 높이 — 화면의 절반(소유자: 지도 비중을 크게), 목록이 쓸 자리는 남긴다. */
function tripMapHeight(windowHeight: number): number {
  return Math.round(Math.min(560, Math.max(240, windowHeight * 0.5)));
}

function findSheetPlace(days: TripView['days'] | undefined, id: string | null) {
  if (id && days)
    for (const day of days) {
      const poi = day.pois.find((item) => item.poi_id === id);
      if (poi) return { poi, date: day.effective_date ?? day.date ?? null };
    }
  return null;
}

function dateRange(start: string | null, end: string | null): string {
  if (!start && !end) return '날짜 미정';
  if (start && end) return start === end ? start : `${start} ~ ${end}`;
  return start ?? end ?? '';
}

/**
 * 여행 상세 — 웹 `(app)/trips/[tripId]` 대응(읽기). 위에 여행 지도, 아래에 일자별 POI + 공유 링크.
 *
 * 지도는 스크롤 밖에 고정해 지도 끌기와 목록 스크롤이 겹치지 않는다. 목록에서 장소를 누르면 지도가 그
 * 장소로 가고, 지도에서 장소를 누르면 목록의 그 줄이 강조되며 보이는 곳까지 스크롤된다.
 */
export default function TripDetailScreen() {
  const { tripId, invite } = useLocalSearchParams<{ tripId: string; invite?: string }>();
  if (validSegment(tripId) && validSegment(invite)) {
    return <Redirect href={invitePath({ tripId, invite })} />;
  }
  return <TripDetail key={tripId} tripId={tripId} />;
}

function TripDetail({ tripId }: { tripId: string }) {
  const tripQuery = useQuery({
    queryKey: queryKeys.trips.detail(tripId),
    queryFn: () => api.trips.get(tripId),
    enabled: Boolean(tripId),
    staleTime: 0,
  });

  if (tripQuery.isLoading || (tripQuery.isFetching && !tripQuery.isFetchedAfterMount)) {
    return (
      <Screen scroll={false}>
        <Loading />
      </Screen>
    );
  }
  if (tripQuery.isError || !tripQuery.data) {
    return (
      <Screen>
        <ErrorView
          message={friendlyErrorText(tripQuery.error)}
          onRetry={() => tripQuery.refetch()}
        />
      </Screen>
    );
  }

  return <TripContent tripId={tripId} view={tripQuery.data} />;
}

function TripContent({ tripId, view }: { tripId: string; view: TripView }) {
  const windowSize = useWindowDimensions();
  const days = view.days;
  const [dayIndex, setDayIndex] = useState<number | null>(null);
  const chosen = days.find((day) => day.day_index === dayIndex);
  const points = useMemo(() => tripDaysToMapPoints(chosen ? [chosen] : days), [chosen, days]);
  const savedFeatures = useMemo(() => plannedFeatureIds(chosen ? [chosen] : days), [chosen, days]);
  const ordinals = useMemo(
    () => (chosen ? new Map(chosen.pois.map((poi, i) => [poi.poi_id, i + 1])) : undefined),
    [chosen],
  );
  // 마커 이름 옆 날씨의 일자 카드(여행 응답에 이미 있다 — 새 요청 없음).
  const dayWeatherCards = useMemo(() => placeWeatherCards(days), [days]);
  const transport = useTripTransport({ active: true, points });

  const linking = useTripMapLinking(points);
  const { user } = useAuth();
  // 읽기 전용 장소 정보 시트 — 지도 마커나 목록 줄의 '정보' 버튼으로 연다.
  const [sheetPoiId, setSheetPoiId] = useState<string | null>(null);
  const sheet = findSheetPlace(days, sheetPoiId);
  const vworldToken = useVWorldToken();

  const access = tripAccess(view, user?.user_id);
  const { owner, mine, editable } = access;
  const visibleDays = chosen ? [chosen] : days;
  return (
    <ScreenArea edges={['bottom']}>
      <TripMapPanel
        savedFeatures={savedFeatures}
        ordinals={ordinals}
        points={points}
        selectedPoiId={linking.selectedPoiId}
        focus={linking.focus}
        onSelectPoi={(poiId) => {
          linking.selectFromMap(poiId);
          setSheetPoiId(poiId);
        }}
        transport={transport}
        vworldToken={vworldToken}
        collapsed={linking.mapCollapsed}
        onToggleCollapsed={linking.toggleMap}
        width={windowSize.width}
        height={tripMapHeight(windowSize.height)}
        tripId={tripId}
        dayWeatherCards={dayWeatherCards}
      />
      <DaySelector
        days={days}
        selected={chosen?.day_index}
        onSelect={(next) => {
          setDayIndex(next);
          linking.showDay();
        }}
      />
      <ScrollView
        ref={linking.scrollRef}
        className="flex-1"
        contentContainerClassName="flex-grow"
        keyboardShouldPersistTaps="handled"
      >
        <View ref={linking.contentRef} className="gap-5 px-6 py-4">
          <TripHeader
            tripId={tripId}
            view={view}
            access={access}
            dayIndex={chosen?.day_index ?? null}
          />
          {days.length === 0 ? (
            <Muted>아직 일정이 없습니다.</Muted>
          ) : (
            visibleDays.map((day) => (
              <Card key={day.day_index} className="gap-3">
                <TripDayHeader day={day} />
                <TripDayWeatherSummary tripId={tripId} day={day} canEdit={editable} />
                <TripAttachments
                  tripId={tripId}
                  dayIndex={day.day_index}
                  title={day.day_index + '일차 파일'}
                  readOnly={!editable}
                />
                {editable ? (
                  <DayOptimize tripId={tripId} dayIndex={day.day_index} pois={day.pois} />
                ) : null}
                {day.pois.length === 0 ? (
                  <Muted>이 날의 장소가 없습니다.</Muted>
                ) : (
                  <View className="gap-2.5">
                    {day.pois.map((poi) => (
                      <View key={poi.poi_id}>
                        <TripPoiRow
                          ordinal={ordinals?.get(poi.poi_id)}
                          poi={poi}
                          point={linking.pointById.get(poi.poi_id)}
                          selected={poi.poi_id === linking.selectedPoiId}
                          onPress={linking.selectFromList}
                          registerRow={linking.registerRow}
                          weatherTripId={tripId}
                          onInfo={setSheetPoiId}
                        />
                        {(linking.selectedPoiId === poi.poi_id || !!poi.attachment_count) && (
                          <TripAttachments
                            tripId={tripId}
                            poiId={poi.poi_id}
                            knownCount={poi.attachment_count}
                            title={(poi.title || '장소') + ' 파일'}
                            readOnly={!editable}
                          />
                        )}
                      </View>
                    ))}
                  </View>
                )}
              </Card>
            ))
          )}

          {owner ? (
            <OwnerSharing key={'owner:' + user?.user_id} tripId={tripId} view={view} />
          ) : mine ? (
            <LeaveTrip tripId={tripId} />
          ) : null}
          {user && (owner || mine) && (
            <TripComments
              key={'comments:' + user.user_id}
              tripId={tripId}
              viewer={user.user_id}
              owner={view.trip.owner_user_id}
            />
          )}
        </View>
      </ScrollView>
      {sheet ? (
        <PlaceSheet
          key={sheet.poi.poi_id}
          tripId={tripId}
          poi={sheet.poi}
          visitDate={sheet.date}
          coord={
            linking.pointById.get(sheet.poi.poi_id)
              ? {
                  lon: linking.pointById.get(sheet.poi.poi_id)!.lon,
                  lat: linking.pointById.get(sheet.poi.poi_id)!.lat,
                }
              : null
          }
          canEdit={editable}
          onClose={() => setSheetPoiId(null)}
        />
      ) : null}
    </ScreenArea>
  );
}

function TripHeader({
  tripId,
  view,
  access,
  dayIndex,
}: {
  tripId: string;
  view: TripView;
  access: ReturnType<typeof tripAccess>;
  dayIndex: number | null;
}) {
  const { user, status } = useAuth();
  const memberId =
    status === 'authenticated' && (access.owner || access.mine) ? user?.user_id : undefined;
  return (
    <View className="gap-3">
      <TripSummary view={view} access={access} />
      <View testID="trip-detail-tools" className="gap-2">
        <TripTools view={view} editable={access.editable} />
        {memberId && <TripActions tripId={tripId} userId={memberId} access={access} />}
        <TripAttachments tripId={tripId} title="여행 파일" readOnly={!access.editable} />
      </View>
      {memberId && (
        <TripLive
          key={'live:' + memberId}
          tripId={tripId}
          day={dayIndex}
          userId={memberId}
          members={view.companions}
        />
      )}
    </View>
  );
}

function TripSummary({ view, access }: { view: TripView; access: ReturnType<typeof tripAccess> }) {
  const { trip, broken_feature_count } = view;
  const { owner, mine } = access;
  return (
    <View className="gap-2">
      <Heading>{trip.title}</Heading>
      <Muted>{dateRange(trip.start_date, trip.end_date)}</Muted>
      {trip.description ? <Body>{trip.description}</Body> : null}
      <View className="flex-row flex-wrap gap-2 pt-1">
        <Badge label={STATUS_LABELS[trip.status] ?? trip.status} />
        {owner ? (
          <Badge label="소유자" />
        ) : mine ? (
          <Badge label={'동행 · ' + roleLabels[mine.role]} />
        ) : null}
        {broken_feature_count > 0 ? (
          <Badge label={`정보 사용 불가 ${broken_feature_count}`} />
        ) : null}
      </View>
    </View>
  );
}

function TripTools({ view, editable }: { view: TripView; editable: boolean }) {
  const router = useRouter();
  return (
    <View className="flex-row flex-wrap gap-2">
      {editable ? (
        <TripToolCell>
          <TripToolButton
            primary
            icon={PencilLine}
            label="편집"
            onPress={() => router.push(`/trips/${view.trip.trip_id}/edit`)}
          />
        </TripToolCell>
      ) : null}
      <TripOutput
        view={view}
        renderTrigger={(open) => (
          <TripToolCell>
            <TripToolButton icon={Download} label="여행 내보내기" onPress={open} />
          </TripToolCell>
        )}
      />
    </View>
  );
}

function DaySelector({
  days,
  selected,
  onSelect,
}: {
  days: TripView['days'];
  selected?: number;
  onSelect: (index: number | null) => void;
}) {
  return days.length > 0 ? (
    <View className="px-4 py-2">
      <ChipStrip>
        {[null, ...days].map((day) => {
          const active = selected === day?.day_index;
          return (
            <ChipButton
              key={day?.day_index ?? 'all'}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => {
                onSelect(day?.day_index ?? null);
              }}
              className={`min-h-11 justify-center rounded-full border px-4 ${active ? 'bg-primary border-primary' : 'bg-canvas border-hairline'}`}
            >
              <Text className={active ? 'text-white' : 'text-body'}>
                {day ? 'Day ' + day.day_index + (day.date ? ' · ' + day.date : '') : '전체'}
              </Text>
            </ChipButton>
          );
        })}
      </ChipStrip>
    </View>
  ) : null;
}
