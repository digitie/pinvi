import { mapWeather } from './mapControl';
import { usePalette } from '../lib/theme';
import { useReducedMotion } from 'react-native-reanimated';
import { featureCategory } from '@pinvi/hooks/mobility';
import { PlaceSheetFrame } from './PlaceSheetFrame';
import {
  Bookmark,
  PencilLine,
  X,
  ChevronDown,
  ChevronUp,
  Clock,
  Link2,
  NotebookPen,
  MapPin,
  Phone,
  CloudSun,
  Trash2,
} from 'lucide-react-native';
import { useAiPlaceInfo } from './AiPlaceInfo';
import { SkyLink } from './SkyLink';
import { PlaceSheetWeather } from './PlaceSheetWeather';
import { ParkLots } from './MoveInfo';
import { PlaceTransport } from './TransportInsights';
import { useCallback, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Linking,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useMinuteNow } from '@pinvi/hooks';
import {
  activeAlerts,
  currentWeather,
  introductionLayout,
  type IntroductionLayout,
  omitShownHours,
  visitGuideHasContent,
  visitCoverage,
  type VisitGuideRow,
  stationLines,
  ferryPortKey,
  featureResolutionNotice,
  hasAnyPlaceDetail,
  placeDetailsRefreshErrorMessage,
  placeDetailsSourceLine,
  safeExternalUrl,
  telHref,
  type CardHours,
  remainingPlaceDetails,
  todayHoursLine,
} from '@pinvi/domain';
import type {
  FeatureWeatherCard,
  TransportDetailResponse,
  PoiPlaceDetails,
  SourceIntroduction as SourceIntroductionData,
  TripViewPoi,
  TripView,
} from '@pinvi/schemas';
import { type FeatureSourceInfo, useFeatureSourceInfo } from '../lib/featureIntroduction';
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@pinvi/api-client';
import { MapEvidence } from './MapPlaceFacts';
import { MapActions } from './MapDetailSheet';
import {
  HeritageZonesOnMap,
  InfoSections,
  LandslideNotice,
  PlaceEncyclopedia,
  PlacePicks,
  SafetyNotices,
} from './PlaceInfo';
import { PlaceSources } from './PlaceSources';
import { useKakaoPhone, usePlaceDetails } from '../lib/placeDetails';
import { usePoiWeather } from '../lib/poiWeather';

import { connectedShape } from '../lib/connectedShape';
import { WeatherBadge } from './PoiWeatherBadge';
import { OperationUnconfirmedNotice } from './OperationUnconfirmedBadge';
import { SourceIntroduction } from './SourceIntroduction';
import { TemporarilyClosedBadge } from './TemporarilyClosedBadge';
import { GuideRows, VisitGuides } from './VisitGuide';
import { WikipediaIntroduction } from './WikipediaIntroduction';
import { Button, Muted } from './ui';

export interface PlaceSheetProps {
  visitDate?: string | null;
  tripId: string;
  poi: TripViewPoi;
  coord: { lon: number; lat: number } | null;
  /** 편집할 수 있는 사람이면 장소 편집 화면(`poi/[poiId]`)으로 가는 버튼을 보인다. */
  canEdit: boolean;
  onRemove?: () => void;
  removalDisabled?: boolean;
  onShowInPlan: () => void;
  onClose: () => void;
}

function useSheetDetails({ tripId, poi, visitDate, canEdit }: PlaceSheetProps) {
  const { query, refresh } = usePlaceDetails(tripId, poi.poi_id);
  const info = useFeatureSourceInfo(poi.feature_id);
  const { hours } = info;
  const details = remainingPlaceDetails(query.data ?? null, hours);
  const coverage = visitCoverage(query.data, info.visitGuides);
  // 교통 상세가 읽은 메뉴만 구독한다. 여기서는 추가 요청을 보내지 않는다.
  const food = useQuery<TransportDetailResponse>({
    queryKey: ['transport', 'detail', info.menuRef?.kind, info.menuRef?.state_feature_id],
    queryFn: skipToken,
  }).data?.food;
  const client = useQueryClient();
  const onConflict = useCallback(() => {
    void client.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId), exact: true });
  }, [client, tripId]);
  const ai = useAiPlaceInfo({
    tripId,
    poiId: poi.poi_id,
    poiVersion: poi.version,
    onConflict,
    date: visitDate,
    canEdit,
    coverage: { ...coverage, hours: coverage.hours || !!hours },
    exceptions: hours?.groups.flatMap((group) => group.lines),
    userUrl: poi.user_url,
    sourceMenus: food
      ? [...(food.menus ?? []), ...food.featured, ...food.seasonal].map((item) => item.name)
      : [],
  });
  return { query, refresh, info, details, ai };
}

