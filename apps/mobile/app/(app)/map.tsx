import {
  MAP_ANIMATION_MS,
  mapControlClass,
  mapControl,
  mapIconSize,
  mapLocationPosition,
} from '../../components/mapControl';
import { HeadingControl } from '../../components/HeadingControl';
import { MapUtilities } from '../../components/MapUtilities';
import { useExploreTools, type Panel, type SearchPanel } from '../../components/ExploreTools';
import { useMapSelection, type MapSelectionSaved } from '../../components/useMapSelection';
import { MapTrailChip } from '../../components/MapTrailChip';
import { resumedAt, useResumeDone } from '../../lib/lastSeen';
import { useKeep } from '../../lib/useKeep';
import { useMapHeading } from '../../lib/heading';
import { useMapTrail, type MapView } from '../../lib/useMapTrail';
import type { SearchSaved, SheltersSaved } from '@pinvi/hooks/mobility';
import { useShelters } from '../../lib/mobility';
import { SearchResults, ShelterDetail } from '../../components/MobilitySearch';
import { paletteHex as shelterColor } from '@pinvi/domain';
import {
  ExploreSelection,
  useExplorePlaces,
  type ExploreSaved,
} from '../../components/ExplorePlaces';
import { nextViewport, type MapCamera } from '../../lib/cameraBbox';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ProfileMenu } from '../../components/ProfileMenu';
import { LocateFixed } from 'lucide-react-native';
import { usePalette } from '../../lib/theme';
import { View, Pressable, ActivityIndicator } from 'react-native';
import { Alert } from '../../lib/alert';
import { ScreenArea } from '../../components/ScreenArea';
import { useIsFocused } from 'expo-router';
import { PoiMapSurface } from '../../components/PoiMapSurface';
import { useAuth } from '../../lib/auth';
import type { VWorldMapHandle } from '../../components/VWorldMap';
import { useUserLocation, type UserLocation } from '@pinvi/hooks';
import {
  AUTO_CENTER_ZOOM,
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  MY_LOCATION_ZOOM,
  friendlyErrorText,
  resolveMapCenter,
  shouldAutoLocate,
  transportMarkerId,
} from '@pinvi/domain';
import { useLocationConsent } from '../../lib/consents';
import { expoLocationAdapter } from '../../lib/location';
import { useVWorldToken } from '../../lib/vworldToken';
import {
  Body,
  Button,
  Card,
  Heading,
  Loading,
  Muted,
  Screen,
  Subheading,
} from '../../components/ui';
import {
  TransportChips,
  FuelFreshness,
  TransportItemCard,
  useMobileTransport,
} from '../../components/TransportLayers';
import type { Coord, TransportItem, TransportLayer } from '@pinvi/schemas';
import { watchOpened } from '../../lib/opened';

/**
 * 지도 화면 — VWorld + MapLibre의 플랫폼별 공개 어댑터. VWorld 키는 앱에 번들하지 않고
 * `GET /mobile/vworld/token`으로 server-issued 발급받아 `apiKey`로 주입한다(ADR-043).
 * 내 위치 마커 + "현재 위치로" 카메라 이동(`VWorldMapHandle.flyTo`).
 *
 * Android/iOS는 네이티브 모듈(`@maplibre/maplibre-react-native`)이 포함된 Expo Dev Client(EAS)를
 * 사용한다(Expo Go 미사용, ADR-043). 웹은 public web 어댑터를 SSR 이후에 로드한다.
 */
/**
 * 자동 센터링 결정이 늦어도 지도가 영원히 placeholder로 남지 않게 하는 상한.
 * 웹보다 길게 잡는 이유는 네이티브 권한/측위 왕복이 브라우저보다 느리기 때문이다.
 */
const AUTO_CENTER_TIMEOUT_MS = 3_000;

/**
 * 세션당 1회(`docs/architecture/user-location.md` §1) — 모듈 스코프 in-memory 캐시.
 * 좌표를 SecureStore/AsyncStorage/서버 어디에도 남기지 않는다(§7). 앱을 다시 띄우면 초기화된다.
 */
let autoCenterSession: { done: true; coord: { lon: number; lat: number } | null } | null = null;

/** 화면만 새로 만들어질 때 되살릴 값. 좌표가 있으므로 메모리에만 둔다. */
let kept: { owner: string | undefined; saved: MapSaved } | null = null;

