import { describe, expect, it } from 'vitest';
import { RestAreaItemSchema, type FuelPrice, type RestAreaFuelPrices } from '@pinvi/schemas';
import {
  formatFuelPrice,
  formatSignedWon,
  formatWon,
  fuelAverageDiffSpeech,
  fuelAverageDiffText,
  fuelGradeTone,
  fuelGradeVerdict,
  fuelBrand,
  fuelMarkerPriceLines,
  fuelMarkerPriceSpeech,
  fuelProductLabel,
  fuelStationFacilities,
  fuelStationPriceRows,
  isFuelPriceSold,
  restAreaFuelPriceRows,
  restAreaFuelStationLabel,
  transportMarkerBudget,
} from './fuelStation';

const NOW = Date.parse('2026-10-23T12:00:00+09:00');
const price = (
  code: string,
  key: string,
  value: number | null,
  at = '2026-10-23T09:00:00+09:00',
): FuelPrice => ({
  product_key: key,
  product_code: code,
  product_name: null,
  price: value,
  collected_at: at,
  provider_updated_at: null,
});

describe('fuel price rows', () => {
  it('취급하지 않는 유종(null·0·음수·NaN)은 행을 만들지 않는다', () => {
    const rows = fuelStationPriceRows(
      [
        price('B027', 'gasoline', 1689),
        price('D047', 'diesel', null),
        price('K015', 'lpg', 0),
        price('C004', 'kerosene', -1),
        price('B034', 'premium_gasoline', Number.NaN),
      ],
      NOW,
    );
    expect(rows.map((r) => r.label)).toEqual(['휘발유']);
  });

  it('transport와 같은 이름·순서(유종 코드 오름차순)다', () => {
    const rows = fuelStationPriceRows(
      [
        price('K015', 'lpg', 1100),
        price('D047', 'diesel', 1540),
        price('C004', 'kerosene', 1300),
        price('B034', 'premium_gasoline', 1950),
        price('B027', 'gasoline', 1689),
      ],
      NOW,
    );
    expect(rows.map((r) => r.label)).toEqual(['휘발유', '고급유', '등유', '경유', 'LPG']);
  });

  it('Map 이름보다 transport 이름이 우선하고, 모르는 유종은 Map 이름', () => {
    expect(fuelProductLabel('diesel', '자동차용경유')).toBe('경유');
    expect(fuelProductLabel('premium_gasoline', '고급휘발유', 'B034')).toBe('고급유');
    expect(fuelProductLabel('hydrogen', '수소')).toBe('수소');
    expect(fuelProductLabel('hydrogen')).toBe('hydrogen');
  });

  it('7일보다 오래 확인되지 않은 값만 오래됨이다', () => {
    const rows = fuelStationPriceRows(
      [
        price('B027', 'gasoline', 1689, '2026-10-16T11:59:00+09:00'),
        price('D047', 'diesel', 1540, '2026-10-16T12:01:00+09:00'),
      ],
      NOW,
    );
    expect(rows.map((r) => [r.key, r.old])).toEqual([
      ['B027', true],
      ['D047', false],
    ]);
  });

  it('오래됨은 transport observed_at 규칙 — 제공기관 갱신 시각이 있으면 그것으로 판정한다', () => {
    // 오늘 다시 수집했어도 공시가가 8일째 그대로면 오래됨(transport와 같다).
    const stale = {
      ...price('B027', 'gasoline', 1689),
      provider_updated_at: '2026-10-15T09:00:00+09:00',
    };
    const fresh = {
      ...price('D047', 'diesel', 1540, '2026-10-01T09:00:00+09:00'),
      provider_updated_at: '2026-10-22T09:00:00+09:00',
    };
    const rows = fuelStationPriceRows([stale, fresh], NOW);
    expect(rows.map((r) => [r.key, r.old, r.observedAt])).toEqual([
      ['B027', true, '2026-10-15T09:00:00+09:00'],
      ['D047', false, '2026-10-22T09:00:00+09:00'],
    ]);
  });

  it('같은 유종이 두 번 오면 첫 행만', () => {
    const rows = fuelStationPriceRows(
      [price('B027', 'gasoline', 1689), price('B027', 'gasoline', 1700)],
      NOW,
    );
    expect(rows.map((r) => r.price)).toEqual([1689]);
  });

  it('가격 문구와 판매 판정', () => {
    expect(formatFuelPrice(1689)).toBe('1,689원/L');
    expect(formatFuelPrice(1688.6)).toBe('1,689원/L');
    expect(isFuelPriceSold(1)).toBe(true);
    expect(isFuelPriceSold(0)).toBe(false);
    expect(isFuelPriceSold(null)).toBe(false);
    expect(isFuelPriceSold(Number.POSITIVE_INFINITY)).toBe(false);
  });

  it('휴게소 유가도 판매 중인 유종만', () => {
    const rows = restAreaFuelPriceRows(
      {
        gasoline_price: 1650,
        diesel_price: null,
        lpg_price: 0,
        observed_at: '2026-10-23T08:00:00+09:00',
      },
      NOW,
    );
    expect(rows.map((r) => [r.label, r.price])).toEqual([['휘발유', 1650]]);
    expect(restAreaFuelPriceRows(null, NOW)).toEqual([]);
  });
});

