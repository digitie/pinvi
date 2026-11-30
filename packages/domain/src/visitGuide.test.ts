import { describe, expect, it } from 'vitest';
import type { BeachGuide, VisitGuide } from '@pinvi/schemas';
import {
  BEACH_GUIDE_TITLE,
  beachGuideView,
  contactSegments,
  formatFees,
  formatMeters,
  omitShownHours,
  groupAccessibility,
  hasAccessibilityBadge,
  safeExternalUrl,
  visitGuideHasContent,
  visitGuideRows,
} from './visitGuide';

function guide(over: Partial<VisitGuide> = {}): VisitGuide {
  return {
    provider: 'tourapi',
    attribution: '한국관광공사',
    reference_date: null,
    usage_hours: null,
    rest_days: null,
    parking: null,
    parking_fee: null,
    fees: [],
    fee_text: null,
    discount: null,
    reservation: null,
    inquiry: null,
    transport: null,
    facilities: null,
    capacity: null,
    accommodation_available: null,
    pet_note: null,
    accessibility: [],
    ...over,
  };
}

describe('visitGuide', () => {
  it('구조화 요금을 성인·청소년·어린이 순으로, 0원은 무료로 적는다', () => {
    expect(
      formatFees([
        { audience: 'child', amount_krw: 0 },
        { audience: 'adult', amount_krw: 2000 },
        { audience: 'youth', amount_krw: 1000 },
      ]),
    ).toBe('성인 2,000원 · 청소년 1,000원 · 어린이 무료');
    expect(formatFees([{ audience: 'adult', amount_krw: 1234567 }])).toBe('성인 1,234,567원');
    expect(formatFees([])).toBeNull();
  });

  it('값이 있는 줄만 고정 순서로 만들고 요금은 구조화 값과 원문을 함께 둔다', () => {
    const rows = visitGuideRows(
      guide({
        parking: '가능',
        usage_hours: '09:00~18:00\n(입장마감 17:00)',
        fees: [{ audience: 'adult', amount_krw: 3000 }],
        fee_text: '단체 할인 있음',
        accommodation_available: false,
        pet_note: '불가',
      }),
    );
    expect(rows.map((row) => row.key)).toEqual([
      'usage_hours',
      'fees',
      'parking',
      'accommodation',
      'pet_note',
    ]);
    expect(rows[0]!.lines).toEqual(['09:00~18:00\n(입장마감 17:00)']);
    expect(rows[1]!.lines).toEqual(['성인 3,000원', '단체 할인 있음']);
    expect(rows[3]!.lines).toEqual(['불가']);
  });

  it('무장애 안내를 분류별로 묶고 배지는 항목이 있을 때만이다', () => {
    const g = guide({
      accessibility: [
        { group: 'visual', facility: 'braile_block', label: '점자블록', text: '입구' },
        { group: 'physical', facility: 'parking', label: '주차', text: '2면' },
        { group: 'physical', facility: 'route', label: '접근로', text: '경사로' },
      ],
    });
    expect(groupAccessibility(g.accessibility).map((v) => [v.label, v.items.length])).toEqual([
      ['지체장애', 2],
      ['시각장애', 1],
    ]);
    expect(hasAccessibilityBadge(g)).toBe(true);
    expect(hasAccessibilityBadge(guide())).toBe(false);
  });

  it('pet_note 한 줄은 배지가 아니라 표 줄이다', () => {
    const g = guide({ pet_note: '가능' });
    expect(hasAccessibilityBadge(g)).toBe(false);
    expect(visitGuideRows(g).map((row) => row.key)).toEqual(['pet_note']);
    expect(visitGuideHasContent(g)).toBe(true);
  });

  it('요금 원문이 함께 있으면 0원을 무료로 해석하지 않는다', () => {
    const fees = [
      { audience: 'adult', amount_krw: 3000 },
      { audience: 'child', amount_krw: 0 },
    ];
    expect(formatFees(fees, { zeroAsFree: false })).toBe('성인 3,000원 · 어린이 0원');
    const rows = visitGuideRows(guide({ fees, fee_text: '어린이는 보호자 동반 시 무료' }));
    expect(rows.find((row) => row.key === 'fees')?.lines).toEqual([
      '성인 3,000원 · 어린이 0원',
      '어린이는 보호자 동반 시 무료',
    ]);
    // 모르는 대상은 보이지 않는다.
    expect(formatFees([{ audience: 'senior', amount_krw: 500 }])).toBeNull();
  });

  it('영업 정보 항목이 이미 보이는 이용시간·휴무는 뺀다', () => {
    const g = guide({ usage_hours: '09:00~18:00', rest_days: '월요일' });
    const stored = {
      opening_hours: ['09:00~18:00'],
      closed_days: '월요일',
      sources: { opening_hours: 'tourapi', closed_days: 'tourapi' },
    };
    const omit = omitShownHours(stored, 'tourapi');
    expect(omit).toEqual(['usage_hours', 'rest_days']);
    expect(visitGuideRows(g, { omit })).toEqual([]);
    expect(visitGuideHasContent(g, { omit })).toBe(false);
    expect(
      omitShownHours({ opening_hours: [], closed_days: null, sources: {} }, 'tourapi'),
    ).toEqual([]);
    expect(omitShownHours(null, 'tourapi')).toEqual([]);
  });

  it('저장된 영업 정보의 출처가 이용 안내 원천과 다르면 빼지 않는다', () => {
    // 구조화 영업시간(Map)·옛 캐시 값은 이용 안내 원문과 다를 수 있어 둘 다 보인다.
    const stored = {
      opening_hours: ['월요일: 09:00~18:00'],
      closed_days: '매주 화요일',
      sources: { opening_hours: 'kor_travel_map', closed_days: 'tourapi' },
    };
    expect(omitShownHours(stored, 'tourapi')).toEqual(['rest_days']);
    expect(omitShownHours(stored, 'datagokr_museum')).toEqual([]);
    expect(omitShownHours(stored, null)).toEqual([]);
  });

  it('출처뿐이면 내용이 없다', () => {
    expect(visitGuideHasContent(null)).toBe(false);
    expect(visitGuideHasContent(guide())).toBe(false);
    expect(visitGuideHasContent(guide({ inquiry: '043-000-0000' }))).toBe(true);
  });
});

