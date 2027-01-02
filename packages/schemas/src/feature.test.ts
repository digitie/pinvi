import { describe, expect, it } from 'vitest';
import { FeatureDetailCardSchema, IntroductionSupplementSchema } from './feature';

/** 위키백과 보조 소개(ADR-082) — 서버 `IntroductionSupplement` 모양. */
function wiki(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    source: 'wikipedia',
    title: '숭례문',
    description: '숭례문은 서울의 성곽 남쪽 정문이다.',
    truncated: false,
    attribution: "위키백과 '숭례문' 문서 도입부 발췌(평문) · CC BY-SA 4.0",
    source_url: 'https://ko.wikipedia.org/wiki/%EC%88%AD%EB%A1%80%EB%AC%B8',
    revision_url: 'https://ko.wikipedia.org/w/index.php?oldid=38000000',
    license_kind: 'cc_by_sa_4_0',
    license_label: 'CC BY-SA 4.0',
    license_url: 'https://creativecommons.org/licenses/by-sa/4.0/deed.ko',
    ...over,
  };
}

function placeCard(supplements?: unknown): Record<string, unknown> {
  const card: Record<string, unknown> = {
    kind: 'place',
    feature_id: '01a1c43c-f414-77d4-8e4e-addb3b650f56',
    name: '숭례문',
  };
  if (supplements !== undefined) card.introduction_supplements = supplements;
  return card;
}

function parsedSupplements(supplements?: unknown) {
  const card = FeatureDetailCardSchema.parse(placeCard(supplements));
  return card.kind === 'place' ? card.introduction_supplements : null;
}

// 🏯 — 코드포인트 1개, UTF-16 2단위(보조 평면).
const ASTRAL = '\u{1F3EF}';

describe('IntroductionSupplementSchema — 글자 상한은 코드포인트(서버·Map Python `len`과 같은 셈)', () => {
  it('보조 평면 문자 8,000자 본문(UTF-16 16,000단위)도 받는다', () => {
    const description = ASTRAL.repeat(8000);
    expect(description.length).toBe(16000);
    expect(IntroductionSupplementSchema.safeParse(wiki({ description })).success).toBe(true);
  });

  it('코드포인트로 상한을 넘으면 거부한다', () => {
    expect(
      IntroductionSupplementSchema.safeParse(wiki({ description: ASTRAL.repeat(8001) })).success,
    ).toBe(false);
    expect(
      IntroductionSupplementSchema.safeParse(wiki({ description: '가'.repeat(8001) })).success,
    ).toBe(false);
  });

  it('제목·출처 문구도 코드포인트로 센다', () => {
    expect(
      IntroductionSupplementSchema.safeParse(
        wiki({ title: ASTRAL.repeat(300), attribution: ASTRAL.repeat(400) }),
      ).success,
    ).toBe(true);
    expect(
      IntroductionSupplementSchema.safeParse(wiki({ title: ASTRAL.repeat(301) })).success,
    ).toBe(false);
  });
});

describe('PlaceDetailCard.introduction_supplements — 항목마다 따로 버린다', () => {
  it('한 항목이 어긋나도 나머지 정상 항목은 남는다(순서 유지)', () => {
    const supplements = parsedSupplements([
      wiki({ title: '남대문', description: 42 }),
      'broken',
      wiki(),
    ]);
    expect(supplements?.map((item) => item.title)).toEqual(['숭례문']);
    expect(parsedSupplements([null, wiki({ title: '남대문' })])?.map((item) => item.title)).toEqual(
      ['남대문'],
    );
  });

  it('보조 평면 문자가 든 정상 본문이 다른 항목과 함께 그대로 읽힌다', () => {
    const description = ASTRAL.repeat(8000);
    const supplements = parsedSupplements([
      wiki({ description }),
      wiki({ title: '남대문', description: '남대문' }),
    ]);
    expect(supplements?.map((item) => item.description)).toEqual([description, '남대문']);
  });

  it('필드가 없거나 배열이 아니거나 상한(3건)을 넘으면 빈 목록 — 카드는 그대로', () => {
    expect(parsedSupplements()).toEqual([]);
    expect(parsedSupplements(null)).toEqual([]);
    expect(parsedSupplements({ source: 'wikipedia' })).toEqual([]);
    expect(parsedSupplements([wiki(), wiki(), wiki(), wiki()])).toEqual([]);
    expect(parsedSupplements([wiki(), wiki(), wiki()])).toHaveLength(3);
  });

  it('모르는 원천·라이선스 종류는 스키마가 받고(관용) 화면 판정이 거른다', () => {
    const supplements = parsedSupplements([wiki({ source: 'provider', license_kind: 'kogl' })]);
    expect(supplements).toHaveLength(1);
  });
});

