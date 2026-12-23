import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { FeatureDetailCard, VisitGuide as Guide } from '@pinvi/schemas';
import { FeatureDetailCardBody } from '@/components/map/FeatureDetailCardBody';
import { VisitGuide } from '@/components/map/VisitGuide';

const T = 'guide';

function guide(over: Partial<Guide> = {}): Guide {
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

describe('VisitGuide', () => {
  it('원천 문장을 줄바꿈 그대로 텍스트로 그리고 요금은 구조화 값을 적는다', () => {
    render(
      <VisitGuide
        guide={guide({
          usage_hours: '09:00~18:00\n(입장마감 17:00)',
          rest_days: '매주 월요일',
          fees: [
            { audience: 'adult', amount_krw: 2000 },
            { audience: 'youth', amount_krw: 1000 },
            { audience: 'child', amount_krw: 0 },
          ],
          fee_text: '<b>단체</b> 할인',
          parking: '가능',
        })}
        testId={T}
      />,
    );
    const hours = screen.getByTestId(`${T}-usage_hours`);
    expect(hours).toHaveTextContent('이용시간');
    const hoursText = within(hours).getByText(/09:00~18:00/);
    expect(hoursText.textContent).toBe('09:00~18:00\n(입장마감 17:00)');
    expect(hoursText.className).toContain('whitespace-pre-line');
    const fees = screen.getByTestId(`${T}-fees`);
    // 요금 원문이 함께 있으면 0원이 조건부일 수 있어 "무료"로 해석하지 않는다.
    expect(fees).toHaveTextContent('성인 2,000원 · 청소년 1,000원 · 어린이 0원');
    // HTML 꼴 문자열은 해석하지 않는다.
    expect(within(fees).getByText('<b>단체</b> 할인')).toBeInTheDocument();
    expect(fees.querySelector('b')).toBeNull();
    expect(screen.getByTestId(`${T}-attribution`)).toHaveTextContent('출처: 한국관광공사');
  });

  it('요금 원문이 없으면 0원을 무료로 적는다', () => {
    render(
      <VisitGuide
        guide={guide({
          fees: [
            { audience: 'adult', amount_krw: 2000 },
            { audience: 'youth', amount_krw: 1000 },
            { audience: 'child', amount_krw: 0 },
          ],
        })}
        testId={T}
      />,
    );
    expect(screen.getByTestId(`${T}-fees`)).toHaveTextContent(
      '성인 2,000원 · 청소년 1,000원 · 어린이 무료',
    );
  });

  it('펼치기 전에는 aria-controls가 없는 패널을 가리키지 않는다', () => {
    render(
      <VisitGuide
        guide={guide({
          accessibility: [{ group: 'hearing', facility: 'guide', label: '안내', text: '수어' }],
        })}
        testId={T}
      />,
    );
    const toggle = screen.getByTestId(`${T}-accessibility-toggle`);
    expect(toggle).not.toHaveAttribute('aria-controls');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-controls', screen.getByTestId(`${T}-accessibility`).id);
  });

  it('omit으로 준 이용시간·휴무는 그리지 않는다', () => {
    render(
      <VisitGuide
        guide={guide({ usage_hours: '09:00~18:00', rest_days: '월요일', parking: '가능' })}
        testId={T}
        omit={['usage_hours', 'rest_days']}
      />,
    );
    expect(screen.queryByTestId(`${T}-usage_hours`)).toBeNull();
    expect(screen.queryByTestId(`${T}-rest_days`)).toBeNull();
    expect(screen.getByTestId(`${T}-parking`)).toHaveTextContent('가능');
  });

  it('무장애 배지는 글자·아이콘이 있는 펼침 버튼이고 분류별로 보인다', () => {
    render(
      <VisitGuide
        guide={guide({
          accessibility: [
            { group: 'physical', facility: 'parking', label: '주차', text: '장애인 주차 2면' },
            { group: 'visual', facility: 'braile_block', label: '점자블록', text: '입구' },
          ],
        })}
        testId={T}
      />,
    );
    const toggle = screen.getByTestId(`${T}-accessibility-toggle`);
    expect(toggle).toHaveTextContent('무장애 안내');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId(`${T}-accessibility`)).toBeNull();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const region = screen.getByTestId(`${T}-accessibility`);
    expect(toggle).toHaveAttribute('aria-controls', region.id);
    expect(within(region).getByRole('region', { name: '지체장애' })).toHaveTextContent(
      '주차: 장애인 주차 2면',
    );
    expect(within(region).getByRole('region', { name: '시각장애' })).toHaveTextContent(
      '점자블록: 입구',
    );
    expect(screen.queryByTestId(`${T}-pet-toggle`)).toBeNull();
  });

  it('반려동물은 pet_note 표 줄로만 그리고 배지는 없다', () => {
    render(<VisitGuide guide={guide({ pet_note: '소형견 가능' })} testId={T} />);
    expect(screen.getByTestId(`${T}-pet_note`)).toHaveTextContent('소형견 가능');
    expect(screen.queryByTestId(`${T}-pet-toggle`)).toBeNull();
    expect(screen.queryByTestId(`${T}-badges`)).toBeNull();
  });

  it('기준일이 있으면 출처 줄에 적고, 보여 줄 것이 없으면 아무것도 그리지 않는다', () => {
    const { container, rerender } = render(
      <VisitGuide
        guide={guide({
          provider: 'krforest_recreation_forest',
          attribution: '공공데이터포털 전국휴양림표준데이터',
          reference_date: '2026-03-01',
          accommodation_available: true,
        })}
        testId={T}
      />,
    );
    expect(screen.getByTestId(`${T}-accommodation`)).toHaveTextContent('가능');
    expect(screen.getByTestId(`${T}-attribution`)).toHaveTextContent('기준일 2026-03-01');
    rerender(<VisitGuide guide={guide()} testId={T} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('FeatureDetailCardBody — 이용 안내', () => {
  function placeCard(visitGuide: Guide | null): Extract<FeatureDetailCard, { kind: 'place' }> {
    return {
      kind: 'place',
      feature_id: 'f1',
      name: '국립현대미술관',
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
      introduction: null,
      visit_guide: visitGuide,
      introduction_supplements: [],
    };
  }

  it('이용 안내 블록을 제목과 함께 그린다', () => {
    render(<FeatureDetailCardBody card={placeCard(guide({ inquiry: '02-0000-0000' }))} />);
    const section = screen.getByRole('region', { name: '이용 안내' });
    expect(
      within(section).getByTestId('feature-detail-card-body-visit-guide-inquiry'),
    ).toHaveTextContent('02-0000-0000');
  });

  it('같은 곳의 다른 자료가 준 안내는 출처를 나눠 이어 보인다(ADR-088)', () => {
    const forest = guide({
      provider: 'krforest_recreation_forest',
      attribution: '산림청',
      fee_text: '무료',
    });
    const tour = guide({ usage_hours: '09:00~18:00' });
    const unknown = { ...guide({ inquiry: '모르는 원천' }), provider: 'new_source' } as never;
    render(
      <FeatureDetailCardBody card={{ ...placeCard(forest), more_visit_guides: [tour, unknown] }} />,
    );
    const section = screen.getByRole('region', { name: '이용 안내' });
    const first = within(section).getByTestId('feature-detail-card-body-visit-guide');
    const second = within(section).getByTestId('feature-detail-card-body-visit-guide-2');
    expect(first).toHaveTextContent('무료');
    expect(first).toHaveTextContent('출처: 산림청');
    expect(second).toHaveTextContent('09:00~18:00');
    expect(second).toHaveTextContent('출처: 한국관광공사');
    expect(section).not.toHaveTextContent('모르는 원천');
  });

  it('출처뿐인 안내는 블록을 만들지 않는다', () => {
    render(<FeatureDetailCardBody card={placeCard(guide())} />);
    expect(screen.queryByTestId('feature-detail-card-body-visit-guide-section')).toBeNull();
  });

  it('고캠핑 휴장 장소는 분류 옆에 "현재 휴장" 배지, 휴무 줄은 원문 그대로(ADR-085)', () => {
    const camping = guide({
      provider: 'gocamping',
      attribution: '한국관광공사 고캠핑',
      rest_days: '현재 휴장 · 휴장기간 2026-12-01 ~ 2027-02-28',
    });
    const { rerender } = render(
      <FeatureDetailCardBody
        card={{
          ...placeCard(camping),
          category_label: '캠핑장',
          operating_status: 'temporarily_closed',
          operating_status_as_of: '2026-11-21',
        }}
      />,
    );
    const badge = screen.getByTestId('feature-detail-card-body-closed');
    expect(badge).toHaveTextContent('현재 휴장');
    // "현재"가 언제 기준인지(Map이 기록한 날) 배지 곁에.
    expect(badge).toHaveTextContent('2026-11-21 기준');
    expect(screen.getByTestId('feature-detail-card-body-visit-guide-rest_days')).toHaveTextContent(
      '현재 휴장 · 휴장기간 2026-12-01 ~ 2027-02-28',
    );
    expect(
      screen.getByTestId('feature-detail-card-body-visit-guide-attribution'),
    ).toHaveTextContent('출처: 한국관광공사 고캠핑');
    // 운영 중·모르는 값·필드 없음은 배지가 없다.
    for (const status of ['operating', 'closed_forever', null, undefined]) {
      rerender(
        <FeatureDetailCardBody
          card={{ ...placeCard(camping), category_label: '캠핑장', operating_status: status }}
        />,
      );
      expect(screen.queryByTestId('feature-detail-card-body-closed')).toBeNull();
    }
  });
});

describe('VisitGuide — 해수욕장 안내(ADR-085)', () => {
  function beach(over: Partial<NonNullable<Guide['beach']>> = {}): Guide {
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

  it('폭·길이(단위)·특징·관련 사이트(새 창)·비상연락처(tel)를 제목 있는 칸으로 그린다', () => {
    render(<VisitGuide guide={beach()} testId={T} />);
    // 이름 붙은 영역을 따로 두지 않고 제목 하나로 묶는다(같은 이름의 영역·제목 중복 낭독 없음 — 리뷰 D1).
    expect(screen.queryByRole('region', { name: '해수욕장 안내' })).toBeNull();
    const section = screen.getByTestId(`${T}-beach`);
    expect(within(section).getByRole('heading', { level: 4, name: '해수욕장 안내' })).toBeVisible();
    expect(within(section).getByTestId(`${T}-beach-characteristics`)).toHaveTextContent('특징모래');
    expect(within(section).getByTestId(`${T}-beach-width`)).toHaveTextContent('해변 폭60m');
    expect(within(section).getByTestId(`${T}-beach-length`)).toHaveTextContent(
      '해변 길이(총연장)1,800m',
    );
    const link = within(section).getByTestId(`${T}-beach-related-site-link`);
    expect(link).toHaveAttribute('href', 'http://www.gn.go.kr/tour');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link).toHaveAccessibleName(/^강릉 관광\s?\(새 창\)$/);
    // 원천이 단 이름과 목적지가 다를 수 있어 목적지 호스트를 함께 보인다.
    expect(within(section).getByTestId(`${T}-beach-related-site-host`)).toHaveTextContent(
      '(www.gn.go.kr)',
    );
    const contact = within(section).getByTestId(`${T}-beach-emergency_contact`);
    // 원문 그대로(보건지소 이름 포함), 전화번호만 tel 링크.
    expect(contact).toHaveTextContent('경포보건지소(033-640-4531)');
    expect(within(contact).getByTestId(`${T}-beach-tel`)).toHaveAttribute('href', 'tel:0336404531');
    expect(screen.getByTestId(`${T}-attribution`)).toHaveTextContent('출처: 해양수산부');
  });

  it('자리표시·0·위험한 링크는 칸에서 빠지고, 남는 것이 없으면 블록이 없다', () => {
    const { container, rerender } = render(
      <VisitGuide
        guide={beach({
          related_site_url: 'javascript:alert(1)',
          width_m: 0,
          characteristics: '없음',
        })}
        testId={T}
      />,
    );
    expect(screen.queryByTestId(`${T}-beach-related_site`)).toBeNull();
    expect(screen.queryByTestId(`${T}-beach-width`)).toBeNull();
    expect(screen.queryByTestId(`${T}-beach-characteristics`)).toBeNull();
    expect(screen.getByTestId(`${T}-beach-length`)).toBeInTheDocument();
    expect(container.querySelector('a[href^="javascript"]')).toBeNull();
    rerender(
      <VisitGuide
        guide={beach({
          characteristics: null,
          width_m: null,
          length_m: null,
          related_site_url: null,
          emergency_contact: '미상',
        })}
        testId={T}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('해수욕장 원천이 아니면 beach 값이 와도 그리지 않는다', () => {
    const { container } = render(
      <VisitGuide guide={{ ...beach(), provider: 'tourapi' }} testId={T} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