describe('fuel marker label', () => {
  it('Map·transport 가격 마커와 같은 짧은 표기·순서', () => {
    const rows = fuelStationPriceRows(
      [
        price('K015', 'lpg', 1100),
        price('D047', 'diesel', 1540),
        price('B027', 'gasoline', 1650),
        price('C004', 'kerosene', null),
      ],
      NOW,
    );
    expect(fuelMarkerPriceLines(rows)).toEqual(['휘 1,650', '경 1,540', 'LPG 1,100']);
    expect(fuelMarkerPriceSpeech(rows)).toBe('휘발유 1,650원, 경유 1,540원, LPG 1,100원');
  });

  it('화면 예산 — 22,000px²당 1곳, 6~60곳', () => {
    expect(transportMarkerBudget(375, 667)).toBe(11);
    expect(transportMarkerBudget(1440, 900)).toBe(58);
    expect(transportMarkerBudget(100, 100)).toBe(6);
    expect(transportMarkerBudget(4000, 3000)).toBe(60);
  });
});

describe('fuel station brand & facilities', () => {
  it('코드가 이름보다 우선하고 모르는 코드는 로고 없이 원천 이름', () => {
    expect(fuelBrand('SKE', '아무이름')).toEqual({ code: 'SKE', name: 'SK에너지', logo: 'sk.gif' });
    expect(fuelBrand('XYZ', '새상표')).toEqual({ code: 'XYZ', name: '새상표', logo: null });
    expect(fuelBrand('ETC', null)?.logo).toBeNull();
    expect(fuelBrand(null, 'GS칼텍스')?.code).toBe('GSC');
    expect(fuelBrand(null, 'AD')?.code).toBe('RTX');
    expect(fuelBrand(null, '동네주유소')).toEqual({ code: '', name: '동네주유소', logo: null });
    expect(fuelBrand(null, null)).toBeNull();
  });

  it('편의시설은 true만, transport 순서', () => {
    expect(
      fuelStationFacilities({
        is_self: true,
        is_24h: false,
        has_carwash: true,
        has_maintenance: null,
        has_cvs: true,
      }),
    ).toEqual(['셀프', '세차', '편의점']);
    expect(fuelStationFacilities({})).toEqual([]);
  });
});

describe('가격 등급 표시(ADR-086)', () => {
  it('등급 톤은 transport와 같은 경계로 나눈다', () => {
    expect(fuelGradeTone('A+')).toBe('cheap');
    expect(fuelGradeTone('B')).toBe('fair');
    expect(fuelGradeTone('C+')).toBe('pricey');
    expect(fuelGradeTone('D')).toBe('expensive');
    expect(fuelGradeTone(null)).toBe('none');
  });

  it('등급 문구와 원 단위 차이', () => {
    expect(fuelGradeVerdict('B+', '조금 싸요')).toBe('B+ 조금 싸요');
    expect(fuelGradeVerdict(null, null)).toBe('비교 부족');
    expect(formatWon(1689.4)).toBe('1,689원');
    expect(formatSignedWon(-11.2)).toBe('-11원');
    expect(formatSignedWon(1234)).toBe('+1,234원');
    expect(formatSignedWon(0.3)).toBe('평균과 같음');
  });
});

