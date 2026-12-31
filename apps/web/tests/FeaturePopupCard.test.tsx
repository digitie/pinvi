import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { VisitGuideSchema, type FeatureDetailCard, type FeatureWeatherCard } from '@pinvi/schemas';
import { FeaturePopupCard } from '@/components/map/FeaturePopupCard';

// 2026-11-30(월) 10:00 KST
const NOW = Date.parse('2026-11-30T10:00:00+09:00');

const CARD = {
  kind: 'place',
  feature_id: 'feat-pharmacy',
  name: '늘푸른약국',
  coord: null,
  category: '약국',
  category_label: '약국',
  address_line: '강원 춘천시 중앙로 12',
  marker_color: 'P-05',
  marker_icon: 'pharmacy',
  homepage_url: null,
  enrichment: [],
  degraded_providers: [],
  containing_areas: [],
  phone: '033-123-4567',
  business_hours: '월요일: 09:00~19:00\n화요일: 09:00~19:00\n일요일: 휴무',
  introduction: {
    provider: 'tourapi',
    attribution: '한국관광공사',
    reference_date: null,
    overview: '춘천 중앙시장 옆 오래된 동네 약국이다. 주말 오전에도 문을 연다.',
    images: [
      {
        url: 'https://tong.visitkorea.or.kr/cms/resource/e2e/1.png',
        alt: '늘푸른약국 외관',
        kogl_type: 3,
        no_derivatives: true,
        license_label: '공공누리 제3유형: 출처표시 + 변경금지',
        license_url: 'https://www.kogl.or.kr/info/licenseType3.do',
      },
    ],
    kogl_type: null,
    license_label: null,
    license_url: null,
  },
  visit_guide: null,
  introduction_supplements: [],
} as FeatureDetailCard;

const WEATHER: FeatureWeatherCard = {
  feature_id: 'feat-pharmacy',
  asof: null,
  latest_at: '2026-11-30T09:00:00+09:00',
  is_stale: true,
  source_styles: ['nowcast', 'short'],
  metrics: [
    {
      metric_key: 'T1H',
      forecast_style: 'nowcast',
      provider: 'python-kma-api',
      observed_at: '2026-11-30T09:30:00+09:00',
      value_number: 6.4,
      unit: 'deg_c',
    },
    {
      metric_key: 'SKY',
      forecast_style: 'short',
      provider: 'python-kma-api',
      valid_at: '2026-11-30T10:00:00+09:00',
      value_number: 4,
      unit: 'code',
    },
    {
      metric_key: 'TMX',
      forecast_style: 'short',
      provider: 'python-kma-api',
      valid_at: '2026-11-30T15:00:00+09:00',
      value_number: 13,
      unit: 'deg_c',
    },
    {
      metric_key: 'TMN',
      forecast_style: 'short',
      provider: 'python-kma-api',
      valid_at: '2026-11-30T06:00:00+09:00',
      value_number: 2,
      unit: 'deg_c',
    },
  ],
} as FeatureWeatherCard;