export default function MapScreen() {
  // 탭이 스택에 남아도 지도와 위치·교통 조회 구독은 함께 해제한다.
  // 보던 위치·분류·카드는 메모리에만 두었다가 돌아오면 그대로 되살린다.
  const focused = useIsFocused();
  const mapRef = useRef<VWorldMapHandle>(null);
  const owner = useAuth().user?.user_id;
  const [saved, setSaved] = useState<Partial<MapSaved>>(() =>
    resumedAt('/map') && kept?.owner === owner ? (kept?.saved ?? {}) : {},
  );
  useResumeDone();
  const [searchAgain, setSearchAgain] = useState<SearchPanel | null>(null);
  const cameraRef = useRef<MapView | null>(null);
  const trail = useMapTrail<SearchPanel>(mapRef, cameraRef, setSearchAgain);
  return focused ? (
    <ActiveMapScreen
      mapRef={mapRef}
      cameraRef={cameraRef}
      trail={trail}
      saved={saved}
      onKeep={(next) => {
        kept = { owner, saved: next };
        setSaved(next);
      }}
      searchAgain={searchAgain}
    />
  ) : null;
}

type MapSaved = {
  camera: MapCamera | null;
  location: UserLocation | null;
  layers: ReadonlySet<TransportLayer>;
  shelters: SheltersSaved;
  places: ExploreSaved;
  selection: MapSelectionSaved;
  search?: SearchSaved;
  panel: Panel | null;
};

