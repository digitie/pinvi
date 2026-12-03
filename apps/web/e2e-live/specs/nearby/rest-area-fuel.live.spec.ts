/**
 * NEAR-046..047 — 고속도로 휴게소 유가가 실제로 보이는지(prod, read-only).
 *
 * 2026-12-02 prod에서 `GET /transport/markers-in-bounds?layers=rest_area`가 돌려준 휴게소 200곳 전부가
 * `fuel_prices: null`(`has_gas_station`·`route_name`도 null)이었다. 원인은 상위(transport → Map 적재) 쪽이고,
 * 휴게소 유가가 보이는지 확인하는 live 검사가 없어 아무것도 잡지 못했다. 이 파일이 그 검사다.
 *
 * - NEAR-046(API): 로그인한 세션으로 주요 고속도로 구간 몇 곳의 rest_area 레이어를 직접 묻고, 휘발유·경유 가격이
 *   있는 휴게소 비율이 `MIN_FUEL_PRICE_RATIO_PCT` 이상인지, 레이어 `fuel_price_freshness`가 있고 stale이 아닌지 본다.
 * - NEAR-047(UI): 탐색 지도의 '휴게소' 분류 칩(`map-group-chip-06040100`)만 켜고 기흥휴게소로 가서 그 휴게소 **장소** 마커 →
 *   상세보기 → 상세의 휴게소 칸(`feature-detail-card-body-rest-area`)에 방향별 주유소 가격이 '원' 단위로 보이는지 본다.
 *   소유자 결정(2026-12-02): 휴게소는 장소 칩으로 보고 유가·먹거리는 장소 상세에서 본다. 옛 '휴게소 유가' kind 칩과 Map
 *   `price` feature('○○휴게소 유가')는 없다 — Map migration 419가 PG 유가 feature를 퇴역시켰고(2026-10-24) PinVi는 그 칩을
 *   뺐다(feat/rest-area-chip). 휴게소 transport 대화상자는 2026-11-16 지도에서 뺀 그대로다(NEAR-006 blocked).
 *
 * `fuel_prices`는 Map #1604(ADR-136)부터 목록이다(양방향 휴게소는 방향마다 주유소 한 곳). NEAR-046은 옛 단일 객체와 목록을
 * 모두 센다(PinVi 레이어 응답이 어느 쪽이든).
 *
 * **상위 수정이 배포되기 전에는 prod에서 실패하는 것이 맞다.** 데이터가 비었다고 skip하지 않는다 — 실패 메시지는
 * "휴게소 유가 연결률 X% < 기준 Y%"처럼 무엇이 빠졌는지를 그대로 말한다. 측정값은 annotation으로 남긴다.
 *
 * UI reference: apps/web/lib/exploreKindFilters.ts(`EXPLORE_CATEGORY_GROUPS` '휴게소' 06040100),
 * ExploreFeatureMarker.tsx(`data-interaction-id="feature:<id>"`), RestAreaPlaceInsights.tsx
 * (`feature-detail-card-body-rest-area-fuel-station`). API: apps/api/app/api/v1/transport.py(`/transport/rest-areas/{state_feature_id}` —
 * 카드 `transport_ref.kind="rest_area"`의 상태 id로만 부른다 — 이름 매칭 폴백 `/by-place`는 #854에서 걷었다),
 * packages/schemas/src/transport.ts(`RestAreaPlaceDetailResponseSchema`, `TransportLayerResultSchema.fuel_price_freshness`).
 */
import { expect, test, type Response } from '@playwright/test';
import { dismissFeaturePopup, loginAsUser, shot, waitForRequest } from '../../helpers/live';
import { STATUS_RE, apiOriginFrom, searchAndFly } from '../../helpers/nearby';
import {
  desktopOnly,
  gotoExplore,
  isInBoundsResponse,
  modal,
  openDetailFromPopup,
  readInBounds,
  type InBoundsItem,
} from '../../helpers/search';

