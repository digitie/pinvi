import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { MapPin, X } from 'lucide-react-native';
import { useStore } from 'zustand';
import { queryKeys } from '@pinvi/api-client';
import { colors } from '@pinvi/design-tokens';
import { firstMoment, SKY_BODY_NAME, type SkyBody } from '@pinvi/domain';
import type { Coord, TripView } from '@pinvi/schemas';
import { nextViewport, type MapCamera } from '../lib/cameraBbox';
import { useSkyHeading } from '../lib/skyHeading';
import { createSky, SKY_ZOOM } from '../lib/sky';
import { goBack } from '../lib/useBack';
import { useVWorldToken } from '../lib/vworldToken';
import { usePalette } from '../lib/theme';
import { HeadingControl } from './HeadingControl';
import { MAP_ANIMATION_MS, mapLocationPosition } from './mapControl';
import { MapSurface } from './MapSurface';
import { MapUtilities } from './MapUtilities';
import { SegmentedChoice } from './SegmentedChoice';
import { SkyPanel } from './SkyPanel';
import { SkyRing } from './SkyRing';
import { Button, Loading, Muted } from './ui';
import type { VWorldMapHandle } from './VWorldMap';

/** 아래 창의 둥근 모서리 밑으로 지도가 이어지는 길이. */
const TUCK = 24;
const SHEET_BODY = { gap: 12, paddingBottom: 16 };
const BODIES = [
  { value: 'sun', label: SKY_BODY_NAME.sun },
  { value: 'moon', label: SKY_BODY_NAME.moon },
] as const;

export type SkyPlace = {
  lat: number;
  lon: number;
  name: string;
  date: string | null;
  arrival: string | null;
  tripId: string | null;
};

/** 한 장소에서 해와 달이 뜨고 지는 쪽, 고른 시각의 자리를 지도 위에 그린다. */
export function SkyScreen({ lat, lon, name, date, arrival, tripId }: SkyPlace) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { ink } = usePalette();
  const window = useWindowDimensions();
  const [first] = useState(() => firstMoment(date, arrival, lat, lon));
  const [store] = useState(() =>
    createSky({
      body: 'sun',
      date: first.date,
      minute: first.minute,
      // 자리를 재기 전에도 대략 맞는 크기로 그린다.
      size: { width: window.width, height: Math.round(window.height * 0.4) },
    }),
  );
  const body = useStore(store, (state) => state.body);
  const [showAll, setShowAll] = useState(false);
  const showMe = useCallback((me: Coord | null) => store.setState({ me }), [store]);
  const heading = useSkyHeading(useIsFocused(), { lat, lon }, showMe);
  const close = useCallback(
    () => goBack(() => (router.canGoBack() ? router.back() : router.replace('/map'))),
    [router],
  );
  const closeNow = useRef(close);
  useEffect(() => {
    closeNow.current = close;
  }, [close]);
  // 손잡이와 머리글을 아래로 밀면 닫는다.
  const [pan] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, { dx, dy }) => dy > 8 && dy > Math.abs(dx),
      onPanResponderRelease: (_, { dy, vy }) => {
        if (dy > 64 || (dy > 12 && vy > 0.7)) closeNow.current();
      },
    }),
  );
  const view = useQueryClient().getQueryData<TripView>(queryKeys.trips.detail(tripId ?? ''));
  const tripDay = (day: string) =>
    view?.days.find((item) => (item.effective_date ?? item.date) === day)?.day_index ?? null;
  const large = window.fontScale >= 1.5;
  const ratio = large || window.height < 700 ? 0.56 : showAll ? 0.62 : 0.6;
  const bodies = (
    <SegmentedChoice<SkyBody>
      label="해와 달"
      value={body}
      options={BODIES}
      onChange={(next) => store.setState({ body: next })}
    />
  );
  return (
    <View className="flex-1 bg-canvas">
      <SkyMap
        {...{ store, lat, lon, name }}
        top={insets.top}
        heading={
          <HeadingControl
            active={heading.active}
            disabled={heading.busy}
            onToggle={heading.toggle}
          />
        }
      />
      <View
        testID="sky-sheet"
        className="w-full self-center overflow-hidden rounded-t-pv-panel bg-canvas px-4"
        style={{
          maxWidth: 640,
          marginTop: -TUCK,
          maxHeight: Math.round(window.height * ratio),
          paddingBottom: insets.bottom,
        }}
      >
        <View {...pan.panHandlers} className="pb-2">
          <View className="h-6 items-center justify-center">
            <View className="h-1 w-8 rounded-full bg-muted" />
          </View>
          <View className="flex-row items-center gap-3">
            <View className="flex-1">
              <Text accessibilityRole="header" className="text-xl font-pinvi-bold text-ink">
                {SKY_BODY_NAME[body]} 방향
              </Text>
              <Text numberOfLines={2} className="text-sm text-muted">
                {name}
              </Text>
            </View>
            {large ? null : <View style={{ width: 124 }}>{bodies}</View>}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="해·달 방향 닫기"
              onPress={close}
              className="size-12 items-center justify-center rounded-full bg-surface-soft active:bg-surface-strong"
            >
              <X size={22} color={ink} />
            </Pressable>
          </View>
        </View>
        <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={SHEET_BODY}>
          {large ? bodies : null}
          <SkyPanel
            {...{ store, lat, lon, tripDay, large, showAll }}
            arrival={first.arrival}
            headingOn={heading.active}
            onShowAll={setShowAll}
          />
        </ScrollView>
      </View>
    </View>
  );
}

