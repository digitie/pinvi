import { ApiError, queryKeys } from '@pinvi/api-client';
import { notifyPlaceAiChanged } from '@pinvi/hooks';
import { aiSchema } from '../lib/aiPlace';
import { useImperativeHandle } from 'react';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { Alert, Linking } from 'react-native';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { PlatformMarkerItem, PlatformVWorldMapProps } from '../components/VWorldMap.types';
import { mixedFood, restAreaFood, unmatchedFood } from './fixtures/restAreaFood';
import { rainyDayCard, rainyPoiCard } from './fixtures/weather';

/**
 * 여행 상세 화면 — 네이티브 지도(`vworld-map-rn`)는 mock으로 바꾸고, 화면이 지도에 넘기는 마커·첫 시점·
 * 카메라 명령과 목록 연동을 본다. 실제 지도 렌더링은 기기(EAS dev client)와 Expo Web 산출물에서 확인한다.
 */

const map = vi.hoisted(() => ({
  props: null as PlatformVWorldMapProps | null,
  flyTo: vi.fn(),
  zoomTo: vi.fn(),
  fitBounds: vi.fn(),
  mounts: 0,
}));

vi.mock('../components/VWorldMap', () => ({
  VWorldMapView: (props: PlatformVWorldMapProps) => {
    map.props = props;
    useImperativeHandle(
      props.ref,
      () => {
        map.mounts += 1;
        return { flyTo: map.flyTo, fitBounds: map.fitBounds, zoomTo: map.zoomTo };
      },
      [],
    );
    return (
      <div data-testid="vworld-map">
        {(props.markers ?? []).map((marker) => (
          <button
            key={marker.id}
            type="button"
            data-marker-id={marker.id}
            aria-label={`marker ${marker.label ?? marker.ariaLabel ?? marker.id}`}
            onClick={() => props.onFeaturePress?.(marker)}
          />
        ))}
      </div>
    );
  },
}));

// 기기에서 읽는 모션 감소 설정을 활성화한 상태로 장소 시트를 연다.
vi.mock('react-native-reanimated', () => ({ useReducedMotion: () => true }));

const pushTripRoute = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({ userId: 'user-owner' as string | null }));
vi.mock('../lib/auth', () => ({
  useAuth: () => ({
    status: auth.userId ? 'authenticated' : 'unauthenticated',
    user: auth.userId ? { user_id: auth.userId } : null,
  }),
}));

vi.mock('../components/TripLive', () => ({ TripLive: () => null }));
vi.mock('expo-router', async () => ({
  ...(await import('./backHarness')).routerStubs,

  useIsFocused: () => true,
  useLocalSearchParams: () => ({ tripId: 'trip-1' }),
  useRouter: () => ({ push: pushTripRoute }),
  Redirect: ({ href }: { href: string }) => <p>{'이동 ' + href}</p>,
}));

const emptyWeather = (path: string): unknown => ({
  feature_id: path,
  is_stale: false,
  source_styles: [],
  metrics: [],
});

const server = vi.hoisted(() => ({
  deleted: '',
  repeat: false,
  move: vi.fn(),
  remove: vi.fn<(tripId: string, id: string, version: number) => Promise<void>>(),
  paths: [] as string[],
  detailEnabled: false,
  transportEnabled: true,
  menuLayer: null as 'rest_area' | 'fuel_station' | null,
  // 장소별 현재 날씨 — 기본은 빈 카드(날씨 모름).
  weather: null as null | ((path: string) => unknown),
  // 경포대 TourAPI 소개문 — null이면 이미지만 있는 소개.
  introOverview: '경포대는 강릉시 저동에 있는 누각이다.' as string | null,
  // 위키백과 보조 소개(ADR-082) — 기본은 빈 목록(서버 kill switch `PINVI_WIKIPEDIA_ENABLED=false`와 같은 응답).
  supplements: (_path: string): unknown[] => [],
  // 고캠핑 휴장(ADR-085) — 이 문자열이 든 detail-card 경로만 휴장(기준일 함께). 기본은 없음.
  ai: null as object | null,
  editedPin: false,
  nightHours: false,
  snapshotMinute: undefined as number | undefined,
  closedFeature: null as string | null,
  // 유가 자료에 오래 없는 주유소 — 같은 방식.
  unconfirmedFeature: null as string | null,
  // 저장된 영업 정보 — 경포대만 전화가 있다.
  placeDetails: (path: string): unknown => ({
    opening_hours: ['매일 09:00~18:00'],
    closed_days: null,
    phone: path.includes('poi-a') ? '033-640-5000' : null,
    website: null,
    sources: { opening_hours: 'kor_travel_map' },
    fetched_at: '2026-11-17T00:00:00Z',
  }),
}));

function poi(id: string, title: string, coord: { lon: number; lat: number } | null, color: string) {
  return {
    poi_id: id,
    planned_arrival_at:
      id === 'poi-a' ? '2026-11-20T02:59:00Z' : id === 'poi-b' ? '2026-11-20T03:00:00Z' : null,
    rise_set: null,
    version: 1,
    feature_id: coord ? `feature-${id}` : null,
    sort_order: id,
    title,
    feature: {
      ...(coord && { coord }),
      ...(id === 'poi-a' && { category: '01040103', category_label: '누각' }),
    },
    marker_color: null,
    marker_icon: null,
    display_marker_color: color,
    feature_resolution_state: coord ? 'found' : 'not_linked',
    user_note: null,
  };
}

function day(index: number, pois: ReturnType<typeof poi>[]) {
  return {
    day_index: index,
    title: null,
    date: null,
    effective_date: null,
    out_of_range: false,
    marker_color: null,
    holidays: [],
    rise_set: null,
    rise_set_reference: null,
    weather_cards: {},
    weather_by_feature_id: {},
    pois,
  };
}

const TRIP_VIEW = {
  trip: {
    trip_id: 'trip-1',
    title: '강릉 여행',
    start_date: '2026-11-20',
    end_date: '2026-11-21',
    description: null,
    status: 'planned',
    owner_user_id: 'user-owner',
  },
  companions: [
    { companion_id: 'member-1', user_id: 'user-viewer', role: 'viewer', joined_at: '2026-11-20' },
  ],
  days: [
    day(1, [
      poi('poi-a', '경포대', { lon: 128.9, lat: 37.8 }, 'P-01'),
      poi('poi-b', '안목해변', { lon: 128.95, lat: 37.77 }, 'P-02'),
    ]),
    day(2, [
      poi('poi-c', '오죽헌', { lon: 128.88, lat: 37.78 }, 'P-05'),
      poi('poi-d', '좌표 없는 메모', null, 'P-05'),
    ]),
  ],
  share_links: [],
  broken_feature_count: 0,
};

vi.mock('../lib/api', () => ({
  api: {
    pois: { delete: server.remove, move: server.move },
    trips: {
      get: async () => {
        const view = {
          ...TRIP_VIEW,
          days: TRIP_VIEW.days.map((d) => ({
            ...d,
            pois: (server.repeat && d.day_index === 2
              ? [...d.pois, { ...TRIP_VIEW.days[0]!.pois[0]!, poi_id: 'return-visit' }]
              : d.pois
            ).filter((p) => p.poi_id !== server.deleted),
          })),
          weather_detail_available: server.detailEnabled,
        };
        if (!server.editedPin) return view;
        return {
          ...view,
          days: view.days.map((day) => ({
            ...day,
            pois: day.pois.map((poi) =>
              poi.poi_id === 'poi-d' ? { ...poi, title: '편집된 핀', version: 2 } : poi,
            ),
          })),
        };
      },
      listComments: async () => [],
      createShareToken: vi.fn(),
      revokeShareToken: vi.fn(),
    },
  },
  apiClient: {
    request: async (path: string) => {
      server.paths.push(path);
      if (path === '/mobile/vworld/token') {
        return { api_key: 'test-key', key_source: 'server-issued', ttl_seconds: 60 };
      }
      if (
        path.startsWith('/transport/rest-areas/') ||
        path.startsWith('/transport/fuel-stations/')
      ) {
        const layer = path.includes('/rest-areas/') ? 'rest_area' : 'fuel_station';
        return {
          item: {
            layer,
            feature_id: path.split('/').pop(),
            ...(layer === 'fuel_station' ? { prices: [] } : {}),
          },
          food: path.endsWith('/fuel-1') ? unmatchedFood : mixedFood,
        };
      }
      if (path.startsWith('/features/in-bounds')) {
        return {
          items: [],
          clusters: path.includes('zoom=7')
            ? [{ cluster_key: 'old', feature_count: 5, coord: { lon: 128.9, lat: 37.8 } }]
            : [],
        };
      }
      if (path === '/transport/status') {
        return {
          enabled: server.transportEnabled,
          layers: [
            { layer: 'fuel_station', available: true },
            { layer: 'highway_incident', available: true },
          ],
        };
      }
      if (path.endsWith('/weather/detail')) return rainyPoiCard();
      if (path.endsWith('/ai-info/refresh?consent=true&poi_version=1') && server.editedPin)
        throw { status: 409 };
      if (path.endsWith('/ai-info/refresh?consent=true&poi_version=2'))
        return { status: 'pending', data: null, refreshing: false };
      if (path.endsWith('/ai-info'))
        return server.ai ?? { status: 'empty', data: null, refreshable: [], refreshing: false };
      if (path.endsWith('/place-details/kakao-phone')) {
        return {
          provider: 'kakao',
          matched: true,
          name: null,
          address: null,
          phone: '033-111-2222',
          provider_url: 'https://place.map.kakao.com/1',
          external_id: '1',
        };
      }
      if (path.endsWith('/place-details')) {
        return server.placeDetails(path);
      }
      if (/^\/features\/[^/]+\/detail-card$/.test(path)) {
        return detailCard(path);
      }
      if (/^\/trips\/trip-1\/pois\/[^/]+\/weather$/.test(path)) {
        return (server.weather ?? emptyWeather)(path);
      }
      if (path.startsWith('/transport/markers-near')) {
        return {
          radius_m: { fuel_station: 10_000, highway_incident: 20_000 },
          layers: [
            {
              layer: 'fuel_station',
              status: 'ok',
              truncated: false,
              freshness: {
                source_collected_at: '2026-10-23T09:00:00+09:00',
                loaded_at: '2026-10-23T09:05:00+09:00',
                age_seconds: 7200,
                max_age_seconds: 172800,
                stale: false,
              },
              items: [
                {
                  layer: 'fuel_station',
                  feature_id: 'fuel-1',
                  name: '강릉 주유소',
                  coord: { lon: 128.91, lat: 37.79 },
                  address: { road: '강릉시 어딘가', jibun: null },
                  marker_color: null,
                  marker_icon: null,
                  category: null,
                  prices: [],
                },
              ],
            },
          ],
        };
      }
      throw new Error(`unexpected ${path}`);
    },
  },
}));

