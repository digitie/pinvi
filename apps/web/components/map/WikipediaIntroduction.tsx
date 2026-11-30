'use client';

import { WIKIPEDIA_EXCERPT_LABEL, introductionNeedsCollapse } from '@pinvi/domain';
import type { IntroductionSupplement } from '@pinvi/schemas';
import { ExternalLink } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';

const LINK_CLASS = 'text-ink underline underline-offset-2 hover:text-body';

function NewTabLink({
  href,
  testId,
  children,
}: {
  href: string;
  testId: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center gap-0.5 ${LINK_CLASS}`}
      data-testid={testId}
    >
      {children}
      <ExternalLink className="h-3 w-3" aria-hidden="true" />
      <span className="sr-only">(새 창)</span>
    </a>
  );
}

export interface WikipediaIntroductionProps {
  wikipedia: IntroductionSupplement;
  testId: string;
}

/**
 * 위키백과 소개(ADR-082 · Map ADR-131) — 원천 소개를 덮지 않는 보조 소개. 호출부는 `cardWikipedia()`가
 * 고른(표시 가능 판정을 통과한) 값만 넘긴다.
 *
 * - 제목 `위키백과 · 도입부 발췌`(`WIKIPEDIA_EXCERPT_LABEL`)는 실제 heading(`h3`)이다 — 두 컨테이너(지도 상세 카드
 *   대화상자·여행 장소 정보 패널) 모두 장소 이름이 `h2`이고, 카드의 `이용 안내` 구역도 `h3`이다.
 * - 본문은 위키백과 문서 도입부 원문 그대로다. 텍스트로만 그리고(`dangerouslySetInnerHTML` 금지) 다른 글과
 *   한 문단으로 합치지 않는다.
 * - CC BY-SA 4.0 의무: 본문과 함께 출처 문구(Map `attribution` 그대로 — 변경 표시 "문서 도입부 발췌(평문)" 포함)를
 *   **보여 준 판**(`revision_url`, `?oldid=`) 링크로, 라이선스 링크(`license_url`)를 늘 보인다. 공공누리 표시가 아니다.
 * - Map이 8,000자에서 잘랐으면(`truncated`) "위키백과에서 전체 읽기"로 문서 최신판(`source_url`)에 보낸다.
 */
export function WikipediaIntroduction({ wikipedia, testId }: WikipediaIntroductionProps) {
  const textId = useId();
  const [expanded, setExpanded] = useState(false);
  const collapsible = introductionNeedsCollapse(wikipedia.description);
  return (
    <div className="space-y-1.5" data-testid={testId} data-source={wikipedia.source}>
      <h3 className="text-xs font-semibold text-muted" data-testid={`${testId}-label`}>
        {WIKIPEDIA_EXCERPT_LABEL}
      </h3>
      <p
        id={textId}
        lang="ko"
        className={`whitespace-pre-line break-words text-sm text-body ${
          collapsible && !expanded ? 'line-clamp-4' : ''
        }`}
        data-testid={`${testId}-text`}
      >
        {wikipedia.description}
      </p>
      {collapsible && (
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          aria-controls={textId}
          className={`inline-flex min-h-11 items-center text-xs font-semibold ${LINK_CLASS}`}
          data-testid={`${testId}-toggle`}
        >
          {expanded ? '소개 접기' : '소개 더 보기'}
        </button>
      )}
      {wikipedia.truncated && (
        <p className="text-xs">
          <NewTabLink href={wikipedia.source_url} testId={`${testId}-read-more`}>
            위키백과에서 전체 읽기
          </NewTabLink>
        </p>
      )}
      <p className="text-xs text-muted" data-testid={`${testId}-attribution`}>
        출처:{' '}
        <NewTabLink href={wikipedia.revision_url} testId={`${testId}-source`}>
          {wikipedia.attribution}
        </NewTabLink>{' '}
        ·{' '}
        <NewTabLink href={wikipedia.license_url} testId={`${testId}-license`}>
          {`${wikipedia.license_label} 라이선스`}
        </NewTabLink>
      </p>
    </div>
  );
}