test.setTimeout(180_000);

/**
 * 휘발유 또는 경유 가격이 있는 휴게소의 최소 비율(%). 2026-12-03 prod 실측 97.5%(39/40, Map c27b9427 휴게소 0615 연결 뒤)를 보고
 * 소유자 승인으로 50 → 90. 한두 곳 빠지는 건 견디고, 연결이 통째로 무너지는 회귀는 잡는다.
 */
const MIN_FUEL_PRICE_RATIO_PCT = 90;
/** 비율을 믿을 수 있는 최소 표본(세 구간 합계, feature_id 중복 제거). */
const MIN_REST_AREA_SAMPLE = 10;

/** 주요 고속도로 구간 — `lng_min,lat_min,lng_max,lat_max`. rest_area 최소 zoom은 8이다(packages/domain transport). */
const CORRIDORS = [
  { name: '경부선 서울만남의광장~기흥~안성', bbox: '126.98,36.95,127.30,37.50', zoom: 10 },
  { name: '경부선 천안~옥천', bbox: '127.10,36.25,127.65,36.90', zoom: 10 },
  { name: '영동선 횡성~평창~강릉', bbox: '127.90,37.40,128.95,37.80', zoom: 10 },
] as const;

/** NEAR-047 대상 — Map 검색의 정확 일치 장소(끝의 '(부산방향)' 같은 괄호는 비교에서 뺀다). */
const UI_REST_AREA = '기흥휴게소';
const UI_REST_AREA_NAME_RE = /^기흥휴게소/;
/** 지도 '휴게소' 분류 칩 — 고속도로 휴게소(Map이 적재하는 06040101이 그 하위). */
const REST_AREA_GROUP = '06040100';
const REST_AREA_PREFIX = '060401';
const WON_PRICE_RE = /\d[\d,]*(\.\d+)?\s*원/;
const ID = 'feature-detail-card-body-rest-area';

interface RestAreaFuelPrices {
  gasoline_price?: number | null;
  diesel_price?: number | null;
  lpg_price?: number | null;
  oil_company?: string | null;
  observed_at?: string;
}

interface RestAreaItem {
  feature_id: string;
  layer: 'rest_area';
  name: string;
  route_name?: string | null;
  has_gas_station?: boolean | null;
  /** 옛 단일 객체 또는 목록(Map #1604, ADR-136 — 방향마다 한 행). */
  fuel_prices?: RestAreaFuelPrices | RestAreaFuelPrices[] | null;
}

interface Freshness {
  age_seconds: number;
  max_age_seconds: number;
  stale: boolean;
}

interface RestAreaLayer {
  layer: string;
  status: 'ok' | 'unavailable' | 'disabled';
  reason?: string | null;
  truncated: boolean;
  fuel_price_freshness?: Freshness | null;
  items: RestAreaItem[];
}

const positive = (v: number | null | undefined): boolean => typeof v === 'number' && v > 0;

const stationsOf = (item: RestAreaItem): RestAreaFuelPrices[] => {
  const p = item.fuel_prices;
  return p == null ? [] : Array.isArray(p) ? p : [p];
};

/** 휘발유 또는 경유 가격이 하나라도 있는 주유소가 있으면 "유가가 연결된" 휴게소다(LPG만 있는 곳은 세지 않는다). */
function hasFuelPrice(item: RestAreaItem): boolean {
  return stationsOf(item).some((p) => positive(p.gasoline_price) || positive(p.diesel_price));
}

/** 상세 카드 응답 중 휴게소 장소에 필요한 필드(packages/schemas/src/feature.ts `PlaceDetailCardSchema`). */
interface RestAreaCard {
  kind: string;
  name: string;
  category?: string | null;
  rest_area_insights_available?: boolean;
  transport_ref?: { kind: string; state_feature_id?: string } | null;
}