/** 해양수산부 해수욕장 이용 안내(서버 `BeachGuide` 모양). */
function beachGuide(over: Partial<BeachGuide> = {}): VisitGuide {
  return guide({
    provider: 'mof_beach',
    attribution: '해양수산부',
    beach: {
      characteristics: '모래',
      width_m: 60,
      length_m: 1800,
      related_site_name: '강릉 관광',
      related_site_url: 'http://www.gn.go.kr/tour',
      emergency_contact: '경포보건지소(033-640-4531)',
      ...over,
    },
  });
}

describe('해수욕장 안내(ADR-085)', () => {
  it('폭·총연장은 단위(m)를 붙이고 관련 사이트·비상연락처를 고정 순서로 보인다', () => {
    const view = beachGuideView(beachGuide());
    expect(view?.rows.map((row) => [row.key, row.label, row.text])).toEqual([
      ['characteristics', '특징', '모래'],
      ['width', '해변 폭', '60m'],
      ['length', '해변 길이(총연장)', '1,800m'],
      ['related_site', '관련 사이트', '강릉 관광'],
      ['emergency_contact', '비상연락처', '경포보건지소(033-640-4531)'],
    ]);
    const site = view?.rows.find((row) => row.key === 'related_site');
    expect(site && 'href' in site ? site.href : null).toBe('http://www.gn.go.kr/tour');
    // 해수욕장 칸만 있어도 이용 안내 블록이 생긴다(표 줄이 없어도).
    expect(visitGuideRows(beachGuide())).toEqual([]);
    expect(visitGuideHasContent(beachGuide())).toBe(true);
    expect(BEACH_GUIDE_TITLE).toBe('해수욕장 안내');
  });

  it('자리표시·0·안전하지 않은 링크는 보이지 않는다(서버와 이중)', () => {
    const view = beachGuideView(
      beachGuide({
        characteristics: '없음',
        width_m: 0,
        length_m: -3,
        related_site_url: 'javascript:alert(1)',
        emergency_contact: ' 해당 없음 ',
      }),
    );
    expect(view).toBeNull();
    expect(
      visitGuideHasContent(
        beachGuide({
          characteristics: '없음',
          width_m: 0,
          length_m: 0,
          related_site_url: null,
          emergency_contact: null,
        }),
      ),
    ).toBe(false);
    // 이름이 없으면 호스트를 링크 글자로.
    const named = beachGuideView(beachGuide({ related_site_name: '미상' }));
    expect(named?.rows.find((row) => row.key === 'related_site')?.text).toBe('www.gn.go.kr');
  });

  it('해수욕장 원천이 아니면 beach 값이 있어도 보이지 않는다(출처가 틀린다)', () => {
    expect(beachGuideView({ ...beachGuide(), provider: 'tourapi' })).toBeNull();
    expect(beachGuideView(guide({ provider: 'mof_beach' }))).toBeNull();
    expect(beachGuideView(null)).toBeNull();
  });

  it('formatMeters — 소수 첫째 자리까지, 천 단위 쉼표, 비정상 값은 null', () => {
    expect(formatMeters(60)).toBe('60m');
    expect(formatMeters(12.5)).toBe('12.5m');
    expect(formatMeters(12.04)).toBe('12m');
    expect(formatMeters(100_000)).toBe('100,000m');
    for (const bad of [0, -1, 100_001, Number.NaN, Number.POSITIVE_INFINITY, null, undefined]) {
      expect(formatMeters(bad)).toBeNull();
    }
  });

  it('safeExternalUrl — http·https만, 계정·공백·호스트 없음 거부', () => {
    expect(safeExternalUrl('http://www.gn.go.kr/tour')).toBe('http://www.gn.go.kr/tour');
    expect(safeExternalUrl('https://koreaimg.com/popuplist?id=1')).toBe(
      'https://koreaimg.com/popuplist?id=1',
    );
    for (const bad of [
      'javascript:alert(1)',
      'data:text/html,x',
      'ftp://a.kr/',
      'https://u:p@a.kr/',
      'https://a.kr/a b',
      'www.gn.go.kr',
      '없음',
      '',
      null,
    ]) {
      expect(safeExternalUrl(bad)).toBeNull();
    }
  });

  it('비상연락처 — 원문은 그대로 두고 전화번호만 tel 링크 조각', () => {
    const text = '경포보건지소(033-640-4531), 119안전센터 1588-1234 / 2026-11-30';
    const segments = contactSegments(text);
    expect(segments.map((segment) => segment.text).join('')).toBe(text);
    expect(segments.filter((segment) => segment.kind === 'tel')).toEqual([
      { kind: 'tel', text: '033-640-4531', href: 'tel:0336404531' },
      { kind: 'tel', text: '1588-1234', href: 'tel:15881234' },
    ]);
    expect(contactSegments('010 1234 5678')).toEqual([
      { kind: 'tel', text: '010 1234 5678', href: 'tel:01012345678' },
    ]);
    // 긴 숫자열의 일부는 전화가 아니다.
    expect(contactSegments('관리번호 12033-640-45310')).toEqual([
      { kind: 'text', text: '관리번호 12033-640-45310' },
    ]);
    expect(contactSegments('없음')).toEqual([{ kind: 'text', text: '없음' }]);
  });
});
