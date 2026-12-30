import { MAP_ANIMATION_MS } from './mapControl';
import { Search } from 'lucide-react-native';
import { usePalette } from '../lib/theme';
import { useCallback, useState, type RefObject } from 'react';
import { BackHandler, Platform, Pressable, FlatList, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  paletteHex,
  groupByMapPosition,
  parseSuggestParam,
  searchMarkerStyle,
} from '@pinvi/domain';
import {
  CoordSchema,
  type Coord,
  type FeatureSummary,
  type PlaceSearchResult,
} from '@pinvi/schemas';
import { exploreBbox, type MapCamera } from '../lib/cameraBbox';
import { ExploreCard, type ExploreState } from './ExplorePlaces';
import { ExploreSearch } from './ExploreSearch';
import { ExploreSuggestion } from './ExploreSuggestion';
import { ExploreWeather, useExploreWeather } from './ExploreWeather';
import type { VWorldMapHandle } from './VWorldMap.types';
import type { useMapSelection } from './useMapSelection';
import { Button, Card, Muted, Subheading } from './ui';

type Panel =
  | { type: 'search'; bbox: string | null }
  | { type: 'pick' }
  | { type: 'suggest'; coord: Coord }
  | { type: 'choices'; items: FeatureSummary[] }
  | { type: 'feature'; item: FeatureSummary }
  | { type: 'weather'; id: string };

function suggestion(raw: string | undefined): Panel | null {
  const coord = parseSuggestParam(raw);
  return coord ? { type: 'suggest', coord } : null;
}

function searchFeature(row: PlaceSearchResult): FeatureSummary | null {
  if (!row.feature_id) return null;
  const style = searchMarkerStyle(row);
  return {
    feature_id: row.feature_id,
    kind: row.kind ?? 'place',
    name: row.name,
    coord: row.coord,
    category: row.category,
    category_label: row.category_label,
    route: row.route,
    marker_color: style.color,
    marker_icon: style.icon,
  };
}

function useExplorePanel() {
  const { suggest: raw } = useLocalSearchParams<{ suggest?: string | string[] }>();
  const suggest = Array.isArray(raw) ? raw[0] : raw;
  const [previous, setPrevious] = useState(suggest);
  const [panel, setPanel] = useState<Panel | null>(() => suggestion(suggest));
  if (previous !== suggest) {
    setPrevious(suggest);
    setPanel(suggestion(suggest));
  }
  // 전체 화면 모달은 자체 onRequestClose로 처리한다. 지도 위 카드만 뒤로 가기를 소비한다.
  const interceptBack = panel != null && panel.type !== 'search' && panel.type !== 'suggest';
  useFocusEffect(
    useCallback(() => {
      if (!interceptBack || Platform.OS !== 'android') return;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        setPanel(null);
        return true;
      });
      return () => subscription.remove();
    }, [interceptBack]),
  );
  return { panel, setPanel };
}

function samePosition(items: FeatureSummary[], id: string) {
  const points = items.filter(
    (item): item is FeatureSummary & { coord: Coord } => item.coord != null,
  );
  const item = points.find((p) => 'feature:' + p.feature_id === id);
  if (!item?.coord) return;
  const grouped = groupByMapPosition(points, (point) => [point.coord.lon, point.coord.lat]);
  return grouped.get([item.coord.lon, item.coord.lat].join(','));
}

type Options = {
  mapRef: RefObject<Pick<VWorldMapHandle, 'flyTo'> | null>;
  camera: MapCamera | null;
  settled: MapCamera | null;
  places: Pick<ExploreState, 'items'>;
  selection: Pick<ReturnType<typeof useMapSelection>, 'reset' | 'press'>;
  interacted: RefObject<boolean>;
};
function useExploreMarkers(
  camera: MapCamera | null,
  settled: MapCamera | null,
  places: Options['places'],
  panel: Panel | null,
) {
  const { active, markers, retryWeather } = useExploreWeather(
    camera,
    settled,
    panel?.type === 'weather' ? panel.id : undefined,
  );

  const searched = panel?.type === 'feature' ? panel.item : null;
  if (
    searched?.coord &&
    !places.items.some((p) => p.coord && p.feature_id === searched.feature_id)
  ) {
    const style = paletteHex(searched.marker_color);
    markers.push({
      id: 'feature:' + searched.feature_id,
      coordinate: [searched.coord.lon, searched.coord.lat],
      label: searched.name,
      ariaLabel: searched.name,
      selected: true,
      icon: searched.marker_icon,
      color: style,
    });
  }
  return { active, markers, searched, retryWeather };
}

function ExploreOverlay({
  panel,
  close,
  choose,
}: {
  panel: Panel | null;
  close: () => void;
  choose: (row: PlaceSearchResult) => void;
}) {
  return panel?.type === 'search' ? (
    <ExploreSearch bbox={panel.bbox} close={close} choose={choose} />
  ) : panel?.type === 'suggest' ? (
    <ExploreSuggestion
      key={panel.coord.lon + ',' + panel.coord.lat}
      coord={panel.coord}
      close={close}
    />
  ) : panel?.type === 'pick' ? (
    <View pointerEvents="none" className="absolute inset-0 items-center justify-center">
      <Text className="rounded-full bg-canvas text-3xl font-bold text-pv-accent">＋</Text>
    </View>
  ) : null;
}

