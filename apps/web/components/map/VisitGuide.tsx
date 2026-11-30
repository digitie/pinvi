'use client';

import {
  BEACH_GUIDE_TITLE,
  beachGuideView,
  groupAccessibility,
  hasAccessibilityBadge,
  sourceAttributionLine,
  visitGuideRows,
  withDisplayKeys,
  type BeachGuideRow,
  type BeachGuideView,
  type VisitGuideOmittable,
} from '@pinvi/domain';
import type { VisitGuide as VisitGuideData } from '@pinvi/schemas';
import { Accessibility, ChevronDown, ExternalLink, Phone } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';

const LINK_CLASS = 'text-ink underline underline-offset-2 hover:text-body';

/** 해수욕장 안내 한 줄의 값 — 관련 사이트는 새 창 링크, 비상연락처는 원문 그대로 두고 전화번호만 tel 링크. */
function BeachValue({ row, testId }: { row: BeachGuideRow; testId: string }) {
  if (row.key === 'related_site') {
    return (
      <>
        <a
          href={row.href}
          target="_blank"
          rel="noopener noreferrer"
          referrerPolicy="no-referrer"
          className={`inline-flex items-center gap-0.5 break-all ${LINK_CLASS}`}
          data-testid={`${testId}-beach-related-site-link`}
        >
          {row.text}
          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="sr-only">(새 창)</span>
        </a>
        {/* 원천이 단 이름과 목적지가 다를 수 있어 목적지 호스트를 함께 보인다(이름이 곧 호스트면 생략). */}
        {row.text !== row.host && (
          <span
            className="ml-1 break-all text-xs text-muted"
            data-testid={`${testId}-beach-related-site-host`}
          >
            ({row.host})
          </span>
        )}
      </>
    );
  }
  if (row.key === 'emergency_contact') {
    return (
      <>
        {withDisplayKeys(row.segments, (segment) => `${segment.kind}|${segment.text}`).map(
          ({ item: segment, key }) =>
            segment.kind === 'tel' ? (
              <a
                key={key}
                href={segment.href}
                className={`inline-flex items-center gap-0.5 ${LINK_CLASS}`}
                data-testid={`${testId}-beach-tel`}
              >
                <Phone className="h-3 w-3 shrink-0" aria-hidden="true" />
                {segment.text}
              </a>
            ) : (
              <span key={key}>{segment.text}</span>
            ),
        )}
      </>
    );
  }
  return <>{row.text}</>;
}

/** 이 컴포넌트 안 제목의 단계 — 놓인 자리의 바로 아래 단계(여행 패널 h2 아래 3, 상세 카드 h3 "이용 안내" 아래 4). */
export type VisitGuideHeadingLevel = 3 | 4;

function SubHeading({
  level,
  muted = false,
  children,
}: {
  level: VisitGuideHeadingLevel;
  muted?: boolean;
  children: ReactNode;
}) {
  const Tag = level === 3 ? 'h3' : 'h4';
  return (
    <Tag className={`text-xs font-semibold ${muted ? 'text-muted' : 'text-ink'}`}>{children}</Tag>
  );
}

/**
 * 해수욕장 안내(해양수산부 해수욕장정보) — 이용 안내 표와 같은 모양의 별도 칸(ADR-085). 제목 하나로 묶는다(이름 붙은
 * 영역을 따로 두지 않는다 — 같은 이름의 영역과 제목이 겹쳐 낭독되지 않게, 리뷰 D1).
 */