function ActiveMapScreen({
  mapRef,
  cameraRef,
  trail,
  saved,
  onKeep,
  searchAgain,
}: {
  mapRef: RefObject<VWorldMapHandle | null>;
  cameraRef: RefObject<MapView | null>;
  trail: ReturnType<typeof useMapTrail<SearchPanel>>;
  saved: Partial<MapSaved>;
  onKeep: (saved: MapSaved) => void;
  searchAgain: SearchPanel | null;
}) {
  const { user } = useAuth();
  const visit = mapVisit(mapRef, trail);
  const arrive = useRef<((to: MapView) => void) | null>(null);
  const located = useRef(false);
  const {
    location: found,
    error,
    loading,
    refresh,
  } = useUserLocation(expoLocationAdapter, {
    high_accuracy: true,
    max_age_ms: 30_000,
    on_success: ({ coord }) => {
      located.current = true;
      arrive.current?.({ center: [coord.lon, coord.lat], zoom: MY_LOCATION_ZOOM });
    },
  });
  const [location, setNearby] = useLocationDot(found, saved.location);

  // 위치 동의 gate(웹 handleMyLocation 대응) — 동의가 없거나 조회 실패면 OS 권한 요청 전에
  // 동의 안내를 먼저 띄운다. 설정에서 철회하면 같은 query가 갱신돼 다시 잠긴다.
  const consent = useLocationConsent();
  const unmountedRef = useUnmounted();
  const interacted = useRef(false);
  const autoCenter = useAutoCenter({
    camera: saved.camera,
    consentStatus: consent.status,
    interacted,
    unmountedRef,
    mapRef,
  });
  // ADR-076 — 교통 정보 레이어. 기능이 꺼져 있으면 칩도 마커도 없다(지금 화면과 같다).
  const [camera, setCamera] = useState<MapCamera | null>(saved.camera ?? null);
  const transport = useMobileTransport(camera, saved.layers);
  const shelters = useShelters(transport.visible, transport.bbox, saved.shelters);
  const places = useExplorePlaces({
    mapRef,
    initialZoom: autoCenter.zoom,
    current: camera,
    settled: transport.settled,
    startWithAll: true,
    saved: saved.places,
    // 묶음을 누르면 열려 있던 날씨 창은 닫힌다.
    onMove: (to) => trail.leave({ to, closesDetail: true }),
  });
  const selection = useMapSelection(transport, shelters, places, saved.selection);
  const mobilitySearch = useRef<SearchSaved | undefined>(undefined);
  // 돌아왔을 때 열려 있던 주차·충전 검색만 이어서 보인다. 새로 열면 처음부터 시작한다.
  const [savedSearch, setSavedSearch] = useState(
    saved.selection?.searching ? saved.search : undefined,
  );
  const { selectedTransport } = selection;
  const tools = useExploreTools({
    visit,
    undo: trail.undo,
    onDetailClose: trail.closeDetail,
    searchAgain,
    saved: saved.panel,
    camera,
    settled: transport.settled,
    places,
    selection,
    interacted,
  });
  const { detailOpen, press } = markerDetail(tools, selection, trail);
  useKeep<MapSaved>(
    {
      camera,
      location,
      layers: transport.enabled,
      shelters: shelters.saved,
      places: places.saved,
      selection: selection.saved,
      panel: tools.panel,
    },
    (state) => onKeep({ ...state, search: mobilitySearch.current }),
  );

  const { granting, onMyLocation, findForHeading } = useMyLocationButton(
    consent,
    unmountedRef,
    () => {
      const arrived = trail.awaitLocation();
      return async () => {
        arrive.current = arrived;
        located.current = false;
        await refresh();
        return located.current;
      };
    },
  );
  const heading = useMapHeading(location, findForHeading, setNearby);
  const tokenQuery = useVWorldToken();

  // 키 미발급(미설정/오프라인) → 지도를 띄울 수 없으므로 안내 화면.
  if (tokenQuery.isError || (tokenQuery.isSuccess && !tokenQuery.data.api_key)) {
    return <MapUnavailable onRetry={() => tokenQuery.refetch()} />;
  }

  const ready = tokenQuery.isSuccess && autoCenter.resolved;
  const markers = withTools(
    exploreMarkers(places, transport, selectedTransport, location),
    tools,
    shelters,
  );
  return (
    <ScreenArea edges={['top']}>
      <View className="flex-1">
        {ready ? (
          <PoiMapSurface
            target={user ? { userId: user.user_id } : undefined}
            mapRef={mapRef}
            apiKey={tokenQuery.data.api_key}
            initialCenter={autoCenter.center}
            initialZoom={autoCenter.zoom}
            markers={markers}
            heading={heading.at}
            onCameraChanged={(next) => {
              cameraRef.current = { center: next.center, zoom: next.zoom };
              setCamera((previous) => nextViewport(previous, next));
            }}
            onMove={(to) => trail.leave({ to })}
            detailOpen={detailOpen}
            onFeaturePress={(marker) => press((marker as { id?: unknown }).id)}
          />
        ) : (
          <MapLoading />
        )}

        {tools.overlay}
        <MapControls
          ready={ready}
          tools={tools}
          transport={transport}
          places={places}
          shelters={shelters}
          selection={selection}
          onMobilitySearch={() => {
            setSavedSearch(undefined);
            tools.reset();
            selection.openSearch();
          }}
          camera={camera}
        />
        <MapCorner
          card={tools.card}
          selection={
            <MapSelection
              selection={selection}
              shelters={shelters}
              places={places}
              transport={transport}
              onClosed={trail.closeDetail}
              savedSearch={savedSearch}
              onKeepSearch={(state) => {
                mobilitySearch.current = state;
              }}
            />
          }
          controls={
            <MapLocationControls
              visible={selection.showLocation}
              onBack={trail.active ? trail.back : null}
              error={error}
              outOfServiceArea={autoCenter.outOfServiceArea}
              resolved={autoCenter.resolved}
              consentStatus={consent.status}
              loading={loading}
              granting={granting}
              onMyLocation={onMyLocation}
              heading={heading}
            />
          }
        />
      </View>
    </ScreenArea>
  );
}

function MapControls({
  ready,
  tools,
  transport,
  places,
  shelters,
  selection,
  onMobilitySearch,
  camera,
}: {
  ready: boolean;
  tools: ReturnType<typeof useExploreTools>;
  transport: ReturnType<typeof useMobileTransport>;
  places: ReturnType<typeof useExplorePlaces>;
  shelters: ReturnType<typeof useShelters>;
  selection: ReturnType<typeof useMapSelection>;
  onMobilitySearch: () => void;
  camera: MapCamera | null;
}) {
  return (
    <>
      {ready && !tools.picking ? (
        <View className="absolute left-2 right-2 top-2 gap-2">
          <View className="gap-2">
            {tools.controls}
            <View className="absolute right-1 top-1 h-[48px] w-[48px] items-center justify-center">
              <ProfileMenu showMapStyle />
            </View>
          </View>
          <TransportChips
            state={transport}
            shelters={shelters}
            onReset={tools.reset}
            onMobilitySearch={onMobilitySearch}
            places={{
              ...places,
              setSelected: (values) => {
                if (shelters.active) shelters.toggle();
                places.setSelected(values);
              },
            }}
          />
          <FuelFreshness state={transport} />
        </View>
      ) : null}

      {camera && !tools.picking && !tools.card && selection.showLocation ? (
        <MapUtilities camera={camera} suggest={tools.suggest} />
      ) : null}
    </>
  );
}

