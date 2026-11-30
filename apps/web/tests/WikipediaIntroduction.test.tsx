import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type {
  FeatureDetailCard,
  IntroductionSupplement,
  SourceIntroduction as Intro,
} from '@pinvi/schemas';
import { FeatureDetailCardBody } from '@/components/map/FeatureDetailCardBody';
import { WikipediaIntroduction } from '@/components/map/WikipediaIntroduction';

const ARTICLE = 'https://ko.wikipedia.org/wiki/%EC%88%AD%EB%A1%80%EB%AC%B8';
const REVISION = 'https://ko.wikipedia.org/w/index.php?oldid=38000000';
const LICENSE = 'https://creativecommons.org/licenses/by-sa/4.0/deed.ko';
const ATTRIBUTION = "위키백과 '숭례문' 문서 도입부 발췌(평문) · CC BY-SA 4.0";
const T = 'wiki';

afterEach(cleanup);

function wiki(over: Partial<IntroductionSupplement> = {}): IntroductionSupplement {
  return {
    source: 'wikipedia',
    title: '숭례문',
    description: '숭례문은 서울의 성곽 남쪽 정문이다.',
    truncated: false,
    attribution: ATTRIBUTION,
    source_url: ARTICLE,
    revision_url: REVISION,
    license_kind: 'cc_by_sa_4_0',
    license_label: 'CC BY-SA 4.0',
    license_url: LICENSE,
    ...over,
  };
}

function intro(overview: string | null): Intro {
  return {
    provider: 'krheritage',
    attribution: '국가유산청, www.khs.go.kr',
    reference_date: null,
    overview,
    images: [],
    kogl_type: null,
    license_label: null,
    license_url: null,
  };
}

function placeCard(
  introduction: Intro | null,
  supplements: IntroductionSupplement[],
): Extract<FeatureDetailCard, { kind: 'place' }> {
  return {
    kind: 'place',
    feature_id: '01a1c43c-f414-77d4-8e4e-addb3b650f56',
    name: '숭례문',
    coord: null,
    category: null,
    category_label: null,
    address_line: '서울 중구 세종대로 40',
    marker_color: 'P-02',
    marker_icon: 'attraction',
    homepage_url: null,
    enrichment: [],
    degraded_providers: [],
    containing_areas: [],
    phone: null,
    business_hours: null,
    introduction,
    visit_guide: null,
    introduction_supplements: supplements,
  };
}

describe('WikipediaIntroduction', () => {
  it('본문과 함께 발췌 제목·출처 문구(보여 준 판 링크)·CC BY-SA 라이선스 링크를 늘 보인다', () => {
    render(<WikipediaIntroduction wikipedia={wiki()} testId={T} />);
    // 제목은 실제 heading이고, 문서 전체가 아니라 도입부 발췌임을 드러낸다.
    const heading = screen.getByRole('heading', { level: 3, name: '위키백과 · 도입부 발췌' });
    expect(heading).toHaveAttribute('data-testid', `${T}-label`);
    expect(screen.getByTestId(`${T}-text`)).toHaveTextContent(
      '숭례문은 서울의 성곽 남쪽 정문이다.',
    );
    // 출처 링크는 지금 보이는 글이 실린 판(`?oldid=`)이다 — 최신판 문서가 아니다.
    const source = screen.getByTestId(`${T}-source`);
    expect(source).toHaveAttribute('href', REVISION);
    expect(source).not.toHaveAttribute('href', ARTICLE);
    expect(source).toHaveAttribute('target', '_blank');
    expect(source).toHaveAttribute('rel', 'noopener noreferrer');
    // 링크 글자는 Map 출처 문구 그대로(변경 표시 "문서 도입부 발췌(평문)" 포함).
    expect(source).toHaveTextContent(ATTRIBUTION);
    const license = screen.getByTestId(`${T}-license`);
    expect(license).toHaveAttribute('href', LICENSE);
    expect(license).toHaveTextContent('CC BY-SA 4.0 라이선스');
    // 공공누리 표시가 아니다.
    expect(screen.getByTestId(T)).not.toHaveTextContent('공공누리');
    expect(screen.queryByTestId(`${T}-read-more`)).toBeNull();
  });

  it('본문은 텍스트로만 그린다(HTML로 해석하지 않는다)', () => {
    render(
      <WikipediaIntroduction wikipedia={wiki({ description: '<b>굵게</b> 아님' })} testId={T} />,
    );
    const text = screen.getByTestId(`${T}-text`);
    expect(text).toHaveTextContent('<b>굵게</b> 아님');
    expect(text.querySelector('b')).toBeNull();
  });

  it('긴 본문은 접고 펼치며, 잘린 본문의 "전체 읽기"만 문서 최신판으로 보낸다', () => {
    render(
      <WikipediaIntroduction
        wikipedia={wiki({ description: '가'.repeat(400), truncated: true })}
        testId={T}
      />,
    );
    const toggle = screen.getByTestId(`${T}-toggle`);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveTextContent('소개 접기');
    expect(screen.getByTestId(`${T}-read-more`)).toHaveAttribute('href', ARTICLE);
    // 출처는 그대로 보여 준 판.
    expect(screen.getByTestId(`${T}-source`)).toHaveAttribute('href', REVISION);
  });
});