// 경포대(poi-a)만 TourAPI 소개(대표 이미지·소개문)가 있다. 나머지는 소개 없는 place 카드다.
function detailCard(path: string) {
  const withIntro = path.includes('feature-poi-a');
  return {
    kind: 'place',
    transport_ref: server.menuLayer && {
      kind: server.menuLayer,
      state_feature_id: 'state-7',
      natural_key: 'key-7',
    },
    rest_area_insights_available: server.transportEnabled,
    fuel_station_insights_available: server.transportEnabled,
    feature_id: path.split('/')[2],
    name: '경포대',
    category_label: '관광',
    marker_color: 'P-02',
    marker_icon: 'attraction',
    hours_summary: server.nightHours
      ? {
          as_of: '2026-12-19 01:00',
          as_of_ms: server.snapshotMinute,
          status: 'open',
          text: '휴무',
          carry_until: '02:00',
          week: ['금요일: 20:00~익일 02:00', '토요일: 휴무'],
          exceptions: ['2026-12-20: 휴무'],
          source_text: ['야간 운영'],
        }
      : null,
    introduction: withIntro
      ? {
          provider: 'tourapi',
          attribution: '한국관광공사',
          reference_date: null,
          overview: server.introOverview,
          images: [
            {
              url: 'https://tong.visitkorea.or.kr/cms/resource/b.jpg',
              alt: '경포대 대표 사진',
              kogl_type: 3,
              no_derivatives: true,
              license_label: '공공누리 제3유형: 출처표시 + 변경금지',
              license_url: 'https://www.kogl.or.kr/info/licenseType3.do',
            },
          ],
        }
      : null,
    visit_guide: withIntro
      ? {
          provider: 'tourapi',
          attribution: '한국관광공사',
          reference_date: null,
          usage_hours: '상시 개방',
          rest_days: null,
          parking: '가능',
          parking_fee: null,
          fees: [
            { audience: 'adult', amount_krw: 2000 },
            { audience: 'child', amount_krw: 0 },
          ],
          fee_text: null,
          discount: null,
          reservation: null,
          inquiry: null,
          transport: null,
          facilities: null,
          capacity: null,
          accommodation_available: null,
          pet_note: null,
          accessibility: [
            { group: 'physical', facility: 'route', label: '접근로', text: '경사로 있음' },
          ],
        }
      : null,
    introduction_supplements: server.supplements(path),
    ...(server.closedFeature && path.includes(server.closedFeature)
      ? { operating_status: 'temporarily_closed', operating_status_as_of: '2026-11-21' }
      : {}),
    operation_unconfirmed: Boolean(
      server.unconfirmedFeature && path.includes(server.unconfirmedFeature),
    ),
  };
}

const WIKI_ARTICLE = 'https://ko.wikipedia.org/wiki/%EA%B2%BD%ED%8F%AC%EB%8C%80';
const WIKI_REVISION = 'https://ko.wikipedia.org/w/index.php?oldid=37000000';
const WIKI_LICENSE = 'https://creativecommons.org/licenses/by-sa/4.0/deed.ko';
const WIKI_ATTRIBUTION = "위키백과 '경포대' 문서 도입부 발췌(평문) · CC BY-SA 4.0";
const WIKI_LONG = [
  '경포대(鏡浦臺)는 강원특별자치도 강릉시 저동에 있는 조선 시대의 누각이다.',
  '고려 충숙왕 때 처음 세웠다고 전하며, 지금 자리로 옮긴 것은 조선 중종 때라고 한다.',
  '경포호와 동해를 함께 내려다볼 수 있어 예부터 관동팔경의 하나로 꼽혔다.',
  '누각 안에는 율곡 이이가 열 살 때 지었다는 경포대부 등 여러 현판이 걸려 있다.',
].join('\n');

function wiki(over: Record<string, unknown> = {}) {
  return {
    source: 'wikipedia',
    title: '경포대',
    description: '경포대는 강릉시에 있는 누각이다.',
    truncated: false,
    attribution: WIKI_ATTRIBUTION,
    source_url: WIKI_ARTICLE,
    revision_url: WIKI_REVISION,
    license_kind: 'cc_by_sa_4_0',
    license_label: 'CC BY-SA 4.0',
    license_url: WIKI_LICENSE,
    ...over,
  };
}

// 경포대(poi-a)는 여행 응답의 일자 날씨 카드로 비가 온다(마커 날씨는 새 요청 없이 이 카드에서).
Object.assign(TRIP_VIEW.days[0]!, {
  weather_cards: { 'card-1': rainyDayCard() },
  weather_by_feature_id: { 'feature-poi-a': { state: 'found', card_key: 'card-1' } },
});

const { default: TripDetailScreen } = await import('../app/(app)/trips/[tripId]/index');
const { poiWeatherStore } = await import('../lib/poiWeather');
const lastSeen = await import('../lib/lastSeen');

function renderScreen(client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  return render(
    <QueryClientProvider client={client}>
      <TripDetailScreen />
    </QueryClientProvider>,
  );
}

const markers = (): PlatformMarkerItem[] => map.props?.markers ?? [];
const nearRequests = () => server.paths.filter((p) => p.startsWith('/transport/markers-near'));

beforeEach(() => {
  map.props = null;
  map.flyTo.mockReset();
  map.zoomTo.mockReset();
  map.fitBounds.mockReset();
  map.mounts = 0;
  server.deleted = '';
  server.move.mockReset();
  server.repeat = false;
  server.remove.mockReset().mockImplementation(async (_, id) => {
    server.deleted = id;
  });
  server.paths = [];
  server.transportEnabled = true;
  server.menuLayer = null;
  server.weather = null;
  server.detailEnabled = false;
  server.introOverview = '경포대는 강릉시 저동에 있는 누각이다.';
  server.supplements = () => [];
  server.ai = null;
  server.editedPin = false;
  server.nightHours = false;
  server.snapshotMinute = undefined;
  server.closedFeature = null;
  server.unconfirmedFeature = null;
  pushTripRoute.mockClear();
  auth.userId = 'user-owner';
  poiWeatherStore.reset();
});

it.each([
  ['user-owner', true, true],
  ['user-viewer', true, false],
  ['outside', false, false],
  [null, false, false],
] as const)('여행 상세에서 %s의 복사·보강 권한을 구분한다', async (user, copy, batch) => {
  auth.userId = user;
  renderScreen();
  fireEvent.click(await screen.findByRole('button', { name: '여행 더보기' }));
  await screen.findByText('여행 내보내기');
  expect(!!screen.queryByText('여행 복사')).toBe(copy);
  expect(!!screen.queryByText('장소 AI 일괄 보강')).toBe(batch);
});

it('Android가 화면만 새로 만들면 로딩 없이 보던 탭과 장소를 열고, 나갔다 들어오면 처음부터 연다', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const first = renderScreen(client);
  await screen.findByText('경포대');
  const path = renderHook(() => lastSeen.useSeenPath(lastSeen.tripPath('trip-1'), true));
  first.unmount();
  path.unmount();
  // 경포대를 열어 둔 채 화면이 내려갔다.
  renderHook(() =>
    lastSeen.useTripSeen('trip-1', () => ({ tab: '일정', day: 1, map: false, poi: 'poi-a', y: 0 })),
  ).unmount();
  expect(lastSeen.resumePath('pinvi:///')).toBe('/trips/trip-1');

  const again = renderScreen(client);
  // 서버의 답을 기다리기 전에 이미 보인다.
  expect(screen.getByText('안목해변')).toBeTruthy();
  expect(await screen.findByTestId('place-sheet')).toBeTruthy();
  again.unmount();

  renderScreen(client);
  expect(screen.queryByText('안목해변')).toBeNull();
  await screen.findByText('안목해변');
  expect(screen.queryByTestId('place-sheet')).toBeNull();
  lastSeen.forgetSeen();
});

it.each([404, 403])(
  '저절로 연 여행을 볼 수 없으면(%i) 홈으로 가고, 눌러서 연 여행이면 알린다',
  async (status) => {
    const { api } = await import('../lib/api');
    const get = vi
      .spyOn(api.trips, 'get')
      .mockRejectedValue(new ApiError('UNAVAILABLE', '볼 수 없음', status));
    renderHook(() => lastSeen.useSeenPath(lastSeen.tripPath('trip-1'), true)).unmount();
    expect(lastSeen.resumePath('pinvi:///')).toBe('/trips/trip-1');
    const first = renderScreen();
    expect(await screen.findByText('이동 /')).toBeTruthy();
    first.unmount();
    renderScreen();
    expect(await screen.findByText('다시 시도')).toBeTruthy();
    expect(screen.queryByText('이동 /')).toBeNull();
    get.mockRestore();
    lastSeen.forgetSeen();
  },
);