export function useExploreTools({
  mapRef,
  camera,
  settled,
  places,
  selection,
  interacted,
}: Options) {
  const { panel, setPanel } = useExplorePanel();
  const { active, markers, searched, retryWeather } = useExploreMarkers(
    camera,
    settled,
    places,
    panel,
  );
  if (panel?.type === 'weather' && !active) setPanel(null);
  function close() {
    setPanel(null);
  }
  function reset() {
    selection.reset();
    close();
  }
  function open(next: Panel) {
    interacted.current = true;
    selection.reset();
    setPanel(next);
  }
  function choose(row: PlaceSearchResult) {
    const item = searchFeature(row);
    setPanel(item ? { type: 'feature', item } : null);
    if (row.coord)
      mapRef.current?.flyTo({
        center: [row.coord.lon, row.coord.lat],
        zoom: 15,
        durationMs: MAP_ANIMATION_MS,
      });
  }
  const press = markerPress({ panel, places, selection, interacted, open, close, markers });
  const picking = panel?.type === 'pick';
  const ink = usePalette().ink;
  const controls = (
    <>
      <Pressable
        accessibilityRole="button"
        className="min-h-[48px] flex-row items-center gap-2 rounded-full border border-hairline bg-canvas px-4 shadow-md active:bg-surface-strong"
        onPress={() => open({ type: 'search', bbox: camera ? exploreBbox(camera) : null })}
      >
        <Search size={20} color={ink} />
        <Text className="flex-1 text-base text-muted">장소·주소 검색</Text>
      </Pressable>
      {retryWeather ? (
        <Button
          className="self-start"
          variant="secondary"
          label="날씨를 불러오지 못했어요 · 다시 시도"
          onPress={retryWeather}
        />
      ) : null}
    </>
  );
  const overlay = <ExploreOverlay panel={panel} close={close} choose={choose} />;
  const card = picking ? (
    <CoordinatePicker camera={camera} open={open} close={close} />
  ) : panel?.type === 'choices' ? (
    <PlaceChoices items={panel.items} open={open} close={close} />
  ) : searched ? (
    <ExploreCard key={searched.feature_id} item={searched} onClose={close} />
  ) : active ? (
    <ExploreWeather point={active} close={close} />
  ) : null;
  return {
    markers,
    press,
    reset,
    controls,
    suggest: () => open({ type: 'pick' }),
    overlay,
    card,
    picking,
    selectedId: searched?.feature_id,
  };
}

type PanelActions = { open: (panel: Panel) => void; close: () => void };
function CoordinatePicker({ camera, open, close }: PanelActions & { camera: MapCamera | null }) {
  const center = camera && CoordSchema.safeParse({ lon: camera.center[0], lat: camera.center[1] });
  return (
    <Card className="gap-3 rounded-pv-panel">
      <Muted>
        {center && !center.success
          ? '국내 서비스 범위에서 선택하세요.'
          : '지도를 움직여 제안할 위치를 십자선에 맞추세요.'}
      </Muted>
      <Button
        label="이 위치 장소 제안"
        disabled={!center?.success}
        onPress={() => {
          if (center?.success) open({ type: 'suggest', coord: center.data });
        }}
      />
      <Button label="취소" variant="secondary" onPress={close} />
    </Card>
  );
}

function PlaceChoice({ item, open }: { item: FeatureSummary; open: PanelActions['open'] }) {
  return (
    <Button variant="secondary" label={item.name} onPress={() => open({ type: 'feature', item })} />
  );
}

function PlaceChoices({ items, open, close }: PanelActions & { items: FeatureSummary[] }) {
  const renderChoice = useCallback(
    ({ item }: { item: FeatureSummary }) => <PlaceChoice item={item} open={open} />,
    [open],
  );
  return (
    <Card className="shrink gap-3 rounded-pv-panel">
      <Subheading>같은 위치의 장소 {items.length}곳</Subheading>
      <FlatList
        contentContainerStyle={{ gap: 6 }}
        data={items}
        keyExtractor={(item) => item.feature_id}
        renderItem={renderChoice}
      />
      <Button label="닫기" variant="secondary" onPress={close} />
    </Card>
  );
}

function markerPress({
  panel,
  places,
  selection,
  interacted,
  open,
  close,
  markers,
}: Pick<Options, 'places' | 'selection' | 'interacted'> &
  PanelActions & {
    panel: Panel | null;
    markers: ReturnType<typeof useExploreWeather>['markers'];
  }) {
  return function press(id: unknown) {
    if (
      typeof id !== 'string' ||
      panel?.type === 'pick' ||
      panel?.type === 'search' ||
      panel?.type === 'suggest'
    )
      return;
    if (id.startsWith('weather:')) {
      if (!markers.some((p) => p.id === id)) return;
      open({ type: 'weather', id });
      return;
    }
    if (id.startsWith('feature:')) {
      const items = samePosition(places.items, id);
      if (!items) return;
      if (items.length > 1) {
        open({ type: 'choices', items });
        return;
      }
    }
    interacted.current = true;
    close();
    selection.press(id);
  };
}