/** 출처 원본 이미지 1장 — 서버 `SourceImage` 모양(관광사진은 이미지마다 저작물명·촬영자·기관, ADR-085). */
function image(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    url: 'https://tong.visitkorea.or.kr/cms2/website/63/2541463.jpg',
    alt: '근정전',
    title: '근정전',
    author: '김지호',
    attribution: '한국관광공사',
    kogl_type: 1,
    no_derivatives: false,
    license_label: '공공누리 제1유형: 출처표시',
    license_url: 'https://www.kogl.or.kr/info/licenseType1.do',
    ...over,
  };
}

function introduction(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    provider: 'tourapi_photo_gallery',
    attribution: '한국관광공사 관광사진 갤러리',
    reference_date: null,
    overview: null,
    images: [image()],
    kogl_type: 1,
    license_label: null,
    license_url: null,
    ...over,
  };
}

function guide(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    provider: 'mof_beach',
    attribution: '해양수산부',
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
    beach: {
      characteristics: '모래',
      width_m: 60,
      length_m: 1800,
      related_site_name: '강릉 관광',
      related_site_url: 'http://www.gn.go.kr/tour',
      emergency_contact: '경포보건지소(033-640-4531)',
    },
    ...over,
  };
}

function parsePlace(over: Record<string, unknown>) {
  const card = FeatureDetailCardSchema.parse({ ...placeCard(), ...over });
  if (card.kind !== 'place') throw new Error('place 카드가 아니다');
  return card;
}