function SkyMap({
  store,
  lat,
  lon,
  name,
  top,
  heading,
}: {
  store: ReturnType<typeof createSky>;
  lat: number;
  lon: number;
  name: string;
  top: number;
  heading: React.ReactNode;
}) {
  const { ink } = usePalette();
  const token = useVWorldToken();
  const mapRef = useRef<VWorldMapHandle>(null);
  const [camera, setCamera] = useState<MapCamera | null>(null);
  const center = useMemo<[number, number]>(() => [lon, lat], [lat, lon]);
  const drawing = useMemo(
    () => ({ coordinate: center, content: <SkyRing store={store} lat={lat} lon={lon} /> }),
    [store, center, lat, lon],
  );
  const markers = useMemo(
    () => [{ id: 'place', coordinate: center, color: colors.cta, selected: true, ariaLabel: name }],
    [center, name],
  );
  // 지도를 손으로 옮겨 장소가 가운데에서 벗어났는가.
  const moved =
    !!camera &&
    Math.hypot(camera.center[0] - lon, (camera.center[1] - lat) * 1.25) *
      ((512 * 2 ** camera.zoom) / 360) >
      48;
  return (
    <View
      className="flex-1"
      onLayout={({ nativeEvent: { layout } }) => {
        store.setState({
          size: { width: layout.width, height: layout.height - Math.max(top, TUCK) * 2 },
        });
      }}
    >
      {token.isError || (token.isSuccess && !token.data.api_key) ? (
        <View className="flex-1 items-center justify-center gap-2 px-6">
          <Muted>지도를 불러올 수 없습니다. 아래 시각과 방위는 그대로 볼 수 있습니다.</Muted>
          <Button label="다시 시도" variant="secondary" onPress={() => void token.refetch()} />
        </View>
      ) : token.isSuccess ? (
        <>
          <MapSurface
            mapRef={mapRef}
            apiKey={token.data.api_key}
            initialCenter={center}
            initialZoom={SKY_ZOOM}
            markers={markers}
            drawing={drawing}
            onCameraChanged={(next) => {
              store.setState({
                bearing: (next as { heading?: number }).heading ?? 0,
                zoom: next.zoom,
              });
              setCamera((previous) => nextViewport(previous, next));
            }}
          />
          {moved ? (
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                mapRef.current?.flyTo({ center, zoom: SKY_ZOOM, durationMs: MAP_ANIMATION_MS })
              }
              className="absolute min-h-12 flex-row items-center gap-2 self-center rounded-full bg-pv-raised px-4 shadow-md active:bg-surface-strong"
              style={{ top: top + 8 }}
            >
              <MapPin size={18} color={ink} />
              <Text className="text-sm font-pinvi-semibold text-ink">장소로 돌아가기</Text>
            </Pressable>
          ) : null}
          <View pointerEvents="box-none" className="absolute inset-0" style={{ bottom: TUCK }}>
            {camera ? <MapUtilities camera={camera} /> : null}
            <View pointerEvents="box-none" className="absolute right-3" style={mapLocationPosition}>
              {heading}
            </View>
          </View>
        </>
      ) : (
        <View className="flex-1 items-center justify-center">
          <Loading />
        </View>
      )}
    </View>
  );
}