/** 지도에 찍는 내 위치. 단추로 찾은 것, 켜 둔 보는 방향이 찾은 것, 다녀오기 전의 것 순서다. */
function useLocationDot(found: UserLocation | null, saved: UserLocation | null | undefined) {
  const [nearby, setNearby] = useState<UserLocation | null>(null);
  return [found ?? nearby ?? saved ?? null, setNearby] as const;
}

/** 눌러서 지도를 옮긴다. 옮기기 전 자리를 남긴다. */
function mapVisit(
  mapRef: RefObject<VWorldMapHandle | null>,
  trail: ReturnType<typeof useMapTrail<SearchPanel>>,
) {
  return (target: Coord | null, state: SearchPanel) => {
    trail.leave({ state });
    if (target)
      mapRef.current?.flyTo({
        center: [target.lon, target.lat],
        zoom: 15,
        durationMs: MAP_ANIMATION_MS,
      });
  };
}

/** 지도 아래쪽. 열린 카드가 있으면 그것만 보인다. */
function MapCorner({
  card,
  selection,
  controls,
}: {
  card: ReactNode;
  selection: ReactNode;
  controls: ReactNode;
}) {
  return (
    <View
      className="absolute right-3 gap-2"
      pointerEvents="box-none"
      style={{ ...mapLocationPosition, maxHeight: card ? '65%' : '90%' }}
    >
      {card ?? (
        <>
          {selection}
          {controls}
        </>
      )}
    </View>
  );
}

function MapLoading() {
  return (
    <View className="flex-1 items-center justify-center">
      <Loading />
    </View>
  );
}

function MapUnavailable({ onRetry }: { onRetry: () => void }) {
  return (
    <Screen>
      <View className="gap-5 py-2">
        <Heading>지도</Heading>
        <Card className="gap-2">
          <Subheading>지도를 불러올 수 없습니다</Subheading>
          <Muted>네트워크 연결을 확인한 뒤 다시 시도하세요.</Muted>
          <Button label="다시 시도" variant="secondary" onPress={onRetry} />
        </Card>
      </View>
    </Screen>
  );
}

/** 표시를 누르면 상세를 닫을 때 돌아갈 자리를 먼저 기억한다. */
function markerDetail(
  tools: ReturnType<typeof useExploreTools>,
  selection: ReturnType<typeof useMapSelection>,
  trail: ReturnType<typeof useMapTrail<SearchPanel>>,
) {
  const detailOpen = !tools.picking && (!!tools.card || !selection.showLocation);
  function press(id: unknown) {
    // 묶음은 상세를 열지 않는다. 열려 있던 상세가 이 이동으로 닫힐 때만 그 자리를 쓴다.
    if (!detailOpen && typeof id === 'string' && id.startsWith('cluster:')) trail.forgetDetail();
    else trail.openDetail(detailOpen);
    tools.press(id);
  }
  return { detailOpen, press };
}