/**
 * 휴게소 상세 응답 — `/transport/rest-areas/{state_feature_id}`의 `TransportDetailResponse`
 * (packages/schemas/src/transport.ts). `item.fuel_prices`는 늘 목록(PinVi #848).
 */
interface RestAreaDetailBody {
  data: {
    item: { feature_id: string; name: string; fuel_prices: RestAreaFuelPrices[] };
    fuel_price_freshness?: Freshness | null;
  };
}

/** 휴게소 상세 경로 — 상태 id 하나(`RestAreaTransportRefSchema.state_feature_id`와 같은 문자 집합). */
const REST_AREA_DETAIL_RE = /\/transport\/rest-areas\/[A-Za-z0-9_-]+$/;

test.describe('NEAR 휴게소 유가 연결(prod read-only)', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsUser(page);
  });

  test('NEAR-046 주요 고속도로 구간 휴게소의 유가 연결률 ≥ 기준, fuel_price_freshness 신선', async ({
    page,
  }, ti) => {
    desktopOnly(); // API만 본다 — 화면 크기와 무관하므로 prod 호출을 두 번 하지 않는다.
    const status = waitForRequest(page, STATUS_RE);
    await page.goto('/map');
    const statusRes = await status;
    expect(statusRes.status()).toBe(200);
    const origin = apiOriginFrom(statusRes);

    const byId = new Map<string, RestAreaItem>();
    const problems: string[] = [];
    for (const corridor of CORRIDORS) {
      const url = `${origin}/transport/markers-in-bounds?layers=rest_area&bbox=${corridor.bbox}&zoom=${corridor.zoom}`;
      const res = await page.request.get(url);
      expect(res.status(), `${corridor.name} markers-in-bounds HTTP`).toBe(200);
      const body = (await res.json()) as { data: { layers: RestAreaLayer[] } };
      const layer = body.data.layers.find((l) => l.layer === 'rest_area');
      expect(layer, `${corridor.name}: 응답에 rest_area 레이어가 있다`).toBeTruthy();
      expect(
        layer!.status,
        `${corridor.name}: rest_area 레이어 status=${layer!.status} reason=${layer!.reason ?? ''}`,
      ).toBe('ok');
      const items = layer!.items.filter((i) => i.layer === 'rest_area');
      const priced = items.filter(hasFuelPrice).length;
      const fresh = layer!.fuel_price_freshness ?? null;
      ti.annotations.push({
        type: 'rest-area-fuel',
        description:
          `${corridor.name}: 휴게소 ${items.length}곳(truncated=${String(layer!.truncated)}), 유가 있음 ${priced}곳, ` +
          `route_name null ${items.filter((i) => i.route_name == null).length}곳, ` +
          `has_gas_station null ${items.filter((i) => i.has_gas_station == null).length}곳, ` +
          `fuel_price_freshness=${fresh ? `age ${fresh.age_seconds}s / max ${fresh.max_age_seconds}s stale=${String(fresh.stale)}` : 'null'}`,
      });
      if (!fresh) problems.push(`${corridor.name}: fuel_price_freshness 없음(null)`);
      else if (fresh.stale)
        problems.push(
          `${corridor.name}: fuel_price_freshness stale(age ${fresh.age_seconds}s > max ${fresh.max_age_seconds}s)`,
        );
      for (const item of items) byId.set(item.feature_id, item);
    }

    const all = [...byId.values()];
    const pricedAll = all.filter(hasFuelPrice);
    const ratioPct = all.length === 0 ? 0 : Math.round((pricedAll.length / all.length) * 1000) / 10;
    ti.annotations.push({
      type: 'rest-area-fuel-ratio',
      description: `휴게소 유가 연결률 ${ratioPct}% (${pricedAll.length}/${all.length}곳, 기준 ${MIN_FUEL_PRICE_RATIO_PCT}%)`,
    });
    if (pricedAll.length > 0) {
      const sample = pricedAll[0]!;
      ti.annotations.push({
        type: 'rest-area-fuel-sample',
        description: `${sample.name}: ${JSON.stringify(sample.fuel_prices)}`,
      });
    }

    // 신선도 문제는 soft로 모아 연결률과 함께 보고한다(둘 다 보이게).
    expect.soft(problems, `휴게소 유가 신선도: ${problems.join(' / ')}`).toEqual([]);
    expect(
      all.length,
      `휴게소 표본 ${all.length}곳 < 최소 ${MIN_REST_AREA_SAMPLE}곳 — 레이어가 비었다`,
    ).toBeGreaterThanOrEqual(MIN_REST_AREA_SAMPLE);
    expect(
      ratioPct,
      `휴게소 유가 연결률 ${ratioPct}% < 기준 ${MIN_FUEL_PRICE_RATIO_PCT}% (${pricedAll.length}/${all.length}곳에 휘발유·경유 가격)`,
    ).toBeGreaterThanOrEqual(MIN_FUEL_PRICE_RATIO_PCT);
  });

  test("NEAR-047 탐색 지도 '휴게소' 칩 → 기흥휴게소 장소 → 상세에 방향별 원 단위 유가", async ({
    page,
  }, ti) => {
    desktopOnly(); // 마커 클릭 → popup → 상세보기는 desktop 흐름(SRCH-044와 같음)
    await gotoExplore(page);

    // '휴게소' 칩만 켠 viewport의 장소를 모은다(관찰만, 가로채지 않는다).
    const groupsOf = (r: Response) => new URL(r.url()).searchParams.getAll('category_groups');
    const restAreaOnly = (r: Response) =>
      isInBoundsResponse(r) && groupsOf(r).join(',') === REST_AREA_GROUP;
    const seen = new Map<string, InBoundsItem>();
    page.on('response', (r) => {
      if (!restAreaOnly(r) || !r.ok()) return;
      readInBounds(r)
        .then(({ items }) => {
          for (const item of items) seen.set(item.feature_id, item);
        })
        .catch(() => undefined);
    });

    const chip = page.getByTestId(`map-group-chip-${REST_AREA_GROUP}`);
    await expect(chip, "'휴게소' 칩이 있다(feat/rest-area-chip 배포 뒤)").toHaveText('휴게소');
    // 옛 '휴게소 유가' kind 칩은 없다.
    await expect(page.getByTestId('map-kind-chip-price')).toHaveCount(0);
    const first = page.waitForResponse(restAreaOnly, { timeout: 45_000 });
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    const firstRes = await first;
    expect(firstRes.status(), "'휴게소' 칩 in-bounds HTTP").toBe(200);
    const { items: firstItems } = await readInBounds(firstRes);
    expect(
      firstItems.filter(
        (i) => i.kind !== 'place' || !(i.category ?? '').startsWith(REST_AREA_PREFIX),
      ),
      "'휴게소' 칩은 고속도로 휴게소 장소만 준다",
    ).toEqual([]);

    // 검색으로 기흥휴게소(zoom 15)에 간다.
    await searchAndFly(page, UI_REST_AREA);
    await dismissFeaturePopup(page);

    const match = (): InBoundsItem | undefined =>
      [...seen.values()].find(
        (i) =>
          i.kind === 'place' &&
          i.coord &&
          (i.category ?? '').startsWith(REST_AREA_PREFIX) &&
          UI_REST_AREA_NAME_RE.test(i.name),
      );
    // 이동 후 viewport 조회(debounce)를 기다린다 — 메시지에 그때까지 본 이름을 싣기 위해 직접 돈다.
    let found = match();
    for (const deadline = Date.now() + 30_000; !found && Date.now() < deadline; found = match()) {
      await page.waitForTimeout(500);
    }
    expect(
      found,
      `${UI_REST_AREA} 휴게소 장소 마커가 지도에 없다 — 본 휴게소: ${JSON.stringify(
        [...seen.values()].map((i) => i.name).slice(0, 10),
      )}`,
    ).toBeTruthy();
    const target = found!;
    ti.annotations.push({
      type: 'rest-area-fuel-ui',
      description: `marker=${target.name} (${target.feature_id}, ${String(target.category)})`,
    });

    const marker = page.locator(
      `.maplibregl-marker[data-interaction-id=${JSON.stringify(`feature:${target.feature_id}`)}]`,
    );
    await expect(marker, `${target.name} 마커가 그려졌다`).toBeVisible({ timeout: 15_000 });
    await marker.click();
    const restAreaRes = page
      .waitForResponse((r) => REST_AREA_DETAIL_RE.test(new URL(r.url()).pathname), {
        timeout: 45_000,
      })
      .catch(() => null);
    const { card: raw } = await openDetailFromPopup(page);
    const card = raw as unknown as RestAreaCard;
    expect(card.kind).toBe('place');
    expect(card.category, '고속도로 휴게소 분류').toBe('06040101');
    expect(
      card.rest_area_insights_available,
      '상세 카드 rest_area_insights_available=true(PINVI_KOR_TRAVEL_MAP_TRANSPORT_ENABLED 켜짐 + 이 기능 배포)',
    ).toBe(true);
    // #854 뒤 휴게소 칸은 Map `transport_ref`(rest_area)가 있어야만 열린다 — 이름 매칭 폴백은 없다.
    const ref = card.transport_ref;
    expect(
      ref?.kind,
      `${card.name} 상세 카드에 transport_ref(rest_area)가 없다 — Map 휴게소 identity(0615 연결)가 이 장소에 안 붙었다`,
    ).toBe('rest_area');
    expect(ref!.state_feature_id, 'transport_ref.state_feature_id').toBeTruthy();

    const res = await restAreaRes;
    expect(res, '휴게소 상세 요청(/transport/rest-areas/{state_feature_id})이 있다').not.toBeNull();
    const path = new URL(res!.url()).pathname;
    expect(
      path.endsWith(`/rest-areas/${ref!.state_feature_id}`),
      `transport_ref 상태 id로 부른다(path=${path}, state_feature_id=${ref!.state_feature_id})`,
    ).toBe(true);
    expect(res!.status(), `${path} HTTP`).toBe(200);
    const body = (await res!.json()) as RestAreaDetailBody;
    const stations = body.data.item.fuel_prices;
    const fresh = body.data.fuel_price_freshness ?? null;
    ti.annotations.push({
      type: 'rest-area-fuel-ui',
      description:
        `path=${path} rest_area=${body.data.item.feature_id} stations=${JSON.stringify(stations)} ` +
        `fuel_price_freshness=${fresh ? `age ${fresh.age_seconds}s stale=${String(fresh.stale)}` : 'null'}`,
    });
    expect(
      stations.length,
      `${body.data.item.name}에 이어진 주유소 유가가 없다(fuel_prices=0) — Map #1604(0615 표준 코드 연결) 배포 전이면 실패가 맞다`,
    ).toBeGreaterThan(0);

    const section = modal.body(page).getByTestId(ID);
    await expect(section).toHaveAttribute('data-state', 'ok', { timeout: 15_000 });
    const firstStation = section.getByTestId(`${ID}-fuel-station`).first();
    await expect(firstStation).toBeVisible();
    const text = ((await firstStation.textContent()) ?? '').replace(/\s+/g, ' ');
    expect(WON_PRICE_RE.test(text), `휴게소 주유소 칸에 '원' 단위 숫자가 없다: "${text}"`).toBe(
      true,
    );
    await expect(section.getByTestId(`${ID}-fuel-station`)).toHaveCount(stations.length);
    await shot(page, 'NEAR-047', 'rest-area-place-fuel');
  });
});
