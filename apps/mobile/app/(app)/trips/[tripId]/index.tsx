import { TripPush } from '../../../../components/TripPush';
import { Link } from 'expo-router';
import {
  Download,
  PencilLine,
  Map as MapIcon,
  ArrowLeft,
  Ellipsis,
  List,
  Paperclip,
} from 'lucide-react-native';
import { TripToolButton, TripToolCell } from '../../../../components/TripToolButton';
import { TripAttachments } from '../../../../components/TripAttachments';
import { TripDayWeatherSummary } from '../../../../components/TripDayWeatherSummary';
import { TripActions } from '../../../../components/TripActions';
import { ProfileMenu } from '../../../../components/ProfileMenu';
import { TripOutput } from '../../../../components/TripOutput';
import { DayOptimize } from '../../../../components/DayOptimize';
import type { TripView } from '@pinvi/schemas';
import { useEffect, useMemo, useState } from 'react';
import { ChipButton, ChipStrip } from '../../../../components/ChipStrip';
import {
  BackHandler,
  Platform,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { ScreenArea } from '../../../../components/ScreenArea';
import { Redirect, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@pinvi/api-client';
import {
  companionDisplayName,
  formatTripDateWithWeekday,
  tripDayTone,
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
import { Badge, Body, ErrorView, Heading, Loading, Muted, Screen } from '../../../../components/ui';
import { TripDayHeader } from '../../../../components/TripDayHeader';
import { TripMapPanel } from '../../../../components/TripMap';
import { usePoiDrag, type PoiDrag } from '../../../../lib/usePoiDrag';
import { PoiDragPreview, TripPoiRow } from '../../../../components/TripPoiRow';
import { OwnerSharing } from '../../../../components/OwnerSharing';
import { TripComments } from '../../../../components/TripComments';
import { TripLive } from '../../../../components/TripLive';
import { invitePath, validSegment, roleLabels, tripAccess } from '../../../../lib/invites';
import { LeaveTrip } from '../../../../components/LeaveTrip';
import { usePalette } from '../../../../lib/theme';
import { TelegramTripTargets } from '../../../../components/TelegramTripTargets';
import { PlaceSheet } from '../../../../components/PlaceSheet';

const STATUS_LABELS: Record<string, string> = {
  draft: '초안',
  planned: '계획됨',
  in_progress: '진행 중',
  completed: '완료',
  archived: '보관',
};

function findSheetPlace(days: TripView['days'] | undefined, id: string | null) {
  if (id && days)
    for (const day of days) {
      const poi = day.pois.find((item) => item.poi_id === id);
      if (poi)
        return { poi, dayIndex: day.day_index, date: day.effective_date ?? day.date ?? null };
    }
  return null;
}

function dateRange(start: string | null, end: string | null): string {
  if (!start && !end) return '날짜 미정';
  if (start && end) return start === end ? start : `${start} ~ ${end}`;
  return start ?? end ?? '';
}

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

function mapPoiTarget(
  view: TripView,
  editable: boolean,
  userId: string | null | undefined,
  initialDay?: number,
) {
  if (!editable || !userId || !view.days.length) return undefined;
  return {
    userId,
    tripId: view.trip.trip_id,
    days: view.days,
    initialDay,
    tripTitle: view.trip.title,
  };
}

function TripContent({ tripId, view }: { tripId: string; view: TripView }) {
  const [mapOpen, setMapOpen] = useState(false);
  const [tools, setTools] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [search, setSearch] = useState(false);
  const [height, setHeight] = useState(0);

  const colors = usePalette();
  useTripBack(mapOpen, tools, setMapOpen, setTools);
  const windowSize = useWindowDimensions();
  const wideTabs = windowSize.width / windowSize.fontScale < 320;
  const days = view.days;
  const [dayIndex, setDayIndex] = useState<number | null>(null);
  const { chosen, points, savedFeatures, ordinals, dayWeatherCards, transport } = useTripMapData(
    days,
    dayIndex,
    mapOpen,
  );
  const allPoints = useMemo(() => tripDaysToMapPoints(days), [days]);
  const linking = useTripMapLinking(allPoints);
  // 읽기 전용 장소 정보 시트 — 지도 마커나 목록 줄의 '정보' 버튼으로 연다.
  const [sheetPoiId, setSheetPoiId] = useState<string | null>(null);
  const sheet = findSheetPlace(days, sheetPoiId);
  const vworldToken = useVWorldToken();

  const { access, memberId, tabs, active, fileDay, seenShare, seenMembers, selectTab } =
    useTripTabs(view, linking.scrollRef, setTools);
  const { editable } = access;
  const visibleDays = days;
  function chooseDay(next: number | null) {
    setDayIndex(next);
    linking.showDay(false);
  }
  const drag = usePoiDrag({
    tripId,
    days: visibleDays,
    enabled: editable && active === '일정' && !mapOpen,
    scrollRef: linking.scrollRef,
    onDrop: chooseDay,
  });
  function openMap(find = false) {
    setTools(false);
    setSearch(find);
    setMapOpen(true);
  }
  return (
    <ScreenArea>
      <View
        className="flex-1 bg-surface-soft"
        onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
      >
        {mapOpen && (
          <View className="absolute inset-0">
            <TripMapPanel
              poiTarget={mapPoiTarget(view, editable, memberId, chosen?.day_index)}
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
              fullscreen
              search={search}
              onSearch={setSearch}
              collapsed={false}
              onToggleCollapsed={() => setMapOpen(false)}
              width={windowSize.width}
              height={height || windowSize.height}
              tripId={tripId}
              dayWeatherCards={dayWeatherCards}
            />
          </View>
        )}
        <TripHeader
          view={view}
          mapOpen={mapOpen}
          onToggle={() => (mapOpen ? setMapOpen(false) : openMap())}
        />
        <View style={{ display: mapOpen ? 'none' : 'flex', flex: 1 }} className="bg-canvas">
          <View className="flex-row items-center border-b border-hairline px-1">
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ flex: 1 }}
              contentContainerStyle={{ flexGrow: 1 }}
              scrollEnabled={wideTabs}
            >
              <View accessibilityRole="tablist" className="flex-row" style={{ flexGrow: 1 }}>
                {tabs.map((label) => (
                  <Pressable
                    key={label}
                    style={{ minWidth: wideTabs ? Math.max(64, 56 * windowSize.fontScale) : 48 }}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active === label }}
                    onPress={() => selectTab(label)}
                    className={`min-h-12 flex-1 items-center justify-center active:opacity-60 ${active === label ? 'border-b-2 border-cta' : ''}`}
                  >
                    <Text className={active === label ? 'font-bold text-cta' : 'text-muted'}>
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="여행 더보기"
              accessibilityState={{ expanded: tools }}
              onPress={() => {
                setTools(!tools);
                linking.scrollRef.current?.scrollTo({ y: 0 });
              }}
              className="size-12 items-center justify-center active:opacity-50"
            >
              <Ellipsis color={colors.ink} size={19} />
            </Pressable>
          </View>
          <ScrollView
            ref={linking.scrollRef}
            {...drag.scrollProps}
            className="flex-1"
            contentContainerClassName="flex-grow"
            keyboardShouldPersistTaps="handled"
          >
            <View ref={linking.contentRef} className="gap-3 p-3">
              <View style={{ display: tools ? 'flex' : 'none' }} className="gap-3">
                {tools && (
                  <View testID="trip-detail-tools" className="gap-2">
                    <TripSummary view={view} access={access} />
                    <TripTools view={view} editable={editable} />
                    {memberId && <TripActions tripId={tripId} userId={memberId} access={access} />}
                    <DaySelector
                      days={days}
                      selected={chosen?.day_index}
                      onSelect={(next) => {
                        setDayIndex(next);
                        linking.showDay();
                      }}
                    />
                  </View>
                )}
                {memberId && (
                  <TripLive
                    key={memberId}
                    tripId={tripId}
                    day={chosen?.day_index ?? null}
                    userId={memberId}
                    members={view.companions}
                  />
                )}
              </View>
              {active === '일정' && (
                <Itinerary
                  drag={drag}
                  activeDay={chosen?.day_index}
                  onChooseDay={chooseDay}
                  visibleDays={visibleDays}
                  tripId={tripId}
                  editable={editable}
                  expanded={expanded}
                  setExpanded={setExpanded}
                  selectTab={selectTab}
                  linking={linking}
                  openMap={openMap}
                  setSheetPoiId={setSheetPoiId}
                />
              )}
              {active === '파일' && (
                <TripFiles days={days} tripId={tripId} editable={editable} fileDay={fileDay} />
              )}
              <TripCollaboration
                active={active}
                view={view}
                tripId={tripId}
                memberId={memberId}
                access={access}
                seenShare={seenShare}
                seenMembers={seenMembers}
              />
            </View>
          </ScrollView>
        </View>
      </View>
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
          onShowInPlan={() => {
            setSheetPoiId(null);
            setMapOpen(false);
            selectTab('일정');
            setDayIndex(sheet.dayIndex);
            requestAnimationFrame(() => linking.selectFromMap(sheet.poi.poi_id));
          }}
          onClose={() => setSheetPoiId(null)}
        />
      ) : null}
    </ScreenArea>
  );
}

