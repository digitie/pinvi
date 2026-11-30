import { ExternalLink } from 'lucide-react';
import type { DataSourceEntry, LegalLink, LegalSection } from '@/lib/legalDocs';
import { withOccurrenceKeys } from '@/lib/occurrenceKeys';

/* 법무 문서 한 절 — 문단 + (데이터 출처 고지) 출처 항목·참고 링크.
 * 제목 단계는 h1(문서) > h2(절) > h3(출처)로 건너뛰지 않는다. 외부 링크는 새 창 + `rel="noopener noreferrer"`,
 * 링크 글자는 목적지 이름(“여기” 같은 말 없음)이고 새 창으로 열린다는 사실을 화면 낭독용으로 덧붙인다.
 * `<section>`에 이름을 붙이지 않는다 — 이름 붙은 section은 region 랜드마크가 되어 출처 23개가 랜드마크 목록을
 * 덮는다. 낭독 탐색은 제목(h2·h3)으로 한다.
 */

const LINK_CLASS =
  'focus-ring inline-flex min-h-11 items-center gap-1 rounded-sm text-ink underline decoration-hairline underline-offset-4 hover:decoration-ink';

/** 출처 항목의 글 칸 — 정본(docs/legal/data-sources.md)의 라벨과 같은 이름·순서. 원문 링크는 따로 그린다. */
const SOURCE_TEXT_FIELDS = [
  ['상태', 'status'],
  ['제공기관', 'provider'],
  ['표시하는 정보', 'usage'],
  ['라이선스', 'license'],
  ['표기 방법', 'attribution'],
] as const satisfies readonly (readonly [string, keyof DataSourceEntry])[];

export function ExternalLegalLink({ link }: { link: LegalLink }) {
  return (
    <a href={link.href} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
      {link.label}
      <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="sr-only">(새 창)</span>
    </a>
  );
}

function ExternalLinkList({ links, label }: { links: readonly LegalLink[]; label: string }) {
  return (
    // `list-none`이면 WebKit·VoiceOver가 목록 역할(과 aria-label)을 떨어뜨린다 — role을 일부러 밝혀 둔다.
    <ul role="list" aria-label={label} className="m-0 flex list-none flex-wrap gap-x-4 p-0">
      {withOccurrenceKeys(links, (link) => link.href).map(({ item, key }) => (
        <li key={key}>
          <ExternalLegalLink link={item} />
        </li>
      ))}
    </ul>
  );
}

function DataSourceItem({ source, headingId }: { source: DataSourceEntry; headingId: string }) {
  return (
    <section className="border-t border-hairline pt-4" data-testid="legal-data-source">
      <h3 id={headingId} className="text-base font-semibold text-ink">
        {source.name}
      </h3>
      <dl className="mt-2 space-y-2">
        {SOURCE_TEXT_FIELDS.map(([label, field]) => (
          <div key={field}>
            <dt className="text-sm font-semibold text-muted">{label}</dt>
            <dd className="m-0 text-base leading-relaxed text-body">{source[field]}</dd>
          </div>
        ))}
        <div>
          <dt className="text-sm font-semibold text-muted">원문</dt>
          <dd className="m-0">
            <ExternalLinkList links={source.links} label={`${source.name} 원문 링크`} />
          </dd>
        </div>
      </dl>
    </section>
  );
}

export function LegalSectionContent({ section, index }: { section: LegalSection; index: number }) {
  return (
    <section>
      <h2 id={`legal-section-${index}`} className="text-lg font-semibold text-ink">
        {section.heading}
      </h2>
      {withOccurrenceKeys(section.paragraphs, (paragraph) => paragraph).map(({ item: p, key }) => (
        <p key={key} className="mt-2 text-base leading-relaxed text-body">
          {p}
        </p>
      ))}
      {section.links && section.links.length > 0 && (
        <div className="mt-2">
          <ExternalLinkList links={section.links} label={`${section.heading} 참고 링크`} />
        </div>
      )}
      {section.sources && section.sources.length > 0 && (
        <div className="mt-4 space-y-4">
          {section.sources.map((source, sourceIndex) => (
            <DataSourceItem
              key={source.name}
              source={source}
              headingId={`legal-section-${index}-source-${sourceIndex}`}
            />
          ))}
        </div>
      )}
    </section>
  );
}