/** 위치 동의를 먼저 확인하고, 동의했으면 내 위치를 찾는다. */
function useMyLocationButton(
  consent: ReturnType<typeof useLocationConsent>,
  unmountedRef: RefObject<boolean>,
  /** 누른 순간에 부른다. 돌려준 함수가 위치를 찾고, 찾았는지 알린다. */
  begin: () => () => Promise<boolean>,
) {
  const [granting, setGranting] = useState(false);
  const ask = (purpose: string) => (resolve: (found: boolean) => void) =>
    Alert.alert(
      '위치정보 이용 동의',
      purpose +
        ' 위치기반서비스 이용약관과 ' +
        '개인위치정보 수집·이용(모두 필수)에 동의해야 합니다.',
      [
        { text: '취소', style: 'cancel', onPress: () => resolve(false) },
        {
          text: '동의하고 사용',
          onPress: () => {
            if (unmountedRef.current) return resolve(false);
            setGranting(true);
            const find = begin();
            consent
              .grant()
              .then(async () => resolve(!unmountedRef.current && (await find())))
              .catch((err: unknown) => {
                resolve(false);
                if (!unmountedRef.current) Alert.alert('동의 저장 실패', friendlyErrorText(err));
              })
              .finally(() => {
                if (!unmountedRef.current) setGranting(false);
              });
          },
        },
      ],
      { onDismiss: () => resolve(false) },
    );
  const find = async (purpose: string) => {
    if (consent.status === 'granted') return begin()();
    return consent.status === 'loading' ? false : new Promise<boolean>(ask(purpose));
  };
  return {
    granting,
    onMyLocation: () => find('내 위치 표시·주변 검색 등 위치 기반 기능을 사용하려면'),
    findForHeading: () => find('보는 방향을 내 위치에 그리려면'),
  };
}

/** 화면이 사라졌는지만 추적한다. effect 재실행으로 취소하면 진행 중이던 측위 결과가 버려진다. */
function useUnmounted() {
  const unmountedRef = useRef(false);
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);
  return unmountedRef;
}

type AutoCenterState = {
  resolved: boolean;
  center: [number, number];
  zoom: number;
  outOfServiceArea: boolean;
};

function useAutoCenter({
  camera,
  consentStatus,
  interacted,
  unmountedRef,
  mapRef,
}: {
  /** 다른 페이지에 다녀오기 전에 보던 자리. */
  camera?: MapCamera | null;
  consentStatus: ReturnType<typeof useLocationConsent>['status'];
  interacted: RefObject<boolean>;
  unmountedRef: RefObject<boolean>;
  mapRef: RefObject<VWorldMapHandle | null>;
}) {
  /**
   * 진입 시 자동 센터링(T-325). `vworld-map-rn`은 `initialCenter`를 mount 시 1회만 읽고
   * map-ready 콜백도 노출하지 않으므로, 웹처럼 선언형으로 카메라를 옮길 수 없다.
   * 그래서 **결정이 끝날 때까지 지도 mount 자체를 미룬다** — 확정된 중심점으로 한 번에 마운트한다.
   */
  const [autoCenter, setAutoCenter] = useState<AutoCenterState>({
    resolved: !!camera,
    center: camera?.center ?? ([...DEFAULT_MAP_CENTER] as [number, number]),
    zoom: camera?.zoom ?? DEFAULT_MAP_ZOOM,
    outOfServiceArea: false,
  });
  // 자동 센터링은 화면당 1회만 시작한다. 보던 지도로 돌아왔으면 하지 않는다.
  const autoCenterStartedRef = useRef(!!camera);

  /**
   * 자동 센터링 게이트 — 웹과 같은 순수 로직(`shouldAutoLocate`)을 쓴다.
   * 권한이 `granted`가 아니면 좌표를 취득하지 않고, 어떤 프롬프트도 띄우지 않는다.
   *
   * 타임아웃과 실제 측위가 경쟁한다. 타임아웃이 먼저 이겨 기본 중심점으로 지도를 띄웠더라도
   * **뒤늦게 도착한 좌표를 버리지 않고** 카메라로 옮긴다 — `initialCenter`는 mount 시 1회만
   * 읽히므로 그때는 명령형 `flyTo`가 유일한 수단이다.
   */
  useEffect(
    () =>
      beginAutoCenter({
        consentStatus,
        autoCenterStartedRef,
        interacted,
        unmountedRef,
        mapRef,
        setAutoCenter,
      }),
    [consentStatus, interacted, mapRef, unmountedRef],
  );
  return autoCenter;
}

