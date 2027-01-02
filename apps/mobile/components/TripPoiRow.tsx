import { ArrowDown, ArrowUp, CalendarDays, EllipsisVertical, Trash2 } from 'lucide-react-native';
import { usePalette } from '../lib/theme';
import { BottomSheet } from './BottomSheet';
import { MenuRow } from './MenuList';
import { useRef } from 'react';
import { useFeatureSourceInfo } from '../lib/featureIntroduction';
import {
  cardTemporarilyClosed,
  cardVisitGuides,
  closureAsOfLabel,
  formatKstTime,
  todayHoursLine,
} from '@pinvi/domain';
import type { FeatureDetailCard } from '@pinvi/schemas';
import type { PoiDrag } from '../lib/usePoiDrag';
import {
  AccessibilityInfo,
  Animated,
  Platform,
  ScrollView,
  Pressable,
  Text,
  View,
  type HostInstance,
} from 'react-native';
import type { TripViewPoi } from '@pinvi/schemas';
import { featureResolutionNotice, paletteHex, type TripMapPoint } from '@pinvi/domain';
import { OperationUnconfirmedBadge } from './OperationUnconfirmedBadge';
import { SafetySigns } from './PlaceInfo';
import { PoiWeatherBadge } from './PoiWeatherBadge';
import { SunTimes } from './SkyLink';
import { Body, Muted } from './ui';

type PoiRowProps = {
  drag?: PoiDrag;
  visit?: { date: string | null; holiday: boolean; count?: number };
  ordinal?: number;
  poi: Pick<
    TripViewPoi,
    | 'poi_id'
    | 'title'
    | 'feature_resolution_state'
    | 'display_marker_color'
    | 'marker_color'
    | 'operation_unconfirmed'
    | 'safety_signs'
    | 'user_note'
  > & {
    planned_arrival_at?: string | null;
    planned_departure_at?: string | null;
    feature_id?: string | null;
    version?: number;
  };
  point: TripMapPoint | undefined;
  selected: boolean;
  onPress: (poiId: string) => void;
  registerRow: (poiId: string, node: HostInstance | null) => void;
  weatherTripId?: string | null;
  /** 방문 날짜. 있으면 이 장소의 그날 일출·일몰을 적는다. */
  sunDate?: string | null;
  showNote?: boolean;
  /** 있으면 줄 끝에 '정보' 버튼 — 읽기 전용 장소 정보 시트를 연다. */
  onInfo?: (poiId: string) => void;
};
/**
 * 일정의 장소 한 줄(여행 상세·공유 화면 공용). 점 색은 지도 마커와 같은 값(서버 `display_marker_color` 우선,
 * ADR-055)이다. 누르면 지도에서 그 장소로 간다(좌표가 없으면 줄만 고른다).
 *
 * `weatherTripId`가 있으면(로그인한 여행 화면) 좌표를 아는 장소의 현재 날씨 배지를 단다 — 장소별 날씨 API는
 * 로그인이 필요해 공유 화면은 넘기지 않는다.
 */
