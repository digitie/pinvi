import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';

import { LegalSectionContent } from '@/components/legal/LegalSectionContent';
import { getLegalDoc } from '@/lib/legalDocs';

describe('LegalSectionContent', () => {
  it('문단만 있는 절은 h2와 문단만 그린다(종전 법무 문서 모양)', () => {
    render(
      <LegalSectionContent
        index={0}
        section={{ heading: '제1조 (목적)', paragraphs: ['첫 문단입니다.', '둘째 문단입니다.'] }}
      />,
    );
    expect(screen.getByRole('heading', { level: 2, name: '제1조 (목적)' })).toBeTruthy();
    expect(screen.getByText('첫 문단입니다.')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('heading', { level: 3 })).toBeNull();
  });

  it('출처 항목은 h3·여섯 칸으로, 원문은 새 창 noopener noreferrer 링크로 그린다', () => {
    const doc = getLegalDoc('data-sources')!;
    const index = doc.sections.findIndex((s) => (s.sources ?? []).length > 0);
    const section = doc.sections[index]!;
    render(<LegalSectionContent index={index} section={section} />);

    const items = screen.getAllByTestId('legal-data-source');
    expect(items).toHaveLength(section.sources!.length);

    const first = section.sources![0]!;
    const item = items[0]!;
    expect(within(item).getByRole('heading', { level: 3, name: first.name })).toBeTruthy();
    const terms = within(item)
      .getAllByRole('term')
      .map((el) => el.textContent);
    expect(terms).toEqual(['상태', '제공기관', '표시하는 정보', '라이선스', '표기 방법', '원문']);
    expect(within(item).getByText(first.license)).toBeTruthy();

    const links = within(item).getAllByRole('link');
    expect(links).toHaveLength(first.links.length);
    links.forEach((link, i) => {
      expect(link.getAttribute('href')).toBe(first.links[i]!.href);
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
      // 접근 이름 = 목적지 이름 + 새 창 안내(아이콘은 aria-hidden).
      expect(link.textContent).toBe(`${first.links[i]!.label}(새 창)`);
    });
    expect(within(item).getByRole('list', { name: `${first.name} 원문 링크` })).toBeTruthy();
  });

  it('절 참고 링크(공공누리 유형 안내)도 같은 외부 링크 규칙을 따른다', () => {
    const doc = getLegalDoc('data-sources')!;
    const index = doc.sections.findIndex((s) => (s.links ?? []).length > 0);
    const section = doc.sections[index]!;
    render(<LegalSectionContent index={index} section={section} />);
    const list = screen.getByRole('list', { name: `${section.heading} 참고 링크` });
    const links = within(list).getAllByRole('link');
    expect(links.map((a) => a.getAttribute('href'))).toEqual(section.links!.map((l) => l.href));
    for (const link of links) expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });
});
