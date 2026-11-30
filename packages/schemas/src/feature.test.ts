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
    expect(IntroductionSupplementSchema.safeParse(wiki({ title: ASTRAL.repeat(301) })).success).toBe(
      false,
    );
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
