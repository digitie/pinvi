import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { LEGAL_DOC_LINKS } from '@/lib/legalDocLinks';
import { getLegalDoc, LEGAL_DOC_TITLES, LEGAL_SLUGS } from '@/lib/legalDocs';

import { readLegalDoc, readLegalText } from './legalMarkdown';

// 법무 문서 정본(docs/legal/*.md)과 웹 게시본(lib/legalDocs.ts·lib/legalDataSources.ts)이 어긋나지 않게 한다.
// - 모든 문서: 정본 파일이 있고 버전·시행일 표기가 같다. 문서 목록은 docs/legal/README.md 표와 같다.
// - 개인정보 처리방침·이용약관: 절(조) 제목·순서가 같다. 본문은 웹에서 존댓말·문단으로 풀어 쓰므로 비교하지 않는다
//   (2026-06 초안은 웹에 처리방침 외부 전송 절이, draft-0.1 이용약관 웹 게시본은 10개 조 중 5개가 빠져 있었다).
// - 데이터 출처·라이선스 고지: 정본과 웹이 같은 존댓말 본문이라 요약·문단·참고 링크·출처 항목을 글자까지 맞춘다.

function expectSameVersionAndEffective(slug: string) {
  const md = readLegalDoc(`${slug}.md`);
  const web = getLegalDoc(slug);
  expect(md.version, `${slug}.md 버전 줄`).toBeDefined();
  expect(web?.version, slug).toBe(md.version);
  const mdUndecided = md.effective === undefined || md.effective.includes('미정');
  if (mdUndecided) {
    expect(web?.effectiveDate, slug).toBeNull();
  } else {
    expect(md.effective).toContain(web?.effectiveDate ?? '<null>');
  }
}

function expectNonEmptySections(slug: string) {
  for (const section of getLegalDoc(slug)?.sections ?? []) {
    expect(section.paragraphs.length, section.heading).toBeGreaterThan(0);
    for (const p of section.paragraphs) expect(p.trim().length, section.heading).toBeGreaterThan(0);
  }
}

describe('법무 문서 목록', () => {
  it('웹 문서마다 정본 파일이 있고 버전·시행일이 같다', () => {
    for (const slug of LEGAL_SLUGS) {
      expect(existsSync(join(__dirname, `../../../docs/legal/${slug}.md`)), slug).toBe(true);
      expectSameVersionAndEffective(slug);
    }
  });

  it('docs/legal/README.md 표의 웹 경로 목록이 웹 문서 목록과 같다', () => {
    const readme = readLegalText('README.md');
    const paths = [...readme.matchAll(/^\|.*\|\s*`\/legal\/([a-z-]+)`\s*\|$/gm)].map((m) => m[1]);
    expect(paths).toEqual(LEGAL_SLUGS);
  });

  it('colophon 라벨이 모든 문서에 있다', () => {
    for (const slug of LEGAL_SLUGS) expect(LEGAL_DOC_TITLES[slug], slug).toBeTruthy();
  });

  it('설정 화면용 가벼운 링크 목록(lib/legalDocLinks)이 문서 목록과 같은 slug·순서다', () => {
    expect(LEGAL_DOC_LINKS.map((link) => link.slug)).toEqual(LEGAL_SLUGS);
  });
});

describe('개인정보 처리방침 정본 ↔ 웹 게시본', () => {
  const md = readLegalDoc('privacy-policy.md');
  const web = getLegalDoc('privacy-policy');

  it('절 제목과 순서가 같다', () => {
    expect(md.headings.length).toBeGreaterThan(0);
    expect(web?.sections.map((s) => s.heading)).toEqual(md.headings);
  });

  it('모든 절에 본문이 있다', () => {
    expectNonEmptySections('privacy-policy');
  });

  it('정본이 보호책임자를 미정으로 두면 웹도 미정으로 둔다', () => {
    const cpoSection = web?.sections.find((s) => s.heading.includes('보호책임자'));
    expect(cpoSection).toBeDefined();
    const webUndecided = cpoSection!.paragraphs.some((p) => p.includes('(미정)'));
    expect(webUndecided).toBe(/^- 개인정보 보호책임자: \(미정\)$/m.test(md.text));
  });
});