/** 권한·세션 캐시·측위 제한시간의 순서를 지도 렌더와 분리한다. */
function beginAutoCenter({
  consentStatus,
  autoCenterStartedRef,
  interacted,
  unmountedRef,
  mapRef,
  setAutoCenter,
}: {
  consentStatus: ReturnType<typeof useLocationConsent>['status'];
  autoCenterStartedRef: RefObject<boolean>;
  interacted: RefObject<boolean>;
  unmountedRef: RefObject<boolean>;
  mapRef: RefObject<VWorldMapHandle | null>;
  setAutoCenter: (state: AutoCenterState) => void;
}) {
  if (autoCenterStartedRef.current) return;
  // 동의 판정이 끝나야 게이트를 통과시킬 수 있다. 늦어지면 아래 타임아웃이 지도를 먼저 띄운다.
  if (consentStatus === 'loading') return;
  autoCenterStartedRef.current = true;

  let resolvedOnce = false;
  const changed = watchOpened();

  const settle = (coord: { lon: number; lat: number } | null) => {
    if (unmountedRef.current) return;
    const outcome = resolveMapCenter({ deviceCoord: coord });
    if (resolvedOnce) {
      // 이미 지도가 떠 있다 — 늦게 온 좌표는 카메라 이동으로 반영한다.
      if (!interacted.current && !changed() && outcome.source === 'device') {
        mapRef.current?.flyTo({
          center: outcome.center,
          zoom: AUTO_CENTER_ZOOM,
          durationMs: MAP_ANIMATION_MS,
        });
      }
      return;
    }
    resolvedOnce = true;
    setAutoCenter({
      resolved: true,
      center: outcome.center,
      zoom: outcome.source === 'device' ? AUTO_CENTER_ZOOM : DEFAULT_MAP_ZOOM,
      outOfServiceArea: outcome.source === 'default' && outcome.outOfServiceArea,
    });
  };

  // 결정이 늦어도 지도는 뜬다.
  const timeout = setTimeout(() => settle(null), AUTO_CENTER_TIMEOUT_MS);

  void (async () => {
    const permission = (await expoLocationAdapter.getPermissionState?.()) ?? 'prompt';
    if (unmountedRef.current) return;

    const gate = shouldAutoLocate({
      permission,
      consent: consentStatus,
      gate: { alreadyResolved: false, userInteracted: false },
    });
    if (!gate.proceed) {
      clearTimeout(timeout);
      settle(null);
      return;
    }

    // 권한·동의를 모두 통과한 뒤에만 세션 캐시를 본다 — 캐시가 게이트를 우회하면 안 된다.
    if (autoCenterSession?.done) {
      clearTimeout(timeout);
      settle(autoCenterSession.coord);
      return;
    }

    try {
      // 최근 위치가 있으면 그것으로 즉시 확정해 진입을 지연시키지 않는다.
      const cached = await expoLocationAdapter.getCachedPosition?.(300_000);
      const loc =
        cached ?? (await expoLocationAdapter.getCurrentPosition({ high_accuracy: false }));
      if (unmountedRef.current) return;
      const outcome = resolveMapCenter({ deviceCoord: loc.coord });
      // 국내 좌표만 캐시한다 — 국외 좌표를 캐시하면 재진입 때 안내 없이 조용히 넘어간다.
      autoCenterSession = {
        done: true,
        coord: outcome.source === 'device' ? loc.coord : null,
      };
      clearTimeout(timeout);
      settle(loc.coord);
    } catch {
      if (unmountedRef.current) return;
      // 자동 경로는 재시도하지 않는다. "현재 위치로" 버튼은 언제든 쓸 수 있다.
      autoCenterSession = { done: true, coord: null };
      clearTimeout(timeout);
      settle(null);
    }
  })();

  return () => {
    clearTimeout(timeout);
  };
}