function TripHeader({
  view,
  mapOpen,
  onToggle,
}: {
  view: TripView;
  mapOpen: boolean;
  onToggle: () => void;
}) {
  const router = useRouter();
  const colors = usePalette();
  const { trip, days } = view;
  const dates = [trip.start_date, trip.end_date]
    .filter((v, i, a) => v && a.indexOf(v) === i)
    .map((v) => v!.slice(5).replace('-', '.'))
    .join('–');

  return (
    <>
      <View className="min-h-16 flex-row items-center bg-canvas px-1 gap-1">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="뒤로"
          className="size-12 items-center justify-center active:opacity-50"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/trips'))}
        >
          <ArrowLeft size={20} color={colors.ink} />
        </Pressable>
        <View className="flex-1">
          <Text numberOfLines={2} className="text-base font-bold text-ink">
            {trip.title}
          </Text>
          <Text numberOfLines={1} className="text-xs text-muted">
            {dates || '날짜 미정'} · {days.reduce((n, d) => n + d.pois.length, 0)}곳
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={mapOpen ? '일정 목록 보기' : '지도 보기'}
          onPress={onToggle}
          className="min-h-12 flex-row items-center gap-1 rounded-full bg-primary-tint px-3 active:opacity-70"
        >
          {mapOpen ? (
            <List size={16} color={colors.ink} />
          ) : (
            <MapIcon color={colors.ink} size={16} />
          )}
          <Text className="text-sm font-semibold text-ink">{mapOpen ? '목록' : '지도'}</Text>
        </Pressable>
        <ProfileMenu showMapStyle={mapOpen} />
      </View>
    </>
  );
}