function BeachSection({
  view,
  testId,
  headingLevel,
}: {
  view: BeachGuideView;
  testId: string;
  headingLevel: VisitGuideHeadingLevel;
}) {
  return (
    <div className="space-y-1.5" data-testid={`${testId}-beach`}>
      <SubHeading level={headingLevel}>{BEACH_GUIDE_TITLE}</SubHeading>
      <dl className="space-y-1.5 text-sm">
        {view.rows.map((row) => (
          <div key={row.key} data-testid={`${testId}-beach-${row.key}`}>
            <dt className="text-xs font-semibold text-muted">{row.label}</dt>
            <dd className="whitespace-pre-line break-words text-body">
              <BeachValue row={row} testId={testId} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/**
 * 배지 겸 펼침 버튼 — 색만으로 뜻을 전하지 않도록 아이콘 + 글자 + 펼침 화살표를 함께 둔다.
 */
function BadgeToggle({
  icon,
  label,
  expanded,
  controls,
  onToggle,
  testId,
}: {
  icon: ReactNode;
  label: string;
  expanded: boolean;
  controls: string;
  onToggle: () => void;
  testId: string;
}) {
  return (
    <button
      type="button"
      aria-expanded={expanded}
      // 펼친 동안에만 패널이 있으므로 그때만 가리킨다(없는 id를 가리키지 않는다).
      aria-controls={expanded ? controls : undefined}
      onClick={onToggle}
      className={`inline-flex min-h-11 items-center gap-1 rounded-sm border px-2.5 text-xs font-semibold ${
        expanded
          ? 'border-ink bg-ink text-canvas'
          : 'border-hairline text-ink hover:bg-surface-soft'
      }`}
      data-testid={testId}
    >
      <span aria-hidden="true">{icon}</span>
      {label}
      <ChevronDown
        className={`h-3.5 w-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`}
        aria-hidden="true"
      />
    </button>
  );
}

export interface VisitGuideProps {
  guide: VisitGuideData;
  testId: string;
  /** 같은 화면의 영업 정보 항목이 이미 보이는 줄(이용시간·휴무) — 겹치지 않게 뺀다. */
  omit?: readonly VisitGuideOmittable[];
  /**
   * 안의 제목(해수욕장 안내·무장애 분류) 단계 — 놓인 자리 바로 아래 단계로 맞춘다(기본 4 = 상세 카드 h3 "이용 안내"
   * 아래, 여행 장소 패널은 h2 장소 이름 아래라 3 — 리뷰 D1).
   */
  headingLevel?: VisitGuideHeadingLevel;
}

/**
 * 이용 안내(Map visitor_info): 이용시간·휴무·요금·주차·예약·문의·교통·시설 등 원천 문장 그대로의 표 +
 * 무장애 배지(눌러 펼침) + 출처(+ 기준일). 모든 문장은 텍스트로만 그리고 줄바꿈을 보존한다.
 * 반려동물 동반 여부는 `pet_note` 표 줄 하나다(배지 없음 — Map이 반려동물 상세를 받지 않는다, Map ADR-126 개정
 * 2026-11-30). 해수욕장이면 `해수욕장 안내` 칸(폭·총연장·특징·관련 사이트·비상연락처)이 붙는다(ADR-085).
 */
export function VisitGuide({ guide, testId, omit, headingLevel = 4 }: VisitGuideProps) {
  const baseId = useId();
  const [open, setOpen] = useState(false);
  const rows = visitGuideRows(guide, { omit });
  const accessibility = hasAccessibilityBadge(guide) ? groupAccessibility(guide.accessibility) : [];
  const beach = beachGuideView(guide);
  if (rows.length === 0 && accessibility.length === 0 && !beach) return null;
  const accessibilityId = `${baseId}-accessibility`;
  return (
    <div className="space-y-2" data-testid={testId} data-provider={guide.provider}>
      {beach && <BeachSection view={beach} testId={testId} headingLevel={headingLevel} />}
      {rows.length > 0 && (
        <dl className="space-y-1.5 text-sm" data-testid={`${testId}-rows`}>
          {rows.map((row) => (
            <div key={row.key} data-testid={`${testId}-${row.key}`}>
              <dt className="text-xs font-semibold text-muted">{row.label}</dt>
              {withDisplayKeys(row.lines, (line) => line).map(({ item: line, key }) => (
                <dd key={key} className="whitespace-pre-line break-words text-body">
                  {line}
                </dd>
              ))}
            </div>
          ))}
        </dl>
      )}
      {accessibility.length > 0 && (
        <div className="flex flex-wrap gap-2" data-testid={`${testId}-badges`}>
          <BadgeToggle
            icon={<Accessibility className="h-4 w-4" />}
            label="무장애 안내"
            expanded={open}
            controls={accessibilityId}
            onToggle={() => setOpen((current) => !current)}
            testId={`${testId}-accessibility-toggle`}
          />
        </div>
      )}
      {open && accessibility.length > 0 && (
        <div
          id={accessibilityId}
          role="region"
          aria-label="무장애 안내"
          className="space-y-2 text-sm"
          data-testid={`${testId}-accessibility`}
        >
          {accessibility.map((view) => (
            <section key={view.group} aria-label={view.label}>
              <SubHeading level={headingLevel} muted>
                {view.label}
              </SubHeading>
              <ul className="space-y-0.5">
                {withDisplayKeys(view.items, (note) => `${note.facility}|${note.text}`).map(
                  ({ item, key }) => (
                    <li key={key} className="whitespace-pre-line break-words text-body">
                      <span className="font-semibold text-ink">{item.label}</span>: {item.text}
                    </li>
                  ),
                )}
              </ul>
            </section>
          ))}
        </div>
      )}
      <p className="text-xs text-muted" data-testid={`${testId}-attribution`}>
        {sourceAttributionLine(guide)}
      </p>
    </div>
  );
}