it('여행 도구는 아이콘과 이름을 함께 표시하고 편집과 내보내기를 독립적으로 실행한다', async () => {
  renderScreen();
  fireEvent.click(await screen.findByRole('button', { name: '여행 더보기' }));
  const tools = within(await screen.findByTestId('trip-detail-tools', {}, { timeout: 5000 }));
  for (const [name, icon] of [
    ['편집', 'PencilLine'],
    ['여행 내보내기', 'Download'],
    ['여행 복사', 'Copy'],
    ['장소 AI 일괄 보강', 'Sparkles'],
  ] as const) {
    const button = tools.getByRole('button', { name });
    expect(button.querySelector('[data-lucide]')?.getAttribute('data-lucide')).toBe(icon);
    expect(
      parseFloat(button.style.minHeight || button.style.getPropertyValue('min-size')),
    ).toBeGreaterThanOrEqual(48);
  }
  fireEvent.click(tools.getByText('여행 내보내기'));
  const sheet = within(await screen.findByTestId('trip-export-sheet'));
  expect(sheet.getByText('인쇄 · PDF 저장')).toBeTruthy();
  expect(sheet.getByText('캘린더 저장 (.ics)')).toBeTruthy();
  expect(sheet.queryByText('여행 복사')).toBeNull();
  expect(sheet.queryByText('장소 AI 일괄 보강')).toBeNull();
  expect(pushTripRoute).not.toHaveBeenCalled();
  fireEvent.click(sheet.getByRole('button', { name: '닫기' }));
  expect(screen.queryByTestId('trip-export-sheet')).toBeNull();
  fireEvent.click(tools.getByText('편집'));
  expect(pushTripRoute).toHaveBeenCalledExactlyOnceWith('/trips/trip-1/edit');
});

async function renderMap() {
  const view = renderScreen();
  fireEvent.click(await screen.findByRole('button', { name: '지도 보기' }));
  return view;
}

it.each(['user-owner', 'user-viewer'])(
  '%s의 편집 권한에 따라 이동 손잡이를 표시한다',
  async (user) => {
    auth.userId = user;
    renderScreen();
    await screen.findByTestId('trip-poi-row-poi-a');
    expect(!!screen.queryByTestId('trip-poi-grip-poi-a')).toBe(user === 'user-owner');
  },
);

it('일정부터 열고 파일과 공유, 동행, 댓글을 별도 탭으로 제공한다', async () => {
  renderScreen();
  await screen.findByTestId('trip-poi-row-poi-a');
  expect(screen.queryByTestId('vworld-map')).toBeNull();
  expect(screen.queryByTestId('trip-detail-tools')).toBeNull();
  expect(screen.getAllByRole('tab').map((el) => el.textContent)).toEqual([
    '일정',
    '파일',
    '공유',
    '동행',
    '댓글',
  ]);
  fireEvent.click(screen.getByRole('tab', { name: '파일' }));
  expect(screen.getByRole('button', { name: /^1일차 파일/ })).toBeTruthy();
  fireEvent.click(screen.getByRole('tab', { name: '공유' }));
  expect(screen.getByText('공유 링크 만들기')).toBeTruthy();
  fireEvent.click(screen.getByRole('tab', { name: '동행' }));
  fireEvent.click(screen.getByRole('button', { name: /^동행 [0-9]+$/ }));
  expect(screen.getByText('동행 관리')).toBeTruthy();
  fireEvent.click(screen.getByRole('tab', { name: '댓글' }));
  expect(await screen.findByText('댓글 등록')).toBeTruthy();
});