function Itinerary({
  drag,
  activeDay,
  onChooseDay,
  visibleDays,
  tripId,
  editable,
  expanded,
  setExpanded,
  selectTab,
  linking,
  openMap,
  setSheetPoiId,
}: {
  drag: PoiDrag;
  activeDay?: number;
  onChooseDay: (next: number | null) => void;
  visibleDays: TripView['days'];
  tripId: string;
  editable: boolean;
  expanded: number | null;
  setExpanded: (day: number | null) => void;
  selectTab: (label: string, day: number) => void;
  linking: ReturnType<typeof useTripMapLinking>;
  openMap: (search?: boolean) => void;
  setSheetPoiId: (id: string) => void;
}) {
  const colors = usePalette();
  return (
    <>
      {visibleDays.length === 0 ? (
        <Muted>아직 일정이 없습니다.</Muted>
      ) : (
        visibleDays.map((day, i) => {
          const date = day.effective_date ?? day.date;
          const tone = tripDayTone(date, day.holidays);
          const selected = activeDay === day.day_index;
          const show = expanded === day.day_index;
          return (
            <View
              key={day.day_index}
              onLayout={drag.onDayLayout(day.day_index)}
              className={`px-2 pb-2 ${i ? 'border-t border-hairline' : ''}`}
            >
              <View
                className={`flex-row items-center ${selected ? 'rounded-md bg-primary-tint border-l-4 border-cta pl-2' : ''}`}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={day.day_index + '일차 지도 범위'}
                  accessibilityState={{ selected }}
                  aria-selected={selected}
                  accessibilityHint={
                    selected
                      ? '다시 누르면 전체 일정을 지도에 표시합니다'
                      : '지도를 열면 이 날짜의 장소를 표시합니다'
                  }
                  onPress={() => onChooseDay(selected ? null : day.day_index)}
                  className="min-h-12 flex-1 flex-row flex-wrap items-center gap-2 active:opacity-60"
                >
                  <Text
                    className={`text-lg font-bold ${tone === 'holiday' ? 'text-error-text' : tone === 'saturday' ? 'text-primary' : 'text-ink'}`}
                  >
                    {formatTripDateWithWeekday(date).replace(/^\d+년 /, '')}
                  </Text>
                  <Text className="text-sm text-muted">
                    {day.day_index}일차 {day.title}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={day.day_index + '일차 파일 보기'}
                  onPress={() => selectTab('파일', day.day_index)}
                  className="size-12 items-center justify-center active:opacity-60"
                >
                  <Paperclip size={16} color={colors.ink} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={day.day_index + '일차 더보기'}
                  accessibilityState={{ expanded: show }}
                  onPress={() => setExpanded(show ? null : day.day_index)}
                  className="size-12 items-center justify-center active:opacity-60"
                >
                  <Ellipsis color={colors.ink} size={19} />
                </Pressable>
              </View>
              {show && (
                <View className="gap-2 pb-2">
                  <TripDayHeader day={day} />
                  <TripDayWeatherSummary tripId={tripId} day={day} canEdit={editable} />
                  {date && (
                    <Link
                      className="text-primary py-3"
                      href={`/trips/${tripId}/weather/${day.day_index}?date=${date}`}
                    >
                      장소별 날씨 보기
                    </Link>
                  )}
                  {editable && (
                    <DayOptimize tripId={tripId} dayIndex={day.day_index} pois={day.pois} />
                  )}
                </View>
              )}
              {i === 0 && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => openMap(true)}
                  className="mb-2 min-h-12 justify-center rounded-lg border border-hairline bg-canvas px-3 shadow-sm active:opacity-60"
                >
                  <Text className="text-muted">장소·주소 검색</Text>
                </Pressable>
              )}
              {!day.pois.length && <Muted>이 날의 장소가 없습니다.</Muted>}
              {day.pois.map((poi, index) => (
                <TripPoiRow
                  key={poi.poi_id}
                  drag={editable ? drag : undefined}
                  visit={{ date, holiday: day.holidays.length > 0 }}
                  ordinal={index + 1}
                  poi={poi}
                  point={linking.pointById.get(poi.poi_id)}
                  selected={poi.poi_id === linking.selectedPoiId}
                  onPress={(id) => {
                    if (activeDay != null && activeDay !== day.day_index)
                      onChooseDay(day.day_index);
                    linking.selectFromList(id);
                    if (linking.pointById.has(id)) openMap();
                    else setSheetPoiId(id);
                  }}
                  registerRow={linking.registerRow}
                  weatherTripId={tripId}
                  onInfo={setSheetPoiId}
                />
              ))}
            </View>
          );
        })
      )}
      <PoiDragPreview drag={drag} />
    </>
  );
}

