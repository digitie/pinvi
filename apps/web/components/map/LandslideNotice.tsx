'use client';

import { ExternalLink } from '@/components/map/DetailLinks';
import { useLandslideNotice } from '@/lib/useLandslideNotice';
import {
  LANDSLIDE_NOTES,
  LANDSLIDE_SITE_URL,
  landslideTimeLine,
  landslideUnknownText,
} from '@pinvi/domain';
import type {
  FeatureDetailCard,
  LandslideNotice as Notice,
  LandslideNoticeResponse,
} from '@pinvi/schemas';
import {
  AlertTriangle,
  ChevronDown,
  CircleAlert,
  CircleQuestionMark,
  ExternalLink as ExternalLinkIcon,
} from 'lucide-react';
import { useId, useState } from 'react';

/**
 * 장소의 시군구에 발효 중인 산사태 예보. 상세에서 스크롤되는 내용의 맨 위에 둔다.
 *
 * 끝까지 읽었고 발효 중인 것이 없을 때만 아무것도 보이지 않는다. 읽지 못했으면 그렇다고 적는다. 안전하다는 말은 쓰지 않는다.
 */
export function LandslideNotice({
  card,
  className = '',
}: {
  card: FeatureDetailCard | null;
  className?: string;
}) {
  const answer = useLandslideNotice(card?.landslide_notice_available ? card.feature_id : null);
  if (!answer) return null;
  const [first, ...rest] = answer.notices;
  if (first) {
    return <NoticeBox answer={answer} first={first} rest={rest} className={className} />;
  }
  const unknown = landslideUnknownText(answer.status);
  if (!unknown) return null;
  return (
    <section
      aria-label="산사태 예보"
      className={`flex flex-wrap items-center gap-x-2 text-xs text-muted ${className}`}
      data-testid="landslide-unknown"
    >
      <span className="inline-flex items-center gap-1">
        <CircleQuestionMark className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {unknown}
      </span>
      <SiteLink />
    </section>
  );
}

function NoticeBox({
  answer,
  first,
  rest,
  className,
}: {
  answer: LandslideNoticeResponse;
  first: Notice;
  rest: Notice[];
  className: string;
}) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const tone =
    first.level === 'warning' ? 'bg-error-bg text-error-text' : 'bg-warning-bg text-warning-text';
  const note = LANDSLIDE_NOTES[answer.status];
  return (
    <section
      aria-label="산사태 예보"
      className={`rounded-sm px-3 py-2 text-sm ${tone} ${className}`}
      data-testid="landslide-notice"
    >
      {/* 글자가 커서 자리가 모자라면 버튼이 아래로 내려간다. */}
      <div className="flex flex-wrap items-start justify-end gap-x-1.5">
        <div className="flex min-w-0 flex-1 basis-44 items-start gap-1.5">
          <NoticeIcon level={first.level} />
          <div className="min-w-0 flex-1">
            <NoticeText notice={first} asOf={answer.as_of} />
            {note && <p className="mt-1 text-xs">{note}</p>}
          </div>
        </div>
        {rest.length > 0 && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setOpen(!open)}
            className="focus-ring -my-2 -mr-2 inline-flex min-h-12 shrink-0 items-center gap-0.5 rounded-sm px-2 text-xs font-semibold whitespace-nowrap"
          >
            {open ? '접기' : `외 ${rest.length}건`}
            <ChevronDown className={`h-4 w-4 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
        )}
      </div>
      {rest.length > 0 && (
        <div id={listId} hidden={!open} className="mt-2 border-t border-hairline pt-2">
          <ul className="space-y-2">
            {rest.map((notice) => (
              <li key={`${notice.issuer}|${notice.kind}`} className="flex items-start gap-1.5">
                <NoticeIcon level={notice.level} />
                <div className="min-w-0 flex-1">
                  <NoticeText notice={notice} />
                </div>
              </li>
            ))}
          </ul>
          <SiteLink />
        </div>
      )}
    </section>
  );
}

function NoticeIcon({ level }: { level: Notice['level'] }) {
  const Icon = level === 'warning' ? AlertTriangle : CircleAlert;
  return <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />;
}

function NoticeText({ notice, asOf }: { notice: Notice; asOf?: string | null }) {
  return (
    <>
      <p>
        <strong className="font-semibold">산사태 {notice.kind}</strong>{' '}
        <span className="break-keep">{notice.issuer} 발령</span>
      </p>
      <p className="text-xs">{landslideTimeLine(notice, asOf)}</p>
    </>
  );
}

function SiteLink() {
  return (
    <ExternalLink
      url={LANDSLIDE_SITE_URL}
      className="focus-ring -my-2.5 inline-flex min-h-12 items-center gap-1 rounded-sm text-xs [overflow-wrap:anywhere] underline underline-offset-3"
    >
      산사태정보시스템에서 보기
      <ExternalLinkIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
    </ExternalLink>
  );
}