describe('모바일 여행 상세 지도', () => {
  it('목록에서는 여행 더보기를, 지도에서는 지도 종류가 있는 프로필 메뉴를 연다', async () => {
    renderScreen();
    fireEvent.click(await screen.findByLabelText('여행 더보기'));
    expect(screen.getByText('내 정보')).toBeTruthy();
    expect(screen.queryByLabelText('프로필 메뉴')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '지도 보기' }));
    fireEvent.click(screen.getByLabelText('프로필 메뉴'));
    fireEvent.click(await screen.findByText('지도 종류'));
    expect(screen.getByRole('radio', { name: '어두운 지도' })).toBeTruthy();
  });

  it('한국 시각 정오를 기준으로 오전·오후와 미정 시간을 나눈다', async () => {
    renderScreen();
    expect(
      within(await screen.findByTestId('trip-poi-row-poi-a')).getByText('11:59 · 오전'),
    ).toBeTruthy();
    expect(within(screen.getByTestId('trip-poi-row-poi-b')).getByText('12:00 · 오후')).toBeTruthy();
    expect(within(screen.getByTestId('trip-poi-row-poi-c')).getByText('시간 미정')).toBeTruthy();
  });

  it('목록에서 날짜를 선택해도 다른 날을 유지하고 지도는 해당 날짜만 담는다', async () => {
    renderScreen();
    const day = await screen.findByRole('button', { name: '2일차 지도 범위' });
    fireEvent.click(day);
    expect(day.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('button', { name: '1일차 지도 범위' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '지도 보기' }));
    await screen.findByTestId('vworld-map');
    expect(
      markers()
        .filter((m) => m.id.startsWith('poi:'))
        .map((m) => m.id),
    ).toEqual(['poi:poi-c']);
    fireEvent.click(screen.getByRole('button', { name: '일정 목록 보기' }));
    fireEvent.click(screen.getByRole('button', { name: '2일차 지도 범위' }));
    fireEvent.click(screen.getByRole('button', { name: '지도 보기' }));
    await screen.findByTestId('vworld-map');
    expect(markers().filter((m) => m.id.startsWith('poi:'))).toHaveLength(3);
  });
  it('날짜를 고르면 해당 날짜의 순번 마커만 보이고 전체로 복귀한다', async () => {
    renderScreen();
    fireEvent.click(await screen.findByRole('button', { name: /^2일차(?: ·|$)/ }));
    expect(
      screen.getByRole('button', { name: '2일차 지도 범위' }).getAttribute('aria-selected'),
    ).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: '지도 보기' }));
    await screen.findByTestId('vworld-map');
    expect(markers().filter((m) => m.id.startsWith('poi:'))).toMatchObject([
      { id: 'poi:poi-c', ordinal: 1, color: '#43A047', labelColor: '#000000' },
    ]);
    fireEvent.click(screen.getByRole('button', { name: '일정 목록 보기' }));
    fireEvent.click(screen.getByRole('button', { name: '여행 더보기' }));
    fireEvent.click(screen.getAllByRole('button', { name: '전체' }).at(-1)!);
    fireEvent.click(screen.getByRole('button', { name: '지도 보기' }));
    await screen.findByTestId('vworld-map');
    expect(markers().filter((m) => m.id.startsWith('poi:'))).toHaveLength(3);
  });
  it('마커는 원 안 아이콘과 이름 옆 현재 날씨를 싣고, 목록 줄은 좌표를 아는 장소만 날씨를 묻는다', async () => {
    server.weather = (path) => (path.includes('poi-b') ? rainyPoiCard() : emptyWeather(path));
    await renderMap();
    await screen.findByTestId('vworld-map');
    const poiA = () => markers().find((m) => m.id === 'poi:poi-a');
    const poiB = () => markers().find((m) => m.id === 'poi:poi-b');
    // 아이콘 없는 장소도 기본 핀 아이콘(웹과 같은 해석).
    expect(poiA()?.icon).toBeTruthy();
    // 일자 카드에서 — 요청 없이.
    await waitFor(() => expect(poiA()?.weather).toMatchObject({ condition: 'rain' }));
    // 장소별 현재 카드(목록 배지가 받은 공유 캐시)에서.
    await waitFor(() => expect(poiB()?.weather).toMatchObject({ condition: 'rain' }));
    expect(markers().find((m) => m.id === 'poi:poi-c')?.weather).toBeNull();

    const badge = await within(screen.getByTestId('trip-poi-row-poi-b')).findByTestId(
      'weather-badge',
    );
    expect(badge.textContent).toContain('12');
    const weatherRequests = server.paths.filter((p) => p.endsWith('/weather'));
    expect(weatherRequests.some((p) => p.includes('poi-d'))).toBe(false);
    expect(weatherRequests.filter((p) => p.includes('poi-b'))).toHaveLength(1);
  });

  it('좌표 있는 여행 장소를 일자·마커 색 + 이름 라벨 마커로 그리고, 모두 담는 시점으로 연다', async () => {
    await renderMap();
    await screen.findByTestId('vworld-map');
    const poiMarkers = markers().filter((m) => m.id.startsWith('poi:'));
    expect(poiMarkers.map((m) => [m.id, m.label, m.color])).toEqual([
      ['poi:poi-a', '경포대', '#E53935'],
      ['poi:poi-b', '안목해변', '#FB8C00'],
      ['poi:poi-c', '오죽헌', '#43A047'],
    ]);
    // 첫 시점은 세 장소의 가운데 근처(위 여백 때문에 조금 북쪽).
    const [lon, lat] = map.props?.initialCenter ?? [0, 0];
    expect(lon).toBeGreaterThan(128.88);
    expect(lon).toBeLessThan(128.95);
    expect(lat).toBeGreaterThan(37.77);
    expect(lat).toBeLessThan(37.85);
    expect(map.props?.initialZoom).toBeGreaterThan(10);
    // 좌표 없는 장소는 목록에만 있고 안내가 붙는다.
    expect(screen.getByText('좌표가 없어 지도에 표시하지 않습니다.')).toBeTruthy();
  });

  it('여행 지도는 휴게소 좌표가 없으면 화면을 유지하고 고른 여행 장소도 유지한다', async () => {
    renderScreen();
    const row = await screen.findByTestId('trip-poi-row-poi-b');
    fireEvent.click(row);
    const move = (zoom: number) =>
      act(() => map.props?.onCameraChanged?.({ center: [128.95, 37.77], zoom }));
    move(7);
    fireEvent.click(screen.getByText('휴게소'));
    expect(map.zoomTo).not.toHaveBeenCalled();
    expect(map.flyTo).not.toHaveBeenCalled();
    move(16.5);
    fireEvent.click(screen.getByText('카페'));
    expect(map.zoomTo).not.toHaveBeenCalled();
    expect(map.props?.initialCenter).toEqual([128.95, 37.77]);
    expect(row.getAttribute('aria-selected')).toBe('true');
  });

  it('여행 지도 확대 중에는 늦게 전달된 묶음 탭을 무시하고 새 범위로만 분류를 요청한다', async () => {
    await renderMap();
    await screen.findByTestId('vworld-map');
    const move = (zoom: number) =>
      act(() => map.props?.onCameraChanged?.({ center: [128.95, 37.77], zoom }));
    move(7);
    fireEvent.click(within(screen.getByTestId('trip-map')).getByText('전체'));
    await screen.findByRole('button', { name: 'marker 5곳' });
    const oldMarker = markers().find((m) => m.id === 'cluster:old')!;
    const latePress = map.props?.onFeaturePress;
    move(8);
    act(() => latePress?.(oldMarker));
    expect(map.flyTo).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('휴게소'));
    expect(markers().some((m) => m.id === 'cluster:old')).toBe(false);
    act(() => latePress?.(oldMarker));
    fireEvent.click(screen.getByText('카페'));
    expect(map.flyTo).not.toHaveBeenCalled();
    expect(map.zoomTo).toHaveBeenCalledExactlyOnceWith(13, 200);
    const requests = () => server.paths.filter((path) => path.includes('category_groups='));
    expect(requests()).toHaveLength(0);
    move(13);
    await waitFor(() => expect(requests()).toHaveLength(1));
    const query = new URLSearchParams(requests()[0]?.split('?')[1]);
    expect(query.get('zoom')).toBe('13');
    expect(query.getAll('category_groups')).toEqual(['02020000', '06040100']);
  });

  it('목록에서 장소를 누르면 그 줄을 고르고 지도를 그 장소로 옮긴다(같은 장소를 다시 눌러도)', async () => {
    renderScreen();
    const row = await screen.findByTestId('trip-poi-row-poi-b');
    fireEvent.click(row);
    await screen.findByTestId('vworld-map');
    expect(map.props?.initialCenter).toEqual([128.95, 37.77]);
    expect(markers().find((m) => m.id === 'poi:poi-b')?.selected).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '일정 목록 보기' }));
    expect(row.getAttribute('aria-selected')).toBe('true');
    fireEvent.click(row);
    await screen.findByTestId('vworld-map');
    expect(map.props?.initialCenter).toEqual([128.95, 37.77]);
  });

  it('정식 ID와 좌표가 없는 핀도 목록에서 AI 상태를 조회한다', async () => {
    renderScreen();
    fireEvent.click(await screen.findByRole('button', { name: /^2일차(?: ·|$)/ }));
    fireEvent.click(await screen.findByRole('button', { name: '좌표 없는 메모 장소 정보' }));
    const info = await screen.findByRole('button', { name: 'AI 보강 정보' });
    expect(screen.queryByText('아직 AI로 확인한 정보가 없습니다.')).toBeNull();
    fireEvent.click(info);
    await screen.findByText('아직 AI로 확인한 정보가 없습니다.');
    expect(server.paths).toContain('/trips/trip-1/pois/poi-d/ai-info');
    expect(screen.queryByText('장소 AI 보강')).toBeNull();
  });

  it('동의 후 409이면 여행 상세와 핀을 다시 읽고 새 버전에 재동의해야 전송한다', async () => {
    server.ai = aiSchema.parse({
      status: 'empty',
      data: null,
      refreshing: false,
      needs_consent: true,
      can_start: true,
    });
    renderScreen();
    fireEvent.click(await screen.findByRole('button', { name: /^2일차(?: ·|$)/ }));
    fireEvent.click(await screen.findByRole('button', { name: '좌표 없는 메모 장소 정보' }));
    const openConsent = async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'AI 보강 정보' }));
      fireEvent.click(await screen.findByText('장소 AI 보강'));
    };
    await openConsent();
    server.editedPin = true;
    fireEvent.click(screen.getByText('동의하고 보강'));
    await waitFor(() =>
      expect(screen.getByTestId('place-sheet-title').textContent).toBe('편집된 핀'),
    );
    expect(screen.queryByText('동의하고 보강')).toBeNull();
    const path = '/trips/trip-1/pois/poi-d/ai-info';
    const calls = () => server.paths.filter((url) => url.startsWith(path));
    await waitFor(() =>
      expect(calls()).toEqual([path, path + '/refresh?consent=true&poi_version=1', path]),
    );
    await openConsent();
    fireEvent.click(screen.getByText('동의하고 보강'));
    await screen.findByText('AI 보강 중');
    expect(calls().slice(3)).toEqual([path + '/refresh?consent=true&poi_version=2']);
  });

  it('일정의 날짜 아래에는 일자별 날씨를 두지 않고 장소별 날씨만 보인다', async () => {
    server.weather = (path) => (path.includes('poi-b') ? rainyPoiCard() : emptyWeather(path));
    const day = TRIP_VIEW.days[0]!;
    const { effective_date } = day;
    // 날짜가 있어야 일자별 날씨가 나올 수 있다.
    Object.assign(day, { effective_date: '2026-10-01' });
    onTestFinished(() => void Object.assign(day, { effective_date }));
    renderScreen();
    const row = await screen.findByTestId('trip-poi-row-poi-b');
    expect(await within(row).findByTestId('weather-badge')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /장소별 날씨 보기/ })).toBeNull();
    expect(screen.queryByRole('button', { name: '날씨 새로고침' })).toBeNull();
  });

  it('장소 정보 버튼은 목록의 지도 이동 버튼과 분리돼 선택을 바꾸지 않는다', async () => {
    renderScreen();
    const row = await screen.findByTestId('trip-poi-row-poi-b');
    const info = screen.getByRole('button', { name: '안목해변 장소 정보' });
    expect(row.contains(info)).toBe(false);

    fireEvent.click(info);
    await screen.findByTestId('place-sheet');
    expect(row.getAttribute('aria-selected')).toBe('false');
    expect(map.flyTo).not.toHaveBeenCalled();
  });

  it('지도에서 장소 마커를 누르면 목록의 그 줄이 강조된다', async () => {
    await renderMap();
    const marker = await screen.findByRole('button', { name: 'marker 오죽헌' });
    fireEvent.click(marker);
    await waitFor(() =>
      expect(screen.getByTestId('trip-poi-row-poi-c').getAttribute('aria-selected')).toBe('true'),
    );
    expect(screen.getByTestId('trip-poi-row-poi-a').getAttribute('aria-selected')).toBe('false');
    // 지도 쪽 선택은 지도를 옮기지 않는다(사용자가 보고 있는 시점 유지).
    expect(map.flyTo).not.toHaveBeenCalled();
  });

  it('지도를 접으면 지도를 내리고, 접힌 채 목록에서 고르면 그 장소를 가운데로 펼친다', async () => {
    await renderMap();
    await screen.findByTestId('vworld-map');
    fireEvent.click(screen.getByRole('button', { name: '일정 목록 보기' }));
    expect(screen.queryByTestId('vworld-map')).toBeNull();

    fireEvent.click(screen.getByTestId('trip-poi-row-poi-a'));
    await screen.findByTestId('vworld-map');
    expect(map.props?.initialCenter).toEqual([128.9, 37.8]);
    expect(map.props?.initialZoom).toBe(14);
    // 펼치며 연 시점이 이미 그 장소다 — 같은 요청으로 한 번 더 옮기지 않는다.
    expect(map.flyTo).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '일정 목록 보기' })).toBeTruthy();
  });

  it('전체 보기는 모든 장소를 여백을 두고 fitBounds로 다시 담는다', async () => {
    await renderMap();
    await screen.findByTestId('vworld-map');
    act(() => map.props?.onCameraChanged?.({ center: [128.95, 37.77], zoom: 12 }));
    fireEvent.click(screen.getByRole('button', { name: '전체 보기' }));
    expect(map.flyTo).not.toHaveBeenCalled();
    expect(map.fitBounds).toHaveBeenCalledTimes(1);
    const [bounds, options] = map.fitBounds.mock.calls[0]! as [
      { sw: [number, number]; ne: [number, number] },
      { paddingPx: { top: number; right: number; bottom: number; left: number } },
    ];
    expect(bounds).toEqual({ sw: [128.88, 37.77], ne: [128.95, 37.8] });
    // 이름 라벨이 원 아래·옆으로 퍼지므로 옆·아래 여백을 둔다(칩 줄이 덮으면 위도).
    expect(options.paddingPx.left).toBeGreaterThan(0);
    expect(options.paddingPx.bottom).toBeGreaterThan(0);
  });

  it('교통 칩(반경 모드)을 켜면 여행 장소 좌표로 조회하고 마커와 갱신 시각만 보인다', async () => {
    await renderMap();
    const chip = await screen.findByRole('button', { name: '주유소' });
    expect(screen.getByRole('button', { name: '교통 돌발' })).toBeTruthy();
    expect(nearRequests()).toEqual([]);

    fireEvent.click(chip);
    await waitFor(() => expect(nearRequests()).toHaveLength(1));
    const query = new URL(nearRequests()[0]!, 'http://x').searchParams;
    expect(query.get('points')).toBe('128.90000,37.80000;128.95000,37.77000;128.88000,37.78000');
    expect(query.get('layers')).toBe('fuel_station');

    const status = await screen.findByTestId('trip-transport-status');
    await waitFor(() => expect(status.textContent).toBe('2시간 전 갱신'));
    await waitFor(() =>
      expect(markers().map((m) => m.id)).toContain('transport:fuel_station:fuel-1'),
    );

    expect(server.paths).not.toContain('/transport/fuel-stations/fuel-1');
    // 교통 마커를 누르면 카드가 열린다(여행 장소 선택은 바뀌지 않는다).
    fireEvent.click(screen.getByRole('button', { name: 'marker 주유소 강릉 주유소 상세 보기' }));
    expect(await screen.findByText('강릉시 어딘가')).toBeTruthy();
    expect(await screen.findByText('AI 추천 · 공식 메뉴 미확인')).toBeTruthy();
    expect(screen.getByText('감자옹심이')).toBeTruthy();
    expect(screen.queryByText('AI 추천 메뉴')).toBeNull();
    expect(screen.getByText(restAreaFood.rest_area_name + ' 먹거리')).toBeTruthy();
    expect(server.paths).toContain('/transport/fuel-stations/fuel-1');
    fireEvent.click(screen.getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByText('강릉시 어딘가')).toBeNull());
  });

  it('교통 기능이 꺼져 있으면 칩도 반경 조회도 없다', async () => {
    server.transportEnabled = false;
    await renderMap();
    await screen.findByTestId('vworld-map');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.queryByRole('button', { name: '주유소' })).toBeNull();
    expect(nearRequests()).toEqual([]);
  });

  it('지도 마커를 누르면 장소 시트가 열리고, 영업 정보는 접히고 일차와 방문 순서가 보인다', async () => {
    await renderMap();
    fireEvent.click(await screen.findByRole('button', { name: 'marker 경포대' }));
    const sheet = await screen.findByTestId('place-sheet');
    expect(screen.queryByTestId('trip-map-preview')).toBeNull();
    expect(within(sheet).getByTestId('place-sheet-title').textContent).toBe('경포대');
    expect(server.paths).toContain('/trips/trip-1/pois/poi-a/ai-info');
    expect(within(sheet).queryByTestId('place-sheet-hours')).toBeNull();
    expect(within(sheet).queryByTestId('place-sheet-memo')).toBeNull();
    // 저장된 영업시간 요약(오늘 줄)은 요약에 늘 보인다.
    expect(await within(sheet).findByTestId('place-sheet-today-hours')).toBeTruthy();
    expect(within(sheet).getByTestId('place-sheet-subtitle').textContent).toBe(
      '누각 · 1일차 1번째',
    );
    // 편집할 수 있는 사람(소유자)에게만 편집 화면 연결.
    expect(within(sheet).getByRole('button', { name: '장소 편집' })).toBeTruthy();
  });

  it('원천(고캠핑)이 휴장이라고 밝힌 장소는 시트 요약에 "현재 휴장" 배지와 기준일을 보인다(ADR-085)', async () => {
    server.closedFeature = 'feature-poi-b';
    await renderMap();
    fireEvent.click(await screen.findByRole('button', { name: 'marker 안목해변' }));
    const sheet = await screen.findByTestId('place-sheet');
    const badge = await within(sheet).findByTestId('place-sheet-closed');
    expect(badge.textContent).toBe('현재 휴장 · 2026-11-21 기준');
    expect(within(sheet).getByTestId('place-sheet-closed-as-of').textContent).toBe(
      ' · 2026-11-21 기준',
    );
    fireEvent.click(within(sheet).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByTestId('place-sheet')).toBeNull());
    // 휴장이 아닌 장소에는 배지가 없다.
    fireEvent.click(screen.getByRole('button', { name: 'marker 경포대' }));
    const other = await screen.findByTestId('place-sheet');
    await within(other).findByTestId('place-sheet-about');
    expect(within(other).queryByTestId('place-sheet-closed')).toBeNull();
  });

  it('유가 자료에 오래 없는 주유소는 시트 요약에 "운영 여부 확인 필요"를 보인다', async () => {
    server.unconfirmedFeature = 'feature-poi-b';
    await renderMap();
    fireEvent.click(await screen.findByRole('button', { name: 'marker 안목해변' }));
    const sheet = await screen.findByTestId('place-sheet');
    const badge = await within(sheet).findByTestId('place-sheet-unconfirmed');
    expect(badge.textContent).toBe('운영 여부 확인 필요');
    // 안목해변은 저장된 전화가 없다.
    expect(within(sheet).getByTestId('place-sheet-unconfirmed-reason').textContent).toBe(
      '90일 넘게 유가 정보가 없습니다. 가기 전에 확인하세요.',
    );
    fireEvent.click(within(sheet).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByTestId('place-sheet')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'marker 경포대' }));
    const other = await screen.findByTestId('place-sheet');
    await within(other).findByTestId('place-sheet-about');
    expect(within(other).queryByTestId('place-sheet-unconfirmed')).toBeNull();
  });

  it('장소 시트에 전날 영업과 주간 휴무, 예외일과 출처를 구분한다', async () => {
    server.nightHours = true;
    await renderMap();
    fireEvent.click(await screen.findByRole('button', { name: 'marker 경포대' }));
    const sheet = within(await screen.findByTestId('place-sheet'));
    await waitFor(() =>
      expect(sheet.getByTestId('place-sheet-today-hours').textContent).toContain(
        '조회 당시 영업 중 · 02:00까지',
      ),
    );
    fireEvent.click(sheet.getByTestId('place-sheet-hours-toggle'));
    expect(sheet.getByText('토요일')).toBeTruthy();
    expect(within(sheet.getByTestId('place-sheet-hours')).queryByText('오늘')).toBeNull();
    expect(sheet.getByText('휴무')).toBeTruthy();
    expect(sheet.getByText('전날 영업 · 2026-12-19 01:00 기준')).toBeTruthy();
    expect(sheet.getByText('2026-12-20: 휴무')).toBeTruthy();
    expect(sheet.getByText('야간 운영')).toBeTruthy();
    expect(sheet.queryByText('매일 09:00~18:00')).toBeNull();
    expect(sheet.getAllByText(/한국 여행 지도/).length).toBeGreaterThan(0);
  });

  it('야간 영업 시트는 금요일 시간과 토요일 오늘 표시를 구분하고 기준 시각을 별도로 보인다', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-19T01:00:05+09:00'));
    try {
      server.nightHours = true;
      server.snapshotMinute = Date.parse('2026-12-19T01:00:00+09:00');
      await renderMap();
      fireEvent.click(await screen.findByRole('button', { name: 'marker 경포대' }));
      const sheet = within(await screen.findByTestId('place-sheet'));
      await sheet.findByText('전날 영업 · 2026-12-19 01:00 기준');
      expect(sheet.getByTestId('place-sheet-today-hours').textContent).toBe('영업 중 · 02:00까지');
      fireEvent.click(sheet.getByTestId('place-sheet-hours-toggle'));
      const friday = within(sheet.getByTestId('place-sheet-hours-금요일'));
      const saturday = within(sheet.getByTestId('place-sheet-hours-토요일'));
      expect(friday.getByText('20:00~익일 02:00')).toBeTruthy();
      expect(friday.queryByText('오늘')).toBeNull();
      expect(saturday.getByText('오늘')).toBeTruthy();
      expect(saturday.getByText('휴무')).toBeTruthy();
    } finally {
      clock.mockRestore();
    }
  });

  it.each([
    ['rest_area', 'rest-areas'],
    ['fuel_station', 'fuel-stations'],
  ] as const)(
    '장소 시트는 %s 상태 ID로만 추천을 읽고 주유소에는 휴게소 이름을 붙인다',
    async (layer, path) => {
      server.menuLayer = layer;
      await renderMap();
      fireEvent.click(await screen.findByRole('button', { name: 'marker 경포대' }));
      const sheet = within(await screen.findByTestId('place-sheet'));
      expect(await sheet.findByText('AI 추천 메뉴')).toBeTruthy();
      expect(server.paths).toContain(`/transport/${path}/state-7`);
      const recommendations = within(sheet.getByTestId('menu-recommendations'));
      expect(recommendations.getByText('황태해장국')).toBeTruthy();
      expect(recommendations.getByText('들깨칼국수')).toBeTruthy();
      expect(Boolean(sheet.queryByText(restAreaFood.rest_area_name + ' 먹거리'))).toBe(
        layer === 'fuel_station',
      );
    },
  );

  it('상세 조회가 꺼진 휴게소는 상태 ID가 있어도 메뉴를 요청하지 않는다', async () => {
    server.menuLayer = 'rest_area';
    server.transportEnabled = false;
    await renderMap();
    fireEvent.click(await screen.findByRole('button', { name: 'marker 경포대' }));
    await screen.findByTestId('place-sheet-about');
    expect(server.paths.some((p) => p.startsWith('/transport/rest-areas/'))).toBe(false);
    expect(screen.queryByText('AI 추천 메뉴')).toBeNull();
  });

  it('시트를 바로 다시 열어도 조회 시각이 있는 장소 카드는 다시 읽는다', async () => {
    server.nightHours = true;
    await renderMap();
    const open = async () =>
      fireEvent.click(await screen.findByRole('button', { name: 'marker 경포대' }));
    await open();
    await screen.findByText('전날 영업 · 2026-12-19 01:00 기준');
    const calls = () => server.paths.filter((path) => path.endsWith('/detail-card')).length;
    const before = calls();
    fireEvent.click(
      within(screen.getByTestId('place-sheet')).getByRole('button', { name: '닫기' }),
    );
    await waitFor(() => expect(screen.queryByTestId('place-sheet')).toBeNull());
    server.nightHours = false;
    await open();
    await waitFor(() => expect(calls()).toBeGreaterThan(before));
    await waitFor(() => expect(screen.queryByText('전날 영업 · 2026-12-19 01:00 기준')).toBeNull());
  });

  it('영업 정보: 저장된 전화가 있으면 카카오를 부르지 않고, 없으면 카카오 전화를 출처와 함께 보인다', async () => {
    await renderMap();
    fireEvent.click(await screen.findByRole('button', { name: 'marker 경포대' }));
    let sheet = await screen.findByTestId('place-sheet');
    fireEvent.click(within(sheet).getByTestId('place-sheet-hours-toggle'));
    expect((await within(sheet).findByTestId('place-sheet-phone')).textContent).toBe(
      '033-640-5000',
    );
    expect(server.paths.some((p) => p.endsWith('/kakao-phone'))).toBe(false);
    fireEvent.click(within(sheet).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByTestId('place-sheet')).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: '일정 목록 보기' }));
    // 목록 줄의 '정보' 버튼으로도 연다.
    fireEvent.click(screen.getByRole('button', { name: '안목해변 장소 정보' }));
    sheet = await screen.findByTestId('place-sheet');
    fireEvent.click(within(sheet).getByTestId('place-sheet-hours-toggle'));
    const kakao = await within(sheet).findByTestId('place-sheet-kakao-phone');
    expect(kakao.textContent).toContain('033-111-2222');
    expect(kakao.textContent).toContain('출처: 카카오맵');
    expect(server.paths.filter((p) => p.endsWith('/kakao-phone'))).toHaveLength(1);
  });

  it('저장한 여행 장소 마커를 누르면 출처가 있는 대표 사진을 보이고 소개에는 중복하지 않는다', async () => {
    await renderMap();
    fireEvent.click(await screen.findByRole('button', { name: 'marker 경포대' }));
    const sheet = within(await screen.findByTestId('place-sheet'));
    const image = await sheet.findByTestId('place-sheet-introduction-image');
    expect(image.style.width).toBe('100%');
    expect(Number.parseFloat(image.style.aspectRatio)).toBeCloseTo(4 / 3);
    expect(sheet.getByTestId('place-sheet-introduction-license').textContent).toContain('제3유형');
    expect(sheet.getByTestId('place-sheet-introduction-overview')).toBeTruthy();
    fireEvent.click(sheet.getByTestId('place-sheet-hours-toggle'));
    expect(sheet.getByTestId('place-sheet-hours')).toBeTruthy();
    expect(sheet.getAllByTestId('place-sheet-introduction-image')).toHaveLength(1);
    fireEvent.click(sheet.getByRole('button', { name: '길찾기' }));
    expect(sheet.getByTestId('place-sheet-map-naver')).toBeTruthy();
    expect(sheet.getByTestId('place-sheet-hours')).toBeTruthy();
    expect(sheet.getByTestId('place-sheet-introduction-image')).toBeTruthy();
  });

  it('상세가 켜진 여행에서 날씨 단추로 이동하면 현재 날씨 아이콘과 출처를 보이고 다시 읽을 수 있다', async () => {
    server.detailEnabled = true;
    await renderMap();
    fireEvent.click(await screen.findByRole('button', { name: 'marker 경포대' }));
    const sheet = within(await screen.findByTestId('place-sheet'));
    await sheet.findByTestId('place-sheet-about');
    const requests = () => server.paths.filter((path) => path.endsWith('/weather/detail'));
    expect(requests()).toHaveLength(0);
    fireEvent.click(sheet.getByRole('button', { name: '날씨 예보' }));
    const current = await sheet.findByTestId('place-sheet-current');
    expect(current.querySelector('[data-lucide="CloudRain"]')).toBeTruthy();
    expect(current.textContent).toContain('12°');
    // 날짜를 정하지 않은 여행의 장소는 오늘의 시각이라고 적는다.
    expect(
      sheet.getByRole('button', {
        name: /^일출 \d\d:\d\d, 일몰 \d\d:\d\d, 오늘, 해와 달 방향 보기$/,
      }),
    ).toBeTruthy();
    expect(sheet.getByTestId('place-sheet-forecast').textContent).toContain('기상청');
    expect(requests()).toEqual(['/trips/trip-1/pois/poi-a/weather/detail']);
    fireEvent.click(sheet.getByRole('button', { name: '날씨 새로고침' }));
    await waitFor(() => expect(requests()).toHaveLength(2));
  });

  it('영업 정보, 소개, 이용 안내, 예보 순으로 펼쳐서 보여 준다', async () => {
    await renderMap();
    fireEvent.click(await screen.findByRole('button', { name: 'marker 경포대' }));
    const sheet = await screen.findByTestId('place-sheet');
    await within(sheet).findByTestId('place-sheet-about');
    expect(
      within(sheet)
        .getAllByTestId(/^place-sheet-(hours-toggle|about|guide|forecast)$/)
        .map((node) => node.getAttribute('data-testid')),
    ).toEqual([
      'place-sheet-hours-toggle',
      'place-sheet-about',
      'place-sheet-guide',
      'place-sheet-forecast',
    ]);
    fireEvent.click(within(sheet).getByRole('button', { name: '날씨 예보' }));
    expect(within(sheet).getByRole('button', { name: '장소 정보 접기' })).toBeTruthy();
    expect(server.paths.some((path) => path.endsWith('/weather/detail'))).toBe(false);
    const intro = await within(sheet).findByTestId('place-sheet-introduction');
    expect(within(intro).getByTestId('place-sheet-introduction-overview').textContent).toContain(
      '누각',
    );
    expect(within(intro).getByTestId('place-sheet-introduction-attribution').textContent).toContain(
      '출처: 한국관광공사',
    );
    expect(within(intro).getByTestId('place-sheet-introduction-license').textContent).toContain(
      '제3유형',
    );
    expect(
      within(intro).getByRole('link', { name: '경포대 대표 사진 — 원본 이미지 열기' }),
    ).toBeTruthy();
  });

  it('원천 영업시간·요금·주차를 우선하고 보강한 휴무일과 메뉴를 기존 항목에 넣는다', async () => {
    server.menuLayer = 'rest_area';
    server.ai = aiSchema.parse({ status: 'pending', refreshing: false, data: null });
    await renderMap();
    fireEvent.click(await screen.findByRole('button', { name: 'marker 경포대' }));
    const sheet = within(await screen.findByTestId('place-sheet'));
    await sheet.findByText('AI 보강 중');
    server.ai = aiSchema.parse({
      status: 'ready',
      refreshing: false,
      data: {
        checked_at: '2026-12-27T00:00:00Z',
        category: 'cafe',
        visit: {
          hours: '중복 시간',
          admission: '중복 요금',
          parking: '중복 주차',
          closed_days: '매주 수요일',
        },
        menus: [
          { id: 'm', name: '쑥차', price_krw: 4000, featured: false },
          { id: 'n', name: '돈가스', price_krw: 8000, featured: false },
        ],
        homepage: { title: '홈', url: 'https://example.org/' },
      },
    });
    act(() => notifyPlaceAiChanged('trip-1'));
    const guide = within(await sheet.findByTestId('place-sheet-guide'));
    expect(await guide.findByText('쑥차 · 4,000원')).toBeTruthy();
    expect(sheet.queryByText('AI 보강 중')).toBeNull();
    expect(await guide.findByText('성인 2,000원 · 어린이 무료')).toBeTruthy();
    expect(guide.getByText('가능')).toBeTruthy();
    await sheet.findByTestId('menu-recommendations');
    await waitFor(() => expect(guide.queryByText(/돈가스/)).toBeNull());
    expect(sheet.getByTestId('place-sheet-links').textContent).toContain('https://example.org/');
    fireEvent.click(sheet.getByTestId('place-sheet-hours-toggle'));
    expect(within(sheet.getByTestId('place-sheet-hours')).getByText('매주 수요일')).toBeTruthy();
    expect(sheet.queryByText(/중복|AI 추가 정보|AI 신뢰도/)).toBeNull();
    const action = sheet.getByRole('button', { name: 'AI 보강 정보' });
    expect(action.querySelector('[data-lucide="Sparkles"]')).toBeTruthy();
    fireEvent.click(action);
    expect(await screen.findByText('보강 항목 · 홈페이지, 휴무일, 메뉴')).toBeTruthy();
  });

  it('이용 안내 항목은 요금·출처와 무장애 배지(펼침)를 보인다', async () => {
    await renderMap();
    fireEvent.click(await screen.findByRole('button', { name: 'marker 경포대' }));
    const sheet = await screen.findByTestId('place-sheet');
    expect(await within(sheet).findByText('이용 안내')).toBeTruthy();
    const guide = await within(sheet).findByTestId('place-sheet-visit-guide');
    expect(within(guide).getByTestId('place-sheet-visit-guide-fees').textContent).toContain(
      '성인 2,000원 · 어린이 무료',
    );
    expect(within(guide).getByTestId('place-sheet-visit-guide-attribution').textContent).toBe(
      '출처: 한국관광공사',
    );
    expect(within(guide).queryByTestId('place-sheet-visit-guide-accessibility')).toBeNull();
    fireEvent.click(within(guide).getByTestId('place-sheet-visit-guide-accessibility-toggle'));
    expect(
      within(guide).getByTestId('place-sheet-visit-guide-accessibility').textContent,
    ).toContain('접근로: 경사로 있음');
    expect(within(guide).queryByTestId('place-sheet-visit-guide-pet-toggle')).toBeNull();
  });

  it('소개가 없는 장소는 소개 항목을 만들지 않는다', async () => {
    await renderMap();
    fireEvent.click(await screen.findByRole('button', { name: 'marker 오죽헌' }));
    const sheet = await screen.findByTestId('place-sheet');
    await waitFor(() =>
      expect(server.paths.some((p) => p.endsWith('/detail-card') && p.includes('poi-c'))).toBe(
        true,
      ),
    );
    // 응답(react-query)이 처리될 때까지 기다린 뒤 확인한다 — 늦게 나타나는 회귀를 잡는다.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(within(sheet).getByTestId('place-sheet-hours-toggle')).toBeTruthy();
    expect(within(sheet).queryByTestId('place-sheet-about')).toBeNull();
    expect(within(sheet).queryByTestId('place-sheet-guide')).toBeNull();
  });

  it('메모·지도 앱 항목, 보기 전용 동행에게는 편집 연결이 없다', async () => {
    auth.userId = 'user-viewer';
    renderScreen();
    await screen.findByRole('tab', { name: '동행' });
    expect(screen.queryByRole('tab', { name: '공유' })).toBeNull();
    fireEvent.click(await screen.findByRole('tab', { name: '동행' }));
    await screen.findByRole('button', { name: '동행 나가기' });
    for (const name of ['편집', '공유 링크 만들기', '동행 초대']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    fireEvent.click(screen.getByRole('button', { name: '지도 보기' }));
    fireEvent.click(await screen.findByRole('button', { name: 'marker 오죽헌' }));
    const sheet = await screen.findByTestId('place-sheet');
    expect(within(sheet).queryByRole('button', { name: '장소 편집' })).toBeNull();
    expect(within(sheet).queryByTestId('place-sheet-memo')).toBeNull();
    fireEvent.click(within(sheet).getByRole('button', { name: '길찾기' }));
    expect(within(sheet).getByTestId('place-sheet-map-naver')).toBeTruthy();
    expect(within(sheet).getByTestId('place-sheet-map-kakao')).toBeTruthy();
    expect(within(sheet).getByTestId('place-sheet-map-google')).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: '길찾기' }));
    expect(within(sheet).queryByTestId('place-sheet-map-naver')).toBeNull();
  });
});