describe('FeatureDetailCardBody — 위키백과 표시 규칙(ADR-082)', () => {
  const ID = 'feature-detail-card-body';

  it('원천 소개문이 없으면 위키백과를 소개 자리(주소 앞)에 둔다', () => {
    render(<FeatureDetailCardBody card={placeCard(null, [wiki()])} />);
    const block = screen.getByTestId(`${ID}-wikipedia`);
    expect(screen.queryByTestId(`${ID}-wikipedia-section`)).toBeNull();
    const address = screen.getByTestId(`${ID}-address`);
    expect(block.compareDocumentPosition(address) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(block).getByRole('heading', { level: 3 })).toHaveTextContent(
      '위키백과 · 도입부 발췌',
    );
  });

  it('원천 소개문이 있으면 원천 소개가 소개이고 위키백과는 별도 칸이다(한 문단으로 합치지 않는다)', () => {
    render(<FeatureDetailCardBody card={placeCard(intro('국가유산청 설명문'), [wiki()])} />);
    const source = screen.getByTestId(`${ID}-introduction-overview`);
    expect(source).toHaveTextContent('국가유산청 설명문');
    expect(source).not.toHaveTextContent('숭례문은');
    const section = screen.getByRole('region', { name: '위키백과' });
    expect(section).toHaveAttribute('data-testid', `${ID}-wikipedia-section`);
    // 구역 제목도 이용 안내 구역과 같은 h3다.
    expect(within(section).getByRole('heading', { level: 3 })).toHaveTextContent(
      '위키백과 · 도입부 발췌',
    );
    expect(within(section).getByTestId(`${ID}-wikipedia-text`)).toHaveTextContent('숭례문은');
    expect(within(section).getByTestId(`${ID}-wikipedia-source`)).toHaveAttribute(
      'href',
      REVISION,
    );
    expect(within(section).getByTestId(`${ID}-wikipedia-license`)).toHaveAttribute('href', LICENSE);
  });

  it('모르는 원천·라이선스 종류나 링크가 어긋나면 그리지 않는다(fail-closed)', () => {
    for (const bad of [
      wiki({ source: 'other' }),
      wiki({ license_kind: 'cc_by_4_0' }),
      wiki({ source_url: 'https://evil.example/wiki/x' }),
      wiki({ revision_url: ARTICLE }), // 판 영구 링크가 아니다 — 출처로 걸 수 없다
      wiki({ license_url: 'https://www.kogl.or.kr/info/licenseType1.do' }),
    ]) {
      render(<FeatureDetailCardBody card={placeCard(null, [bad])} />);
      expect(screen.queryByTestId(`${ID}-wikipedia`)).toBeNull();
      cleanup();
    }
  });
});