describe('이용약관 정본 ↔ 웹 게시본', () => {
  const md = readLegalDoc('terms-of-service.md');
  const web = getLegalDoc('terms-of-service');

  it('조 제목과 순서가 같다', () => {
    expect(md.headings.length).toBeGreaterThan(0);
    expect(web?.sections.map((s) => s.heading)).toEqual(md.headings);
  });

  it('모든 조에 본문이 있다', () => {
    expectNonEmptySections('terms-of-service');
  });

  it('제3자 콘텐츠 조항이 정확성 비보증·위키백과·원 라이선스·출처 고지를 정본과 웹 모두에 담는다', () => {
    const heading = '제6조 (제3자 콘텐츠)';
    expect(md.headings).toContain(heading);
    const mdBody = md.sections.find((s) => s.heading === heading)!.paragraphs.join(' ');
    const webBody = web!.sections.find((s) => s.heading === heading)!.paragraphs.join(' ');
    for (const phrase of [
      '정확성',
      '위키백과',
      '누구나 편집할 수 있는',
      '원 라이선스',
      '데이터 출처·라이선스 고지',
    ]) {
      expect(mdBody, `정본 ${phrase}`).toContain(phrase);
      expect(webBody, `웹 ${phrase}`).toContain(phrase);
    }
    expect(mdBody).toContain('/legal/data-sources');
  });

  it('제3자 콘텐츠 면책(제10조)에 고의·중대한 과실 단서가 정본과 웹 모두 있고 정본에 검토 마커가 있다', () => {
    const heading = '제10조 (면책 및 책임의 한계)';
    const mdBody = md.sections.find((s) => s.heading === heading)!.paragraphs.join(' ');
    const webBody = web!.sections.find((s) => s.heading === heading)!.paragraphs.join(' ');
    expect(mdBody).toContain('고의 또는 중대한 과실');
    expect(webBody).toContain('고의 또는 중대한 과실');
    expect(mdBody).toContain('약관의 규제에 관한 법률');
  });
});

describe('데이터 출처·라이선스 고지 정본 ↔ 웹 게시본', () => {
  const md = readLegalDoc('data-sources.md');
  const web = getLegalDoc('data-sources')!;
  const mdSources = md.sections.flatMap((s) => s.sources);
  const webSources = web.sections.flatMap((s) => s.sources ?? []);

  it('요약 문단이 같다', () => {
    expect(md.summary).toHaveLength(1);
    expect(web.summary).toBe(md.summary[0]);
  });

  it('절 제목·문단·참고 링크가 글자까지 같다', () => {
    expect(md.sections.length).toBeGreaterThan(0);
    expect(
      web.sections.map((s) => ({
        heading: s.heading,
        paragraphs: s.paragraphs,
        links: s.links ?? [],
      })),
    ).toEqual(
      md.sections.map((s) => ({ heading: s.heading, paragraphs: s.paragraphs, links: s.links })),
    );
  });

  it('출처 목록(이름·순서·절)과 항목 여섯 칸·원문 링크가 글자까지 같다', () => {
    expect(mdSources.length).toBeGreaterThan(0);
    expect(web.sections.map((s) => s.sources ?? [])).toEqual(md.sections.map((s) => s.sources));
  });

  it('출처 이름은 겹치지 않고, 모든 출처에 https 원문 링크가 하나 이상 있다', () => {
    const names = webSources.map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
    for (const source of webSources) {
      expect(source.links.length, source.name).toBeGreaterThan(0);
      for (const link of source.links) {
        expect(link.href, source.name).toMatch(/^https:\/\//);
        expect(link.label.trim(), source.name).not.toBe('');
      }
    }
  });

  it('라이선스 미확인 표시([공개 전 확정])가 정본과 웹에서 같은 출처에 같은 수만큼 있다', () => {
    const marks = (sources: typeof webSources) =>
      sources.map((s) => [s.name, JSON.stringify(s).split('[공개 전 확정').length - 1]);
    expect(marks(webSources)).toEqual(marks(mdSources));
    expect(marks(webSources).some(([, n]) => Number(n) > 0)).toBe(true);
  });

  it('리뷰가 요구한 출처(위키백과 CC BY-SA 4.0, 공공누리 0~4유형, 국가유산 미확인)를 담는다', () => {
    const wikipedia = webSources.find((s) => s.name === '위키백과');
    expect(wikipedia?.license).toContain('CC BY-SA 4.0');
    expect(wikipedia?.links.map((l) => l.href)).toContain(
      'https://creativecommons.org/licenses/by-sa/4.0/deed.ko',
    );
    const kogl = web.sections.find((s) => s.heading.includes('공공누리'));
    expect(kogl?.links?.map((l) => l.href)).toEqual(
      [0, 1, 2, 3, 4].map((n) => `https://www.kogl.or.kr/info/licenseType${n}.do`),
    );
    expect(webSources.find((s) => s.name === '국가유산청')?.license).toContain('[공개 전 확정');
  });
});
