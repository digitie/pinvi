import { usePalette } from '../lib/theme';
import { useReducedMotion } from 'react-native-reanimated';
import { featureCategory } from '@pinvi/hooks/mobility';
import { PlaceSheetFrame } from './PlaceSheetFrame';
import { Route, PencilLine } from 'lucide-react-native';
import { AiPlaceInfo } from './AiPlaceInfo';
import { Forecast, MapLinkButton } from './PlaceExtras';
import { PlaceTransport } from './TransportInsights';
import { useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useMinuteNow } from '@pinvi/hooks';
import {
  activeAlerts,
  currentWeather,
  introductionLayout,
  type IntroductionLayout,
  omitShownHours,
  visitGuideHasContent,
  buildMapLinks,
  featureResolutionNotice,
  hasAnyPlaceDetail,
  placeDetailsRefreshErrorMessage,
  placeDetailsSourceLine,
  safeExternalUrl,
  telHref,
  type CardHours,
  remainingPlaceDetails,
  todayHoursLine,
  type MapLink,
} from '@pinvi/domain';
import type {
  FeatureWeatherCard,
  PoiPlaceDetails,
  SourceIntroduction as SourceIntroductionData,
  TripViewPoi,
} from '@pinvi/schemas';
import { useFeatureSourceInfo } from '../lib/featureIntroduction';
import { MAP_APP_NAME } from '../lib/mapApps';
import { useKakaoPhone, usePlaceDetails } from '../lib/placeDetails';
import { usePoiWeather } from '../lib/poiWeather';

import { WeatherBadge } from './PoiWeatherBadge';
import { OperationUnconfirmedNotice } from './OperationUnconfirmedBadge';
import { PlacePhotoPreview, SourceIntroduction } from './SourceIntroduction';
import { TemporarilyClosedBadge } from './TemporarilyClosedBadge';
import { VisitGuides } from './VisitGuide';
import { WikipediaIntroduction } from './WikipediaIntroduction';
import { Button, Muted } from './ui';

type SectionKey =
  'forecast' | 'about' | 'wikipedia' | 'guide' | 'hours' | 'memo' | 'links' | 'maps';

export interface PlaceSheetProps {
  visitDate?: string | null;
  tripId: string;
  poi: TripViewPoi;
  coord: { lon: number; lat: number } | null;
  /** 편집할 수 있는 사람이면 장소 편집 화면(`poi/[poiId]`)으로 가는 버튼을 보인다. */
  canEdit: boolean;
  onClose: () => void;
}

/**
 * 읽기 전용 장소 정보 아래 시트 — 웹 `PlaceInfoPanel`(#754) 모바일 대응.
 *
 * 이름·날씨는 상단에 고정하고, 영업 정보(저장된 정보 + 저장된 전화가
 * 없을 때 카카오 전화 #758)·메모·링크·지도 앱 열기는 접힌 항목 버튼으로 둔다(한 번에 하나만 펼친다). 편집은
 * 기존 장소 편집 화면에서 한다.
 */