function TripFiles({
  days,
  tripId,
  editable,
  fileDay,
}: {
  days: TripView['days'];
  tripId: string;
  editable: boolean;
  fileDay: number | null;
}) {
  return (
    <>
      {(fileDay === null
        ? days
        : [
            ...days.filter((d) => d.day_index === fileDay),
            ...days.filter((d) => d.day_index !== fileDay),
          ]
      ).map((day) => (
        <TripAttachments
          key={day.day_index}
          tripId={tripId}
          dayIndex={day.day_index}
          title={day.day_index + '일차 파일'}
          readOnly={!editable}
          initiallyExpanded={fileDay === day.day_index}
        />
      ))}
      <TripAttachments tripId={tripId} title="여행 파일" readOnly={!editable} />
      {days.flatMap((day) =>
        day.pois.map((poi) => (
          <TripAttachments
            key={poi.poi_id}
            tripId={tripId}
            poiId={poi.poi_id}
            knownCount={poi.attachment_count}
            title={(poi.title || '장소') + ' 파일'}
            readOnly={!editable}
          />
        )),
      )}
    </>
  );
}

function TripCollaboration({
  active,
  view,
  tripId,
  memberId,
  access,
  seenShare,
  seenMembers,
}: {
  active: string;
  view: TripView;
  tripId: string;
  memberId?: string;
  access: ReturnType<typeof tripAccess>;
  seenShare: boolean;
  seenMembers: boolean;
}) {
  const { owner, mine } = access;
  const { trip } = view;
  return (
    <>
      {owner && seenShare && (
        <View style={{ display: active === '공유' ? 'flex' : 'none' }} className="gap-3">
          <OwnerSharing key={memberId} section="share" tripId={tripId} view={view} />
          {memberId && <TripPush key={memberId + tripId} tripId={tripId} days={view.days} />}
          {memberId && <TelegramTripTargets tripId={tripId} userId={memberId} />}
        </View>
      )}
      {owner && seenMembers && (
        <View style={{ display: active === '동행' ? 'flex' : 'none' }} className="gap-3">
          <OwnerSharing key={memberId} section="invite" tripId={tripId} view={view} />
        </View>
      )}
      {!owner && active === '동행' && (
        <>
          {view.companions.map((m) => (
            <Body key={m.companion_id}>
              {companionDisplayName(m)} · {roleLabels[m.role]}
            </Body>
          ))}
          {mine && <LeaveTrip tripId={tripId} />}
        </>
      )}
      {active === '댓글' && memberId && (
        <TripComments
          inline
          key={memberId}
          tripId={tripId}
          viewer={memberId}
          owner={trip.owner_user_id}
        />
      )}
    </>
  );
}

