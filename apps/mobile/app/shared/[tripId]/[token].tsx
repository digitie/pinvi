import { PublicScreen } from '../../../components/PublicScreen';
import { ApiError } from '@pinvi/api-client';
import { TripOutput } from '../../../components/TripOutput';
import { lazy, Suspense, useMemo } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { ScreenArea } from '../../../components/ScreenArea';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  SHARE_VISIBILITY_LABEL,
  friendlyErrorText,
  placeWeatherCards,
  tripDaysToMapPoints,
} from '@pinvi/domain';
import { api } from '../../../lib/api';
import { useTripMapLinking } from '../../../lib/useTripMapLinking';
import { useSharedVWorldToken } from '../../../lib/vworldToken';
import { Badge, Body, Card, Button, Heading, Loading, Muted, Screen } from '../../../components/ui';
import { AlertCheckNotice } from '../../../components/PlaceInfo';
import { TripDayHeader } from '../../../components/TripDayHeader';
import { TripMapPanel } from '../../../components/TripMap';
import { TripPoiRow } from '../../../components/TripPoiRow';

const SharedParticipation = lazy(() => import('../../../components/SharedParticipation'));

/** 지도 높이 — 여행 상세와 같이 화면의 절반, 목록이 쓸 자리는 남긴다. */
function sharedMapHeight(windowHeight: number): number {
  return Math.round(Math.min(560, Math.max(240, windowHeight * 0.5)));
}

function dateRange(start: string | null, end: string | null): string {
  if (!start && !end) return '날짜 미정';
  if (start && end) return start === end ? start : `${start} ~ ${end}`;
  return start ?? end ?? '';
}

/**
 * 익명 공유 뷰 — 웹 `shared/[tripId]/[token]` 대응. 인증 그룹 밖(로그인 불필요).
 * 공유 토큰으로 일정을 조회하고 권한에 따라 로그인 후 참여(`buildShareUrl` 딥링크: `pinvi://shared/:tripId/:token`).
 */
export default function SharedTripScreen() {
  const { tripId, token } = useLocalSearchParams<{ tripId: string; token: string }>();
  const windowSize = useWindowDimensions();

  const sharedQuery = useQuery({
    queryKey: ['shared', tripId, token],
    queryFn: () => api.trips.getShared(tripId, token),
    enabled: Boolean(tripId && token),
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });

  const days = sharedQuery.data?.days;
  const points = useMemo(() => (days ? tripDaysToMapPoints(days) : []), [days]);
  // 마커 이름 옆 날씨는 공유 응답의 일자 카드에서만(장소별 날씨 API는 로그인 필요 — 웹 공유 화면과 같다).
  const dayWeatherCards = useMemo(() => (days ? placeWeatherCards(days) : {}), [days]);
  const linking = useTripMapLinking(points);
  // 지도 키는 이 공유 토큰 범위로만 받는다(모바일은 키를 번들하지 않는다 — ADR-043).
  const vworldToken = useSharedVWorldToken(tripId, token);

  if (sharedQuery.isLoading) {
    return (
      <Screen scroll={false}>
        <Loading />
      </Screen>
    );
  }
  const unavailable =
    sharedQuery.error instanceof ApiError &&
    sharedQuery.error.status >= 400 &&
    sharedQuery.error.status < 500;
  if (unavailable || !sharedQuery.data) {
    return (
      <SharedTripError
        error={sharedQuery.error}
        onRetry={!unavailable && tripId && token ? () => sharedQuery.refetch() : undefined}
      />
    );
  }

  const { trip, broken_feature_count, visibility } = sharedQuery.data;

  return (
    <ScreenArea edges={['top', 'bottom']}>
      {/* 웹 공유 화면과 같이 교통 칩은 없다(`/transport/*`는 로그인 필요, NEAR-027). */}
      <TripMapPanel
        points={points}
        selectedPoiId={linking.selectedPoiId}
        focus={linking.focus}
        onSelectPoi={linking.selectFromMap}
        vworldToken={vworldToken}
        collapsed={linking.mapCollapsed}
        onToggleCollapsed={linking.toggleMap}
        width={windowSize.width}
        height={sharedMapHeight(windowSize.height)}
        dayWeatherCards={dayWeatherCards}
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        ref={linking.scrollRef}
        className="flex-1"
        contentContainerClassName="flex-grow"
      >
        <View ref={linking.contentRef} className="gap-5 px-6 py-4">
          <View className="gap-2">
            <Muted>공유된 여행</Muted>
            <Badge label={SHARE_VISIBILITY_LABEL[visibility]} />
            <Heading>{trip.title}</Heading>
            <Muted>{dateRange(trip.start_date, trip.end_date)}</Muted>
            {trip.description ? <Body>{trip.description}</Body> : null}
            {broken_feature_count > 0 ? (
              <Badge label={`정보 사용 불가 ${broken_feature_count}`} />
            ) : null}
          </View>

          {sharedQuery.isError && (
            <Muted>새 일정을 불러오지 못했습니다. 마지막으로 확인한 일정입니다.</Muted>
          )}
          <TripOutput key={tripId + ':' + token} view={sharedQuery.data} />
          <AlertCheckNotice check={sharedQuery.data.alert_check} />
          <SharedDays days={sharedQuery.data.days} linking={linking} />
          {(visibility === 'comment' || visibility === 'edit') && (
            <Suspense fallback={<Loading />}>
              <SharedParticipation
                key={token + ':' + tripId}
                trip={trip}
                token={token}
                editable={visibility === 'edit'}
                loading={sharedQuery.isFetching}
                reload={async () => {
                  await sharedQuery.refetch({ throwOnError: true });
                }}
              />
            </Suspense>
          )}
        </View>
      </ScrollView>
    </ScreenArea>
  );
}

function SharedTripError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const router = useRouter();
  return (
    <PublicScreen plain>
      <View className="gap-4 border-t-2 border-ink pt-6">
        <Heading>공유 링크를 열 수 없어요</Heading>
        <Body className="text-base">
          {error ? friendlyErrorText(error) : '공유 토큰을 찾을 수 없습니다.'} 링크를 보낸 사람에게
          새 링크를 요청하거나, 내 여행에서 직접 확인해 주세요.
        </Body>
        <View className="flex-row flex-wrap items-center gap-3">
          <Button label="홈으로" onPress={() => router.dismissTo('/')} />
          <Button variant="secondary" label="로그인" onPress={() => router.push('/login')} />
          {onRetry ? <Button label="다시 시도" variant="ghost" onPress={onRetry} /> : null}
        </View>
      </View>
    </PublicScreen>
  );
}

function SharedDays({
  days,
  linking,
}: {
  days: Awaited<ReturnType<typeof api.trips.getShared>>['days'];
  linking: ReturnType<typeof useTripMapLinking>;
}) {
  if (!days.length) return <Muted>아직 일정이 없습니다.</Muted>;
  return days.map((day) => (
    <Card key={day.day_index} className="gap-3">
      <TripDayHeader day={day} />
      {day.pois.length === 0 ? (
        <Muted>이 날의 장소가 없습니다.</Muted>
      ) : (
        <View className="gap-2.5">
          {day.pois.map((poi) => (
            <TripPoiRow
              key={poi.poi_id}
              poi={poi}
              point={linking.pointById.get(poi.poi_id)}
              selected={poi.poi_id === linking.selectedPoiId}
              onPress={linking.selectFromList}
              registerRow={linking.registerRow}
              sunDate={day.effective_date ?? day.date}
              showNote={false}
            />
          ))}
        </View>
      )}
    </Card>
  ));
}