export function TripPoiRow({
  drag,
  visit,
  ordinal,
  poi,
  point,
  selected,
  onPress,
  registerRow,
  weatherTripId = null,
  sunDate = null,
  showNote = true,
  onInfo,
}: PoiRowProps) {
  const title = poi.title ?? '제목 없는 장소';
  return (
    <View
      ref={(node) => registerRow(poi.poi_id, node)}
      collapsable={false}
      onLayout={drag?.onRowLayout(poi.poi_id)}
      style={drag?.source?.poi_id === poi.poi_id ? { opacity: 0.4 } : undefined}
      className={`flex-row ${ordinal === 1 ? 'rounded-t-pv-card' : 'rounded-t-md'} ${visit?.count && ordinal === visit.count ? 'rounded-b-pv-card' : 'rounded-b-md'} ${selected ? 'bg-pv-selected' : 'bg-surface-soft'}`}
    >
      <Pressable
        accessibilityRole="button"
        aria-selected={selected}
        accessibilityHint={point ? '지도에서 이 장소로 이동합니다' : undefined}
        onPress={() => onPress(poi.poi_id)}
        testID={`trip-poi-row-${poi.poi_id}`}
        className="min-h-12 flex-1 flex-row items-start gap-3 px-3 py-3 active:opacity-60"
      >
        <PoiRowContent
          visit={visit}
          ordinal={ordinal}
          poi={poi}
          title={title}
          selected={selected}
          point={point}
          weatherTripId={weatherTripId}
          sunDate={sunDate}
          showNote={showNote}
        />
      </Pressable>
      {onInfo ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title} 장소 정보`}
          onPress={() => onInfo(poi.poi_id)}
          testID={`trip-poi-info-${poi.poi_id}`}
          className="min-h-12 min-w-12 items-center self-start justify-center rounded-sm px-2"
        >
          <Text className="text-sm font-semibold text-pv-accent-text">정보</Text>
        </Pressable>
      ) : null}
      <PoiGrip drag={drag} poi={poi} />
    </View>
  );
}

function PoiRowContent({
  selected,
  visit,
  ordinal,
  poi,
  title,
  point,
  weatherTripId,
  sunDate,
  showNote,
}: Pick<
  PoiRowProps,
  'selected' | 'visit' | 'ordinal' | 'poi' | 'point' | 'weatherTripId' | 'sunDate' | 'showNote'
> & {
  title: string;
}) {
  const resolutionNotice = featureResolutionNotice(poi.feature_resolution_state);
  return (
    <>
      {' '}
      <PoiMarker
        numbered={!!visit}
        ordinal={ordinal}
        color={point?.color ?? paletteHex(poi.display_marker_color ?? poi.marker_color)}
        labelColor={point?.labelColor}
      />
      <View className="flex-1">
        <Body className="font-bold text-ink">
          {!visit && ordinal ? ordinal + '. ' : ''}
          {title}
          {resolutionNotice ? ` · (${resolutionNotice})` : ''}
        </Body>
        <PoiDetails
          selected={selected}
          visit={visit}
          poi={poi}
          point={point}
          weatherTripId={weatherTripId}
          sunDate={sunDate}
          showNote={showNote}
        />
      </View>
    </>
  );
}

// 조회 당시 영업 상태·전날 연장 마감과 방문일 운영시간은 구분한다.
function visitHours(card: FeatureDetailCard | null, day: string | null, isHoliday: boolean) {
  if (card?.kind !== 'place') return null;
  if (cardTemporarilyClosed(card))
    return ['현재 휴장', closureAsOfLabel(card)].filter(Boolean).join(' · ');
  const summary = card.hours_summary;
  const exception = summary?.exceptions.find((line) => line.startsWith(day + ': '));
  if (day && exception) return exception.slice(day.length + 2);
  // 여행 일자의 공휴일은 서버에서 is_holiday로 거른다. 주간표에 포함되지 않는 별도 원문이다.
  if (isHoliday) {
    const holiday = summary?.source_text.find((line) => line.startsWith('공휴일: '));
    const times = holiday?.match(/^공휴일: (\d\d):?(\d\d)~(\d\d):?(\d\d)$/);
    if (times) return times[1] + ':' + times[2] + '~' + times[3] + ':' + times[4];
    if (holiday === '공휴일: 휴무') return '휴무';
    return null;
  }
  const week = summary?.week.length
    ? summary.week
    : (card.business_hours
        ?.split('\n')
        .map((line) => line.trim())
        .filter(Boolean) ?? []);
  const line = day
    ? todayHoursLine(week, Date.parse(day + 'T12:00:00+09:00'))
    : week.length === 1 && !/^[월화수목금토일]요일/.test(week[0]!)
      ? week[0]
      : null;
  if (line) {
    const text = line.replace(/^[월화수목금토일]요일:\s*/, '');
    return text === '정보 없음' ? null : text;
  }
  if (week.length || summary?.exceptions.length) return null;
  return (
    cardVisitGuides(card)
      .filter((guide) => guide.hours_apply !== false)
      .map((guide) => guide.usage_hours?.trim())
      .find(Boolean) || null
  );
}

function VisitHours({ id, date, holiday }: { id: string; date: string | null; holiday: boolean }) {
  const { place } = useFeatureSourceInfo(id);
  const hours = visitHours(place ?? null, date, holiday);
  return hours ? (
    <Text className="mt-2 text-sm leading-5 text-body">
      {!/^(체크인|입실|운영시간|이용시간|현재 휴장)/.test(hours) ? '운영시간 ' : ''}
      {hours}
    </Text>
  ) : null;
}

function PoiMarker({
  numbered,
  ordinal,
  color,
  labelColor,
}: {
  numbered: boolean;
  ordinal?: number;
  color: string;
  labelColor?: string | null;
}) {
  if (!numbered)
    return <View className="mt-1 h-3 w-3 rounded-full" style={{ backgroundColor: color }} />;
  return (
    <View
      className="size-7 items-center justify-center rounded-full"
      style={{ backgroundColor: color }}
    >
      <Text className="text-sm font-bold" style={{ color: labelColor ?? '#000' }}>
        {ordinal}
      </Text>
    </View>
  );
}

function VisitTime({ poi, selected }: Pick<PoiRowProps, 'poi' | 'selected'>) {
  const time = formatKstTime(poi.planned_arrival_at ?? poi.planned_departure_at);
  const prefix = poi.planned_arrival_at ? '' : '출발 ';
  return (
    <Text className={`text-sm ${selected ? 'text-pv-on-selected' : 'text-muted'}`}>
      {time ? prefix + time + (Number(time.slice(0, 2)) < 12 ? ' · 오전' : ' · 오후') : '시간 미정'}
    </Text>
  );
}

function PoiDetails({
  selected,
  visit,
  poi,
  point,
  weatherTripId,
  sunDate,
  showNote,
}: Pick<
  PoiRowProps,
  'selected' | 'visit' | 'poi' | 'point' | 'weatherTripId' | 'sunDate' | 'showNote'
>) {
  const tone = selected ? 'text-pv-on-selected' : undefined;
  return (
    <>
      {visit && <VisitTime poi={poi} selected={selected} />}
      {visit && poi.feature_resolution_state === 'found' && poi.feature_id && (
        <VisitHours id={poi.feature_id} {...visit} />
      )}
      {poi.operation_unconfirmed ? (
        <View className="my-0.5 flex-row">
          <OperationUnconfirmedBadge testID={`trip-poi-unconfirmed-${poi.poi_id}`} />
        </View>
      ) : null}
      <SafetySigns signs={poi.safety_signs} selected={selected} />
      {point && weatherTripId ? (
        // 좌표를 아는 장소만 현재 날씨를 묻는다(공유 캐시·동시 2건, 모르면 아무것도 그리지 않는다).
        <PoiWeatherBadge tripId={weatherTripId} poiId={poi.poi_id} selected={selected} />
      ) : null}
      {point && sunDate ? (
        <SunTimes date={sunDate} lat={point.lat} lon={point.lon} selected={selected} />
      ) : null}
      {showNote && poi.user_note ? <Muted className={tone}>{poi.user_note}</Muted> : null}
      {point ? null : <Muted className={tone}>좌표가 없어 지도에 표시하지 않습니다.</Muted>}
    </>
  );
}

function PoiGrip({ drag, poi }: Pick<PoiRowProps, 'drag' | 'poi'>) {
  const { muted } = usePalette();
  const trigger = useRef<HostInstance>(null);
  if (!drag || poi.version == null) return null;
  function returnFocus() {
    requestAnimationFrame(() => {
      const node = trigger.current;
      if (!node) return;
      node.focus();
      if (Platform.OS !== 'web') AccessibilityInfo.sendAccessibilityEvent(node, 'focus');
    });
  }
  return (
    <View
      ref={trigger}
      accessible
      testID={'trip-poi-grip-' + poi.poi_id}
      className="h-12 w-12 items-center justify-center self-start"
      {...drag.handle({ poi_id: poi.poi_id, title: poi.title, version: poi.version }, returnFocus)}
    >
      <View pointerEvents="none">
        <EllipsisVertical size={20} color={muted} />
      </View>
    </View>
  );
}

export function PoiDragPreview({ drag }: { drag: PoiDrag }) {
  const { aim, source, previewY } = drag;
  if (drag.menu) return <MovementSheet menu={drag.menu} />;
  if (!source || !aim) return null;
  return (
    <>
      <View
        pointerEvents="none"
        className="absolute left-3 right-3 h-1 rounded-full bg-pv-accent"
        style={{ top: aim.line - 2 }}
      />
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          left: 44,
          right: 16,
          transform: [{ translateY: previewY }],
        }}
      >
        <View className="h-11 flex-row items-center gap-2 rounded-lg border border-pv-accent bg-canvas px-3 shadow-md">
          <Text className="font-bold text-pv-accent-text">{aim.dayIndex}일차</Text>
          <Text numberOfLines={1} className="flex-1 font-semibold text-ink">
            {source.title || '장소'}
          </Text>
        </View>
      </Animated.View>
    </>
  );
}

function targetIcon(label: string) {
  if (label === '위로 이동') return ArrowUp;
  return label === '아래로 이동' ? ArrowDown : CalendarDays;
}

function MovementSheet({ menu }: { menu: NonNullable<PoiDrag['menu']> }) {
  return (
    <BottomSheet title={menu.title} onClose={menu.close}>
      <ScrollView className="shrink rounded-pv-option bg-surface-soft p-1">
        {menu.targets.length ? (
          menu.targets.map(({ label, target }) => (
            <MenuRow
              key={label}
              icon={targetIcon(label)}
              label={label}
              onPress={() => menu.select(target)}
            />
          ))
        ) : (
          <Body className="p-3">옮길 수 있는 다른 장소나 날짜가 없어요.</Body>
        )}
      </ScrollView>
      {menu.remove && (
        <View className="rounded-pv-option bg-surface-soft p-1">
          <MenuRow danger icon={Trash2} label="일정에서 지우기" onPress={menu.remove} />
        </View>
      )}
    </BottomSheet>
  );
}
