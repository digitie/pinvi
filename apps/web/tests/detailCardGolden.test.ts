import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FeatureDetailCardSchema } from '@pinvi/schemas';
import {
  beachGuideView,
  cardIntroduction,
  cardTemporarilyClosed,
  cardVisitGuide,
  cardWikipedia,
  closureAsOfLabel,
  visibleIntroductionImages,
  visitGuideRows,
} from '@pinvi/domain';

/**
 * 서버 `build_detail_card` 출력(golden, `apps/api/tests/unit/test_visitor_info_projection.py`가 같은 파일을 서버
 * 투영과 대조한다)을 클라이언트 스키마로 읽는다 — 서버 응답과 클라이언트 스키마가 갈라지면 여기서 드러난다.
 */
interface RawCard {
  introduction: { images: unknown };
  visit_guide: unknown;
}

const golden: unknown[] = JSON.parse(
  readFileSync(join(__dirname, 'fixtures/detail-card-golden.json'), 'utf-8'),
);

describe('detail-card golden(서버 ↔ 클라이언트 스키마 정합)', () => {
  it('서버가 만든 place·축제 카드를 블록 손실 없이 읽는다', () => {
    const [place, festival, heritage] = golden.map((raw) => FeatureDetailCardSchema.parse(raw));
    expect(place?.kind).toBe('place');
    expect(festival?.kind).toBe('event');
    // 공공누리 유형 미확인 국가유산 이미지(내부 테스트 단계)도 블록 손실 없이 읽는다.
    expect(cardIntroduction(heritage)?.images).toEqual([]);
    expect(
      cardIntroduction(heritage)?.unverified_images?.map((i) => i.source_license_code),
    ).toEqual(['B/F', 'D/F']);
    // 블록 하나가 모양이 어긋나면 `.catch(null)`로 조용히 사라지므로, 사라지지 않았는지 따로 확인한다.
    expect(cardIntroduction(place)?.images).toHaveLength(2);
    expect(cardIntroduction(place)?.kogl_type).toBe(3);
    expect(cardVisitGuide(place)?.accessibility.length).toBeGreaterThan(0);
    expect(cardVisitGuide(place)?.pet_note).toBe('불가');
    expect(visitGuideRows(cardVisitGuide(place)!).map((row) => row.key)).toContain('fees');
    expect(cardIntroduction(festival)?.overview).toBe('벚꽃이 피는 봄 축제');
    // 위키백과 보조 소개(ADR-082)도 서버 모양 그대로 읽혀 표시 가능 판정을 통과한다(출처 = 보여 준 판).
    expect(cardWikipedia(place)?.attribution).toBe(
      "위키백과 '산막이옛길' 문서 도입부 발췌(평문) · CC BY-SA 4.0",
    );
    expect(cardWikipedia(place)?.revision_url).toBe(
      'https://ko.wikipedia.org/w/index.php?oldid=123',
    );
  });

  it('2차 원천(관광사진·고캠핑·해수욕장, ADR-085) 카드를 블록 손실 없이 읽는다', () => {
    const [, , , gallery, camping, beach] = golden.map((raw) => FeatureDetailCardSchema.parse(raw));
    const galleryIntro = cardIntroduction(gallery);
    expect(galleryIntro?.provider).toBe('tourapi_photo_gallery');
    expect(
      galleryIntro?.images.map((image) => [image.title, image.author, image.attribution]),
    ).toEqual([['경복궁 근정전', '김지호', '한국관광공사']]);
    expect(visibleIntroductionImages(galleryIntro!, new Set())).toHaveLength(1);
    expect(cardTemporarilyClosed(camping)).toBe(true);
    expect(closureAsOfLabel(camping)).toBe('2026-11-21 기준');
    expect(cardVisitGuide(camping)?.rest_days).toContain('현재 휴장');
    const beachView = beachGuideView(cardVisitGuide(beach));
    expect(beachView?.rows.map((row) => row.key)).toEqual([
      'characteristics',
      'width',
      'length',
      'related_site',
      'emergency_contact',
    ]);
  });

  it('공항·역 카드(ADR-086)의 transport 조회 키와 원천 직결 가능 여부를 읽는다', () => {
    const [, , , , , , airport, station] = golden.map((raw) => FeatureDetailCardSchema.parse(raw));
    if (airport?.kind !== 'place' || station?.kind !== 'place') throw new Error('place 카드여야 한다');
    expect(airport.transport_ref).toEqual({ kind: 'airport', iata_code: 'GMP', icao_code: 'RKSS' });
    expect(airport.airport_insights_available).toBe(true);
    expect(airport.station_timetable_available).toBe(false);
    expect(station.transport_ref?.kind).toBe('rail_station');
    const lines = station.transport_ref?.kind === 'rail_station' ? station.transport_ref.lines : [];
    expect(lines.map((line) => [line.identity_key, line.timetable_supported])).toEqual([
      ['kric_general_portal:NAT010000', false],
      ['서울교통공사|1호선|133|서울역', true],
    ]);
    expect(station.station_timetable_available).toBe(true);
    // 다른 place 카드(공항·역이 아님)는 조회 키가 null이다.
    const [place] = golden.map((raw) => FeatureDetailCardSchema.parse(raw));
    expect(place?.kind === 'place' && place.transport_ref).toBeNull();
  });

  it('위키백과 항목 하나가 어긋나도 그 항목만 빠지고 나머지는 남는다', () => {
    const raw = structuredClone(golden[0]) as { introduction_supplements: unknown[] };
    const good = raw.introduction_supplements[0];
    raw.introduction_supplements = [{ source: 'wikipedia', title: 42 }, good];
    const card = FeatureDetailCardSchema.parse(raw);
    expect(card.kind === 'place' && card.introduction_supplements).toHaveLength(1);
    expect(cardWikipedia(card)?.title).toBe('산막이옛길');
    expect(card.name).toBe('산막이옛길');
  });

  it('모르는 원천·공공누리 유형·분류가 와도 카드 전체를 버리지 않는다', () => {
    const raw = structuredClone(golden[0]) as {
      introduction: { provider: string; images: { kogl_type: number }[] };
      visit_guide: { accessibility: unknown[]; fees: unknown[] };
    };
    raw.introduction.provider = 'new_source';
    raw.introduction.images[0]!.kogl_type = 9;
    raw.visit_guide.accessibility.push({
      group: 'elderly',
      facility: 'bench',
      label: '쉼터',
      text: '있음',
    });
    raw.visit_guide.fees.push({ audience: 'senior', amount_krw: 0 });
    const card = FeatureDetailCardSchema.parse(raw);
    expect(card.kind).toBe('place');
    // 모르는 원천은 화면에 보이지 않는다(출처 표시 조건을 모른다).
    expect(cardIntroduction(card)).toBeNull();
    const guide = cardVisitGuide(card)!;
    expect(guide.accessibility).toHaveLength(raw.visit_guide.accessibility.length);
    expect(visitGuideRows(guide).find((row) => row.key === 'fees')?.lines[0]).not.toContain(
      'senior',
    );
  });

  it('블록 모양이 깨지면 그 블록만 null이다', () => {
    const raw = structuredClone(golden[0]) as RawCard;
    raw.visit_guide = { provider: 'tourapi' };
    raw.introduction.images = 'broken';
    const card = FeatureDetailCardSchema.parse(raw);
    expect(card.kind === 'place' && card.visit_guide).toBeNull();
    expect(card.kind === 'place' && card.introduction).toBeNull();
    expect(card.name).toBe('산막이옛길');
  });
});
