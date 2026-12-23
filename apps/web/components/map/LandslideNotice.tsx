'use client';

import { ExternalLink } from '@/components/map/DetailLinks';
import { kstClock, kstDate } from '@/lib/airportInsights';
import { useLandslideNotice } from '@/lib/useLandslideNotice';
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

const SITE_URL = 'https://sansatai.forest.go.kr';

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
  if (answer.status === 'ok') return null;
  return (
    <section
      aria-label="산사태 예보"
      className={`flex flex-wrap items-center gap-x-2 text-xs text-muted ${className}`}
      data-testid="landslide-unknown"
    >
      <span className="inline-flex items-center gap-1">
        <CircleQuestionMark className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {answer.status === 'partial'
          ? '산사태 예보 일부를 읽지 못했습니다.'
          : '산사태 정보를 확인하지 못했습니다.'}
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
  const note = NOTES[answer.status];
  const source = ['산림청', answer.as_of && `${asOfTime(answer.as_of)} 기준`];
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
            <NoticeText notice={first} extra={source} />
            {note && <p className="mt-1 text-xs">{note}</p>}
          </div>
        </div>
        {rest.length > 0 && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setOpen(!open)}
            className="focus-ring -my-2 -mr-2 inline-flex min-h-11 shrink-0 items-center gap-0.5 rounded-sm px-2 text-xs font-semibold whitespace-nowrap"
          >
            {open ? '접기' : `외 ${rest.length}건`}
            <ChevronDown className={`h-4 w-4 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
        )}
      </div>
      {rest.length > 0 && (
        <div id={listId} hidden={!open} className="mt-2 border-t border-current/25 pt-2">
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

const NOTES: Record<LandslideNoticeResponse['status'], string | null> = {
  ok: null,
  partial: '읽지 못한 발령이 더 있을 수 있습니다.',
  stale: '그 뒤의 발령과 해제는 확인하지 못했습니다.',
  unknown: '그 뒤의 발령과 해제는 확인하지 못했습니다.',
};

function NoticeIcon({ level }: { level: Notice['level'] }) {
  const Icon = level === 'warning' ? AlertTriangle : CircleAlert;
  return <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />;
}

function NoticeText({ notice, extra = [] }: { notice: Notice; extra?: (string | null)[] }) {
  return (
    <>
      <p>
        <strong className="font-semibold">산사태 {notice.kind}</strong>{' '}
        <span className="break-keep">{notice.issuer} 발령</span>
      </p>
      <p className="text-xs">{[dayTime(notice.issued_at), ...extra].filter(Boolean).join(' · ')}</p>
    </>
  );
}

function SiteLink() {
  return (
    <ExternalLink
      url={SITE_URL}
      className="focus-ring -my-2.5 inline-flex min-h-11 items-center gap-1 rounded-sm text-xs [overflow-wrap:anywhere] underline underline-offset-3"
    >
      산사태정보시스템에서 보기
      <ExternalLinkIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
    </ExternalLink>
  );
}

/** 한국 시각 `7월 18일 09:10`. */
function dayTime(iso: string): string {
  const [, month, day] = kstDate(Date.parse(iso)).split('-').map(Number);
  return `${month}월 ${day}일 ${kstClock(iso)}`;
}

/** 오늘이면 시각만, 아니면 날짜도 적는다. */
function asOfTime(iso: string): string {
  return kstDate(Date.parse(iso)) === kstDate(Date.now()) ? kstClock(iso) : dayTime(iso);
}