describe('평균 대비 차이 문구', () => {
  it('0원으로 반올림되면 "평균"을 겹쳐 쓰지 않는다', () => {
    expect(fuelAverageDiffText(-11.2)).toBe('평균 -11원');
    expect(fuelAverageDiffText(0.4)).toBe('평균과 같음');
    expect(fuelAverageDiffSpeech(1711, -11)).toBe('평균 1,711원 대비 -11원');
    expect(fuelAverageDiffSpeech(1711, -0.3)).toBe('평균 1,711원과 같음');
  });
});

describe('휴게소 주유소 목록(Map ADR-136 — 방향마다 주유소)', () => {
  const station = (over: Partial<RestAreaFuelPrices> = {}): RestAreaFuelPrices => ({
    gasoline_price: 1689,
    observed_at: '2026-12-02T08:00:00+09:00',
    ...over,
  });

  // Map 골든 `tests/unit/golden/kor-travel-transport/rest-area-fuel-link-20261202.json`(운영 유가 행)의 실제 이름·방향.
  it.each([
    ['서울만남(부산)주유소', '부산', '부산 방향'],
    ['옥천(서울)주유소', '서울', '서울 방향'],
    ['행담도(목포)주유소', '목포', '목포 방향'],
    ['구리남양주(판교)주유소', '판교', '판교 방향'],
    ['강릉(강릉)주유소', '강릉', '강릉 방향'],
    // 원천 direction이 괄호와 어긋나는 행 — 괄호가 이긴다.
    ['매송(서울)주유소', '시흥', '서울 방향'],
    ['밀양영남루(울산)주유소', '밀양', '울산 방향'],
    ['함양(대전)주유소', '하남', '대전 방향'],
    ['성남(구리)주유소', '퇴계원', '구리 방향'],
    // 맨 "상"·"하" 괄호.
    ['마장복합(상)주유소', '하남', '상행'],
    // 괄호가 없으면 원천 direction.
    ['옥천만남의광장주유소', '부산', '부산 방향'],
    ['하남드림주유소', '통영', '통영 방향'],
  ])('%s (direction %s) → %s', (name, direction, label) => {
    expect(restAreaFuelStationLabel(station({ service_area_name: name, direction }), 0)).toBe(
      label,
    );
  });

  it('괄호가 둘 이상이면 마지막 괄호, 방향 표기 "하"는 하행, 아무것도 없으면 순번', () => {
    expect(
      restAreaFuelStationLabel(station({ service_area_name: '가평(춘천)복합(하)주유소' }), 0),
    ).toBe('하행');
    expect(restAreaFuelStationLabel(station({ direction: '하' }), 0)).toBe('하행');
    expect(restAreaFuelStationLabel(station({ direction: '상행' }), 0)).toBe('상행');
    expect(restAreaFuelStationLabel(station({ service_area_name: '망향주유소' }), 1)).toBe(
      '주유소 2',
    );
    expect(restAreaFuelStationLabel(station({ service_area_name: '()주유소' }), 0)).toBe(
      '주유소 1',
    );
  });

  const base = {
    layer: 'rest_area',
    feature_id: 'f_rest',
    category: '06040101',
    marker_icon: 'fast-food',
    marker_color: 'P-06',
    coord: null,
    name: '기흥휴게소',
    address: { road: null, jibun: null },
  };

  it('fuel_prices는 목록·옛 단일 객체·null·없음을 모두 받아 목록으로 편다', () => {
    const one = station({ service_area_name: '옥천(부산)주유소' });
    const two = station({ service_area_name: '옥천(서울)주유소', gasoline_price: 1679 });
    expect(RestAreaItemSchema.parse({ ...base, fuel_prices: [one, two] }).fuel_prices).toHaveLength(
      2,
    );
    expect(RestAreaItemSchema.parse({ ...base, fuel_prices: one }).fuel_prices).toEqual([one]);
    expect(RestAreaItemSchema.parse({ ...base, fuel_prices: null }).fuel_prices).toEqual([]);
    expect(RestAreaItemSchema.parse({ ...base }).fuel_prices).toEqual([]);
    expect(RestAreaItemSchema.parse({ ...base, fuel_prices: [] }).fuel_prices).toEqual([]);
  });

  it('객체가 아닌 행은 거부한다', () => {
    expect(RestAreaItemSchema.safeParse({ ...base, fuel_prices: [1650] }).success).toBe(false);
    expect(RestAreaItemSchema.safeParse({ ...base, fuel_prices: '1650' }).success).toBe(false);
  });
});
