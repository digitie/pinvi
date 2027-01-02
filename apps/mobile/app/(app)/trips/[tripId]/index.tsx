import { tripReadBlocked, useTripPoiRemoval } from '../../../../lib/useTripPoiRemoval';
import { TripPush } from '../../../../components/TripPush';
import {
  Download,
  PencilLine,
  Map as MapIcon,
  BriefcaseBusiness,
  CalendarDays,
  MapPin,
  Ellipsis,
  EllipsisVertical,
  List,
  Paperclip,
  Plus,
  Search,
  Settings2,
} from 'lucide-react-native';
import { TripToolButton, TripToolCell } from '../../../../components/TripToolButton';
import { TripAttachments } from '../../../../components/TripAttachments';
import { TripActions } from '../../../../components/TripActions';
import { ProfileMenu } from '../../../../components/ProfileMenu';
import { TripOutput } from '../../../../components/TripOutput';
import { DayOptimize } from '../../../../components/DayOptimize';
import type { CarFuelType, TripView } from '@pinvi/schemas';
import { useMemo, useRef, useState } from 'react';
import { BackBar } from '../../../../components/BackBar';
import { TabPanel } from '../../../../components/TabPanel';
import { useBack } from '../../../../lib/useBack';
import { DayStrip } from '../../../../components/DayStrip';
import { ExtendedFab, FAB_SPACE } from '../../../../components/ExtendedFab';
import { RowGroup } from '../../../../components/DisclosureRow';
import { Linking, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { ScreenArea } from '../../../../components/ScreenArea';
import { Redirect, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@pinvi/api-client';
import {
  carFuelUrl,
  companionDisplayName,
  dayRegion,
  formatTripDateWithWeekday,
  tripDayTone,
  friendlyErrorText,
  plannedFeatureIds,
  placeWeatherCards,
  primaryCar,
  tripDaysToMapPoints,
} from '@pinvi/domain';
import { api } from '../../../../lib/api';
import { useAuth } from '../../../../lib/auth';
import { Alert } from '../../../../lib/alert';
import { useWebOrigin } from '../../../../lib/useWebOrigin';
import { useTripCar } from '../../../../lib/myCar';
import { useTripMapLinking } from '../../../../lib/useTripMapLinking';
import { useTripTransport } from '../../../../lib/useTripTransport';
import { useVWorldToken } from '../../../../lib/vworldToken';
import {
  Badge,
  Body,
  ErrorView,
  Heading,
  Loading,
  Muted,
  Subheading,
} from '../../../../components/ui';
import { SearchResults } from '../../../../components/MobilitySearch';
import { TripDayCar } from '../../../../components/TripDayCar';
import { TripDayHeader } from '../../../../components/TripDayHeader';
import { TripMapPanel, type TripSearch } from '../../../../components/TripMap';
import { usePoiDrag, type PoiDrag } from '../../../../lib/usePoiDrag';
import { PoiDragPreview, TripPoiRow } from '../../../../components/TripPoiRow';
import { OwnerSharing } from '../../../../components/OwnerSharing';
import { TripComments } from '../../../../components/TripComments';
import { TripLive } from '../../../../components/TripLive';
import { invitePath, validSegment, roleLabels, tripAccess } from '../../../../lib/invites';
import { LeaveTrip } from '../../../../components/LeaveTrip';
import { useReducedMotion } from 'react-native-reanimated';
import { usePalette } from '../../../../lib/theme';
import {
  resumedAt,
  resumedTrip,
  tripPath,
  useResumeDone,
  useTripSeen,
  type TripSeen,
} from '../../../../lib/lastSeen';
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
  // 화면만 새로 만들어졌으면 보던 일정을 두고 뒤에서 다시 읽는다.
  const [last] = useState(() => resumedTrip(tripId));
  const [resumedFrom] = useState(() => (resumedAt(tripPath(tripId)) ? Date.now() : 0));
  useResumeDone();

  if (tripQuery.isLoading || (!last && tripQuery.isFetching && !tripQuery.isFetchedAfterMount)) {
    return (
      <ScreenArea>
        <BackBar />
        <Loading />
      </ScreenArea>
    );
  }
  const blocked = tripReadBlocked(tripQuery.error);
  // 저절로 연 여행이 그 사이 없어졌거나 볼 수 없게 됐으면 알리지 않고 홈으로 간다.
  if (blocked && tripQuery.dataUpdatedAt < resumedFrom) return <Redirect href="/" />;
  if (blocked || !tripQuery.data) {
    return (
      <ScreenArea>
        <BackBar />
        <View className="px-6 py-4">
          <ErrorView
            message={friendlyErrorText(tripQuery.error)}
            onRetry={() => tripQuery.refetch()}
          />
        </View>
      </ScreenArea>
    );
  }

  return <TripContent tripId={tripId} view={tripQuery.data} last={last ?? START} />;
}

/** 새로 들어온 여행에서 처음 보이는 것. */
const START: TripSeen = { tab: '일정', day: null, map: false, poi: null, y: 0 };

type FindForCar = (
  day: TripView['days'][number],
  target: 'ev' | 'fuel',
  fuelType: CarFuelType | null,
) => void;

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

function AddPlaceFab({
  editable,
  openMap,
}: {
  editable: boolean;
  openMap: (find: boolean) => void;
}) {
  return (
    <ExtendedFab
      icon={editable ? Plus : Search}
      label={editable ? '장소 추가' : '장소·주소 검색'}
      onPress={() => openMap(true)}
    />
  );
}

/** 여행 위에 여는 지도·도구·검색. 뒤로 가기는 마지막에 연 것부터 닫는다. */
function useTripPanels(mapAtStart: boolean) {
  const [mapOpen, setMapOpen] = useState(mapAtStart);
  const [tools, setTools] = useState(false);
  const [search, setSearch] = useState<TripSearch | null>(null);
  useBack(tools, () => setTools(false));
  useBack(mapOpen, () => setMapOpen(false));
  function openMap(find = false) {
    setTools(false);
    setSearch(find ? { fromList: true } : null);
    setMapOpen(true);
  }
  function onSearch(next: TripSearch | null, chosen?: boolean) {
    setSearch(next);
    // 목록에서 바로 연 검색을 그냥 닫으면 연 적 없는 지도를 남기지 않는다.
    if (!next && !chosen && search?.fromList) setMapOpen(false);
  }
  return { mapOpen, setMapOpen, tools, setTools, search, openMap, onSearch };
}

function TripContent({ tripId, view, last }: { tripId: string; view: TripView; last: TripSeen }) {
  const { mapOpen, setMapOpen, tools, setTools, search, openMap, onSearch } = useTripPanels(
    last.map,
  );
  const [expanded, setExpanded] = useState<number | null>(null);
  const focused = useIsFocused();
  const [height, setHeight] = useState(0);
  const windowSize = useWindowDimensions();

  const days = view.days;
  const [dayIndex, setDayIndex] = useState<number | null>(last.day);
  const { chosen, points, savedFeatures, ordinals, dayWeatherCards, transport } = useTripMapData(
    days,
    dayIndex,
    mapOpen,
  );
  const allPoints = useMemo(() => tripDaysToMapPoints(days), [days]);
  const linking = useTripMapLinking(allPoints);
  // 장소 정보 시트 — 지도 마커나 목록 줄의 '정보' 버튼으로 연다.
  const [sheetPoiId, setSheetPoiId] = useState<string | null>(last.poi);
  const sheet = findSheetPlace(days, sheetPoiId);
  const vworldToken = useVWorldToken();
  const [chargerRegion, setChargerRegion] = useState<string | null>(null);

  const { access, memberId, tabs, active, fileDay, seen, selectTab, openFiles, scroll } =
    useTripTabs(view, linking.scrollRef, setTools, last);
  useTripSeen(tripId, () => ({
    tab: active,
    day: dayIndex,
    map: mapOpen,
    poi: sheetPoiId,
    y: scroll.y(),
  }));
  const { editable } = access;
  const removal = useTripPoiRemoval(tripId, (id) => {
    setSheetPoiId((current) => (current === id ? null : current));
    linking.clearRemoved(id);
  });
  const visibleDays = days;
  function chooseDay(next: number | null) {
    setDayIndex(next);
    linking.showDay(false);
  }
  const webOrigin = useWebOrigin();
  const findForCar: FindForCar = (day, target, fuelType) => {
    if (target === 'ev') {
      setChargerRegion(dayRegion(day));
      return;
    }
    const fuel = carFuelUrl(webOrigin, day, fuelType);
    if (fuel) {
      void Linking.openURL(fuel).catch(() => Alert.alert('Fuel을 열 수 없습니다.'));
      return;
    }
    chooseDay(day.day_index);
    transport.show('fuel_station');
    openMap();
  };
  const drag = usePoiDrag({
    tripId,
    days: visibleDays,
    enabled: editable && !removal.pending && active === '일정' && !mapOpen,
    scrollRef: linking.scrollRef,
    onDrop: chooseDay,
    onRemove: removal.ask,
  });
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
              onSearch={onSearch}
              detailOpen={!!sheet}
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
          tools={tools}
          onToggleTools={() => {
            setTools(!tools);
            linking.scrollRef.current?.scrollTo({ y: 0 });
          }}
        />
        <View style={{ display: mapOpen ? 'none' : 'flex', flex: 1 }} className="bg-canvas">
          <TripTabBar tabs={tabs} active={active} selectTab={selectTab} />
          <ScrollView
            ref={linking.scrollRef}
            {...drag.scrollProps}
            onScroll={(event) => {
              drag.scrollProps.onScroll(event);
              scroll.onScroll(event.nativeEvent.contentOffset.y);
            }}
            onContentSizeChange={(width, height) => {
              drag.scrollProps.onContentSizeChange(width, height);
              scroll.onResize();
            }}
            className="flex-1"
            contentContainerClassName="flex-grow"
            keyboardShouldPersistTaps="handled"
          >
            <View
              ref={linking.contentRef}
              className="gap-3 px-4 pt-3"
              style={{ paddingBottom: FAB_SPACE }}
            >
              <TripToolsPanel
                tools={tools}
                view={view}
                access={access}
                memberId={memberId}
                tripId={tripId}
                day={chosen?.day_index ?? null}
              />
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
                  openFiles={openFiles}
                  linking={linking}
                  openMap={openMap}
                  setSheetPoiId={setSheetPoiId}
                  onFindForCar={findForCar}
                />
              )}
              {seen.has('파일') && (
                <TabPanel visible={active === '파일'} className="gap-3">
                  <TripFiles days={days} tripId={tripId} editable={editable} fileDay={fileDay} />
                </TabPanel>
              )}
              <TripCollaboration
                active={active}
                view={view}
                tripId={tripId}
                memberId={memberId}
                access={access}
                seen={seen}
              />
            </View>
          </ScrollView>
          {active === '일정' && days.length > 0 && (
            <AddPlaceFab editable={editable} openMap={openMap} />
          )}
        </View>
      </View>
      {/* 편집 화면에 다녀오는 동안 창은 감추기만 한다. */}
      {sheet && focused ? (
        <SelectedVisit
          key={sheet.poi.poi_id}
          tripId={tripId}
          sheet={sheet}
          editable={editable}
          removal={removal}
          drag={drag}
          linking={linking}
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
      {chargerRegion != null ? (
        <SearchResults
          saved={{
            dataset: 'ev',
            draft: chargerRegion,
            q: chargerRegion,
            offset: 0,
            selectedId: null,
          }}
          onClose={() => setChargerRegion(null)}
        />
      ) : null}
    </ScreenArea>
  );
}