export function PlaceSheet({ visitDate, tripId, poi, coord, canEdit, onClose }: PlaceSheetProps) {
  const router = useRouter();
  const reducedMotion = useReducedMotion();
  const [expanded, setExpanded] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const name = poi.title ?? '장소';
  const [openSection, setOpenSection] = useState<SectionKey | null>(null);
  // 좌표를 모르는 장소는 날씨를 묻지 않는다(목록 배지와 같은 공유 캐시).
  const weather = usePoiWeather(tripId, coord ? poi.poi_id : null);
  const card = 'card' in weather ? weather.card : null;
  const { query, refresh } = usePlaceDetails(tripId, poi.poi_id);
  const info = useFeatureSourceInfo(poi.feature_id);
  const { address, introduction, visitGuides, wikipedia, closure, hours, operationUnconfirmed } =
    info;
  const details = remainingPlaceDetails(query.data ?? null, hours);
  const mapLinks = useMemo(
    () => (coord ? buildMapLinks({ name, ...coord }, { appName: MAP_APP_NAME }) : []),
    [coord, name],
  );
  // 출처 소개·이용 안내는 보여 줄 값이 있을 때만 항목으로 둔다(빈 항목 없음). 응답이 늦게 와도 앞 항목
  // 버튼이 밀리지 않게 고정 항목 뒤(지도 앱 앞)에 붙는다. 깨진 이미지는 시트가 기억해 항목 존재와 내용이
  // 같은 기준(`introductionHasContent`)을 쓴다 — 내용이 사라지면 항목과 펼침도 사라진다.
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
  const sectionKeys = sheetSectionKeys({
    about: Boolean(about),
    wikipedia: Boolean(wikipediaSection),
    guide: Boolean(guide),
    maps: mapLinks.length > 0,
    forecast: Boolean(card),
  });
  const shownSection = openSection && sectionKeys.includes(openSection) ? openSection : null;
  const openEditor = () => {
    onClose();
    router.push(`/trips/${tripId}/poi/${poi.poi_id}`);
  };

  const toggleSection = (next: SectionKey | null) => {
    setOpenSection(next);
    if (next) setExpanded(true);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };
  const phone = details?.phone ? telHref(details.phone) : null;
  return (
    <PlaceSheetFrame
      reducedMotion={reducedMotion}
      name={name}
      expanded={expanded}
      onExpand={setExpanded}
      onClose={onClose}
      header={
        <PlaceHeader
          subtitle={featureCategory(info.place)}
          name={name}
          card={card}
          forecastOpen={shownSection === 'forecast'}
          onForecast={() => toggleSection(shownSection === 'forecast' ? null : 'forecast')}
          onClose={onClose}
        />
      }
    >
      <ScrollView ref={scroll} showsVerticalScrollIndicator={false}>
        <SheetSummary
          poi={poi}
          card={card}
          details={details}
          hours={hours}
          closure={closure}
          operationUnconfirmed={operationUnconfirmed}
        />
        <SavedSummary poi={poi} address={address} name={name} />
        <PlaceShortcuts
          hasMaps={mapLinks.length > 0}
          mapsOpen={shownSection === 'maps'}
          onMaps={() => toggleSection(shownSection === 'maps' ? null : 'maps')}
          phone={phone}
          openEditor={canEdit ? openEditor : undefined}
        />
        <SectionToggles keys={sectionKeys} open={shownSection} onToggle={toggleSection} />
        {shownSection ? (
          <View className="mt-2" testID={`place-sheet-${shownSection}`}>
            <SectionContent
              card={card}
              section={shownSection}
              tripId={tripId}
              poi={poi}
              details={details}
              hours={hours}
              detailsLoading={query.isLoading}
              refresh={refresh}
              mapLinks={mapLinks}
              about={about}
              wikipedia={wikipediaSection}
              guide={guide}
            />
          </View>
        ) : introduction ? (
          <PlacePhotoPreview
            introduction={introduction}
            failedImageUrls={failedImageUrls}
            onImageError={onImageError}
          />
        ) : null}
        <PlaceTransport info={info} name={name} />
        <AiPlaceInfo
          canEdit={canEdit}
          key={tripId + ':' + poi.poi_id}
          tripId={tripId}
          poiId={poi.poi_id}
          date={visitDate}
          hasHours={Boolean(hours || query.data?.opening_hours.length)}
          hasWebsite={Boolean(query.data?.website)}
        />
      </ScrollView>
    </PlaceSheetFrame>
  );
}