/** 이 방문에 하는 일. 이동·연락 단추와 줄을 나누고, 지우기는 맨 끝에 붉은 글자로 둔다. */
function VisitActions({
  name,
  canEdit,
  onShowInPlan,
  openEditor,
  onRemove,
  removalDisabled,
}: Pick<PlaceSheetProps, 'canEdit' | 'onShowInPlan' | 'onRemove' | 'removalDisabled'> & {
  name: string;
  openEditor: () => void;
}) {
  const { ink, danger, muted } = usePalette();
  const actions = [
    { label: '일정에서 보기', icon: Bookmark, onPress: onShowInPlan },
    ...(canEdit
      ? [{ label: '편집', name: '장소 편집', icon: PencilLine, onPress: openEditor }]
      : []),
    ...(canEdit && onRemove
      ? [
          {
            label: '삭제',
            name: name + ' 일정에서 삭제',
            icon: Trash2,
            onPress: onRemove,
            disabled: removalDisabled,
            danger: true,
          },
        ]
      : []),
  ];
  return (
    <View className="flex-row flex-wrap gap-pv-seam">
      {actions.map((action, index) => (
        <Pressable
          key={action.label}
          accessibilityRole="button"
          accessibilityLabel={'name' in action ? action.name : action.label}
          accessibilityState={{ disabled: 'disabled' in action && !!action.disabled }}
          disabled={'disabled' in action && action.disabled}
          android_ripple={{ foreground: true }}
          onPress={action.onPress}
          className={`min-h-12 grow flex-row items-center justify-center gap-1.5 overflow-hidden bg-surface-strong px-4 active:opacity-75 ${connectedShape(false, index, actions.length - 1)}`}
        >
          <action.icon
            size={18}
            color={
              'disabled' in action && action.disabled ? muted : 'danger' in action ? danger : ink
            }
          />
          <Text
            className={`font-pinvi-semibold ${'disabled' in action && action.disabled ? 'text-muted' : 'danger' in action ? 'text-pv-danger' : 'text-ink'}`}
          >
            {action.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

export function PlaceSheet(props: PlaceSheetProps) {
  const { tripId, poi, coord, canEdit, onShowInPlan, onClose } = props;
  const router = useRouter();
  const reducedMotion = useReducedMotion();
  const [expanded, setExpanded] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const name = poi.title ?? '장소';
  const view = useQueryClient().getQueryData<TripView>(queryKeys.trips.detail(tripId));
  const [seen, setSeen] = useState(false);
  const position = useRef({ y: Infinity, offset: 0, height: 0 });
  // 스크롤 중에는 렌더링하지 않고 손을 떼거나 관성 이동이 끝날 때 노출 여부를 확인한다.
  const checkVisibility = () => {
    const { offset, height, y } = position.current;
    if (!seen && offset + height > y) setSeen(true);
  };
  const onScrollSettled = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    position.current.offset = nativeEvent.contentOffset.y;
    position.current.height = nativeEvent.layoutMeasurement.height;
    checkVisibility();
  };
  // 좌표를 모르는 장소는 날씨를 묻지 않는다(목록 배지와 같은 공유 캐시).
  const weather = usePoiWeather(tripId, coord ? poi.poi_id : null);
  const { query, refresh, info, details, ai } = useSheetDetails(props);
  const openEditor = () => {
    router.push(`/trips/${tripId}/poi/${poi.poi_id}`);
  };

  const station = stationLines(info.place);
  const transport = station || info.airport || info.menuRef || ferryPortKey(info.place);
  const jumpToForecast = () => {
    setExpanded(true);
    setSeen(true);
    if (Number.isFinite(position.current.y))
      scroll.current?.scrollTo?.({ y: position.current.y, animated: !reducedMotion });
  };
  return (
    <PlaceSheetFrame
      reducedMotion={reducedMotion}
      name={name}
      expanded={expanded}
      onExpand={setExpanded}
      onClose={onClose}
      header={
        <SheetHeader
          name={name}
          categoryLabel={poi.feature.category_label}
          infoAction={ai.action}
          info={info}
          expanded={expanded}
          onClose={onClose}
          visit={visitLabel(view, poi.poi_id)}
        />
      }
    >
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 12, paddingBottom: 12 }}
        onLayout={(e) => {
          position.current.height = e.nativeEvent.layout.height;
          checkVisibility();
        }}
        onScrollEndDrag={onScrollSettled}
        onMomentumScrollEnd={onScrollSettled}
      >
        <HeritageZonesOnMap card={info.detail} />
        <LandslideNotice card={info.detail} />
        <SafetyNotices
          card={info.detail}
          alertCheck={'card' in weather ? weather.card?.alert_check : null}
        />
        <SheetSummary
          info={info}
          phone={details?.phone}
          notice={featureResolutionNotice(poi.feature_resolution_state)}
          weather={weather}
          onForecast={coord ? jumpToForecast : undefined}
        />
        <MapActions
          title={name}
          address={info.address}
          coord={coord}
          phone={station ? null : details?.phone}
          hideContact
          sharePlace
        />
        <VisitActions
          name={name}
          canEdit={canEdit}
          onShowInPlan={onShowInPlan}
          openEditor={openEditor}
          onRemove={props.onRemove}
          removalDisabled={props.removalDisabled}
        />
        {transport ? <PlaceTransport info={info} name={name} /> : null}
        {info.detail ? <MapEvidence card={info.detail} /> : null}
        <PlacePicks picks={info.detail?.picks} />
        <SheetFacts
          schedule={ai.schedule}
          website={details?.website || ai.website}
          info={info}
          name={name}
          poi={poi}
          tripId={tripId}
          details={details}
          loading={query.isLoading}
          refresh={refresh}
          showSources={!transport}
          onExpand={() => setExpanded(true)}
        />
        <Introductions info={info} details={details} extraGuide={ai.guide} />
        {coord && (
          <View
            testID="place-sheet-forecast"
            onLayout={(e) => {
              position.current.y = e.nativeEvent.layout.y;
              checkVisibility();
            }}
            className="border-t border-hairline pt-3"
          >
            <View className="pb-3">
              <SkyLink
                lat={coord.lat}
                lon={coord.lon}
                name={name}
                date={props.visitDate}
                arrival={poi.planned_arrival_at}
                tripId={tripId}
              />
            </View>
            <PlaceSheetWeather
              tripId={tripId}
              poiId={poi.poi_id}
              weather={weather}
              detailEnabled={Boolean(seen && view?.weather_detail_available)}
            />
          </View>
        )}
      </ScrollView>
    </PlaceSheetFrame>
  );
}

function Fact({
  icon: Icon,
  id,
  children,
}: {
  icon: typeof MapPin;
  id: string;
  children: ReactNode;
}) {
  const { ink } = usePalette();
  return (
    <View testID={'place-sheet-' + id} className="flex-row items-start gap-3">
      <Icon size={20} color={ink} />
      <View className="flex-1 gap-1">{children}</View>
    </View>
  );
}

/** `소개` 항목 — 원천 소개(있으면)와, 원천 소개문이 없을 때의 위키백과를 원천 이미지 아래에. */
function AboutContent({
  introduction,
  layout,
  failedImageUrls,
  onImageError,
}: {
  introduction: SourceIntroductionData | null;
  layout: IntroductionLayout;
  failedImageUrls: ReadonlySet<string>;
  onImageError: (url: string) => void;
}) {
  return (
    <View className="gap-3">
      {layout.sourceInAbout && introduction ? (
        <SourceIntroduction
          introduction={introduction}
          failedImageUrls={failedImageUrls}
          onImageError={onImageError}
        />
      ) : null}
      {layout.wikipediaInAbout ? (
        <WikipediaIntroduction wikipedia={layout.wikipediaInAbout} />
      ) : null}
    </View>
  );
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View className="gap-0.5">
      <Text className="text-sm font-semibold text-muted">{label}</Text>
      {children}
    </View>
  );
}

/** 열 수 없는 주소(`url`이 null)는 글자로만 보인다. */
function LinkText({ url, label, testID }: { url: string | null; label: string; testID?: string }) {
  if (!url)
    return (
      <Text className="text-sm text-body" testID={testID}>
        {label}
      </Text>
    );
  return (
    <Text
      accessibilityRole="link"
      onPress={() => void Linking.openURL(url)}
      className="min-h-[48px] min-w-[48px] py-3 text-sm text-ink underline"
      testID={testID}
    >
      {label}
    </Text>
  );
}

function DetailsList({ details }: { details: PoiPlaceDetails }) {
  return (
    <View className="gap-2" testID="place-sheet-hours-body">
      {details.opening_hours.length > 0 ? (
        <DetailRow label="영업시간">
          {details.opening_hours.map((line) => (
            <Text key={line} className="text-sm text-body">
              {line}
            </Text>
          ))}
        </DetailRow>
      ) : null}
      {details.closed_days ? (
        <DetailRow label="휴무일">
          <Text className="text-sm text-body">{details.closed_days}</Text>
        </DetailRow>
      ) : null}
      {details.phone ? (
        <DetailRow label="전화">
          <LinkText url={telHref(details.phone)} label={details.phone} testID="place-sheet-phone" />
        </DetailRow>
      ) : null}
      {details.website ? (
        <DetailRow label="웹사이트">
          <LinkText url={safeExternalUrl(details.website)} label={details.website} />
        </DetailRow>
      ) : null}
    </View>
  );
}

/** 저장된 전화가 없을 때 카카오에서 표시 시점에 찾은 전화(저장하지 않음) + 출처 링크. */
function KakaoPhone({ tripId, poiId }: { tripId: string; poiId: string }) {
  const match = useKakaoPhone(tripId, poiId, true).data;
  if (!match?.phone) return null;
  return (
    <View className="mt-2 gap-0.5" testID="place-sheet-kakao-phone">
      <Text className="text-sm font-semibold text-muted">전화 (카카오)</Text>
      <View className="flex-row flex-wrap items-center gap-x-2">
        <LinkText url={telHref(match.phone)} label={match.phone} />
        {match.provider_url ? <LinkText url={match.provider_url} label="출처: 카카오맵" /> : null}
      </View>
    </View>
  );
}

function HoursContent({
  schedule,
  tripId,
  poiId,
  loading,
  hours,
  details,
  refreshing,
  refreshError,
  refreshed,
  onRefresh,
}: {
  schedule: VisitGuideRow[];
  tripId: string;
  poiId: string;
  loading: boolean;
  hours: CardHours | null;
  details: PoiPlaceDetails | null;
  refreshing: boolean;
  refreshError: string | null;
  refreshed: boolean;
  onRefresh: () => void;
}) {
  // 저장된 전화(공공데이터)가 있으면 카카오를 부르지 않는다.
  const needsKakaoPhone = !loading && !details?.phone;
  let body: ReactNode;
  if (loading && !details) body = <Muted>불러오는 중</Muted>;
  else if (hasAnyPlaceDetail(details)) body = <DetailsList details={details} />;
  else body = hours || schedule.length ? null : <Muted>확인된 영업 정보가 없습니다.</Muted>;
  return (
    <View className="gap-2">
      {hours && hours.week.length > 0 && (
        <DetailRow label="주간 영업시간">
          {hours.week.map(({ day, text, today, timed }) => (
            <View
              key={day || text}
              testID={`place-sheet-hours-${day}`}
              className={`flex-row items-center justify-between gap-2 rounded-sm px-2 py-1 ${today ? 'bg-pv-selected' : ''}`}
            >
              <View className="shrink-0 flex-row items-center gap-1.5">
                <Text
                  className={
                    today ? 'text-sm font-semibold text-pv-on-selected' : 'text-sm text-body'
                  }
                >
                  {day}
                </Text>
                {today && (
                  <Text className="rounded-full bg-pv-accent px-2 py-0.5 text-xs font-semibold text-pv-on-accent">
                    오늘
                  </Text>
                )}
              </View>
              <Text
                className={
                  timed
                    ? `flex-1 text-right text-sm font-semibold tabular-nums ${today ? 'text-pv-on-selected' : 'text-ink'}`
                    : `flex-1 text-right text-sm ${today ? 'text-pv-on-selected' : 'text-muted'}`
                }
              >
                {text}
              </Text>
            </View>
          ))}
        </DetailRow>
      )}
      {hours?.groups.map(({ label, lines }) => (
        <View key={label} className="border-t border-hairline pt-2">
          <DetailRow label={label}>
            <Text className="text-sm text-body">{lines.join('\n')}</Text>
          </DetailRow>
        </View>
      ))}
      {hours && <Muted>{hours.source}</Muted>}
      {body}
      <GuideRows rows={schedule} />
      {needsKakaoPhone ? <KakaoPhone tripId={tripId} poiId={poiId} /> : null}
      <View className="flex-row items-center gap-2">
        <Muted className="flex-1">
          {!hours || hasAnyPlaceDetail(details) ? placeDetailsSourceLine(details) : ''}
        </Muted>
        <Button
          label="다시 읽어오기"
          variant="secondary"
          loading={refreshing}
          disabled={loading}
          onPress={onRefresh}
        />
      </View>
      {refreshError ? <Text className="text-sm text-error-text">{refreshError}</Text> : null}
      {refreshed ? (
        <Text className="text-sm text-success-text">장소 정보를 다시 읽어왔습니다.</Text>
      ) : null}
    </View>
  );
}

function LinksContent({ userUrl, website }: { userUrl: string | null; website: string | null }) {
  const links = [userUrl, website && website !== userUrl ? website : null].filter(
    (value): value is string => Boolean(value),
  );
  if (links.length === 0) return null;
  return (
    <Fact icon={Link2} id="links">
      {links.map((url) => (
        <LinkText key={url} url={safeExternalUrl(url)} label={url} />
      ))}
    </Fact>
  );
}

function visitLabel(view: TripView | undefined, poiId: string) {
  for (const day of view?.days ?? []) {
    const stop = day.pois.findIndex((item) => item.poi_id === poiId);
    if (stop >= 0) return day.day_index + '일차 ' + (stop + 1) + '번째';
  }
  return null;
}

function SheetHeader({
  infoAction,
  name,
  categoryLabel,
  info,
  expanded,
  onClose,
  visit,
}: {
  name: string;
  infoAction: ReactNode;
  categoryLabel: unknown;
  info: FeatureSourceInfo;
  expanded: boolean;
  onClose: () => void;
  visit: string | null;
}) {
  const { ink } = usePalette();
  const station = stationLines(info.place);
  const category = [categoryLabel, featureCategory(info.place)].find(
    (label): label is string => typeof label === 'string' && !!label.trim() && !/\d{8}/.test(label),
  );
  const subtitle = [category, visit].filter(Boolean).join(' · ');
  return (
    <View className="gap-1 pb-2">
      <View className="flex-row items-start gap-2">
        <View className="min-w-0 flex-1">
          <Text
            accessibilityRole="header"
            numberOfLines={expanded ? undefined : 2}
            className="font-pinvi-bold text-xl text-ink"
            testID="place-sheet-title"
          >
            {name}
          </Text>
          {station && (
            <Text className="text-xs font-semibold text-pv-accent-text">
              {station.lines
                .map((l) => l.line_name)
                .filter(Boolean)
                .join(' · ')}
            </Text>
          )}
          {subtitle ? (
            <Text
              testID="place-sheet-subtitle"
              numberOfLines={expanded ? undefined : 1}
              className="text-sm text-muted"
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
        {infoAction}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="닫기"
          onPress={onClose}
          className="h-[48px] w-[48px] items-center justify-center rounded-full bg-surface-soft active:bg-surface-strong"
        >
          <X size={22} color={ink} />
        </Pressable>
      </View>
    </View>
  );
}

function SheetSummary({
  info,
  phone,
  notice,
  weather,
  onForecast,
}: {
  info: FeatureSourceInfo;
  phone?: string | null;
  notice: string | null;
  weather: ReturnType<typeof usePoiWeather>;
  onForecast?: (() => void) | undefined;
}) {
  const { ink } = usePalette();
  const now = useMinuteNow();
  const card: FeatureWeatherCard | null = 'card' in weather ? weather.card : null;
  const { closure, operationUnconfirmed } = info;
  const alerts = useMemo(() => (now ? activeAlerts(card, now) : []), [card, now]);
  return (
    <>
      {closure && <TemporarilyClosedBadge asOf={closure.asOf} testID="place-sheet-closed" />}
      {operationUnconfirmed && (
        <OperationUnconfirmedNotice
          testID="place-sheet-unconfirmed"
          phone={phone ?? info.place?.phone}
        />
      )}
      {notice && <Text className="text-sm text-error-text">{notice}</Text>}
      {alerts.length > 0 && (
        <Text className="text-sm font-semibold text-error-text" testID="place-sheet-alert">
          {alerts.map((a) => a.title).join(', ')}
        </Text>
      )}
      {onForecast && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="날씨 예보"
          onPress={onForecast}
          className={
            'min-h-[56px] flex-row flex-wrap content-center items-center justify-between px-4 py-2 active:opacity-80 ' +
            mapWeather
          }
        >
          {now && currentWeather(card, now) ? (
            <View>
              <WeatherBadge card={card} />
            </View>
          ) : (
            <View className="flex-row items-center gap-1">
              <CloudSun size={18} color={ink} />
            </View>
          )}
          <Text className="font-pinvi-semibold text-ink">날씨 예보</Text>
        </Pressable>
      )}
    </>
  );
}

function SheetFacts({
  schedule,
  website,
  info,
  name,
  poi,
  tripId,
  details,
  loading,
  refresh,
  showSources,
  onExpand,
}: {
  schedule: VisitGuideRow[];
  website: string | null;
  info: FeatureSourceInfo;
  name: string;
  poi: TripViewPoi;
  tripId: string;
  details: PoiPlaceDetails | null;
  loading: boolean;
  refresh: ReturnType<typeof usePlaceDetails>['refresh'];
  showSources: boolean;
  onExpand: () => void;
}) {
  const { address, hours, closure } = info;
  const station = stationLines(info.place);
  return (
    <View className="gap-2 border-t border-hairline pt-3">
      {poi.user_note?.trim() ? (
        <Fact icon={NotebookPen} id="memo">
          <Text selectable className="text-sm text-body">
            {poi.user_note.trim()}
          </Text>
        </Fact>
      ) : null}
      {address && address !== name ? (
        <Fact icon={MapPin} id="address">
          <Text selectable className="text-sm text-body">
            {address}
          </Text>
        </Fact>
      ) : null}
      {station && details?.phone ? (
        <Fact icon={Phone} id="phone-row">
          <LinkText url={telHref(details.phone)} label={details.phone} />
        </Fact>
      ) : null}
      <HoursDisclosure
        schedule={schedule}
        hours={hours}
        closure={closure}
        details={details}
        onExpand={onExpand}
      >
        <HoursContent
          schedule={schedule}
          tripId={tripId}
          poiId={poi.poi_id}
          hours={hours}
          loading={loading}
          details={details}
          refreshing={refresh.isPending}
          refreshError={refresh.isError ? placeDetailsRefreshErrorMessage(refresh.error) : null}
          refreshed={refresh.isSuccess}
          onRefresh={() => refresh.mutate()}
        />
      </HoursDisclosure>
      <LinksContent userUrl={poi.user_url} website={website} />
      {showSources && info.place ? <PlaceSources card={info.place} /> : null}
    </View>
  );
}

function Introductions({
  extraGuide,
  info,
  details,
}: {
  extraGuide: ReactNode;
  info: FeatureSourceInfo;
  details: PoiPlaceDetails | null;
}) {
  const { introduction, visitGuides, wikipedia } = info;
  const [failedImageUrls, setFailedImageUrls] = useState<ReadonlySet<string>>(() => new Set());
  // 위키백과(ADR-082): 원천 소개문이 없으면 소개 항목 안(원천 이미지 아래), 있으면 섞지 않는 별도 항목.
  const layout = introductionLayout(introduction, wikipedia, failedImageUrls);
  const onImageError = (url: string) => setFailedImageUrls((prev) => new Set(prev).add(url));
  const about = layout.about ? (
    <AboutContent
      introduction={introduction}
      layout={layout}
      failedImageUrls={failedImageUrls}
      onImageError={onImageError}
    />
  ) : null;
  const wikipediaSection = layout.wikipediaSeparate ? (
    <WikipediaIntroduction wikipedia={layout.wikipediaSeparate} />
  ) : null;
  // 영업 정보 항목이 이미 보이는 이용시간·휴무는 이용 안내에서 뺀다(같은 원문이 두 번 보이지 않게).
  const shownGuides = visitGuides
    .map((guide) => ({ guide, omit: omitShownHours(details, guide.provider) }))
    .filter(({ guide, omit }) => visitGuideHasContent(guide, { omit }));
  const guide = shownGuides.length ? <VisitGuides guides={shownGuides} /> : null;
  return (
    <>
      {' '}
      {about && (
        <View testID="place-sheet-about" className="border-t border-hairline pt-3">
          {about}
        </View>
      )}
      {!introduction?.overview && <PlaceEncyclopedia article={info.place?.article} />}
      {(guide || extraGuide) && (
        <View testID="place-sheet-guide" className="gap-1.5 border-t border-hairline pt-3">
          <Text accessibilityRole="header" className="text-base font-semibold text-ink">
            이용 안내
          </Text>
          {guide}
          {extraGuide}
        </View>
      )}
      <InfoSections sections={info.detail?.info_sections} />
      {info.detail ? (
        <ParkLots parkId={info.detail.park_id} address={info.detail.address_line} />
      ) : null}
      {introduction?.overview && <PlaceEncyclopedia article={info.place?.article} />}
      {wikipediaSection && (
        <View testID="place-sheet-wikipedia" className="border-t border-hairline pt-3">
          {wikipediaSection}
        </View>
      )}
    </>
  );
}

function HoursDisclosure({
  schedule,
  hours,
  closure,
  details,
  onExpand,
  children,
}: {
  schedule: VisitGuideRow[];
  hours: CardHours | null;
  closure: FeatureSourceInfo['closure'];
  details: PoiPlaceDetails | null;
  onExpand: () => void;
  children: ReactNode;
}) {
  const { ink } = usePalette();
  const now = useMinuteNow();
  const [hoursOpen, setHoursOpen] = useState(false);
  const lines = schedule.find((row) => row.key === 'hours')?.lines ?? details?.opening_hours ?? [];
  const today = hours?.headline || (!closure && now ? todayHoursLine(lines, now) : null);
  return (
    <View className="overflow-hidden rounded-pv-option bg-surface-soft">
      <Pressable
        testID="place-sheet-hours-toggle"
        accessibilityRole="button"
        accessibilityLabel={today ? '영업 정보 ' + today : '영업 정보'}
        accessibilityState={{ expanded: hoursOpen }}
        onPress={() => {
          if (!hoursOpen) onExpand();
          setHoursOpen(!hoursOpen);
        }}
        className="min-h-[56px] flex-row items-center gap-3 px-4 py-2 active:bg-surface-strong"
      >
        <Clock size={20} color={ink} />
        <View className="flex-1">
          <View className="flex-row items-center gap-1.5">
            {hours?.active && <View className="h-2 w-2 rounded-full bg-pv-accent" />}
            <Text
              testID={today ? 'place-sheet-today-hours' : undefined}
              className="shrink text-sm font-semibold text-ink"
            >
              {today || '영업 정보'}
            </Text>
          </View>
          {hours && <Text className="text-xs text-muted tabular-nums">{hours.asOf}</Text>}
        </View>
        {hoursOpen ? <ChevronUp size={20} color={ink} /> : <ChevronDown size={20} color={ink} />}
      </Pressable>
      {hoursOpen && (
        <View testID="place-sheet-hours" className="px-4 pb-4">
          {children}
        </View>
      )}
    </View>
  );
}