/**
 * 위키백과 소개(ADR-082) — 화면 전체(여행 상세 → 장소 시트)를 mock API로 돌리는 화면 단위 시험.
 * 모바일은 Expo Web 산출물이 로그인 화면까지만 브라우저로 돈다(`scripts/mobile-web-smoke.mjs` — 웹에는
 * SecureStore가 없어 로그인 뒤 화면에 닿지 못한다). 장소 시트의 위키백과 흐름은 여기서 고정한다.
 */
describe('모바일 장소 시트 — 위키백과 소개(ADR-082)', () => {
  it('원천 소개문이 있으면 소개 뒤 별도 "위키백과" 항목 — 제목 header, 긴 글 접기/펼치기, 출처는 보여 준 판', async () => {
    const openURL = vi.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    server.supplements = (path) =>
      path.includes('poi-a') ? [wiki({ description: WIKI_LONG, truncated: true })] : [];
    await renderMap();
    fireEvent.click(await screen.findByRole('button', { name: 'marker 경포대' }));
    const sheet = await screen.findByTestId('place-sheet');
    const block = await within(sheet).findByTestId('place-sheet-wiki');
    const intro = within(sheet).getByTestId('place-sheet-introduction');
    expect(within(intro).getByTestId('place-sheet-introduction-overview').textContent).toContain(
      '누각',
    );
    expect(intro.contains(block)).toBe(false);
    expect(within(sheet).getByTestId('place-sheet-wikipedia').contains(block)).toBe(true);
    expect(
      within(sheet)
        .getAllByTestId(/^place-sheet-(about|guide|wikipedia|forecast)$/)
        .map((node) => node.getAttribute('data-testid')),
    ).toEqual([
      'place-sheet-about',
      'place-sheet-guide',
      'place-sheet-wikipedia',
      'place-sheet-forecast',
    ]);
    expect(within(block).getByRole('heading', { name: '위키백과 · 도입부 발췌' })).toBeTruthy();
    expect(within(block).getByTestId('place-sheet-wiki-text').textContent).toBe(WIKI_LONG);

    // 긴 글은 접혀 있다가 펼치고 다시 접는다(react-native-web 0.21은 accessibilityState를 aria-*로 옮기지 않아
    // 펼침 상태는 버튼 글자와 본문 줄 제한으로 본다 — 기기에서는 accessibilityState.expanded가 읽힌다).
    const more = within(block).getByTestId('place-sheet-wiki-more');
    const text = within(block).getByTestId('place-sheet-wiki-text');
    const clamp = () => getComputedStyle(text).getPropertyValue('-webkit-line-clamp');
    expect(more.textContent).toBe('소개 더 보기');
    expect(clamp()).toBe('4');
    fireEvent.click(more);
    expect(more.textContent).toBe('소개 접기');
    expect(clamp()).not.toBe('4');
    fireEvent.click(more);
    expect(more.textContent).toBe('소개 더 보기');
    expect(clamp()).toBe('4');

    // 출처(Map 문구 그대로) → 보여 준 판, 라이선스 → CC BY-SA 4.0, 잘린 본문의 "전체 읽기" → 문서 최신판.
    const source = within(block).getByTestId('place-sheet-wiki-source');
    expect(source.textContent).toBe(WIKI_ATTRIBUTION);
    fireEvent.click(source);
    expect(openURL).toHaveBeenLastCalledWith(WIKI_REVISION);
    fireEvent.click(within(block).getByTestId('place-sheet-wiki-license'));
    expect(openURL).toHaveBeenLastCalledWith(WIKI_LICENSE);
    fireEvent.click(within(block).getByTestId('place-sheet-wiki-read-more'));
    expect(openURL).toHaveBeenLastCalledWith(WIKI_ARTICLE);
    expect(block.textContent).not.toContain('공공누리');

    openURL.mockRestore();
  });

  it('원천 소개문이 없으면 위키백과가 소개 항목 안(소개 자리) — 별도 위키백과 항목은 없다', async () => {
    server.supplements = (path) => (path.includes('poi-c') ? [wiki({ title: '오죽헌' })] : []);
    await renderMap();
    fireEvent.click(await screen.findByRole('button', { name: 'marker 오죽헌' }));
    const sheet = await screen.findByTestId('place-sheet');
    await within(sheet).findByTestId('place-sheet-about');
    expect(within(sheet).queryByTestId('place-sheet-wikipedia')).toBeNull();
    const block = await within(sheet).findByTestId('place-sheet-wiki');
    expect(within(sheet).getByTestId('place-sheet-about').contains(block)).toBe(true);
    expect(within(block).getByRole('heading', { name: '위키백과 · 도입부 발췌' })).toBeTruthy();
    // 짧고 잘리지 않은 글 — 접기·"전체 읽기" 없음.
    expect(within(block).queryByTestId('place-sheet-wiki-more')).toBeNull();
    expect(within(block).queryByTestId('place-sheet-wiki-read-more')).toBeNull();
    expect(within(sheet).queryByTestId('place-sheet-introduction')).toBeNull();
  });

  it('꺼진 상태(서버가 목록을 비움)·판 링크가 어긋난 값이면 위키백과 항목·칸이 없다', async () => {
    for (const supplements of [[], [wiki({ revision_url: WIKI_ARTICLE })]]) {
      server.supplements = () => supplements;
      server.deleted = '';
      server.repeat = false;
      server.remove.mockReset().mockImplementation(async (_, id) => {
        server.deleted = id;
      });
      server.paths = [];
      const view = await renderMap();
      fireEvent.click(await screen.findByRole('button', { name: 'marker 경포대' }));
      const sheet = await screen.findByTestId('place-sheet');
      // 원천 소개 항목이 생길 때까지(= detail-card 응답 처리 뒤) 기다린 뒤 확인한다.
      await within(sheet).findByTestId('place-sheet-about');
      expect(within(sheet).queryByTestId('place-sheet-wikipedia')).toBeNull();
      await within(sheet).findByTestId('place-sheet-introduction');
      expect(within(sheet).queryByTestId('place-sheet-wiki')).toBeNull();
      expect(sheet.textContent).not.toContain('위키백과');
      view.unmount();
    }
  });
});
vi.mock('expo-file-system', () => ({ File: { pickFileAsync: vi.fn() } }));
vi.mock('../lib/config', () => ({
  mobileConfig: { apiBaseUrl: 'https://example.org', buildProfile: 'preview' },
}));