/** 항목 순서 — 고정 항목(영업 정보·메모·링크) 뒤에 값이 있는 항목만, 지도 앱이 마지막. */
function sheetSectionKeys(has: {
  about: boolean;
  wikipedia: boolean;
  guide: boolean;
  maps: boolean;
  forecast: boolean;
}): SectionKey[] {
  const optional: SectionKey[] = ['about', 'wikipedia', 'guide', 'maps', 'forecast'];
  return ['hours', 'memo', 'links', ...optional.filter((key) => has[key as keyof typeof has])];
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

const SECTION_TITLES: Record<SectionKey, string> = {
  forecast: '날씨·예보',
  about: '소개',
  wikipedia: '위키백과',
  guide: '이용 안내',
  hours: '영업 정보',
  memo: '메모',
  links: '링크',
  maps: '지도 앱',
};

function PlaceHeader({
  subtitle,
  name,
  card,
  forecastOpen,
  onForecast,
  onClose,
}: {
  name: string;
  card: FeatureWeatherCard | null;
  subtitle?: string | null;
  forecastOpen: boolean;
  onForecast: () => void;
  onClose: () => void;
}) {
  const now = useMinuteNow();
  return (
    <View className="mb-2 flex-row items-center gap-2">
      <View className="flex-1">
        <Text
          accessibilityRole="header"
          numberOfLines={2}
          className="text-lg font-bold text-ink"
          testID="place-sheet-title"
        >
          {name}
        </Text>
        {subtitle ? (
          <Text numberOfLines={1} className="text-sm text-muted">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {card ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="날씨 예보"
          accessibilityState={{ expanded: forecastOpen }}
          onPress={onForecast}
          className="min-h-11 justify-center rounded-full bg-surface-soft px-3"
        >
          {now && currentWeather(card, now) ? (
            <WeatherBadge card={card} />
          ) : (
            <Text className="text-sm font-semibold text-ink">날씨</Text>
          )}
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="닫기"
        onPress={onClose}
        className="h-11 w-11 items-center justify-center rounded-full bg-surface-soft"
      >
        <Text className="text-2xl text-ink">×</Text>
      </Pressable>
    </View>
  );
}

function SheetSummary({
  poi,
  card,
  details,
  hours,
  closure,
  operationUnconfirmed,
}: {
  poi: TripViewPoi;
  card: FeatureWeatherCard | null;
  details: PoiPlaceDetails | null;
  hours: CardHours | null;
  /** 원천(고캠핑)이 밝힌 휴장(ADR-085) — 기준일과 함께. 휴장이 아니면 null. */
  closure: { asOf: string | null } | null;
  operationUnconfirmed: boolean;
}) {
  const now = useMinuteNow();
  const alerts = useMemo(() => (now ? activeAlerts(card, now) : []), [card, now]);
  const todayHours = hours
    ? hours.headline
    : !closure && details && now
      ? todayHoursLine(details.opening_hours, now)
      : null;
  const resolutionNotice = featureResolutionNotice(poi.feature_resolution_state);
  return (
    <View className="gap-1">
      <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
        {closure ? (
          <TemporarilyClosedBadge asOf={closure.asOf} testID="place-sheet-closed" />
        ) : null}
        {operationUnconfirmed ? (
          <OperationUnconfirmedNotice testID="place-sheet-unconfirmed" phone={details?.phone} />
        ) : null}
        {todayHours && hours ? (
          <View className="shrink gap-0.5">
            <View className="flex-row items-center gap-1.5">
              {hours.active && (
                <View accessible={false} className="h-2 w-2 rounded-full bg-primary" />
              )}
              <Text
                className="shrink text-sm font-semibold text-ink"
                testID="place-sheet-today-hours"
              >
                {todayHours}
              </Text>
            </View>
            <Text className="text-xs text-muted tabular-nums">{hours.asOf}</Text>
          </View>
        ) : todayHours ? (
          <Text className="text-xs text-body" testID="place-sheet-today-hours">
            {todayHours}
          </Text>
        ) : null}
      </View>
      {resolutionNotice ? (
        <Text className="text-xs text-error-text">{resolutionNotice}</Text>
      ) : null}
      {alerts.length > 0 ? (
        <Text className="text-xs font-semibold text-error-text" testID="place-sheet-alert">
          {alerts.map((alert) => alert.title).join(', ')}
        </Text>
      ) : null}
    </View>
  );
}

/** 접힌 항목 버튼 한 줄 — 한 번에 하나만 펼친다. */
function SectionToggles({
  keys,
  open,
  onToggle,
}: {
  keys: SectionKey[];
  open: SectionKey | null;
  onToggle: (next: SectionKey | null) => void;
}) {
  return (
    <View className="mt-2 flex-row flex-wrap gap-1 border-t border-hairline pt-2">
      {keys.map((key) => {
        const expanded = key === open;
        return (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            onPress={() => onToggle(expanded ? null : key)}
            testID={`place-sheet-${key}-toggle`}
            className={`min-h-11 justify-center rounded-sm px-3 ${expanded ? 'bg-ink' : 'bg-surface-soft'}`}
          >
            <Text className={`text-xs font-semibold ${expanded ? 'text-canvas' : 'text-ink'}`}>
              {SECTION_TITLES[key]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function SectionContent({
  card,
  section,
  tripId,
  poi,
  details,
  hours,
  detailsLoading,
  refresh,
  mapLinks,
  about,
  wikipedia,
  guide,
}: {
  card: FeatureWeatherCard | null;
  section: SectionKey;
  tripId: string;
  poi: TripViewPoi;
  details: PoiPlaceDetails | null;
  hours: CardHours | null;
  detailsLoading: boolean;
  refresh: ReturnType<typeof usePlaceDetails>['refresh'];
  mapLinks: MapLink[];
  about: ReactNode;
  wikipedia: ReactNode;
  guide: ReactNode;
}) {
  switch (section) {
    case 'forecast':
      return <Forecast card={card} />;
    case 'about':
      return about;
    case 'wikipedia':
      return wikipedia;
    case 'guide':
      return guide;
    case 'hours':
      return (
        <HoursContent
          tripId={tripId}
          poiId={poi.poi_id}
          hours={hours}
          loading={detailsLoading}
          details={details}
          refreshing={refresh.isPending}
          refreshError={refresh.isError ? placeDetailsRefreshErrorMessage(refresh.error) : null}
          refreshed={refresh.isSuccess}
          onRefresh={() => refresh.mutate()}
        />
      );
    case 'memo':
      return poi.user_note?.trim() ? (
        <Text selectable className="text-sm text-body">
          {poi.user_note}
        </Text>
      ) : (
        <Muted>메모가 없습니다.</Muted>
      );
    case 'links':
      return <LinksContent userUrl={poi.user_url} website={details?.website ?? null} />;
    case 'maps':
      return (
        <View className="flex-row gap-2">
          {mapLinks.map((link) => (
            <MapLinkButton key={link.provider} link={link} />
          ))}
        </View>
      );
  }
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View className="gap-0.5">
      <Text className="text-xs font-semibold text-muted">{label}</Text>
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
      className="text-sm text-primary"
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
      <Text className="text-xs font-semibold text-muted">전화 (카카오)</Text>
      <View className="flex-row flex-wrap items-center gap-x-2">
        <LinkText url={telHref(match.phone)} label={match.phone} />
        {match.provider_url ? <LinkText url={match.provider_url} label="출처: 카카오맵" /> : null}
      </View>
    </View>
  );
}

function HoursContent({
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
  else body = hours ? null : <Muted>확인된 영업 정보가 없습니다.</Muted>;
  return (
    <View className="gap-2">
      {hours && hours.week.length > 0 && (
        <DetailRow label="주간 영업시간">
          {hours.week.map(({ day, text, today, timed }) => (
            <View
              key={day || text}
              testID={`place-sheet-hours-${day}`}
              className={`flex-row items-center justify-between gap-2 rounded-sm px-2 py-1 ${today ? 'bg-primary-tint-soft' : ''}`}
            >
              <View className="shrink-0 flex-row items-center gap-1.5">
                <Text className={today ? 'text-sm font-semibold text-ink' : 'text-sm text-body'}>
                  {day}
                </Text>
                {today && (
                  <Text className="rounded-full bg-primary-tint px-1.5 py-0.5 text-xs font-semibold text-ink">
                    오늘
                  </Text>
                )}
              </View>
              <Text
                className={
                  timed
                    ? 'flex-1 text-right text-sm font-semibold text-ink tabular-nums'
                    : 'flex-1 text-right text-sm text-muted'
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
      {refreshError ? <Text className="text-xs text-error-text">{refreshError}</Text> : null}
      {refreshed ? (
        <Text className="text-xs text-success-text">장소 정보를 다시 읽어왔습니다.</Text>
      ) : null}
    </View>
  );
}

function LinksContent({ userUrl, website }: { userUrl: string | null; website: string | null }) {
  const links = [userUrl, website && website !== userUrl ? website : null].filter(
    (value): value is string => Boolean(value),
  );
  if (links.length === 0) return <Muted>링크가 없습니다.</Muted>;
  return (
    <View className="gap-1">
      {links.map((url) => (
        <LinkText key={url} url={safeExternalUrl(url)} label={url} />
      ))}
    </View>
  );
}

function SavedSummary({
  poi,
  address,
  name,
}: {
  poi: TripViewPoi;
  address: string | null;
  name: string;
}) {
  return (
    <>
      <Muted>일정에 저장됨{poi.user_note?.trim() ? ' · 메모 작성됨' : ''}</Muted>
      {address && address !== name ? (
        <Text selectable className="text-sm text-body">
          {address}
        </Text>
      ) : null}
    </>
  );
}

function PlaceShortcuts({
  hasMaps,
  mapsOpen,
  onMaps,
  phone,
  openEditor,
}: {
  hasMaps: boolean;
  mapsOpen: boolean;
  onMaps: () => void;
  phone: string | null;
  openEditor?: () => void;
}) {
  const { ink } = usePalette();
  return (
    <View className="my-2 flex-row flex-wrap items-center gap-2">
      {hasMaps ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: mapsOpen }}
          onPress={onMaps}
          className="min-h-11 flex-row items-center gap-1.5 rounded-sm border border-hairline bg-surface-soft px-3"
        >
          <Route size={16} color={ink} />
          <Text className="text-sm font-semibold text-ink">길찾기</Text>
        </Pressable>
      ) : null}
      {phone ? (
        <Pressable
          accessibilityRole="link"
          onPress={() => void Linking.openURL(phone)}
          className="min-h-11 justify-center rounded-sm border border-hairline px-3"
        >
          <Text className="text-sm font-semibold text-ink">전화</Text>
        </Pressable>
      ) : null}
      {openEditor ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="장소 편집"
          onPress={openEditor}
          className="min-h-11 flex-row items-center gap-1.5 rounded-sm border border-hairline px-3"
        >
          <PencilLine size={16} color={ink} />
          <Text className="text-sm font-semibold text-ink">장소 편집</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
