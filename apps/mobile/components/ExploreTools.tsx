import { Search } from 'lucide-react-native';
import { usePalette } from '../lib/theme';
import { useCallback, useState } from 'react';
import { Pressable, FlatList, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  paletteHex,
  groupByMapPosition,
  parseSuggestParam,
  searchMarkerStyle,
  type WeatherMapPoint,
} from '@pinvi/domain';
import {
  CoordSchema,
  type Coord,
  type FeatureSummary,
  type PlaceSearchResult,
} from '@pinvi/schemas';
import { exploreBbox, type MapCamera } from '../lib/cameraBbox';
import { useCardBack } from '../lib/useBack';
import { ExploreCard, type ExploreState } from './ExplorePlaces';
import { ExploreSearch } from './ExploreSearch';
import { ExploreSuggestion } from './ExploreSuggestion';
import { ExploreWeather, useExploreWeather } from './ExploreWeather';
import type { useMapSelection } from './useMapSelection';
import { Button, Card, Muted, Subheading } from './ui';

type Choices = { type: 'choices'; items: FeatureSummary[] };
export type SearchPanel = { type: 'search'; bbox: string | null; term?: string };
export type Panel =
  | SearchPanel
  | { type: 'pick' }
  /** `from`은 닫을 때 돌아갈 앞 단계다. */
  | { type: 'suggest'; coord: Coord; from?: Panel }
  | Choices
  /** 검색에서 고른 장소는 닫을 때 지도 위치와 검색 결과를 함께 되돌린다. */
  | { type: 'feature'; item: FeatureSummary; from?: Choices | 'search' }
  | { type: 'weather'; point: WeatherMapPoint };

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