describe('FeaturePopupCard — 지도 팝업 상세 미리보기', () => {
  it('값이 있는 미리보기 줄(분류·주소·오늘 영업·날씨·사진·소개 한 줄·출처)을 보인다', () => {
    render(
      <FeaturePopupCard
        name="늘푸른약국"
        card={CARD}
        weather={WEATHER}
        onClose={vi.fn()}
        onOpenDetail={vi.fn()}
        testId="feature-map"
        now={NOW}
      />,
    );
    expect(screen.getByTestId('feature-popup-category')).toHaveTextContent('약국');
    expect(screen.getByTestId('feature-popup-address')).toHaveTextContent('강원 춘천시 중앙로 12');
    // 월요일 — 오늘 영업시간 한 줄만.
    expect(screen.getByTestId('feature-popup-schedule')).toHaveTextContent('월요일: 09:00~19:00');
    expect(screen.getByTestId('feature-popup-schedule')).not.toHaveTextContent('화요일');
    // 날씨는 아이콘 + 짧은 숫자, 뜻은 이름·툴팁에 온전히. 출처·오래된 정보는 출처 아이콘(일정 예보와 같은 모양).
    const weatherLine = screen.getByTestId('feature-popup-weather');
    expect(weatherLine).toHaveTextContent('6°13°/2°');
    const weather = within(weatherLine).getByRole('img', {
      name: '현재 기온 6°C, 흐림, 최고 13° 최저 2°',
    });
    expect(weather).toHaveAttribute('title', '현재 기온 6°C, 흐림, 최고 13° 최저 2°');
    const source = within(weatherLine).getByTestId('feature-popup-weather-source-trigger');
    expect(source).toHaveAttribute('data-stale', 'true');
    expect(source).toHaveAccessibleName('날씨 출처·갱신 정보 (오래된 정보 포함)');
    expect(source).toHaveAttribute('title', '출처: 기상청 · 오래된 정보 포함');
    // 원본 그대로(크롭·필터 없음) — 공공누리 변경금지.
    const thumb = screen.getByTestId('feature-popup-thumbnail');
    expect(thumb).toHaveAttribute('alt', '늘푸른약국 외관');
    expect(thumb).toHaveStyle({ objectFit: 'contain' });
    expect(thumb).toHaveAttribute('data-no-derivatives', 'true');
    expect(screen.queryByTestId('feature-popup-attribution')).toBeNull();
    expect(screen.queryByTestId('feature-popup-overview')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '소개 및 출처' }));
    expect(screen.getByTestId('feature-popup-overview')).not.toHaveClass('truncate');
    // 사진 곁 출처 줄 + 공공누리 유형 링크(ADR-080 결정 3) — 말줄임 없이 줄바꿈.
    const caption = screen.getByTestId('feature-popup-attribution');
    // 출처 기관 + 출처 누리집 링크(원본 파일이 아니다 — ADR-085) + 공공누리 유형. 좁은 팝업은 기관명이 곧 누리집
    // 링크이고 누리집 이름은 링크의 낭독 이름·툴팁이다.
    expect(caption).toHaveTextContent('출처: 한국관광공사');
    const site = screen.getByRole('link', { name: '한국관광공사(대한민국 구석구석, 새 창)' });
    expect(site).toHaveAttribute('title', '대한민국 구석구석');
    expect(site).toHaveAttribute('target', '_blank');
    expect(site).toHaveAttribute('rel', 'noopener noreferrer');
    expect(caption).toHaveTextContent('공공누리 제3유형: 출처표시 + 변경금지');
    expect(screen.getByTestId('feature-popup-image-source-site')).toHaveAttribute(
      'href',
      'https://korean.visitkorea.or.kr/',
    );
    expect(caption).not.toHaveClass('truncate');
    expect(caption).toHaveClass('break-words');
    const license = screen.getByTestId('feature-popup-license');
    expect(license).toHaveAttribute('href', 'https://www.kogl.or.kr/info/licenseType3.do');
    expect(license).toHaveAttribute('target', '_blank');
    expect(license).toHaveAttribute('data-kogl-type', '3');
  });

  it('오늘 최고와 최저가 같으면 하나만 보인다', () => {
    const flat = {
      ...WEATHER,
      metrics: WEATHER.metrics.map((metric) =>
        metric.metric_key === 'TMX' ? { ...metric, value_number: 2 } : metric,
      ),
    } as FeatureWeatherCard;
    render(
      <FeaturePopupCard
        name="약국"
        weather={flat}
        onClose={vi.fn()}
        testId="feature-map"
        now={NOW}
      />,
    );
    expect(screen.getByTestId('feature-popup-weather')).toHaveTextContent('6°2°');
    expect(screen.getByTestId('feature-popup-weather')).not.toHaveTextContent('2°/2°');
  });

  it('기준일이 있으면 출처 줄에 함께 적는다', () => {
    const dated = {
      ...CARD,
      introduction: {
        ...(CARD as Extract<FeatureDetailCard, { kind: 'place' }>).introduction!,
        reference_date: '2026-05-31',
      },
    } as FeatureDetailCard;
    render(
      <FeaturePopupCard
        name="늘푸른약국"
        card={dated}
        onClose={vi.fn()}
        testId="feature-map"
        now={NOW}
      />,
    );
    // 사진 곁은 사진의 출처표시, 기준일은 소개문 출처 줄에(같은 기관이어도 기준일이 있으면 따로 보인다).
    fireEvent.click(screen.getByTestId('feature-popup-info'));
    expect(screen.getByTestId('feature-popup-attribution')).toHaveTextContent('출처: 한국관광공사');
    expect(screen.getByTestId('feature-popup-image-source-site')).toHaveAttribute(
      'href',
      'https://korean.visitkorea.or.kr/',
    );
    expect(screen.getByTestId('feature-popup-overview-attribution')).toHaveTextContent(
      '출처: 한국관광공사 · 기준일 2026-05-31',
    );
  });

  it('"상세보기"는 전체 상세를 열고, "일정에 추가"는 아이콘+짧은 라벨의 컴팩트 버튼이다', () => {
    const onOpenDetail = vi.fn();
    const onAdd = vi.fn();
    const onClose = vi.fn();
    render(
      <FeaturePopupCard
        name="늘푸른약국"
        card={CARD}
        onClose={onClose}
        onOpenDetail={onOpenDetail}
        onAdd={onAdd}
        testId="trip-map"
        now={NOW}
      />,
    );
    fireEvent.click(screen.getByTestId('trip-map-detail-open'));
    expect(onOpenDetail).toHaveBeenCalledTimes(1);
    const add = screen.getByRole('button', { name: '일정에 추가' });
    expect(add).toHaveTextContent('');
    // 아이콘 주위에 48px 터치 영역을 둔다.
    expect(add).toHaveClass('size-[48px]');
    fireEvent.click(add);
    expect(onAdd).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: '닫기' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('상세가 오기 전에는 이름·분류만, 없는 값은 줄을 만들지 않는다', () => {
    render(
      <FeaturePopupCard
        name="서울도서관"
        categoryLabel="미술관/박물관"
        loading
        onClose={vi.fn()}
        testId="feature-map"
        now={NOW}
      />,
    );
    expect(screen.getByText('서울도서관')).toBeInTheDocument();
    expect(screen.getByTestId('feature-popup-category')).toHaveTextContent('미술관/박물관');
    expect(screen.getByRole('status')).toHaveTextContent('상세 불러오는 중');
    for (const id of [
      'feature-popup-address',
      'feature-popup-schedule',
      'feature-popup-weather',
      'feature-popup-thumbnail',
      'feature-popup-overview',
      'feature-popup-attribution',
    ]) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
    // 상세·추가 콜백이 없으면(weather kind 등) 버튼도 없다.
    expect(screen.queryByTestId('feature-map-detail-open')).toBeNull();
    expect(screen.queryByRole('button', { name: '일정에 추가' })).toBeNull();
  });

  it('깨진 사진은 틀째 빼고 공공누리 표시도 함께 뺀다', () => {
    render(
      <FeaturePopupCard
        name="늘푸른약국"
        card={CARD}
        onClose={vi.fn()}
        testId="feature-map"
        now={NOW}
      />,
    );
    fireEvent.error(screen.getByTestId('feature-popup-thumbnail'));
    expect(screen.queryByTestId('feature-popup-thumbnail')).toBeNull();
    fireEvent.click(screen.getByTestId('feature-popup-info'));
    expect(screen.getByTestId('feature-popup-attribution')).toHaveTextContent('출처: 한국관광공사');
    expect(screen.getByTestId('feature-popup-attribution')).not.toHaveTextContent('공공누리');
  });

  it('국가유산 유형 미확인 사진(ADR-081)은 출처·안내와 함께 contain으로, 공공누리 링크 없이 보인다', () => {
    const khs = 'https://www.khs.go.kr/unisearch/images/national_treasure/2685609.jpg';
    const heritage = {
      ...CARD,
      name: '서울 숭례문',
      introduction: {
        provider: 'krheritage',
        attribution: '국가유산청, www.khs.go.kr',
        reference_date: null,
        overview: '조선시대 한양도성의 정문이다.',
        images: [],
        unverified_images: [
          {
            url: khs,
            alt: '봄 숭례문(2015)',
            attribution: '국가유산청, www.khs.go.kr',
            notice: '공공누리 유형 확인 중(내부 테스트용)',
            source_license_code: 'B/F',
            no_derivatives: true,
          },
        ],
        kogl_type: null,
        license_label: null,
        license_url: null,
      },
    } as FeatureDetailCard;
    render(
      <FeaturePopupCard
        name="서울 숭례문"
        card={heritage}
        onClose={vi.fn()}
        testId="feature-map"
        now={NOW}
      />,
    );
    expect(screen.queryByTestId('feature-popup-thumbnail')).toBeNull();
    fireEvent.click(screen.getByTestId('feature-popup-info'));
    const img = screen.getByTestId('feature-popup-info-photo');
    expect(img).toHaveAttribute('src', khs);
    expect(img).toHaveStyle({ objectFit: 'contain' });
    expect(img).toHaveAttribute('data-unverified', 'true');
    expect(screen.getByTestId('feature-popup-attribution')).toHaveTextContent(
      '출처: 국가유산청, www.khs.go.kr · 공공누리 유형 확인 중(내부 테스트용)',
    );
    expect(screen.queryByTestId('feature-popup-license')).toBeNull();
  });

  it('국가유산 장소의 관광사진은 사진 곁에 촬영자 출처, 소개문 출처는 따로(ADR-085)', () => {
    const gallery = 'https://tong.visitkorea.or.kr/cms2/website/63/2541463.jpg';
    const heritage = {
      ...CARD,
      name: '경복궁',
      introduction: {
        provider: 'krheritage',
        attribution: '국가유산청, www.khs.go.kr',
        reference_date: null,
        overview: '조선의 정궁이다.',
        images: [
          {
            url: gallery,
            alt: '근정전',
            title: '근정전',
            author: '김지호',
            attribution: '한국관광공사',
            kogl_type: 1,
            no_derivatives: false,
            license_label: '공공누리 제1유형: 출처표시',
            license_url: 'https://www.kogl.or.kr/info/licenseType1.do',
          },
        ],
        kogl_type: 1,
        license_label: null,
        license_url: null,
      },
    } as FeatureDetailCard;
    render(
      <FeaturePopupCard
        name="경복궁"
        card={heritage}
        onClose={vi.fn()}
        testId="feature-map"
        now={NOW}
      />,
    );
    expect(screen.getByTestId('feature-popup-thumbnail')).toHaveAttribute('src', gallery);
    fireEvent.click(screen.getByTestId('feature-popup-info'));
    expect(screen.getByTestId('feature-popup-attribution')).toHaveTextContent(
      "'근정전'(작성자: 김지호) · 출처: 한국관광공사",
    );
    expect(screen.getByTestId('feature-popup-image-source-site')).toHaveAttribute(
      'title',
      '포토코리아',
    );
    expect(screen.getByTestId('feature-popup-attribution')).toHaveTextContent(
      '공공누리 제1유형: 출처표시',
    );
    expect(screen.getByTestId('feature-popup-image-source-site')).toHaveAttribute(
      'href',
      'https://phoko.visitkorea.or.kr/',
    );
    expect(screen.getByTestId('feature-popup-attribution')).not.toHaveTextContent('국가유산청');
    expect(screen.getByTestId('feature-popup-overview-attribution')).toHaveTextContent(
      '출처: 국가유산청, www.khs.go.kr',
    );
  });

  it('사진 출처가 소개 출처와 같으면(TourAPI) 출처 줄은 하나다', () => {
    render(
      <FeaturePopupCard
        name="늘푸른약국"
        card={CARD}
        onClose={vi.fn()}
        testId="feature-map"
        now={NOW}
      />,
    );
    fireEvent.click(screen.getByTestId('feature-popup-info'));
    // 팝업의 기관명은 누리집 링크 안이라 글자 노드가 나뉜다 — 보이는 글 전체에서 센다.
    expect(
      screen.getByTestId('feature-popup-info-dialog').textContent?.match(/출처: 한국관광공사/g),
    ).toHaveLength(1);
    expect(screen.queryByTestId('feature-popup-overview-attribution')).toBeNull();
  });

  it('유형 미확인 사진이 서버 설정으로 꺼져(빈 목록) 있으면 사진 없이 소개·출처만', () => {
    const heritage = {
      ...CARD,
      introduction: {
        provider: 'krheritage',
        attribution: '국가유산청, www.khs.go.kr',
        reference_date: null,
        overview: '조선시대 한양도성의 정문이다.',
        images: [],
        unverified_images: [],
        kogl_type: null,
        license_label: null,
        license_url: null,
      },
    } as FeatureDetailCard;
    render(
      <FeaturePopupCard
        name="x"
        card={heritage}
        onClose={vi.fn()}
        testId="feature-map"
        now={NOW}
      />,
    );
    expect(screen.queryByTestId('feature-popup-thumbnail')).toBeNull();
    fireEvent.click(screen.getByTestId('feature-popup-info'));
    expect(screen.getByTestId('feature-popup-attribution')).toHaveTextContent(
      '출처: 국가유산청, www.khs.go.kr',
    );
    expect(screen.queryByTestId('feature-popup-unverified-notice')).toBeNull();
  });

  it('고캠핑 휴장 장소는 팝업에서도 "현재 휴장" 배지와 기준일을 보인다(리뷰 C1)', () => {
    const camping = {
      ...CARD,
      name: '솔바람 캠핑장',
      operating_status: 'temporarily_closed',
      operating_status_as_of: '2026-11-21',
      introduction: null,
    } as FeatureDetailCard;
    const { rerender } = render(
      <FeaturePopupCard
        name="솔바람 캠핑장"
        card={camping}
        onClose={vi.fn()}
        testId="feature-map"
        now={NOW}
      />,
    );
    const badge = screen.getByTestId('feature-popup-closed');
    expect(badge).toHaveTextContent('현재 휴장');
    expect(screen.getByTestId('feature-popup-closed-as-of')).toHaveTextContent('2026-11-21 기준');
    for (const status of ['operating', null, 'unknown']) {
      rerender(
        <FeaturePopupCard
          name="솔바람 캠핑장"
          card={{ ...camping, operating_status: status } as FeatureDetailCard}
          onClose={vi.fn()}
          testId="feature-map"
          now={NOW}
        />,
      );
      expect(screen.queryByTestId('feature-popup-closed')).toBeNull();
    }
  });

  it('유가 자료에 오래 없는 주유소는 팝업에서도 운영 여부 확인 필요를 보인다', () => {
    const popup = (card: FeatureDetailCard) => (
      <FeaturePopupCard
        name="주유소"
        card={card}
        onClose={vi.fn()}
        testId="feature-map"
        now={NOW}
      />
    );
    const { rerender } = render(
      popup({ ...CARD, operation_unconfirmed: true } as FeatureDetailCard),
    );
    expect(screen.getByTestId('feature-popup-unconfirmed')).toHaveTextContent(
      '운영 여부 확인 필요',
    );
    rerender(popup(CARD));
    expect(screen.queryByTestId('feature-popup-unconfirmed')).toBeNull();
  });

  it('행사는 영업시간 대신 기간을 보인다', () => {
    const event = {
      ...CARD,
      kind: 'event',
      start_date: '2026-12-01',
      end_date: '2026-12-25',
      venue: null,
    } as unknown as FeatureDetailCard;
    render(
      <FeaturePopupCard
        name="축제"
        card={event}
        onClose={vi.fn()}
        testId="feature-map"
        now={NOW}
      />,
    );
    expect(screen.getByTestId('feature-popup-schedule')).toHaveTextContent(
      '2026-12-01 ~ 2026-12-25',
    );
  });
});

