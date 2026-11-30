import { describe, expect, it } from 'vitest';
import { createVWorldStyle } from 'vworld-map-core';

import { getLegalDoc } from '@/lib/legalDocs';
import {
  EXTERNAL_PROVIDER_LABEL,
  TRANSPORT_ATTRIBUTION_LINES,
} from '@/lib/sourceAttributionLabels';
import { PROVIDER_LABELS as WEATHER_PROVIDER_LABELS } from '@/lib/weatherProviderLabels';
import {
  BEACH_GUIDE_TITLE,
  KTO_ORGANIZATION,
  KTO_SOURCE_SITES,
  PLACE_DETAIL_SOURCE_LABELS,
  TEMPORARILY_CLOSED_LABEL,
  WIKIPEDIA_EXCERPT_LABEL,
} from '@pinvi/domain';

// 데이터 출처 고지(정본 docs/legal/data-sources.md ↔ 웹 lib/legalDataSources.ts)와 **화면이 실제로 붙이는 출처 문구**를
// 대조한다(ADR-084 리뷰 M-2·A2). legalDocsSync는 정본과 웹이 서로 같은지만 봐서, 화면에 새 원천이 붙었는데 고지에
// 없거나 고지가 "아직 안 보인다"고 적어도 둘이 함께 틀리면 통과했다. 여기서는 화면 쪽 목록(원천 이름표·날씨 제공자·
// 외부 검색 출처·교통 출처 줄·지도 출처·위키백과 제목)에서 문구를 읽어, 고지 3절("지금 보여 주는 출처") 어느 항목의
// 표기 방법에 그 문구가 따옴표로("…" 또는 "출처: …") 적혀 있는지 본다. 화면 목록에 원천을 더하면 이 시험이 고지
// 갱신을 요구한다.

const doc = getLegalDoc('data-sources')!;
const shownSection = doc.sections.find((s) => s.heading.includes('지금 보여 주는 출처'));
const shownSources = shownSection?.sources ?? [];

function entryShowing(text: string) {
  return shownSources.find(
    (source) =>
      source.attribution.includes(`"${text}"`) || source.attribution.includes(`"출처: ${text}"`),
  );
}

// 웹·앱 지도(vworld-map-web·rn)가 쓰는 바탕 지도 style — 출처(attribution)를 MapLibre 출처 표시가 그린다.
const vworldStyle = createVWorldStyle('test-key', 'base');

const SCREEN_ATTRIBUTIONS: Record<string, readonly string[]> = {
  '장소 소개·이용 안내·영업 정보 출처 이름표(@pinvi/domain)': Object.values(
    PLACE_DETAIL_SOURCE_LABELS,
  ),
  '날씨 제공자(lib/weatherProviderLabels)': Object.values(WEATHER_PROVIDER_LABELS),
  '카카오·네이버 출처 표시(FeatureDetailCardBody)': Object.values(EXTERNAL_PROVIDER_LABEL),
  '교통 상세 출처(TransportDetailDialog)': TRANSPORT_ATTRIBUTION_LINES,
  '지도 출처(vworld-map-core style)': [
    ...new Set(Object.values(vworldStyle.sources).map((source) => source.attribution)),
  ],
  '위키백과 보조 소개 제목(@pinvi/domain)': [WIKIPEDIA_EXCERPT_LABEL],
};

describe('데이터 출처 고지 ↔ 화면이 붙이는 출처 문구', () => {
  it('고지 3절이 있고 출처 항목이 있다', () => {
    expect(shownSection).toBeDefined();
    expect(shownSources.length).toBeGreaterThan(0);
  });

  for (const [registry, texts] of Object.entries(SCREEN_ATTRIBUTIONS)) {
    it(`${registry}의 문구가 모두 3절 어느 항목의 표기 방법에 있다`, () => {
      expect(texts.length, registry).toBeGreaterThan(0);
      const missing = texts.filter((text) => entryShowing(text) === undefined);
      expect(missing, `${registry}: 고지 3절 표기 방법에 없는 화면 출처 문구`).toEqual([]);
    });
  }

  it('사진 출처표시의 누리집(ADR-085 imageCredit)이 고지 표기 방법과 원문 링크에 있다', () => {
    for (const site of Object.values(KTO_SOURCE_SITES)) {
      // 화면 문구 "출처: 한국관광공사, 포토코리아"(imageCreditText)와 같은 꼴이 표기 방법에, 누리집 주소가 원문 링크에.
      const shown = shownSources.find((source) =>
        source.attribution.includes(`출처: ${KTO_ORGANIZATION}, ${site.name}`),
      );
      expect(shown, site.name).toBeDefined();
      expect(
        shown!.links.map((link) => link.href),
        site.name,
      ).toContain(site.url);
    }
  });

  it('고캠핑 휴장 배지·해수욕장 안내 칸 제목이 그 원천 항목의 표기 방법·표시하는 정보에 있다', () => {
    const gocamping = shownSources.find((source) =>
      source.attribution.includes('"출처: 한국관광공사 고캠핑"'),
    );
    expect(gocamping?.attribution).toContain(TEMPORARILY_CLOSED_LABEL);
    expect(gocamping?.attribution).toContain('기준');
    const beach = shownSources.find((source) => source.attribution.includes('"출처: 해양수산부"'));
    expect(beach?.usage).toContain(`"${BEACH_GUIDE_TITLE}"`);
  });

  it('화면에 보이는 원천은 "보여 줄 예정" 같은 다른 절에 있지 않다(위키백과가 그랬다)', () => {
    const otherSources = doc.sections
      .filter((s) => s !== shownSection)
      .flatMap((s) => s.sources ?? []);
    expect(otherSources.map((s) => s.name)).toEqual([]);
    expect(entryShowing(WIKIPEDIA_EXCERPT_LABEL)?.name).toBe('위키백과');
    expect(entryShowing(WIKIPEDIA_EXCERPT_LABEL)?.status).toMatch(/^보여 주는 중/);
  });
});
