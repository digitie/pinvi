import { Button } from '@/components/admin/ui/button';
import { NativeSelect } from '@/components/admin/ui/native-select';
import { NativeSelectOption } from '@/components/admin/ui/native-select-option';
import { FilterField } from '@/components/admin/filter-bar';
import type { AdminPoiSummary } from '@pinvi/schemas';
import Link from 'next/link';
import { ChevronRight, ExternalLink, X } from 'lucide-react';

const kinds = { map: '지도 장소', manual: '직접 등록', private: '개인 핀', external: '외부 장소' };
const states: Record<string, string> = {
  empty: '미조사',
  pending: '조사 중',
  ready: '공개',
  failed: '실패',
  review: '이전 미공개',
  hidden: '숨김',
  excluded: '자동 제외',
};
const fields = [
  { key: 'placeKind', label: '장소 구분', options: kinds },
  { key: 'aiStatus', label: 'AI 보강', options: states },
  {
    key: 'confidence',
    label: '신뢰도',
    options: { 1: '1점', 2: '2점', 3: '3점', 4: '4점', 5: '5점' },
  },
] as const;
export type Filters = { placeKind?: string; aiStatus?: string; confidence?: number };

export function ResearchFilters({
  value,
  change,
}: {
  value: Filters;
  change: (next: Filters) => void;
}) {
  return (
    <>
      {fields.map(({ key, label, options }) => (
        <FilterField key={key} label={label} htmlFor={key}>
          <NativeSelect
            id={key}
            value={value[key] ?? ''}
            onChange={(event) => {
              const selection = event.target.value;
              change({
                ...value,
                [key]: selection
                  ? key === 'confidence'
                    ? Number(selection)
                    : selection
                  : undefined,
              });
            }}
          >
            <NativeSelectOption value="">전체</NativeSelectOption>
            {Object.entries(options).map(([id, text]) => (
              <NativeSelectOption key={id} value={id}>
                {text}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FilterField>
      ))}
    </>
  );
}

export function KindLabel({ poi }: { poi: AdminPoiSummary }) {
  return <>{poi.research ? kinds[poi.research.kind] : '—'}</>;
}
export function Status({ poi }: { poi: AdminPoiSummary }) {
  const ai = poi.research;
  if (!ai) return <>—</>;
  const low = ai.confidence != null && ai.confidence <= 2;
  const style =
    low || ai.status === 'failed'
      ? 'bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-100'
      : ai.status === 'ready'
        ? 'bg-emerald-100 text-emerald-950 dark:bg-emerald-950 dark:text-emerald-100'
        : 'bg-surface-soft text-ink';
  return (
    <span
      className={
        'inline-flex whitespace-nowrap rounded-md px-2 py-1 text-xs font-semibold ' + style
      }
    >
      {states[ai.status] ?? '미확인'}
      {ai.confidence ? ' ' + ai.confidence + '/5' : ''}
    </span>
  );
}

function Source({ url, title }: { url: string; title: string }) {
  let link;
  try {
    link = new URL(url);
  } catch {
    return null;
  }
  if (link.protocol !== 'https:' || link.username || link.password) return null;
  return (
    <a
      href={link.href}
      rel="noopener noreferrer"
      target="_blank"
      className="block text-primary underline"
    >
      {title} <ExternalLink aria-hidden="true" className="inline size-3" />
    </a>
  );
}

export function PoiResearchPanel({ poi, close }: { poi: AdminPoiSummary; close: () => void }) {
  const ai = poi.research;
  const detail = '/admin/pois/' + poi.attachment_id;
  return (
    <aside
      aria-label="POI 요약"
      className="min-w-0 space-y-4 self-start rounded-xl border border-hairline bg-surface p-5 text-sm [overflow-wrap:anywhere]"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">{poi.feature_label || '이름 없는 장소'}</h2>
          {ai?.address && <p className="mt-1 text-muted">{ai.address}</p>}
        </div>
        <Button aria-label="요약 닫기" variant="ghost" size="icon" onClick={close}>
          <X aria-hidden="true" />
        </Button>
      </div>
      <dl className="grid grid-cols-[5rem_1fr] gap-2">
        <dt className="text-muted">여행</dt>
        <dd>
          <Link href={'/admin/trips/' + poi.trip_id} className="underline">
            {poi.trip_title}
          </Link>{' '}
          · {poi.day_index}일차
        </dd>
        <dt className="text-muted">소유자</dt>
        <dd>{poi.owner_email_masked}</dd>
        <dt className="text-muted">지도 연결</dt>
        <dd>
          {poi.feature_link_broken_at
            ? '끊김'
            : ai?.kind === 'external'
              ? '미연결'
              : ai?.kind === 'map'
                ? '정상'
                : '직접 등록'}
        </dd>
        <dt className="text-muted">현재 분류</dt>
        <dd>{ai?.category ?? '미지정'}</dd>
      </dl>
      <div className="flex items-center justify-between border-t border-hairline pt-4">
        <h3 className="font-bold">AI 추가 정보</h3>
        <Status poi={poi} />
      </div>
      <ResearchSummary poi={poi} />
      <div className="flex flex-wrap gap-2">
        {ai?.has_record && (
          <Link
            className="rounded-md bg-cta px-3 py-2 font-semibold text-on-primary"
            href={'/admin/ai-places?poi=' + poi.attachment_id}
          >
            보강 결과 보기
          </Link>
        )}
        <Link className="rounded-md border border-hairline px-3 py-2" href={detail}>
          연결 확인
        </Link>
      </div>
      <Link
        className="flex items-center justify-between border-t border-hairline pt-4"
        href={detail}
      >
        일정·비용 및 POI 관리 <ChevronRight className="size-4" aria-hidden="true" />
      </Link>
    </aside>
  );
}

function ResearchSummary({ poi }: { poi: AdminPoiSummary }) {
  const ai = poi.research;
  return (
    <>
      {ai?.kind === 'private' && (
        <p>개인 장소는 자동 조사하지 않습니다. 작성자가 직접 동의해야 합니다.</p>
      )}
      {ai?.reason && <p className="rounded-lg bg-surface-soft p-3 leading-relaxed">{ai.reason}</p>}
      {ai?.checked_at && (
        <p>
          확인일 · {new Date(ai.checked_at).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' })}
        </p>
      )}
      {ai && ai.source_count > 0 && (
        <details className="space-y-1">
          <summary className="cursor-pointer">출처 {ai.source_count}건</summary>
          {ai.sources.map((s) => (
            <Source key={s.url + s.title} {...s} />
          ))}
        </details>
      )}
    </>
  );
}