it('팝업은 주간 휴무보다 조회 시점의 야간 영업을 먼저 보인다', () => {
  if (CARD.kind !== 'place') throw Error();
  render(
    <FeaturePopupCard
      name="약국"
      card={{
        ...CARD,
        hours_summary: {
          as_of: '2026-11-30 01:00',
          status: 'open',
          text: '휴무',
          carry_until: '02:00',
          week: ['월요일: 휴무'],
          exceptions: [],
          source_text: [],
        },
      }}
      onClose={vi.fn()}
      onOpenDetail={vi.fn()}
      testId="feature-map"
      now={NOW}
    />,
  );
  expect(screen.getByTestId('feature-popup-schedule')).toHaveTextContent(
    '조회 당시 영업 중 · 02:00까지',
  );
});

describe('지도 마커 이용 안내', () => {
  function show(guide: Record<string, unknown>, kind: 'event' | 'place' = 'place') {
    const card = {
      ...CARD,
      business_hours: null,
      kind,
      start_date: '2026-12-18',
      end_date: '2026-12-27',
      visit_guide: VisitGuideSchema.parse({
        provider: 'tourapi',
        attribution: '한국관광공사',
        ...guide,
      }),
    } as FeatureDetailCard;
    render(
      <FeaturePopupCard name="관광지" card={card} onClose={vi.fn()} testId="trip-map" now={NOW} />,
    );
  }

  it('두 줄 소개를 누르면 전문이 열리고 연령별 요금과 휴무일은 바로 보인다', () => {
    show({
      usage_hours: '09:00~18:00',
      fees: [
        { audience: 'child', amount_krw: 0 },
        { audience: 'adult', amount_krw: 3000 },
      ],
      rest_days: '매주 월요일 휴관',
    });
    expect(screen.getByTestId('feature-popup-usage')).toHaveTextContent('09:00~18:00');
    expect(screen.getByTestId('feature-popup-fees')).toHaveTextContent(
      '성인 3,000원 · 어린이 무료',
    );
    expect(screen.getByTestId('feature-popup-rest')).toHaveTextContent('매주 월요일 휴관');
    const summary = screen.getByRole('button', { name: '소개 전문 보기' });
    expect(summary).toHaveClass('line-clamp-2');
    fireEvent.click(summary);
    expect(screen.getByTestId('feature-popup-overview').textContent).toEqual(summary.textContent);
  });
  it('휴무일 안내가 있어도 무료 관람과 유료 주차를 구분해 함께 보인다', () => {
    show({ rest_days: '연중무휴', fee_text: '무료', parking_fee: '소형 3,000원' });
    expect(screen.getByTestId('feature-popup-rest')).toHaveTextContent('연중무휴');
    expect(screen.getByTestId('feature-popup-fees')).toHaveTextContent('무료');
    expect(screen.getByTestId('feature-popup-parking')).toHaveTextContent('주차 소형 3,000원');
  });
  it('주차비를 입장료와 구분하며 조건이 있는 0원은 무료로 단정하지 않는다', () => {
    show({
      fees: [{ audience: 'adult', amount_krw: 0 }],
      fee_text: '사전 예약자 한정',
      parking_fee: '2,000원',
    });
    expect(screen.getByTestId('feature-popup-fees')).toHaveTextContent(
      '성인 0원 · 사전 예약자 한정',
    );
    expect(screen.getByTestId('feature-popup-parking')).toHaveTextContent('주차 2,000원');
  });
  it('숲·산 장소에 없는 이용시간은 같은 곳의 다른 자료에서 보이고 출처를 모두 적는다', () => {
    const blank = { reference_date: null, usage_hours: null, fees: [], accessibility: [] };
    const card = {
      ...CARD,
      business_hours: null,
      visit_guide: {
        ...blank,
        provider: 'krforest_recreation_forest',
        attribution: '산림청',
        fee_text: '무료',
      },
      more_visit_guides: [
        { ...blank, provider: 'tourapi', attribution: '한국관광공사', usage_hours: '09:00~18:00' },
      ],
    } as unknown as FeatureDetailCard;
    render(
      <FeaturePopupCard name="휴양림" card={card} onClose={vi.fn()} testId="trip-map" now={NOW} />,
    );
    expect(screen.getByTestId('feature-popup-usage')).toHaveTextContent('09:00~18:00');
    expect(screen.getByTestId('feature-popup-fees')).toHaveTextContent('무료');
    fireEvent.click(screen.getByTestId('feature-popup-info'));
    const dialog = screen.getByTestId('feature-popup-info-dialog');
    expect(dialog).toHaveTextContent('이용 안내 출처 · 산림청');
    expect(dialog).toHaveTextContent('이용 안내 출처 · 한국관광공사');
  });
  it('휴양림 안 야영장의 이용시간과 휴장은 휴양림의 것처럼 보이지 않는다', () => {
    show({ hours_apply: false, usage_hours: '14:00~11:00', rest_days: '현재 휴장' });
    expect(screen.queryByTestId('feature-popup-usage')).toBeNull();
    expect(screen.queryByTestId('feature-popup-rest')).toBeNull();
  });
  it('행사 기간, 시간, 요금 원문을 따로 보인다', () => {
    show({ usage_hours: '17:00~21:00', fee_text: '관람 무료 · 체험 별도' }, 'event');
    expect(screen.getByTestId('feature-popup-schedule')).toHaveTextContent(
      '2026-12-18 ~ 2026-12-27',
    );
    expect(screen.getByTestId('feature-popup-usage')).toHaveTextContent('17:00~21:00');
    expect(screen.getByTestId('feature-popup-fees')).toHaveTextContent('관람 무료 · 체험 별도');
  });
  it('미확인 원천은 시간이나 요금으로 쓰지 않는다', () => {
    show({ provider: 'unknown', usage_hours: '상시', fee_text: '무료' });
    expect(screen.queryByTestId('feature-popup-usage')).toBeNull();
    expect(screen.queryByTestId('feature-popup-fees')).toBeNull();
  });
});

it('상세 카드가 없어도 일정 이름과 메모를 보이고 빈 메모는 생략한다', () => {
  const props = { name: '원래 이름', savedTitle: '산책로', onClose: vi.fn(), testId: 'trip-map' };
  const { rerender } = render(<FeaturePopupCard {...props} savedNote="  해질 때 방문  " />);
  expect(screen.getByText('일정에 저장됨')).toBeVisible();
  expect(screen.getByText('메모 · 해질 때 방문')).toBeVisible();
  rerender(<FeaturePopupCard {...props} card={CARD} savedNote=" " />);
  expect(screen.getByText('산책로')).toBeVisible();
  expect(screen.queryByText(/메모 ·/)).toBeNull();
});