function useTripBack(
  mapOpen: boolean,
  tools: boolean,
  setMapOpen: (open: boolean) => void,
  setTools: (open: boolean) => void,
) {
  const focused = useIsFocused();
  useEffect(() => {
    if (Platform.OS !== 'android' || !focused || (!mapOpen && !tools)) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (mapOpen) setMapOpen(false);
      else setTools(false);
      return true;
    });
    return () => back.remove();
  }, [focused, mapOpen, tools, setMapOpen, setTools]);
}

function useTripMapData(days: TripView['days'], dayIndex: number | null, mapOpen: boolean) {
  const chosen = days.find((day) => day.day_index === dayIndex);
  const points = useMemo(() => tripDaysToMapPoints(chosen ? [chosen] : days), [chosen, days]);
  const savedFeatures = useMemo(() => plannedFeatureIds(chosen ? [chosen] : days), [chosen, days]);
  const ordinals = useMemo(
    () => (chosen ? new Map(chosen.pois.map((poi, i) => [poi.poi_id, i + 1])) : undefined),
    [chosen],
  );
  // 마커 이름 옆 날씨의 일자 카드(여행 응답에 이미 있다 — 새 요청 없음).
  const dayWeatherCards = useMemo(() => placeWeatherCards(days), [days]);
  const transport = useTripTransport({ active: mapOpen, points });

  return { chosen, points, savedFeatures, ordinals, dayWeatherCards, transport };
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
              className={`min-h-12 justify-center rounded-full border px-4 ${active ? 'bg-primary border-primary' : 'bg-canvas border-hairline'}`}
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
function useTripTabs(
  view: TripView,
  scrollRef: ReturnType<typeof useTripMapLinking>['scrollRef'],
  setTools: (open: boolean) => void,
) {
  const [tab, setTab] = useState('일정');
  const { user, status } = useAuth();
  const access = tripAccess(view, user?.user_id);
  const { owner, mine } = access;

  const memberId = status === 'authenticated' && (owner || mine) ? user?.user_id : undefined;
  const tabs = ['일정', '파일', ...(owner ? ['공유'] : []), '동행', '댓글'];
  const active = tabs.includes(tab) ? tab : '일정';
  const [fileDay, setFileDay] = useState<number | null>(null);
  const [seenShare, setSeenShare] = useState(false);
  const [seenMembers, setSeenMembers] = useState(false);
  function selectTab(label: string, day: number | null = null) {
    setFileDay(day);
    setTools(false);
    setTab(label);
    if (label === '공유') setSeenShare(true);
    if (label === '동행') setSeenMembers(true);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }

  return { access, memberId, tabs, active, fileDay, seenShare, seenMembers, selectTab };
}