function MapLocationControls({
  visible,
  onBack,
  error,
  outOfServiceArea,
  resolved,
  consentStatus,
  loading,
  granting,
  onMyLocation,
  heading,
}: {
  visible: boolean;
  /** 앱이 지도를 옮기기 전 자리로 돌아간다. 돌아갈 자리가 없으면 비어 있다. */
  onBack: (() => void) | null;
  error: ReturnType<typeof useUserLocation>['error'];
  outOfServiceArea: boolean;
  resolved: boolean;
  consentStatus: ReturnType<typeof useLocationConsent>['status'];
  loading: boolean;
  granting: boolean;
  onMyLocation: () => Promise<boolean>;
  heading: ReturnType<typeof useMapHeading>;
}) {
  const ink = usePalette().ink;
  const pending = loading || granting || consentStatus === 'loading' || !resolved;
  if (!visible) return null;
  return (
    <>
      {onBack ? <MapTrailChip onBack={onBack} /> : null}
      {error ? (
        <Card className="gap-1">
          <Body className="text-error-text">
            {error.code === 'PERMISSION_DENIED'
              ? '위치 권한이 거부되었습니다. 설정에서 허용해 주세요.'
              : '위치를 가져오지 못했습니다.'}
          </Body>
        </Card>
      ) : null}
      {outOfServiceArea ? (
        <Card className="gap-1">
          <Muted>현재 위치가 국내 서비스 범위 밖이라 기본 위치(서울)를 표시합니다.</Muted>
        </Card>
      ) : null}
      <HeadingControl active={heading.active} disabled={pending} onToggle={heading.toggle} />
      {/* 지도가 아직 mount되지 않았으면 `flyTo`가 무음 no-op이 된다 — 그동안은 눌리지 않게 한다. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="현재 위치로"
        accessibilityState={{ busy: pending, disabled: pending }}
        disabled={pending}
        onPress={onMyLocation}
        className={'self-start ' + mapControlClass}
        style={mapControl}
      >
        {pending ? (
          <ActivityIndicator color={ink} />
        ) : (
          <LocateFixed color={ink} size={mapIconSize} />
        )}
      </Pressable>
    </>
  );
}

function exploreMarkers(
  places: ReturnType<typeof useExplorePlaces>,
  transport: ReturnType<typeof useMobileTransport>,
  selectedTransport: TransportItem | null,
  location: { coord: { lon: number; lat: number } } | null,
) {
  return [
    ...places.markers,
    ...transport.markers.map((m) => ({
      ...m,
      selected:
        selectedTransport != null &&
        m.id === transportMarkerId(selectedTransport.layer, selectedTransport.feature_id),
    })),
    ...(location != null
      ? [
          {
            id: 'me',
            coordinate: [location.coord.lon, location.coord.lat] as [number, number],
            color: '#1E88E5',
            selected: true,
            ariaLabel: '내 위치',
          },
        ]
      : []),
  ];
}

/** 날씨와 검색에서 고른 장소, 졸음쉼터를 함께 그린다. */
function withTools(
  markers: ReturnType<typeof exploreMarkers>,
  tools: ReturnType<typeof useExploreTools>,
  shelters: ReturnType<typeof useShelters>,
) {
  const selectedId = tools.selectedId && 'feature:' + tools.selectedId;
  return [
    ...tools.markers,
    ...markers.map((marker) =>
      selectedId && marker.id === selectedId ? { ...marker, selected: true } : marker,
    ),
    ...shelters.sites.map((site) => ({
      id: 'shelters:' + site.provider_id,
      coordinate: [site.longitude, site.latitude] as [number, number],
      color: shelterColor('P-08'),
      label: '졸음쉼터',
      ariaLabel: '졸음쉼터 ' + site.name,
      selected: shelters.selected === site,
    })),
  ];
}

function MapSelection({
  selection,
  shelters,
  places,
  transport,
  onClosed,
  savedSearch,
  onKeepSearch,
}: {
  selection: ReturnType<typeof useMapSelection>;
  shelters: ReturnType<typeof useShelters>;
  places: ReturnType<typeof useExplorePlaces>;
  transport: ReturnType<typeof useMobileTransport>;
  /** 사람이 상세를 닫은 뒤에 부른다. */
  onClosed: () => void;
  savedSearch?: SearchSaved;
  onKeepSearch: (saved: SearchSaved) => void;
}) {
  const { selectedTransport } = selection;
  if (selection.searching)
    return (
      <SearchResults onClose={selection.closeSearch} saved={savedSearch} onKeep={onKeepSearch} />
    );
  if (shelters.detail)
    return (
      <ShelterDetail
        key={shelters.detail.id}
        item={shelters.detail}
        onClose={() => {
          shelters.select(null);
          onClosed();
        }}
      />
    );
  if (selectedTransport)
    return (
      <TransportItemCard
        item={selectedTransport}
        state={transport}
        key={transportMarkerId(selectedTransport.layer, selectedTransport.feature_id)}
        onClose={() => {
          selection.closeTransport();
          onClosed();
        }}
      />
    );
  if (places.feature) return <ExploreSelection places={places} onClosed={onClosed} />;
  if (!shelters.status) return null;
  return (
    <Card>
      {shelters.error ? (
        <Button variant="secondary" label={shelters.status} onPress={shelters.reload} />
      ) : (
        <Muted>{shelters.status}</Muted>
      )}
    </Card>
  );
}