describe('2차 원천 표시(ADR-085) — 관용 파싱, 어긋난 항목만 버린다(#823 패턴)', () => {
  it('관광사진 이미지의 출처표시(저작물명·촬영자·기관)를 읽고, 그 필드가 없던 옛 응답 이미지도 받는다', () => {
    const card = parsePlace({
      introduction: introduction({
        images: [
          image(),
          image({
            url: 'https://tong.visitkorea.or.kr/b.jpg',
            attribution: undefined,
            title: undefined,
            author: undefined,
          }),
        ],
      }),
    });
    expect(card.introduction?.provider).toBe('tourapi_photo_gallery');
    expect(
      card.introduction?.images.map((item) => [item.title, item.author, item.attribution]),
    ).toEqual([
      ['근정전', '김지호', '한국관광공사'],
      [undefined, undefined, undefined],
    ]);
    // 싣지 못한 사진 수 — 없거나 어긋나면 없음.
    expect(card.introduction?.images_omitted).toBeUndefined();
    expect(
      parsePlace({ introduction: introduction({ images_omitted: 12 }) }).introduction
        ?.images_omitted,
    ).toBe(12);
    expect(
      parsePlace({ introduction: introduction({ images_omitted: -1 }) }).introduction
        ?.images_omitted,
    ).toBeUndefined();
  });

  it('어긋난 이미지 하나는 그 이미지만 빠지고 소개·다른 이미지는 남는다', () => {
    const card = parsePlace({
      introduction: introduction({
        images: [
          image({ url: 42 }),
          image(),
          image({ attribution: 'x'.repeat(201) }),
          image({ author: 7 }),
          'broken',
        ],
      }),
    });
    expect(card.introduction?.images).toHaveLength(1);
    expect(card.introduction?.images[0]?.author).toBe('김지호');
  });

  it('이미지 목록 자체가 배열이 아니면 소개 블록만 null(카드는 그대로)', () => {
    const card = parsePlace({ introduction: introduction({ images: 'broken' }) });
    expect(card.introduction).toBeNull();
    expect(card.name).toBe('숭례문');
  });

  it('해수욕장 칸 — 모르는 필드는 버리고, 어긋난 칸만 null', () => {
    const card = parsePlace({
      visit_guide: guide({
        beach: {
          characteristics: '모래',
          width_m: 'sixty',
          length_m: -1,
          related_site_name: '강릉 관광',
          related_site_url: 'http://www.gn.go.kr/tour',
          emergency_contact: 3,
          opening_period: '7~8월',
        },
      }),
    });
    expect(card.visit_guide?.beach).toEqual({
      characteristics: '모래',
      width_m: null,
      length_m: null,
      related_site_name: '강릉 관광',
      related_site_url: 'http://www.gn.go.kr/tour',
      emergency_contact: null,
    });
  });

  it('해수욕장 칸 모양이 깨지면 그 칸만 null — 이용 안내의 다른 줄은 남는다', () => {
    const card = parsePlace({ visit_guide: guide({ beach: '모래', inquiry: '033-640-4531' }) });
    expect(card.visit_guide?.beach).toBeNull();
    expect(card.visit_guide?.inquiry).toBe('033-640-4531');
    // 이 필드를 모르는 옛 서버 응답 — 없는 것으로 본다.
    const { beach: _beach, ...legacy } = guide();
    expect(parsePlace({ visit_guide: legacy }).visit_guide?.beach).toBeUndefined();
  });

  it('같은 곳의 다른 안내는 어긋난 것만 버린다. 필드가 없는 서버도 받는다', () => {
    const more = [guide({ inquiry: '043-1' }), { provider: 3 }];
    const card = parsePlace({ more_visit_guides: more });
    expect(card.more_visit_guides?.map((item) => item.inquiry)).toEqual(['043-1']);
    expect(parsePlace({ more_visit_guides: '모름' }).more_visit_guides).toBeUndefined();
    expect(parsePlace({}).more_visit_guides).toBeUndefined();
  });

  it('요금·무장애 항목도 어긋난 항목만 버린다', () => {
    const card = parsePlace({
      visit_guide: guide({
        fees: [
          { audience: 'adult', amount_krw: -1 },
          { audience: 'adult', amount_krw: 2000 },
        ],
        accessibility: [
          { group: 'physical', facility: 'Bad Code', label: '주차', text: '2면' },
          { group: 'physical', facility: 'parking', label: '주차', text: '2면' },
        ],
      }),
    });
    expect(card.visit_guide?.fees).toEqual([{ audience: 'adult', amount_krw: 2000 }]);
    expect(card.visit_guide?.accessibility.map((item) => item.facility)).toEqual(['parking']);
  });

  it('영업 상태는 문자열로 받고(모르는 값 포함), 모양이 다르면 null — 필드가 없으면 없음', () => {
    expect(parsePlace({ operating_status: 'temporarily_closed' }).operating_status).toBe(
      'temporarily_closed',
    );
    expect(parsePlace({ operating_status: 'new_status' }).operating_status).toBe('new_status');
    expect(parsePlace({ operating_status: 7 }).operating_status).toBeNull();
    expect(parsePlace({}).operating_status).toBeUndefined();
    // 기준일 — YYYY-MM-DD만, 어긋나면 null.
    expect(parsePlace({ operating_status_as_of: '2026-11-21' }).operating_status_as_of).toBe(
      '2026-11-21',
    );
    expect(parsePlace({ operating_status_as_of: '어제' }).operating_status_as_of).toBeNull();
  });
});

it('새 자료 가운데 어긋난 칸만 빼고 나머지 상세는 보인다', () => {
  const section = { id: 'courses', title: '탐방코스', blocks: [{ rows: [{ title: '백운대' }] }] };
  const article = { headword: '불국사', text: '절이다.', citation: '한국학중앙연구원' };
  const parsed = FeatureDetailCardSchema.parse({
    ...placeCard(),
    picks: [{ title: '백년가게', line: '중소벤처기업부 선정' }, { title: 3 }],
    info_sections: [section, { id: 'broken' }],
    article,
    park_id: 'bukhansan',
  });
  expect(parsed).toMatchObject({ picks: [{ title: '백년가게' }], article, park_id: 'bukhansan' });
  expect(parsed.info_sections).toHaveLength(1);
  // 생략한 묶음 칸은 빈 목록으로 읽는다.
  expect(parsed.info_sections?.[0]).toMatchObject({ tone: 'plain', blocks: [{ facts: [] }] });
  // 옛 서버에는 칸이 없다.
  expect(FeatureDetailCardSchema.parse(placeCard()).info_sections).toBeUndefined();
  const broken = FeatureDetailCardSchema.parse({ ...placeCard(), article: { headword: '' } });
  expect(broken.kind === 'place' && broken.article).toBeNull();
});