function SelectedVisit({
  sheet,
  tripId,
  linking,
  editable,
  removal,
  drag,
  onShowInPlan,
  onClose,
}: {
  sheet: NonNullable<ReturnType<typeof findSheetPlace>>;
  tripId: string;
  linking: ReturnType<typeof useTripMapLinking>;
  editable: boolean;
  removal: ReturnType<typeof useTripPoiRemoval>;
  drag: PoiDrag;
  onShowInPlan: () => void;
  onClose: () => void;
}) {
  const point = linking.pointById.get(sheet.poi.poi_id);
  return (
    <PlaceSheet
      tripId={tripId}
      poi={sheet.poi}
      visitDate={sheet.date}
      coord={point ? { lon: point.lon, lat: point.lat } : null}
      canEdit={editable}
      onRemove={editable ? () => removal.ask(sheet.poi.poi_id) : undefined}
      removalDisabled={removal.pending || drag.saving || !!drag.source}
      onShowInPlan={onShowInPlan}
      onClose={onClose}
    />
  );
}

function TripTabBar({
  tabs,
  active,
  selectTab,
}: Pick<ReturnType<typeof useTripTabs>, 'tabs' | 'active' | 'selectTab'>) {
  const windowSize = useWindowDimensions();
  const wideTabs = windowSize.width / windowSize.fontScale < 320;
  return (
    <View className="border-b border-hairline">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ flexGrow: 1 }}
        scrollEnabled={wideTabs}
      >
        <View accessibilityRole="tablist" className="flex-row" style={{ flexGrow: 1 }}>
          {tabs.map((label) => {
            const selected = active === label;
            return (
              <Pressable
                key={label}
                style={{ minWidth: wideTabs ? Math.max(64, 56 * windowSize.fontScale) : 48 }}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                android_ripple={{ foreground: true }}
                onPress={() => selectTab(label)}
                className="min-h-12 flex-1 items-center justify-center active:opacity-60"
              >
                <Text className={selected ? 'font-bold text-pv-accent-text' : 'text-muted'}>
                  {label}
                </Text>
                {selected && (
                  <View className="absolute bottom-0 h-0.75 w-1/2 rounded-t-full bg-pv-accent" />
                )}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

function TripToolsPanel({
  tools,
  view,
  access,
  memberId,
  tripId,
  day,
}: Pick<ReturnType<typeof useTripTabs>, 'access' | 'memberId'> & {
  tools: boolean;
  view: TripView;
  tripId: string;
  day: number | null;
}) {
  return (
    <View style={{ display: tools ? 'flex' : 'none' }} className="gap-3">
      {tools && (
        <View testID="trip-detail-tools" className="gap-2">
          <TripSummary view={view} access={access} />
          <TripTools view={view} editable={access.editable} />
          {memberId && <TripActions tripId={tripId} userId={memberId} access={access} />}
        </View>
      )}
      {memberId && (
        <TripLive
          key={memberId}
          tripId={tripId}
          day={day}
          userId={memberId}
          members={view.companions}
        />
      )}
    </View>
  );
}

function TripHeader({
  view,
  mapOpen,
  onToggle,
  tools,
  onToggleTools,
}: {
  view: TripView;
  mapOpen: boolean;
  onToggle: () => void;
  tools: boolean;
  onToggleTools: () => void;
}) {
  const colors = usePalette();
  const { trip, days } = view;
  const dates = [trip.start_date, trip.end_date]
    .filter((v, i, a) => v && a.indexOf(v) === i)
    .map((v) => v!.slice(5).replace('-', '.'))
    .join('–');

  return (
    <>
      <BackBar>
        <View className="flex-1">
          <Text numberOfLines={2} className="text-lg leading-6 font-bold text-ink">
            {trip.title}
          </Text>
          <Text numberOfLines={1} className="text-sm text-muted">
            {dates || '날짜 미정'} · {days.reduce((n, d) => n + d.pois.length, 0)}곳
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={mapOpen ? '일정 목록 보기' : '지도 보기'}
          onPress={onToggle}
          className="min-h-12 flex-row items-center gap-1 rounded-full bg-pv-selected px-4 active:opacity-70"
        >
          {mapOpen ? (
            <List size={18} color={colors.onSelected} />
          ) : (
            <MapIcon color={colors.onSelected} size={18} />
          )}
          <Text className="text-sm font-semibold text-pv-on-selected">
            {mapOpen ? '목록' : '지도'}
          </Text>
        </Pressable>
        {mapOpen ? (
          <ProfileMenu showMapStyle />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="여행 더보기"
            accessibilityState={{ expanded: tools }}
            aria-expanded={tools}
            onPress={onToggleTools}
            className={`size-12 items-center justify-center rounded-full active:opacity-50 ${tools ? 'bg-pv-selected' : ''}`}
          >
            <EllipsisVertical color={tools ? colors.onSelected : colors.ink} size={24} />
          </Pressable>
        )}
      </BackBar>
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
  openFiles,
  linking,
  openMap,
  setSheetPoiId,
  onFindForCar,
}: {
  drag: PoiDrag;
  activeDay?: number;
  onChooseDay: (next: number | null) => void;
  visibleDays: TripView['days'];
  tripId: string;
  editable: boolean;
  expanded: number | null;
  setExpanded: (day: number | null) => void;
  openFiles: (day: number) => void;
  linking: ReturnType<typeof useTripMapLinking>;
  openMap: (search?: boolean) => void;
  setSheetPoiId: (id: string) => void;
  onFindForCar: FindForCar;
}) {
  const { car, now } = useTripCar(visibleDays);
  const colors = usePalette();
  const reducedMotion = useReducedMotion();
  const offsets = useRef(new Map<number, number>());
  return (
    <>
      {visibleDays.length > 0 && (
        <View className="py-1">
          <DayStrip
            days={[
              { index: null },
              ...visibleDays.map((day) => ({
                index: day.day_index,
                date: day.effective_date ?? day.date,
              })),
            ]}
            selected={activeDay ?? null}
            onSelect={(next) => {
              onChooseDay(next);
              linking.scrollRef.current?.scrollTo({
                y: next === null ? 0 : (offsets.current.get(next) ?? 0),
                animated: !reducedMotion,
              });
            }}
          />
        </View>
      )}
      {visibleDays.length === 0 ? (
        <Muted>아직 일정이 없습니다.</Muted>
      ) : (
        visibleDays.map((day) => {
          const date = day.effective_date ?? day.date;
          const tone = tripDayTone(date, day.holidays);
          const selected = activeDay === day.day_index;
          const show = expanded === day.day_index;
          return (
            <View
              key={day.day_index}
              onLayout={(event) => {
                offsets.current.set(day.day_index, event.nativeEvent.layout.y);
                drag.onDayLayout(day.day_index)(event);
              }}
              className="gap-0.5 pb-2"
            >
              <View
                className={`flex-row items-center ${selected ? 'rounded-pv-control bg-pv-selected pl-3' : ''}`}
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
                    className={`text-lg font-bold ${selected ? 'text-pv-on-selected' : tone === 'holiday' ? 'text-error-text' : tone === 'saturday' ? 'text-pv-accent-text' : 'text-ink'}`}
                  >
                    {formatTripDateWithWeekday(date).replace(/^\d+년 /, '')}
                  </Text>
                  <Text className={`text-sm ${selected ? 'text-pv-on-selected' : 'text-muted'}`}>
                    {day.day_index}일차 {day.title}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={day.day_index + '일차 파일 보기'}
                  onPress={() => openFiles(day.day_index)}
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
                  {editable && (
                    <DayOptimize tripId={tripId} dayIndex={day.day_index} pois={day.pois} />
                  )}
                </View>
              )}
              {car && (
                <TripDayCar
                  car={car}
                  day={day}
                  days={visibleDays}
                  now={now}
                  onFind={(target) => onFindForCar(day, target, primaryCar(car)?.fuel_type ?? null)}
                />
              )}
              {!day.pois.length && <Muted>이 날의 장소가 없습니다.</Muted>}
              {day.pois.map((poi, index) => (
                <TripPoiRow
                  key={poi.poi_id}
                  drag={editable ? drag : undefined}
                  visit={{ date, holiday: day.holidays.length > 0, count: day.pois.length }}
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
                  sunDate={date}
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
  const ordered =
    fileDay === null
      ? days
      : [
          ...days.filter((d) => d.day_index === fileDay),
          ...days.filter((d) => d.day_index !== fileDay),
        ];
  return (
    <>
      <RowGroup>
        <TripAttachments
          tripId={tripId}
          icon={BriefcaseBusiness}
          title="여행 파일"
          readOnly={!editable}
        />
      </RowGroup>
      {ordered.map((day) => (
        <View key={day.day_index} className="gap-2">
          <Subheading>
            {day.day_index}일차
            {day.effective_date || day.date
              ? ' · ' +
                formatTripDateWithWeekday(day.effective_date ?? day.date).replace(/^\d+년 /, '')
              : ''}
          </Subheading>
          <RowGroup>
            <TripAttachments
              tripId={tripId}
              dayIndex={day.day_index}
              icon={CalendarDays}
              title={day.day_index + '일차 파일'}
              readOnly={!editable}
              initiallyExpanded={fileDay === day.day_index}
            />
            {day.pois.map((poi) => (
              <TripAttachments
                key={poi.poi_id}
                tripId={tripId}
                poiId={poi.poi_id}
                knownCount={poi.attachment_count}
                icon={MapPin}
                title={(poi.title || '장소') + ' 파일'}
                readOnly={!editable}
              />
            ))}
          </RowGroup>
        </View>
      ))}
    </>
  );
}

function TripCollaboration({
  active,
  view,
  tripId,
  memberId,
  access,
  seen,
}: {
  active: string;
  view: TripView;
  tripId: string;
  memberId?: string;
  access: ReturnType<typeof tripAccess>;
  seen: ReadonlySet<string>;
}) {
  const { owner, mine } = access;
  const { trip } = view;
  return (
    <>
      {owner && seen.has('공유') && (
        <TabPanel visible={active === '공유'} className="gap-3">
          <OwnerSharing key={memberId} section="share" tripId={tripId} view={view} />
          {memberId && <TripPush key={memberId + tripId} tripId={tripId} days={view.days} />}
          {memberId && <TelegramTripTargets tripId={tripId} userId={memberId} />}
        </TabPanel>
      )}
      {owner && seen.has('동행') && (
        <TabPanel visible={active === '동행'} className="gap-3">
          <OwnerSharing key={memberId} section="invite" tripId={tripId} view={view} />
        </TabPanel>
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
      {seen.has('댓글') && memberId && (
        <TabPanel visible={active === '댓글'} className="gap-3">
          <TripComments
            inline
            hidden={active !== '댓글'}
            key={memberId}
            tripId={tripId}
            viewer={memberId}
            owner={trip.owner_user_id}
          />
        </TabPanel>
      )}
    </>
  );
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
      <TripToolCell>
        <TripToolButton icon={Settings2} label="내 정보" onPress={() => router.push('/settings')} />
      </TripToolCell>
    </View>
  );
}

function useTripTabs(
  view: TripView,
  scrollRef: ReturnType<typeof useTripMapLinking>['scrollRef'],
  setTools: (open: boolean) => void,
  last: TripSeen,
) {
  const [tab, setTab] = useState(last.tab);
  const { user, status } = useAuth();
  const access = tripAccess(view, user?.user_id);
  const { owner, mine } = access;

  const memberId = status === 'authenticated' && (owner || mine) ? user?.user_id : undefined;
  const tabs = ['일정', '파일', ...(owner ? ['공유'] : []), '동행', '댓글'];
  const active = tabs.includes(tab) ? tab : '일정';
  const [fileDay, setFileDay] = useState<number | null>(null);
  // 한 번 연 탭은 감추기만 한다. 적던 글과 올리던 파일이 남는다.
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set([last.tab]));
  // 날짜 줄의 파일 단추로 옮긴 경우에만 보던 일정 위치를 기억한다.
  const [planY, setPlanY] = useState<number | null>(null);
  const y = useRef(last.y);
  const restoreY = useRef<number | null>(last.y || null);
  function show(label: string, day: number | null) {
    setFileDay(day);
    setTools(false);
    setTab(label);
    setSeen((previous) => (previous.has(label) ? previous : new Set(previous).add(label)));
    setPlanY(null);
    restoreY.current = null;
  }
  function selectTab(label: string) {
    show(label, null);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }
  function openFiles(day: number) {
    const from = y.current;
    show('파일', day);
    setPlanY(from);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }
  useBack(planY !== null && active === '파일', () => {
    show('일정', null);
    restoreY.current = planY;
  });
  const scroll = {
    y: () => y.current,
    onScroll: (offset: number) => {
      y.current = offset;
    },
    // 일정이 다시 그려져 길이가 정해진 뒤에 보던 자리로 옮긴다.
    onResize: () => {
      if (restoreY.current === null) return;
      scrollRef.current?.scrollTo({ y: restoreY.current, animated: false });
      restoreY.current = null;
    },
  };

  return { access, memberId, tabs, active, fileDay, seen, selectTab, openFiles, scroll };
}
