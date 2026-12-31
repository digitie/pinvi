import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { PoiPlaceDetails, TripViewPoi } from '@pinvi/schemas';

const api = vi.hoisted(() => ({
  placeDetails: vi.fn(),
  refreshPlaceDetails: vi.fn(),
  kakaoPhone: vi.fn(),
  weather: vi.fn(),
}));
const features = vi.hoisted(() => ({ detailCard: vi.fn() }));

vi.mock('@pinvi/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@pinvi/api-client')>();
  return { ...actual, poiApi: () => api, featureApi: () => features };
});

import { ApiError } from '@pinvi/api-client';
import { PlaceInfoPanel, type PlaceInfoPanelProps } from '@/components/trips/PlaceInfoPanel';
import { useStationTrail } from '@/lib/useStationTrail';
import { __clearKakaoPhoneCacheForTest } from '@/lib/usePlaceDetails';
import { __resetPoiWeatherForTest } from '@/lib/usePoiWeather';
import {
  __resetPoiWeatherDetailForTest,
  WeatherDetailAvailableContext,
} from '@/lib/usePoiWeatherDetail';

const NOW = Date.parse('2026-11-16T03:00:00Z'); // 월요일 12:00 KST
const POI_ID = '11111111-1111-4111-8111-111111111111';

const poi = {
  poi_id: POI_ID,
  feature_id: 'f_hahoe',
  sort_order: 'a0',
  title: '하회마을',
  feature: {},
  marker_color: null,
  marker_icon: null,
  display_marker_color: null,
  feature_resolution_state: 'found',
  user_note: '입장권 현장 구매',
  planned_arrival_at: null,
  planned_departure_at: null,
  budget_amount: null,
  actual_amount: null,
  currency: 'KRW',
  user_url: 'https://blog.example/hahoe',
  rise_set: {
    status: 'success' as const,
    locdate: '2026-11-16',
    sunrise_at: '2026-11-15T22:11:00Z',
    sunset_at: '2026-11-16T08:22:00Z',
    moonrise_at: null,
    moonset_at: null,
    fetched_at: null,
    updated_at: '2026-11-16T00:00:00Z',
  },
  feature_link_broken_at: null,
  version: 1,
  created_at: '2026-11-16T00:00:00Z',
  updated_at: '2026-11-16T00:00:00Z',
} as unknown as TripViewPoi;

function details(overrides: Partial<PoiPlaceDetails> = {}): PoiPlaceDetails {
  return {
    poi_id: POI_ID,
    status: 'ready',
    opening_hours: ['월요일: 09:00~18:00', '화요일: 휴무'],
    closed_days: '매주 화요일',
    phone: '054-853-0109',
    website: 'https://www.hahoe.or.kr',
    sources: { opening_hours: 'kor_travel_map', phone: 'kor_travel_map' },
    fetched_at: '2026-11-16T02:00:00Z',
    refresh_available_at: '2026-11-16T02:01:00Z',
    ...overrides,
  };
}