describe('일정에서 장소 삭제', () => {
  const label = '경포대 일정에서 삭제';
  async function openMenu(id = 'poi-a') {
    const grip = await screen.findByTestId('trip-poi-grip-' + id);
    fireEvent.mouseDown(grip, { clientY: 140 });
    fireEvent.mouseUp(grip, { clientY: 140 });
    return screen.findByRole('button', { name: '일정에서 지우기' });
  }
  async function askToRemove() {
    fireEvent.click(await openMenu());
    expect(screen.queryByRole('button', { name: '일정에서 지우기' })).toBeNull();
  }
  it.each(['Enter', ' ', '보조기술 클릭'])(
    '%s 입력으로 일정 메뉴 하나만 열고 닫으면 같은 손잡이로 초점이 돌아온다',
    async (input) => {
      const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
      try {
        renderScreen();
        const grip = await screen.findByTestId('trip-poi-grip-poi-b');
        expect(grip.tabIndex).toBe(0);
        expect(screen.getByRole('button', { name: '안목해변 일정 메뉴' })).toBe(grip);
        if (input === '보조기술 클릭') {
          fireEvent.click(grip);
        } else {
          grip.focus();
          expect(document.activeElement).toBe(grip);
          fireEvent.keyDown(grip, { key: input });
          fireEvent.keyDown(grip, { key: input, repeat: true });
          fireEvent.keyUp(grip, { key: input });
        }
        expect(await screen.findAllByRole('button', { name: '일정에서 지우기' })).toHaveLength(1);
        expect(screen.getByRole('button', { name: '위로 이동' })).toBeTruthy();
        const close = screen.getByRole('button', { name: '닫기' });
        close.focus();
        fireEvent.click(close);
        await waitFor(() => expect(document.activeElement).toBe(grip));
        fireEvent.keyUp(grip, { key: 'Enter' });
        expect(screen.queryByText('일정에서 지우기')).toBeNull();
        expect(alert).not.toHaveBeenCalled();
        expect(server.remove).not.toHaveBeenCalled();
        expect(server.move).not.toHaveBeenCalled();
      } finally {
        alert.mockRestore();
      }
    },
  );
  it('끌어서 놓은 뒤 따라오는 포인터 클릭은 메뉴를 열지 않는다', async () => {
    renderScreen();
    const grip = await screen.findByTestId('trip-poi-grip-poi-a');
    fireEvent.mouseDown(grip, { clientY: 140 });
    fireEvent.mouseMove(grip, { clientY: 160 });
    fireEvent.mouseUp(grip, { clientY: 160 });
    fireEvent.click(grip, { detail: 1 });
    expect(screen.queryByText('일정에서 지우기')).toBeNull();
    fireEvent.click(grip, { detail: 0 });
    expect(await screen.findByText('일정에서 지우기')).toBeTruthy();
    expect(server.remove).not.toHaveBeenCalled();
  });
  it('목록에는 휴지통 없이 이동과 지우기를 같은 메뉴에 표시하고 닫으면 유지한다', async () => {
    renderScreen();
    await screen.findByTestId('trip-poi-row-poi-a');
    expect(screen.queryByRole('button', { name: label })).toBeNull();
    expect(
      screen.getByTestId('trip-poi-grip-poi-a').querySelector('[data-lucide="EllipsisVertical"]'),
    ).toBeTruthy();
    expect(screen.getByTestId('trip-poi-info-poi-a').textContent).toBe('정보');
    await openMenu();
    expect(screen.getByRole('button', { name: '아래로 이동' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '2일차 끝으로 이동' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '닫기' }));
    expect(screen.queryByText('일정에서 지우기')).toBeNull();
    expect(server.remove).not.toHaveBeenCalled();
    expect(server.move).not.toHaveBeenCalled();
  });
  it('하루 한 장소만 있어도 편집자는 메뉴에서 해당 방문을 지울 수 있다', async () => {
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
    const client = new QueryClient();
    try {
      renderScreen(client);
      await screen.findByTestId('trip-poi-row-poi-a');
      const first = TRIP_VIEW.days[0]!;
      act(() => {
        client.setQueryData(queryKeys.trips.detail('trip-1'), {
          ...TRIP_VIEW,
          trip: { ...TRIP_VIEW.trip, owner_user_id: 'other' },
          companions: [{ ...TRIP_VIEW.companions[0]!, user_id: 'user-owner', role: 'editor' }],
          days: [{ ...first, pois: [first.pois[1]!] }],
        });
      });
      await waitFor(() => expect(screen.queryByTestId('trip-poi-row-poi-a')).toBeNull());
      const remove = await openMenu('poi-b');
      expect(screen.getByText('옮길 수 있는 다른 장소나 날짜가 없어요.')).toBeTruthy();
      fireEvent.click(remove);
      expect(alert.mock.calls[0]?.[1]).toContain('안목해변');
      await act(async () => alert.mock.calls[0]?.[2]?.[1]?.onPress?.());
      await waitFor(() => expect(server.remove).toHaveBeenCalledWith('trip-1', 'poi-b', 1));
    } finally {
      alert.mockRestore();
    }
  });
  it('이동 저장 중에는 메뉴를 다시 열거나 앞선 확인으로 삭제할 수 없다', async () => {
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
    let finish!: () => void;
    server.move.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    try {
      renderScreen();
      await askToRemove();
      const staleConfirm = alert.mock.calls[0]?.[2]?.[1]?.onPress;
      expect(staleConfirm).toBeDefined();
      await openMenu();
      fireEvent.click(screen.getByRole('button', { name: '아래로 이동' }));
      await waitFor(() => expect(server.move).toHaveBeenCalledTimes(1));
      const grip = screen.getByTestId('trip-poi-grip-poi-a');
      expect(grip.tabIndex).toBe(-1);
      fireEvent.keyDown(grip, { key: 'Enter' });
      fireEvent.keyUp(grip, { key: 'Enter' });
      fireEvent.click(grip);
      fireEvent.mouseDown(grip, { clientY: 140 });
      fireEvent.mouseUp(grip, { clientY: 140 });
      expect(screen.queryByText('일정에서 지우기')).toBeNull();
      await act(async () => {
        staleConfirm?.();
      });
      expect(server.remove).not.toHaveBeenCalled();
      await act(async () => {
        finish();
      });
      await openMenu();
      expect(server.move).toHaveBeenCalledTimes(1);
    } finally {
      finish();
      alert.mockRestore();
    }
  });
  it('지도 상세에서 지운 장소만 마커와 시트에서 사라진다', async () => {
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
    try {
      await renderMap();
      fireEvent.click(await screen.findByRole('button', { name: 'marker 경포대' }));
      const sheet = within(await screen.findByTestId('place-sheet'));
      fireEvent.click(await sheet.findByRole('button', { name: label }));
      expect(alert.mock.calls[0]?.[1]).toContain('첨부 파일');
      await act(async () => {
        alert.mock.calls[0]?.[2]?.[1]?.onPress?.();
      });
      await waitFor(() => expect(screen.queryByTestId('place-sheet')).toBeNull());
      expect(
        markers()
          .filter((m) => m.id.startsWith('poi:'))
          .map((m) => m.id),
      ).toEqual(['poi:poi-b', 'poi:poi-c']);
      expect(server.remove).toHaveBeenCalledWith('trip-1', 'poi-a', 1);
    } finally {
      alert.mockRestore();
    }
  });
  it('같은 장소를 이틀에 걸쳐 방문할 때 첫날만 삭제한다', async () => {
    server.repeat = true;
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
    try {
      renderScreen();
      await screen.findByTestId('trip-poi-row-return-visit');
      await askToRemove();
      await act(async () => {
        alert.mock.calls[0]?.[2]?.[1]?.onPress?.();
      });
      await waitFor(() => expect(screen.queryByTestId('trip-poi-row-poi-a')).toBeNull());
      expect(screen.getByTestId('trip-poi-row-return-visit')).toBeTruthy();
    } finally {
      alert.mockRestore();
    }
  });
  it('확인 중 같은 날 장소가 수정되면 삭제하지 않는다', async () => {
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
    const client = new QueryClient();
    try {
      renderScreen(client);
      await askToRemove();
      expect(alert.mock.calls[0]?.[1]).toContain('1일차 1번째');
      await act(async () => {
        client.setQueryData(queryKeys.trips.detail('trip-1'), {
          ...TRIP_VIEW,
          days: TRIP_VIEW.days.map((d) => ({
            ...d,
            pois: d.pois.map((p) => ({ ...p, version: 2 })),
          })),
        });
        alert.mock.calls[0]?.[2]?.[1]?.onPress?.();
      });
      expect(server.remove).not.toHaveBeenCalled();
      expect(alert.mock.calls[1]?.[0]).toBe('일정이 변경됐어요');
    } finally {
      alert.mockRestore();
    }
  });
  it('버전 충돌은 자동 재시도하지 않고, 성공한 뒤에만 내 파일과 여행 첨부를 갱신한다', async () => {
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
    const client = new QueryClient();
    try {
      const files = ['my-files', 'user-owner', 1];
      const attachments = ['trip-attachments', 'user-owner', 'trip-1', 1, 'poi-a'];
      for (const key of [files, attachments]) client.setQueryData(key, []);
      server.remove.mockRejectedValueOnce(new ApiError('VERSION_CONFLICT', 'updated', 409));
      renderScreen(client);
      await askToRemove();
      await act(async () => {
        alert.mock.calls[0]?.[2]?.[1]?.onPress?.();
      });
      await waitFor(() => expect(alert.mock.calls[1]?.[0]).toBe('일정이 변경됐어요'));
      expect(server.remove).toHaveBeenCalledTimes(1);
      for (const key of [files, attachments])
        expect(client.getQueryState(key)?.isInvalidated).toBe(false);
      await askToRemove();
      await act(async () => {
        alert.mock.calls[2]?.[2]?.[1]?.onPress?.();
      });
      await waitFor(() => expect(server.remove).toHaveBeenCalledTimes(2));
      for (const key of [files, attachments])
        expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    } finally {
      alert.mockRestore();
    }
  });
  it('오프라인에서 삭제를 확인해도 재접속 뒤 늦게 삭제하지 않는다', async () => {
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
    try {
      renderScreen();
      await askToRemove();
      await act(async () => {
        onlineManager.setOnline(false);
        alert.mock.calls[0]?.[2]?.[1]?.onPress?.();
      });
      expect(alert.mock.calls[1]?.[0]).toBe('오프라인 상태예요');
      await act(async () => onlineManager.setOnline(true));
      expect(server.remove).not.toHaveBeenCalled();
      expect(screen.getByTestId('trip-poi-row-poi-a')).toBeTruthy();
    } finally {
      onlineManager.setOnline(true);
      alert.mockRestore();
    }
  });
  it('취소하면 그대로 두고 확인하면 선택한 방문 한 건만 뺀다', async () => {
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
    try {
      renderScreen();
      await askToRemove();
      expect(alert.mock.calls[0]?.[1]).toContain('1일차');
      expect(alert.mock.calls[0]?.[2]?.[0]?.style).toBe('cancel');
      expect(server.remove).not.toHaveBeenCalled();
      await askToRemove();
      const confirm = alert.mock.calls[1]?.[2]?.[1]?.onPress;
      await act(async () => {
        confirm?.();
        confirm?.();
      });
      await waitFor(() => expect(screen.queryByTestId('trip-poi-row-poi-a')).toBeNull());
      expect(server.remove).toHaveBeenCalledTimes(1);
      expect(server.remove).toHaveBeenCalledWith('trip-1', 'poi-a', 1);
      expect(screen.getByTestId('trip-poi-row-poi-b')).toBeTruthy();
      expect(screen.getByTestId('trip-poi-row-poi-c')).toBeTruthy();
    } finally {
      alert.mockRestore();
    }
  });
  it('실패하면 상세를 유지하고 재시도 성공 뒤에만 닫는다', async () => {
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
    try {
      server.remove.mockRejectedValueOnce(new Error('offline'));
      renderScreen();
      fireEvent.click(await screen.findByTestId('trip-poi-info-poi-a'));
      const sheet = within(await screen.findByTestId('place-sheet'));
      const remove = await sheet.findByRole('button', { name: label });
      fireEvent.click(remove);
      await act(async () => {
        alert.mock.calls[0]?.[2]?.[1]?.onPress?.();
      });
      await waitFor(() => expect(alert.mock.calls[1]?.[0]).toBe('삭제 실패'));
      expect(sheet.getByTestId('place-sheet-title').textContent).toBe('경포대');
      fireEvent.click(remove);
      await act(async () => {
        alert.mock.calls[2]?.[2]?.[1]?.onPress?.();
      });
      await waitFor(() => expect(screen.queryByTestId('place-sheet')).toBeNull());
      expect(screen.queryByTestId('trip-poi-row-poi-a')).toBeNull();
    } finally {
      alert.mockRestore();
    }
  });
  it('보기 전용 동행에게는 목록과 상세 모두 삭제를 노출하지 않는다', async () => {
    auth.userId = 'user-viewer';
    renderScreen();
    fireEvent.click(await screen.findByTestId('trip-poi-info-poi-a'));
    await screen.findByTestId('place-sheet');
    expect(screen.queryByTestId('trip-poi-grip-poi-a')).toBeNull();
    expect(screen.queryAllByRole('button', { name: /일정에서 삭제|일정에서 지우기/ })).toHaveLength(
      0,
    );
    expect(server.remove).not.toHaveBeenCalled();
  });
});