function useExplorePanel({
  saved,
  searchAgain,
  onDetailClose,
}: Pick<Options, 'saved' | 'searchAgain' | 'onDetailClose'>) {
  const router = useRouter();
  const { suggest: raw } = useLocalSearchParams<{ suggest?: string | string[] }>();
  const suggest = Array.isArray(raw) ? raw[0] : raw;
  const [previous, setPrevious] = useState(suggest);
  const [panel, setPanel] = useState<Panel | null>(() => suggestion(suggest) ?? saved ?? null);
  if (previous !== suggest) {
    setPrevious(suggest);
    if (suggest) setPanel(suggestion(suggest));
  }
  const [handled, setHandled] = useState(searchAgain);
  if (searchAgain !== handled) {
    setHandled(searchAgain);
    if (searchAgain) setPanel(searchAgain);
  }
  function show(next: Panel | null) {
    // 제안 링크로 연 창을 떠나면 주소의 값도 지운다. 화면에 다시 와도 저절로 열리지 않는다.
    if (suggest) router.setParams({ suggest: undefined });
    setPanel(next);
  }
  // 전체 화면 모달은 자체 onRequestClose로 처리한다. 지도 위 카드만 뒤로 가기를 소비한다.
  const close = () => show(null);
  // 날씨와 겹친 장소 목록은 상세처럼 지도도 누르기 전 자리로 되돌린다.
  const closeDetail = () => {
    close();
    onDetailClose();
  };
  useCardBack(panel?.type === 'pick', close);
  useCardBack(panel?.type === 'choices' || panel?.type === 'weather', closeDetail);
  return { panel, setPanel, show, close, closeDetail };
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
  /** 직전 위치를 남기고 지도를 옮긴다. */
  visit: (target: Coord | null, from: SearchPanel) => void;
  /** 직전 위치와 검색 결과로 돌아간다. */
  undo: () => void;
  /** 사람이 상세를 닫았다. */
  onDetailClose: () => void;
  camera: MapCamera | null;
  settled: MapCamera | null;
  places: Pick<ExploreState, 'items'>;
  selection: Pick<ReturnType<typeof useMapSelection>, 'reset' | 'press'>;
  interacted: { current: boolean };
  /** 다른 페이지에 다녀오기 전에 열어 둔 창. */
  saved?: Panel | null;
  /** 검색에서 고른 곳에서 돌아올 때 다시 열 검색 결과. */
  searchAgain?: SearchPanel | null;
};
function useExploreMarkers(
  camera: MapCamera | null,
  settled: MapCamera | null,
  places: Options['places'],
  panel: Panel | null,
) {
  const { active, points, markers, retryWeather } = useExploreWeather(
    camera,
    settled,
    panel?.type === 'weather' ? panel.point : undefined,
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
  return { active, points, markers, searched, retryWeather };
}

function ExploreOverlay({
  panel,
  close,
  back,
  choose,
}: {
  panel: Panel | null;
  close: () => void;
  back: () => void;
  choose: (row: PlaceSearchResult, term: string) => void;
}) {
  return panel?.type === 'search' ? (
    <ExploreSearch bbox={panel.bbox} initialTerm={panel.term} close={close} choose={choose} />
  ) : panel?.type === 'suggest' ? (
    <ExploreSuggestion
      key={panel.coord.lon + ',' + panel.coord.lat}
      coord={panel.coord}
      close={back}
      finish={close}
    />
  ) : panel?.type === 'pick' ? (
    <View pointerEvents="none" className="absolute inset-0 items-center justify-center">
      <Text className="rounded-full bg-canvas text-3xl font-bold text-pv-accent-text">＋</Text>
    </View>
  ) : null;
}

export function useExploreTools({
  visit,
  undo,
  onDetailClose,
  camera,
  settled,
  places,
  selection,
  interacted,
  saved,
  searchAgain,
}: Options) {
  const { panel, setPanel, show, close, closeDetail } = useExplorePanel({
    saved,
    searchAgain,
    onDetailClose,
  });
  const { active, points, markers, searched, retryWeather } = useExploreMarkers(
    camera,
    settled,
    places,
    panel,
  );
  if (panel?.type === 'weather' && !active) setPanel(null);
  function back() {
    const from = panel && 'from' in panel ? panel.from : undefined;
    if (!from) close();
    else {
      show(from === 'search' ? null : from);
      if (from === 'search') undo();
    }
  }
  function reset() {
    selection.reset();
    close();
  }
  function open(next: Panel) {
    interacted.current = true;
    selection.reset();
    show(next);
  }
  function choose(row: PlaceSearchResult, term: string) {
    if (panel?.type !== 'search') return;
    const item = searchFeature(row);
    show(item ? { type: 'feature', item, from: 'search' } : null);
    visit(row.coord ?? null, { ...panel, term });
  }
  const press = markerPress({ panel, places, selection, interacted, open, close, points });
  const picking = panel?.type === 'pick';
  const ink = usePalette().ink;
  const controls = (
    <>
      <Pressable
        accessibilityRole="button"
        className="min-h-14 flex-row items-center gap-3 rounded-full bg-canvas pl-4 pr-16 shadow-md active:bg-surface-strong"
        onPress={() => open({ type: 'search', bbox: camera ? exploreBbox(camera) : null })}
      >
        <Search size={24} color={ink} />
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
  const overlay = <ExploreOverlay panel={panel} close={close} back={back} choose={choose} />;
  const card = picking ? (
    <CoordinatePicker camera={camera} open={open} close={close} />
  ) : panel?.type === 'choices' ? (
    <PlaceChoices items={panel.items} open={open} close={closeDetail} />
  ) : searched ? (
    <ExploreCard key={searched.feature_id} item={searched} onClose={back} />
  ) : active ? (
    <ExploreWeather point={active} close={closeDetail} />
  ) : null;
  return {
    markers,
    press,
    reset,
    controls,
    panel,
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
          if (center?.success)
            open({ type: 'suggest', coord: center.data, from: { type: 'pick' } });
        }}
      />
      <Button label="취소" variant="secondary" onPress={close} />
    </Card>
  );
}

function PlaceChoice({
  item,
  from,
  open,
}: {
  item: FeatureSummary;
  from: Choices;
  open: PanelActions['open'];
}) {
  return (
    <Button
      variant="secondary"
      label={item.name}
      onPress={() => open({ type: 'feature', item, from })}
    />
  );
}

function PlaceChoices({ items, open, close }: PanelActions & { items: FeatureSummary[] }) {
  const renderChoice = useCallback(
    ({ item }: { item: FeatureSummary }) => (
      <PlaceChoice item={item} from={{ type: 'choices', items }} open={open} />
    ),
    [items, open],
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
  points,
}: Pick<Options, 'places' | 'selection' | 'interacted'> &
  PanelActions & {
    panel: Panel | null;
    points: WeatherMapPoint[];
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
      const point = points.find((p) => p.id === id);
      if (point) open({ type: 'weather', point });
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