const aiFetch = vi.fn();
beforeEach(() => {
  aiFetch
    .mockReset()
    .mockImplementation(() =>
      Promise.resolve(Response.json({ data: { status: 'empty', data: null, refreshing: false } })),
    );
  vi.stubGlobal('fetch', aiFetch);
  // 상세(ADR-086)는 꺼진 배포처럼 — 이 시험은 기본 카드만 다룬다(네트워크로 나가지 않게).
  __resetPoiWeatherDetailForTest();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  api.placeDetails.mockReset();
  api.refreshPlaceDetails.mockReset();
  api.kakaoPhone.mockReset();
  api.kakaoPhone.mockResolvedValue({ provider: 'kakao', matched: false });
  features.detailCard.mockReset();
  // 기본은 TourAPI 소개가 없는 장소다 — 소개 항목이 생기지 않는다.
  features.detailCard.mockResolvedValue(placeCard(null));
  __clearKakaoPhoneCacheForTest();
  __resetPoiWeatherForTest(async () => ({
    feature_id: 'f_hahoe',
    is_stale: false,
    source_styles: ['nowcast', 'advisory'],
    metrics: [
      {
        forecast_style: 'nowcast',
        metric_key: 'T1H',
        value_number: 9,
        unit: 'deg_c',
        provider: 'python-kma-api',
        valid_at: '2026-11-16T03:00:00Z',
      },
      {
        forecast_style: 'advisory',
        metric_key: 'WRN',
        value_text: '건조주의보',
        provider: 'python-kma-api',
      },
    ],
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  __resetPoiWeatherForTest();
  vi.useRealTimers();
});

function placeCard(introduction: unknown, visitGuide: unknown = null, supplements: unknown[] = []) {
  return {
    kind: 'place',
    feature_id: 'f_hahoe',
    name: '하회마을',
    coord: null,
    category: null,
    category_label: null,
    address_line: null,
    marker_color: 'P-02',
    marker_icon: 'attraction',
    homepage_url: null,
    enrichment: [],
    degraded_providers: [],
    containing_areas: [],
    phone: null,
    business_hours: null,
    introduction,
    visit_guide: visitGuide,
    introduction_supplements: supplements,
  };
}

function Panel(props: Omit<PlaceInfoPanelProps, 'trail'>) {
  return <PlaceInfoPanel {...props} trail={useStationTrail(props.poi.poi_id)} />;
}

function renderPanel(onClose = vi.fn(), item = poi) {
  render(
    <Panel tripId="t1" poi={item} coord={{ lon: 128.5181, lat: 36.5397 }} onClose={onClose} />,
  );
  return onClose;
}

describe('PlaceInfoPanel', () => {
  it('좌표와 원본 연결이 없는 수동 장소도 편집할 수 있을 때만 일정에서 삭제한다', async () => {
    api.placeDetails.mockResolvedValue(details());
    const onRemoveFromPlan = vi.fn();
    const props = {
      tripId: 't1',
      poi: { ...poi, feature_id: null, feature_resolution_state: 'not_linked' as const },
      coord: null,
      onClose: vi.fn(),
      onShowInPlan: vi.fn(),
    };
    const { rerender } = render(<Panel {...props} />);
    const actions = within(screen.getByTestId('place-actions'));
    const remove = { name: '일정에서 삭제' };
    expect(actions.queryByRole('button', remove)).toBeNull();

    rerender(<Panel {...props} onRemoveFromPlan={onRemoveFromPlan} removeDisabled />);
    const button = actions.getByRole('button', remove);
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onRemoveFromPlan).not.toHaveBeenCalled();

    rerender(<Panel {...props} onRemoveFromPlan={onRemoveFromPlan} />);
    fireEvent.click(actions.getByRole('button', remove));
    expect(onRemoveFromPlan).toHaveBeenCalledOnce();
    expect(props.onShowInPlan).not.toHaveBeenCalled();
    expect(props.onClose).not.toHaveBeenCalled();
    await waitFor(() => expect(api.placeDetails).toHaveBeenCalled());
  });

  it.each([
    ['전시관', '전시관'],
    ['01040103', '관광'],
    [null, '관광'],
  ])('여행 분류 라벨(%s)을 우선하고 코드는 표시하지 않는다', async (label, expected) => {
    api.placeDetails.mockResolvedValue(details());
    features.detailCard.mockResolvedValue({ ...placeCard(null), category_label: '관광' });
    renderPanel(vi.fn(), { ...poi, feature: { category: '01040103', category_label: label } });
    await waitFor(() =>
      expect(screen.getByTestId('place-info-category-badge').textContent).toBe(expected),
    );
  });

  it.each(['manual', 'kakao', 'naver'])(
    '%s 장소도 정식 ID 없이 보강 권한을 조회한다',
    async (source) => {
      api.placeDetails.mockResolvedValue(details());
      aiFetch.mockResolvedValueOnce(
        Response.json({
          data: {
            data: null,
            status: 'empty',
            refreshing: false,
            can_start: true,
            needs_consent: source === 'manual',
          },
        }),
      );
      const item = {
        ...poi,
        source,
        feature_id: null,
        feature_resolution_state: 'not_linked' as const,
      };
      render(<Panel tripId="t1" canRefreshAi poi={item} coord={null} onClose={vi.fn()} />);
      expect(screen.queryByText('장소 AI 보강')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'AI 보강 정보' }));
      expect(await screen.findByText('장소 AI 보강')).toBeTruthy();
      expect(aiFetch).toHaveBeenCalledWith(
        expect.stringContaining('/trips/t1/pois/' + POI_ID + '/ai-info'),
        expect.objectContaining({ method: 'GET' }),
      );
    },
  );

  it('reads published AI information for this saved trip POI', async () => {
    api.placeDetails.mockResolvedValue(details());
    aiFetch.mockResolvedValueOnce(
      Response.json({
        data: {
          status: 'ready',
          refreshing: false,
          data: {
            category: 'restaurant',
            checked_at: '2026-11-16T02:00:00Z',
            visit: { last_order: '20:15' },
          },
        },
      }),
    );
    renderPanel();
    expect(await screen.findByText(/20:15/)).toBeInTheDocument();
    expect(aiFetch).toHaveBeenCalledWith(
      expect.stringContaining('/trips/t1/pois/' + POI_ID + '/ai-info'),
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('원본과 보강을 이용 안내 하나에 표시하고 중복된 값과 신고 대상은 생략한다', async () => {
    api.placeDetails.mockResolvedValue(details());
    features.detailCard.mockResolvedValue(
      placeCard(null, {
        provider: 'tourapi',
        attribution: '한국관광공사',
        reference_date: null,
        parking: '동문 공영주차장',
        fees: [{ audience: 'adult', amount_krw: 5000 }],
        reservation: '현장 접수',
        accommodation_available: null,
        accessibility: [],
      }),
    );
    aiFetch.mockResolvedValueOnce(
      Response.json({
        data: {
          status: 'ready',
          refreshing: false,
          data: {
            category: 'general',
            checked_at: '2026-12-26T16:00:00Z',
            confidence: 4,
            visit: {
              hours: '08:00~16:00',
              closed_days: '매주 월요일',
              parking: '서문 주차장',
              admission: '무료',
              last_entry: '17:30',
              source_ids: ['v'],
            },
            homepage: {
              title: '대체 홈페이지',
              url: 'https://example.org/other',
              scope: 'branch',
              source_ids: ['h'],
            },
            reservations: [{ target: '단체', status: 'required', source_ids: ['h'] }],
            sources: [
              { id: 'v', title: '관람 안내', url: 'https://example.org/visit' },
              { id: 'h', title: '예약 안내', url: 'https://example.org/other' },
            ],
          },
        },
      }),
    );
    renderPanel();
    await screen.findByText('17:30');
    await screen.findByText('동문 공영주차장');
    const guide = screen.getByRole('region', { name: '이용 안내' });
    expect(guide).toHaveTextContent('성인 5,000원');
    expect(guide).toHaveTextContent('현장 접수');
    expect(guide).toHaveTextContent('입장 마감17:30');
    expect(screen.getByTestId('place-info-links')).toHaveTextContent('www.hahoe.or.kr');
    expect(screen.getByTestId('place-info-scroll')).not.toHaveTextContent(
      /서문 주차장|무료|08:00~16:00|매주 월요일|단체|example.org|AI 추가 정보|AI 신뢰도/,
    );
    fireEvent.click(screen.getByRole('button', { name: 'AI 보강 정보' }));
    const popup = within(screen.getByRole('dialog', { name: 'AI 보강 정보' }));
    expect(popup.getByText('AI 신뢰도 4/5')).toBeVisible();
    fireEvent.click(popup.getByRole('button', { name: '출처 보기' }));
    expect(popup.getByRole('link')).toHaveAttribute('href', 'https://example.org/visit');
    fireEvent.click(popup.getByRole('button', { name: '정보 오류 신고' }));
    expect(popup.getByRole('button', { name: '방문 정보 오류 신고' })).toBeVisible();
    expect(popup.queryByText(/예약 오류 신고|홈페이지 오류 신고/)).toBeNull();
    expect(aiFetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['  30분당 1,000원  ', false],
    ['북문 주차장 이용', true],
  ] as const)('원본 주차 요금과 같은 보강 문구만 생략한다 (%s)', async (parking, visible) => {
    api.placeDetails.mockResolvedValue(details());
    features.detailCard.mockResolvedValue(
      placeCard(null, {
        provider: 'tourapi',
        attribution: '한국관광공사',
        parking: null,
        parking_fee: '30분당 1,000원',
        fees: [],
        accommodation_available: null,
        accessibility: [],
      }),
    );
    aiFetch.mockResolvedValueOnce(
      Response.json({
        data: {
          status: 'ready',
          refreshing: false,
          data: {
            category: 'general',
            checked_at: '2026-12-26T16:00:00Z',
            visit: { parking, last_entry: '17:30' },
          },
        },
      }),
    );
    renderPanel();
    await screen.findByText('17:30');
    await screen.findByTestId('place-info-visit-guide-parking_fee');
    const guide = within(screen.getByRole('region', { name: '이용 안내' }));
    expect(guide.getAllByText('30분당 1,000원')).toHaveLength(1);
    expect(guide.queryByText('북문 주차장 이용') !== null).toBe(visible);
  });

  it('원본이 비어 있으면 보강 홈페이지와 이용시간을 기존 링크와 이용 안내에 둔다', async () => {
    api.placeDetails.mockResolvedValue(
      details({ opening_hours: [], closed_days: null, website: null, phone: null }),
    );
    aiFetch.mockResolvedValueOnce(
      Response.json({
        data: {
          status: 'ready',
          refreshing: false,
          data: {
            category: 'general',
            checked_at: '2026-12-26T16:00:00Z',
            visit: {
              hours: '매일 10:00~17:00',
              hours_exceptions: ['설날 휴무'],
              parking: '남문 주차장',
            },
            homepage: { title: '홈페이지', url: 'https://example.org/site', scope: 'branch' },
          },
        },
      }),
    );
    renderPanel();
    const guide = await screen.findByRole('region', { name: '이용 안내' });
    expect(guide).toHaveTextContent('매일 10:00~17:00');
    expect(guide).toHaveTextContent('설날 휴무');
    expect(guide).toHaveTextContent('남문 주차장');
    expect(screen.getByTestId('place-info-links')).toHaveTextContent('https://example.org/site');
    fireEvent.click(screen.getByTestId('place-info-hours-toggle'));
    expect(screen.queryByText('확인된 영업 정보가 없습니다.')).toBeNull();
    expect(screen.queryByText(/AI 보강 정보|AI 추가 정보|AI 신뢰도/)).toBeNull();
  });

  it('여행의 장소 상세는 닫기를 글자 없이 그린다', () => {
    api.placeDetails.mockResolvedValue(details());
    renderPanel();
    const close = screen.getByRole('button', { name: '장소 정보 닫기' });
    expect(close.textContent).toBe('');
    expect(close.querySelector('svg')).not.toBeNull();
  });

  const INTRO_IMAGE = 'https://tong.visitkorea.or.kr/cms/resource/a.jpg';
  function hahoeIntro(overview: string | null) {
    return {
      provider: 'tourapi',
      attribution: '한국관광공사',
      overview,
      reference_date: null,
      images: [
        {
          url: INTRO_IMAGE,
          alt: '하회마을 대표 사진',
          kogl_type: 1,
          no_derivatives: false,
          license_label: '공공누리 제1유형: 출처표시',
          license_url: 'https://www.kogl.or.kr/info/licenseType1.do',
        },
      ],
    };
  }

  it('TourAPI 소개가 있으면 접지 않고 이미지·소개문·출처를 보인다', async () => {
    api.placeDetails.mockResolvedValue(details());
    features.detailCard.mockResolvedValue(
      placeCard(hahoeIntro('하회마을은 풍산 류씨가 600여 년간 대대로 살아온 동성마을이다.')),
    );
    renderPanel();
    const section = await screen.findByTestId('place-info-about');
    expect(features.detailCard).toHaveBeenCalledWith(
      'f_hahoe',
      expect.anything(),
      expect.anything(),
    );
    expect(section).toHaveAttribute('aria-label', '소개');
    expect(within(section).getByTestId('place-info-introduction-image')).toHaveAttribute(
      'alt',
      '하회마을 대표 사진',
    );
    expect(within(section).getByTestId('place-info-introduction-overview')).toHaveTextContent(
      '풍산 류씨',
    );
    expect(within(section).getByTestId('place-info-introduction-attribution')).toHaveTextContent(
      '출처: 한국관광공사',
    );
  });

  it('고캠핑 휴장 장소는 머리글에 "현재 휴장" 배지를 늘 보인다(ADR-085)', async () => {
    api.placeDetails.mockResolvedValue(details());
    features.detailCard.mockResolvedValue({
      ...placeCard(null, {
        provider: 'gocamping',
        attribution: '한국관광공사 고캠핑',
        reference_date: null,
        usage_hours: null,
        rest_days: '현재 휴장 · 휴장기간 2026-12-01 ~ 2027-02-28',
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
        accommodation_available: true,
        pet_note: null,
        accessibility: [],
      }),
      operating_status: 'temporarily_closed',
      operating_status_as_of: '2026-11-21',
    });
    renderPanel();
    const badge = await screen.findByTestId('place-info-closed');
    expect(badge).toHaveTextContent('현재 휴장');
    expect(badge).toHaveTextContent('2026-11-21 기준');
  });

  it.each([
    ['054-853-0109', '90일 넘게 유가 정보가 없습니다. 가기 전에 전화로 확인하세요.'],
    [null, '90일 넘게 유가 정보가 없습니다. 가기 전에 확인하세요.'],
  ])('유가 자료에 오래 없는 주유소는 표시와 이유를 보인다(전화 %s)', async (phone, reason) => {
    api.placeDetails.mockResolvedValue(details({ phone }));
    features.detailCard.mockResolvedValue({ ...placeCard(null), operation_unconfirmed: true });
    renderPanel();
    expect(await screen.findByTestId('place-info-unconfirmed')).toHaveTextContent(
      '운영 여부 확인 필요',
    );
    await waitFor(() =>
      expect(screen.getByTestId('place-info-unconfirmed-reason')).toHaveTextContent(reason),
    );
  });

  it('관광사진만 있는 장소는 소개 항목에 사진마다 촬영자 출처를 붙인다(ADR-085)', async () => {
    api.placeDetails.mockResolvedValue(details());
    features.detailCard.mockResolvedValue(
      placeCard({
        provider: 'tourapi_photo_gallery',
        attribution: '한국관광공사 관광사진 갤러리',
        overview: null,
        reference_date: null,
        images: [
          {
            url: 'https://tong.visitkorea.or.kr/cms2/website/63/2541463.jpg',
            alt: '하회마을 전경',
            title: '하회마을 전경',
            author: '김지호',
            attribution: '한국관광공사',
            kogl_type: 1,
            no_derivatives: false,
            license_label: '공공누리 제1유형: 출처표시',
            license_url: 'https://www.kogl.or.kr/info/licenseType1.do',
          },
        ],
      }),
    );
    renderPanel();
    const section = await screen.findByTestId('place-info-about');
    expect(within(section).getByTestId('place-info-introduction-image-work')).toHaveTextContent(
      "'하회마을 전경'(작성자: 김지호)",
    );
    expect(
      within(section).getByTestId('place-info-introduction-image-attribution'),
    ).toHaveTextContent('출처: 한국관광공사, 포토코리아');
    expect(within(section).queryByTestId('place-info-introduction-attribution')).toBeNull();
    expect(screen.queryByTestId('place-info-closed')).toBeNull();
  });

  it('이미지만 있는 소개는 이미지가 깨지면 칸째 사라진다(빈 칸 없음)', async () => {
    api.placeDetails.mockResolvedValue(details());
    features.detailCard.mockResolvedValue(placeCard(hahoeIntro(null)));
    renderPanel();
    fireEvent.error(await screen.findByTestId('place-info-introduction-image'));
    expect(screen.queryByTestId('place-info-about')).toBeNull();
  });

  const WIKI = {
    source: 'wikipedia',
    title: '안동 하회마을',
    description: '안동 하회마을은 경상북도 안동시 풍천면에 있는 민속 마을이다.',
    truncated: false,
    attribution: "위키백과 '안동 하회마을' 문서 도입부 발췌(평문) · CC BY-SA 4.0",
    source_url:
      'https://ko.wikipedia.org/wiki/%EC%95%88%EB%8F%99_%ED%95%98%ED%9A%8C%EB%A7%88%EC%9D%84',
    revision_url: 'https://ko.wikipedia.org/w/index.php?oldid=1',
    license_kind: 'cc_by_sa_4_0',
    license_label: 'CC BY-SA 4.0',
    license_url: 'https://creativecommons.org/licenses/by-sa/4.0/deed.ko',
  };

  it('원천 소개문이 없으면 위키백과를 소개 항목 안(원천 이미지 아래)에 출처·라이선스와 함께 둔다', async () => {
    api.placeDetails.mockResolvedValue(details());
    features.detailCard.mockResolvedValue(placeCard(hahoeIntro(null), null, [WIKI]));
    renderPanel();
    const section = await screen.findByTestId('place-info-about');
    expect(screen.queryByTestId('place-info-wikipedia')).toBeNull();
    expect(within(section).getByTestId('place-info-introduction-image')).toBeVisible();
    expect(within(section).getByTestId('place-info-wiki-text')).toHaveTextContent('민속 마을');
    // 패널 제목(h2) 아래 h3 — 발췌 표시.
    expect(within(section).getByRole('heading', { level: 3 })).toHaveTextContent(
      '위키백과 · 도입부 발췌',
    );
    // 출처 링크는 보여 준 판(`?oldid=`).
    expect(within(section).getByTestId('place-info-wiki-source')).toHaveAttribute(
      'href',
      WIKI.revision_url,
    );
    expect(within(section).getByTestId('place-info-wiki-license')).toHaveAttribute(
      'href',
      WIKI.license_url,
    );
  });

  it('원천 소개문이 있으면 소개는 원천 그대로이고 위키백과는 별도 칸이다', async () => {
    api.placeDetails.mockResolvedValue(details());
    features.detailCard.mockResolvedValue(
      placeCard(hahoeIntro('풍산 류씨 동성마을'), null, [WIKI]),
    );
    renderPanel();
    const section = await screen.findByTestId('place-info-wikipedia');
    expect(
      within(screen.getByTestId('place-info-about')).queryByTestId('place-info-wiki'),
    ).toBeNull();
    expect(section).toHaveAttribute('aria-label', '위키백과');
    expect(within(section).getByTestId('place-info-wiki-text')).toHaveTextContent('민속 마을');
    expect(within(section).getByRole('heading', { level: 3 })).toHaveTextContent(
      '위키백과 · 도입부 발췌',
    );
  });

  it('순서 — 동작 줄 → 메모·주소·영업 → 소개 → 이용 안내 → 위키백과 → 날씨', async () => {
    api.placeDetails.mockResolvedValue(details());
    features.detailCard.mockResolvedValue(
      placeCard(
        hahoeIntro('풍산 류씨 동성마을'),
        {
          provider: 'tourapi',
          attribution: '한국관광공사',
          reference_date: null,
          usage_hours: null,
          rest_days: null,
          parking: '가능',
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
        },
        [WIKI],
      ),
    );
    renderPanel();
    await screen.findByTestId('place-info-guide');
    const order = [...screen.getByTestId('place-info-panel').querySelectorAll('[data-testid]')]
      .map((element) => element.getAttribute('data-testid'))
      .filter((id) =>
        /^place-(actions|info-(memo|hours-toggle|about|guide|wikipedia|weather))$/.test(id ?? ''),
      );
    expect(order).toEqual([
      'place-actions',
      'place-info-memo',
      'place-info-hours-toggle',
      'place-info-about',
      'place-info-guide',
      'place-info-wikipedia',
      'place-info-weather',
    ]);
  });

  it('위키백과만 있으면(원천 소개 없음) 소개 항목에 위키백과만 둔다', async () => {
    api.placeDetails.mockResolvedValue(details());
    features.detailCard.mockResolvedValue(placeCard(null, null, [WIKI]));
    renderPanel();
    await screen.findByTestId('place-info-about');
    expect(screen.queryByTestId('place-info-introduction')).toBeNull();
    expect(screen.getByTestId('place-info-wiki-attribution')).toHaveTextContent(
      "위키백과 '안동 하회마을' 문서 도입부 발췌(평문) · CC BY-SA 4.0",
    );
  });

  it.each([
    ['소개 없음', () => features.detailCard.mockResolvedValue(placeCard(null))],
    ['읽기 실패', () => features.detailCard.mockRejectedValue(new Error('down'))],
  ])('%s이면 응답을 처리한 뒤에도 소개 항목을 만들지 않는다', async (_label, arrange) => {
    api.placeDetails.mockResolvedValue(details());
    arrange();
    renderPanel();
    await waitFor(() => expect(features.detailCard).toHaveBeenCalled());
    // 응답 promise가 처리될 때까지 기다린 뒤 확인한다(늦게 나타나는 회귀를 잡는다).
    await act(async () => {
      await features.detailCard.mock.results[0]?.value?.catch(() => undefined);
    });
    expect(screen.queryByTestId('place-info-about')).toBeNull();
    expect(screen.queryByTestId('place-info-guide')).toBeNull();
  });

  it('이용 안내가 있으면 소개 뒤에 두고 무장애 배지를 펼친다', async () => {
    // 저장된 영업시간이 이 이용 안내와 같은 원천(tourapi)에서 왔다 — 이용 안내에서는 겹치지 않게 뺀다.
    api.placeDetails.mockResolvedValue(
      details({ sources: { opening_hours: 'tourapi', phone: 'kor_travel_map' } }),
    );
    features.detailCard.mockResolvedValue(
      placeCard(hahoeIntro('소개'), {
        provider: 'tourapi',
        attribution: '한국관광공사',
        reference_date: null,
        usage_hours: '09:00~18:00',
        rest_days: null,
        parking: '가능',
        parking_fee: null,
        fees: [{ audience: 'adult', amount_krw: 5000 }],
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
          { group: 'physical', facility: 'parking', label: '주차', text: '장애인 주차 2면' },
        ],
      }),
    );
    renderPanel();
    const section = await screen.findByTestId('place-info-guide');
    expect(within(section).getByTestId('place-info-visit-guide-fees')).toHaveTextContent(
      '성인 5,000원',
    );
    // 영업 정보 항목이 같은 원천의 이용시간을 이미 보이므로 이용 안내에서는 뺀다(같은 원문이 두 번 보이지 않게).
    expect(within(section).queryByTestId('place-info-visit-guide-usage_hours')).toBeNull();
    expect(within(section).getByTestId('place-info-visit-guide-parking')).toHaveTextContent('가능');
    fireEvent.click(within(section).getByTestId('place-info-visit-guide-accessibility-toggle'));
    expect(within(section).getByTestId('place-info-visit-guide-accessibility')).toHaveTextContent(
      '주차: 장애인 주차 2면',
    );
    expect(within(section).getByTestId('place-info-visit-guide-attribution')).toHaveTextContent(
      '출처: 한국관광공사',
    );
  });

  it('저장된 영업시간의 출처가 다르면(구조화 값 등) 이용 안내의 이용시간도 함께 보인다', async () => {
    api.placeDetails.mockResolvedValue(details());
    features.detailCard.mockResolvedValue(
      placeCard(null, {
        provider: 'tourapi',
        attribution: '한국관광공사',
        reference_date: null,
        usage_hours: '09:00~18:00(입장마감 17:00)',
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
      }),
    );
    renderPanel();
    expect(await screen.findByTestId('place-info-visit-guide-usage_hours')).toHaveTextContent(
      '입장마감 17:00',
    );
  });

  it('머리글에 이름·일정 자리·날씨 버튼·특보를, 그 아래에 저장·길찾기·전화를 둔다', async () => {
    api.placeDetails.mockResolvedValue(details());
    features.detailCard.mockResolvedValue({ ...placeCard(null), category_label: '관광' });
    const onClose = vi.fn();
    render(
      <Panel
        tripId="t1"
        poi={poi}
        coord={{ lon: 128.5181, lat: 36.5397 }}
        visit={{ day: 2, stop: 3 }}
        onClose={onClose}
      />,
    );
    const panel = within(screen.getByTestId('place-info-panel'));
    expect(panel.getByTestId('place-info-title')).toHaveTextContent('하회마을');
    await waitFor(() =>
      expect(panel.getByTestId('place-info-category-badge')).toHaveTextContent('관광'),
    );
    expect(panel.getByTestId('place-info-subtitle')).toHaveTextContent('2일차 3번째');
    expect(
      await panel.findByRole('button', { name: /기상 특보 1건\s*— 날씨 예보 보기/ }),
    ).toHaveClass('min-h-12', 'rounded-full');
    expect(panel.getByTestId('place-info-alert')).toHaveTextContent('건조주의보');
    // 저장은 누르는 버튼이 아니라 상태다 — 화면에는 "저장", 낭독기에는 "일정에 저장됨".
    const saved = panel.getByTestId('saved-mark');
    expect(saved).not.toHaveClass('border');
    expect(within(saved).getByText('저장')).toHaveAttribute('aria-hidden', 'true');
    expect(within(saved).getByText('일정에 저장됨')).toHaveClass('sr-only');
    expect(panel.queryByRole('button', { name: /저장/ })).toBeNull();
    expect(await panel.findByTestId('place-info-call')).toHaveAttribute('href', 'tel:0548530109');
    expect(await panel.findByTestId('place-info-today-hours')).toHaveTextContent(
      '월요일: 09:00~18:00',
    );
    expect(panel.getByTestId('place-info-memo')).toHaveTextContent('입장권 현장 구매');
    expect(panel.getByRole('link', { name: 'https://blog.example/hahoe' })).toBeVisible();
    fireEvent.click(panel.getByTestId('place-info-close'));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('길찾기는 누른 뒤에만 도착지 링크와 지도 앱을 펼친다', async () => {
    api.placeDetails.mockResolvedValue(details());
    renderPanel();
    const toggle = screen.getByTestId('place-info-maps-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('place-info-maps')).toBeNull();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const maps = within(screen.getByTestId('place-info-maps'));
    expect(maps.getByText('장소가 도착지로 지정됩니다.')).toBeVisible();
    expect(maps.getByRole('link', { name: 'Google 지도' }).getAttribute('href')).toContain(
      'destination=36.5397%2C128.5181',
    );
    expect(maps.getByTestId('place-info-map-naver').getAttribute('href')).toContain(
      'map.naver.com',
    );
    expect(maps.getByTestId('place-info-map-kakao').getAttribute('href')).toContain(
      'map.kakao.com/link/map/',
    );
    expect(maps.getByTestId('place-info-map-google').getAttribute('href')).toContain(
      'query=36.5397,128.5181',
    );
  });

  it('http(s)가 아닌 주소와 번호가 없는 전화는 링크 없이 원문만 보인다', async () => {
    api.placeDetails.mockResolvedValue(details({ website: 'www.hahoe.or.kr', phone: '현장 문의' }));
    renderPanel(vi.fn(), { ...poi, user_url: 'javascript:alert(1)' });
    const links = await screen.findByTestId('place-info-links');
    await waitFor(() => expect(links).toHaveTextContent('www.hahoe.or.kr'));
    expect(links).toHaveTextContent('javascript:alert(1)');
    expect(within(links).queryByRole('link')).toBeNull();
    fireEvent.click(screen.getByTestId('place-info-hours-toggle'));
    const hours = await screen.findByTestId('place-info-hours');
    expect(await within(hours).findByTestId('place-info-phone')).toHaveTextContent('현장 문의');
    expect(within(hours).queryByRole('link')).toBeNull();
    expect(screen.queryByTestId('place-info-call')).toBeNull();
  });

  it('영업 정보를 펼치면 원문 시간·휴무·전화·웹사이트와 출처를 보인다', async () => {
    api.placeDetails.mockResolvedValue(details());
    renderPanel();
    fireEvent.click(screen.getByTestId('place-info-hours-toggle'));
    const hours = await screen.findByTestId('place-info-hours');
    expect(await within(hours).findByTestId('place-info-opening-hours')).toHaveTextContent(
      '화요일: 휴무',
    );
    expect(within(hours).getByTestId('place-info-closed-days')).toHaveTextContent('매주 화요일');
    expect(within(hours).getByTestId('place-info-phone')).toHaveAttribute('href', 'tel:0548530109');
    expect(within(hours).getByTestId('place-info-website')).toHaveAttribute(
      'href',
      'https://www.hahoe.or.kr',
    );
    expect(within(hours).getByTestId('place-info-hours-source')).toHaveTextContent(
      '출처: 공공데이터',
    );
  });

  it('날씨는 제목 없이 펼쳐 두고, 날씨 버튼은 새 창 없이 그 자리로 옮긴다', async () => {
    api.placeDetails.mockResolvedValue(details());
    renderPanel();
    const weather = screen.getByRole('region', { name: '날씨·예보' });
    expect(await within(weather).findByTestId('weather-alerts')).toHaveTextContent('건조주의보');
    expect(screen.queryByText('날씨·예보')).toBeNull();
    expect(weather).toHaveTextContent('일출 07:11');
    expect(weather).toHaveTextContent('일몰 17:22');
    fireEvent.click(await screen.findByTestId('weather-badge'));
    expect(weather).toHaveFocus();
    expect(screen.queryByTestId('weather-forecast-popup')).toBeNull();
  });

  it('상세의 날씨에는 별도 닫기 버튼이 없다', async () => {
    api.placeDetails.mockResolvedValue(details());
    renderPanel();
    fireEvent.click(await screen.findByTestId('weather-badge'));
    expect(await screen.findByTestId('place-info-weather')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '날씨 닫기' })).toBeNull();
    expect(screen.getByTestId('place-info-close')).toBeInTheDocument();
  });

  it('날씨 상세는 장소 카드가 온 뒤 날씨 칸이 화면에 들어왔을 때 한 번만 읽는다', async () => {
    const detail = vi.fn(async () => ({
      feature_id: 'f_hahoe',
      is_stale: false,
      source_styles: ['nowcast' as const],
      metrics: [],
    }));
    __resetPoiWeatherDetailForTest(detail);
    let enter: () => void = () => {};
    const observe = vi.fn();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
          enter = () => callback([{ isIntersecting: true }]);
        }
        observe = observe;
        disconnect = vi.fn();
      },
    );
    let arrive: (card: unknown) => void = () => {};
    features.detailCard.mockReturnValue(new Promise((resolve) => (arrive = resolve)));
    api.placeDetails.mockResolvedValue(details());
    try {
      render(
        <WeatherDetailAvailableContext.Provider value>
          <Panel tripId="t1" poi={poi} coord={null} onClose={() => {}} />
        </WeatherDetailAvailableContext.Provider>,
      );
      expect(await screen.findByTestId('weather-alerts')).toBeInTheDocument();
      expect(observe).not.toHaveBeenCalled();
      await act(async () => arrive(placeCard(null)));
      expect(observe).toHaveBeenCalledOnce();
      expect(detail).not.toHaveBeenCalled();
      await act(async () => enter());
      expect(detail).toHaveBeenCalledOnce();
      // 값 없는 상세는 기본 카드(특보 포함)를 지우지 않는다.
      expect(screen.getByTestId('weather-alerts')).toHaveTextContent('건조주의보');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('shows nothing alarming when details are unavailable', async () => {
    api.placeDetails.mockResolvedValue(
      details({
        status: 'unavailable',
        opening_hours: [],
        closed_days: null,
        phone: null,
        website: null,
        sources: {},
        fetched_at: null,
      }),
    );
    renderPanel();
    fireEvent.click(screen.getByTestId('place-info-hours-toggle'));
    expect(await screen.findByTestId('place-info-hours-empty')).toHaveTextContent(
      '확인된 영업 정보가 없습니다.',
    );
    expect(screen.queryByTestId('place-info-today-hours')).toBeNull();
  });

  it('refetches on demand and reports loading, success, rate limit and permission errors', async () => {
    api.placeDetails.mockResolvedValue(details({ phone: '054-000-0000' }));
    let resolveRefresh: (value: PoiPlaceDetails) => void = () => {};
    api.refreshPlaceDetails.mockImplementationOnce(
      () =>
        new Promise<PoiPlaceDetails>((resolve) => {
          resolveRefresh = resolve;
        }),
    );
    renderPanel();
    fireEvent.click(screen.getByTestId('place-info-hours-toggle'));
    expect(await screen.findByTestId('place-info-phone')).toHaveTextContent('054-000-0000');
    const button = screen.getByTestId('place-info-refetch');
    fireEvent.click(button);
    await waitFor(() => expect(button).toHaveAttribute('aria-disabled', 'true'));
    resolveRefresh(details({ phone: '054-111-2222' }));
    expect(await screen.findByTestId('place-info-refetch-done')).toBeInTheDocument();
    expect(screen.getByTestId('place-info-phone')).toHaveTextContent('054-111-2222');
    expect(api.refreshPlaceDetails).toHaveBeenCalledWith('t1', POI_ID);

    api.refreshPlaceDetails.mockRejectedValueOnce(
      new ApiError('RATE_LIMITED', 'x', 429, undefined, 42),
    );
    fireEvent.click(button);
    expect(await screen.findByTestId('place-info-refetch-error')).toHaveTextContent(
      '42초 뒤에 다시 읽어올 수 있습니다.',
    );
    // 실패해도 기존 값은 그대로다.
    expect(screen.getByTestId('place-info-phone')).toHaveTextContent('054-111-2222');

    api.refreshPlaceDetails.mockRejectedValueOnce(new ApiError('FORBIDDEN', 'x', 403));
    fireEvent.click(button);
    await waitFor(() =>
      expect(screen.getByTestId('place-info-refetch-error')).toHaveTextContent(
        '편집할 수 있는 사람만',
      ),
    );
  });

  it('does not ask Kakao when a stored phone exists', async () => {
    api.placeDetails.mockResolvedValue(details());
    renderPanel();
    fireEvent.click(screen.getByTestId('place-info-hours-toggle'));
    expect(await screen.findByTestId('place-info-phone')).toHaveTextContent('054-853-0109');
    expect(api.kakaoPhone).not.toHaveBeenCalled();
    expect(screen.queryByTestId('place-info-kakao-phone')).toBeNull();
  });

  it('shows a live Kakao phone (attributed, not stored) only when the hours section is opened', async () => {
    api.placeDetails.mockResolvedValue(details({ phone: null }));
    api.kakaoPhone.mockResolvedValue({
      provider: 'kakao',
      matched: true,
      phone: '054-852-3588',
      provider_url: 'http://place.map.kakao.com/8146617',
    });
    renderPanel();
    await screen.findByTestId('place-info-today-hours');
    expect(api.kakaoPhone).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('place-info-hours-toggle'));
    const live = await screen.findByTestId('place-info-kakao-phone');
    expect(live).toHaveTextContent('전화 (카카오)');
    expect(within(live).getByTestId('place-info-kakao-phone-number')).toHaveAttribute(
      'href',
      'tel:0548523588',
    );
    expect(within(live).getByTestId('place-info-kakao-link')).toHaveAttribute(
      'href',
      'http://place.map.kakao.com/8146617',
    );
    expect(api.kakaoPhone).toHaveBeenCalledWith('t1', POI_ID, expect.anything());
    // 접었다 다시 펼쳐도 메모리 캐시를 쓴다.
    fireEvent.click(screen.getByTestId('place-info-hours-toggle'));
    fireEvent.click(screen.getByTestId('place-info-hours-toggle'));
    expect(await screen.findByTestId('place-info-kakao-phone')).toBeInTheDocument();
    expect(api.kakaoPhone).toHaveBeenCalledTimes(1);
  });

  it('shows nothing extra when Kakao has no confident match', async () => {
    api.placeDetails.mockResolvedValue(details({ phone: null }));
    renderPanel();
    fireEvent.click(screen.getByTestId('place-info-hours-toggle'));
    await waitFor(() => expect(api.kakaoPhone).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('place-info-kakao-phone')).toBeNull();
  });
});

it('여행 장소는 상세 카드 영업시간과 저장한 전화만 함께 보인다', async () => {
  api.placeDetails.mockResolvedValue(
    details({
      sources: {
        opening_hours: 'kor_travel_map',
        closed_days: 'kor_travel_map',
        phone: 'kor_travel_map',
      },
    }),
  );
  features.detailCard.mockResolvedValue({
    ...placeCard(null),
    hours_summary: {
      as_of: '2026-11-16 12:00',
      status: 'open',
      text: '10:30~14:30',
      carry_until: null,
      week: ['월요일: 휴무'],
      exceptions: ['2026-11-16: 10:30~14:30'],
      source_text: ['임시 개관'],
    },
  });
  renderPanel();
  await waitFor(() =>
    expect(screen.getByTestId('place-info-today-hours')).toHaveTextContent(
      '조회 당시 영업 중 · 10:30~14:30',
    ),
  );
  fireEvent.click(screen.getByTestId('place-info-hours-toggle'));
  const panel = await screen.findByTestId('place-info-hours');
  expect(screen.getByText('2026-11-16 12:00 기준')).toBeVisible();
  expect(within(panel).getByRole('list', { name: '주간 영업시간' })).toHaveTextContent(
    '월요일휴무',
  );
  expect(panel).toHaveTextContent('2026-11-16: 10:30~14:30');
  expect(panel).toHaveTextContent('임시 개관');
  expect(panel).not.toHaveTextContent('매주 화요일');
  expect(panel).not.toHaveTextContent('09:00~18:00');
  expect(await within(panel).findByText('054-853-0109')).toBeVisible();
});

it('상세 카드에 Map 이용시간 원문이 있어도 별도 관광공사 휴무 안내를 보존한다', async () => {
  api.placeDetails.mockResolvedValue(
    details({
      opening_hours: ['상시 이용'],
      closed_days: '매월 둘째 화요일',
      sources: { opening_hours: 'kor_travel_map', closed_days: 'tourapi' },
    }),
  );
  features.detailCard.mockResolvedValue({
    ...placeCard(null),
    hours_summary: {
      as_of: '2026-11-16 12:00',
      status: 'unknown',
      text: '정보 없음',
      carry_until: null,
      week: [],
      exceptions: [],
      source_text: ['상시 이용'],
    },
  });
  renderPanel();
  await screen.findByText('영업 여부 미확인');
  fireEvent.click(screen.getByTestId('place-info-hours-toggle'));
  const panel = within(await screen.findByTestId('place-info-hours'));
  expect(await panel.findByText('매월 둘째 화요일')).toBeVisible();
  expect(panel.getAllByText('상시 이용')).toHaveLength(1);
  expect(panel.getByTestId('place-info-hours-source')).toHaveTextContent('한국관광공사');
});
