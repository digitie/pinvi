'use client';

import { QuestionManager } from './QuestionManager';
import { BookOpen } from 'lucide-react';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { AdminPage } from '@/components/admin/AdminPage';
import { Button } from '@/components/admin/ui/button';
import { Input } from '@/components/admin/ui/input';
import { apiClient } from '@/lib/admin-api';
import { adminErrorText } from '@/lib/errorText';

const documentSchema = z.record(z.string(), z.unknown());
const rowSchema = z.object({
  allowed_actions: z.array(z.string()).catch([]),
  original_code: z.string().nullish(),
  effective_code: z.string().nullish(),
  locked_code: z.string().nullish(),
  is_private: z.boolean().optional(),
  can_undo_classification: z.boolean().optional(),
  feature_id: z.string(),
  name: z.string(),
  address: z.string(),
  revision: z.number(),
  status: z.string(),
  conflicts: z.array(z.string()).default([]),
  data: documentSchema.nullable(),
  candidate: documentSchema.nullable(),
  hidden: z.boolean(),
  updated_at: z.string(),
  next_auto_at: z.string().nullable(),
  error: z.string().nullable(),
  history: z.array(
    z.object({
      revision: z.number(),
      action: z.string(),
      created_at: z.string(),
      reason: z.string(),
    }),
  ),
});
type Row = z.infer<typeof rowSchema>;
const listSchema = z.object({
  can_manage_questions: z.boolean().default(false),
  classification_options: z.record(z.string(), z.string()).default({}),
  items: z.array(rowSchema),
  total: z.number(),
});
const fields = {
  homepage: '공식 홈페이지',
  notices: '휴무·공지',
  visit: '방문 정보',
  reservations: '예약',
  menus: '메뉴',
  family: '아이 동반',
  reviews: '후기',
  tips: '알아두면 좋은 점',
  exhibitions: '전시·행사',
  photos: '사진',
  sources: '출처',
};
const actions = {
  refresh: '다시 조사',
  publish: '선택 반영',
  edit: '내용 수정',
  hide: '숨기기',
  show: '다시 표시',
  restore: '이전 판 복원',
  reject: '후보 반려',
  lock_classification: '분류 고정',
  unlock_classification: '분류 고정 해제',
  undo_classification: '자동 교정 취소',
};
type Action = keyof typeof actions;
const statuses: Record<string, string> = {
  empty: '미조사',
  pending: '조사 중',
  ready: '공개 중',
  failed: '실패',
  review: '이전 버전 미공개 자료',
  hidden: '숨김',
};
const limit = 20;
const endpoint = '/admin/ai-places';
const date = (value: string) => new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
const format = (value: unknown) => JSON.stringify(value, null, 2);

const evidence = z.object({ id: z.string(), title: z.string(), url: z.string() });
function factPeriod(fact: Record<string, unknown>, day: string) {
  const start = typeof fact.start_date === 'string' ? fact.start_date : '';
  const end = typeof fact.end_date === 'string' ? fact.end_date : '';
  if (!day || (!start && !end)) return null;
  if (start && day < start) return '시작 전';
  if (end && day > end) return '종료';
  return start && end ? '기간 내' : '기간 확인 필요';
}
function Fact({ value, sources, day }: { value: unknown; sources: unknown; day: string }) {
  const parsed = documentSchema.safeParse(value);
  if (!parsed.success) return <span>{String(value ?? '—')}</span>;
  const fact = parsed.data;
  const ids = Array.isArray(fact.source_ids) ? fact.source_ids : [fact.source_id];
  const wanted = new Set(ids);
  const links = z
    .array(evidence)
    .catch([])
    .parse(sources)
    .filter((source) => wanted.has(source.id));
  const period = factPeriod(fact, day);
  const linked = new Set(links.map((link) => link.id));
  return (
    <div className="space-y-1 py-2">
      {period && <strong>{period}</strong>}
      {Object.entries(fact).map(([key, item]) => {
        if (item == null || key === 'source_ids' || key === 'source_id') return null;
        if (
          typeof item === 'string' &&
          ['url', 'booking_url'].includes(key) &&
          /^https:\/\//i.test(item) &&
          URL.canParse(item)
        ) {
          const url = new URL(item);
          if (!url.username && !url.password)
            return (
              <a
                key={key}
                className="block underline"
                href={url.href}
                target="_blank"
                rel="noopener noreferrer"
              >
                {key === 'booking_url' ? '예매 · ' : ''}
                {url.hostname}
                {url.pathname}
                {url.search}
                {url.hash} ↗
              </a>
            );
        }
        if (key === 'opening_hours') {
          return (
            <details key={key}>
              <summary>운영시간 원본</summary>
              <pre className="whitespace-pre-wrap break-all text-xs">{format(item)}</pre>
            </details>
          );
        }
        return (
          <p key={key}>
            <span className="text-xs text-muted">{labels[key] ?? key} </span>
            {key === 'price_krw' && typeof item === 'number'
              ? item.toLocaleString('ko-KR') + '원'
              : typeof item === 'boolean'
                ? item
                  ? '예'
                  : '아니요'
                : Array.isArray(item)
                  ? item.map(String).join(', ')
                  : String(item)}
          </p>
        );
      })}
      {links.map(
        (source) =>
          /^https:\/\//i.test(source.url) && (
            <a
              key={source.id}
              className="inline-grid size-11 place-items-center rounded-md text-primary"
              title={source.title}
              aria-label={'근거 · ' + source.title}
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              <BookOpen size={18} aria-hidden="true" />
            </a>
          ),
      )}
      {ids
        .filter((id) => id != null && !linked.has(id))
        .map((id) => (
          <p key={String(id)}>근거 확인 필요 · {String(id)}</p>
        ))}
    </div>
  );
}
const labels: Record<string, string> = {
  code: '분류 코드',
  label: '유형',
  reason: '판단 근거',
  confidence: '신뢰도',
  applied: '자동 교정 적용',
  identity_match: '같은 지점 확인',
  official: '공식 근거 확인',
  title: '제목',
  scope: '범위',
  operator: '운영 주체',
  name: '이름',
  price_krw: '가격',
  featured: '대표 메뉴',
  hours: '운영시간',
  closed_days: '휴무',
  break_time: '휴게 시간',
  last_order: '마지막 주문',
  admission: '입장료',
  parking: '주차',
  last_entry: '입장 마감',
  start_date: '시작',
  end_date: '종료',
  text: '내용',
  target: '예약 대상',
  status: '예약 여부',
  deadline: '마감',
  method: '방법',
  notes: '참고',
  description: '설명',
  venue: '장소',
  artists: '작가',
  age: '연령',
  duration: '소요 시간',
  permanent: '상설',
  photo_ids: '사진',
  menu_id: '메뉴',
  alt: '사진 설명',
  kind: '유형',
};
function Rating({ row }: { row: Row }) {
  const n = row.data?.confidence;
  if (!row.data) return null;
  return (
    <span className="block text-sm font-medium">
      AI 신뢰도{' '}
      {typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 5 ? n + '/5' : '미평가'}
    </span>
  );
}

function Comparison({ row }: { row: Row }) {
  const [day, setDay] = useState('');
  return (
    <div className="divide-y rounded-md border">
      <label className="block p-3">
        관람일 예시 <input type="date" value={day} onChange={(e) => setDay(e.target.value)} />{' '}
        <small>공지와 전시의 날짜 범위만 비교합니다.</small>
      </label>
      <div className="grid grid-cols-2 gap-3 p-3 font-semibold">
        <span>현재 AI 정보 · v{row.revision}</span>
        {row.candidate && <span>이전 버전 미공개 자료</span>}
      </div>
      <div className="px-3 py-2">
        <Rating row={row} />
        <small>5점이 가장 높습니다.</small>
        {!!row.conflicts.length && (
          <p>
            기존 자료와 다른 항목 ·{' '}
            {row.conflicts.map((key) => fields[key as keyof typeof fields] ?? key).join(', ')}
          </p>
        )}
      </div>
      {Object.entries({
        category: '분류',
        classification: 'AI 분류 판단',
        checked_at: '확인일',
        ...fields,
      }).map(([key, label]) => {
        const current = row.data?.[key],
          candidate = row.candidate?.[key];
        if (current == null && candidate == null) return null;
        const change = !row.candidate
          ? ''
          : candidate == null
            ? '후보에 없음'
            : current == null
              ? '추가'
              : format(current) !== format(candidate)
                ? '변경'
                : '동일';
        return (
          <details
            key={key}
            open={
              (!!day && ['notices', 'exhibitions'].includes(key)) || (!!change && change !== '동일')
            }
          >
            <summary className="cursor-pointer p-3 font-medium">
              {label} <span className="text-xs text-muted">{change}</span>
            </summary>
            <div className={row.candidate ? 'grid sm:grid-cols-2 gap-3 px-3 pb-3' : 'px-3 pb-3'}>
              {(row.candidate ? [current, candidate] : [current]).map((value, i) => (
                <div key={i === 0 ? 'current' : 'candidate'} className="min-w-0">
                  <span className="sm:hidden">{i === 0 ? '현재' : '후보'}</span>
                  {Array.isArray(value) ? (
                    value.length ? (
                      <ol className="divide-y">
                        {value.map((item) => (
                          <li key={format(item)}>
                            <Fact
                              value={item}
                              day={day}
                              sources={(i === 0 ? row.data : row.candidate)?.sources}
                            />
                          </li>
                        ))}
                      </ol>
                    ) : (
                      '항목 없음'
                    )
                  ) : key === 'checked_at' && typeof value === 'string' ? (
                    date(value)
                  ) : (
                    <Fact
                      value={value}
                      day={day}
                      sources={(i === 0 ? row.data : row.candidate)?.sources}
                    />
                  )}
                </div>
              ))}
            </div>
          </details>
        );
      })}
    </div>
  );
}

function ReviewFields({
  row,
  action,
  selected,
  setSelected,
}: {
  row: Row;
  action: 'publish' | 'refresh';
  selected: string[];
  setSelected: (keys: string[]) => void;
}) {
  const category = row.data?.category ?? row.candidate?.category;
  const selectedFields = new Set(selected);
  return (
    <>
      {action === 'publish' && (
        <p>
          선택한 분야만 공개하고 나머지 후보는 폐기합니다. 사진과 출처는 관련 항목에 함께
          반영됩니다.
        </p>
      )}
      {action === 'refresh' && (
        <p>선택한 분야를 다시 조사하면 비용이 발생할 수 있습니다. 이전 요청과 비용을 확인하세요.</p>
      )}
      <fieldset className="flex flex-wrap gap-3">
        <legend>대상 분야</legend>
        {Object.entries(fields)
          .filter(
            ([key]) =>
              !(category === 'general' && (key === 'menus' || key === 'exhibitions')) &&
              key !== 'photos' &&
              key !== 'sources' &&
              !(key === 'menus' && (category === 'museum' || category === 'gallery')) &&
              !(key === 'exhibitions' && (category === 'restaurant' || category === 'cafe')),
          )
          .filter(([key]) => action === 'refresh' || row.candidate?.[key] != null)
          .map(([key, label]) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={selectedFields.has(key)}
                onChange={(e) =>
                  setSelected(
                    e.target.checked ? [...selected, key] : selected.filter((k) => k !== key),
                  )
                }
              />{' '}
              {label}
            </label>
          ))}
      </fieldset>
    </>
  );
}

function reviewParameters(
  action: Action,
  selected: string[],
  restore: string,
  code: string,
  options: Record<string, string>,
): Record<string, unknown> | null {
  switch (action) {
    case 'refresh':
    case 'publish':
      return selected.length ? { fields: selected } : null;
    case 'lock_classification':
      return options[code] ? { code } : null;
    case 'restore':
      return restore ? { restore_revision: Number(restore) } : null;
    default:
      return {};
  }
}

function ReviewForm({
  row,
  options,
  action,
  busy,
  apply,
  previous,
  cancel,
}: {
  row: Row;
  options: Record<string, string>;
  action: Action;
  busy: boolean;
  apply: (payload: Record<string, unknown>) => void;
  previous: number[];
  cancel: () => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [reason, setReason] = useState('');
  const [draft, setDraft] = useState(() => format(row.data));
  const [restore, setRestore] = useState('');
  const [code, setCode] = useState(row.locked_code ?? row.effective_code ?? '');
  const [invalid, setInvalid] = useState(false);
  const selectingFields = action === 'refresh' || action === 'publish';
  const parameters = reviewParameters(action, selected, restore, code, options);
  const disabled = busy || !reason.trim() || !parameters;

  return (
    <form
      className="space-y-3 rounded-md border p-4"
      action={() => {
        if (disabled) return;
        const payload: Record<string, unknown> = {
          ...parameters,
          action,
          revision: row.revision,
          reason: reason.trim(),
        };
        if (action === 'edit') {
          try {
            payload.data = documentSchema.parse(JSON.parse(draft));
          } catch {
            setInvalid(true);
            return;
          }
        }
        apply(payload);
      }}
    >
      <h3 className="font-semibold">
        {row.name} · {actions[action]} · v{row.revision}
      </h3>
      {action === 'lock_classification' && (
        <label>
          고정할 분류
          <select
            className="block max-w-full rounded border p-2"
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
          >
            <option value="">분류 선택</option>
            {Object.entries(options).map(([id, name]) => (
              <option key={id} value={id}>
                {name} · {id}
              </option>
            ))}
          </select>
          <small>고정을 해제하기 전까지 AI가 적용 분류를 바꿀 수 없습니다.</small>
        </label>
      )}
      {action === 'unlock_classification' && <p>다음 조사부터 AI 자동 교정을 허용합니다.</p>}
      {action === 'undo_classification' && <p>직전 자동 교정 전의 분류로 되돌립니다.</p>}
      {selectingFields && (
        <ReviewFields action={action} row={row} selected={selected} setSelected={setSelected} />
      )}
      {action === 'edit' && (
        <label className="block">
          공개본 수정 (JSON, 재조사 없음)
          <textarea
            className="block w-full rounded border p-2 font-mono text-xs"
            rows={16}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              setInvalid(false);
            }}
          />
        </label>
      )}
      {invalid && <p role="alert">올바른 JSON 객체를 입력하세요.</p>}
      {action === 'restore' && (
        <label>
          복원할 판{' '}
          <select required value={restore} onChange={(e) => setRestore(e.target.value)}>
            <option value="">선택</option>
            {previous.map((v) => (
              <option key={v} value={v}>
                v{v}
              </option>
            ))}
          </select>
        </label>
      )}
      <Input
        required
        maxLength={500}
        aria-label="처리 사유"
        placeholder="처리 사유"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <div className="flex gap-2">
        <Button type="submit" disabled={disabled}>
          {actions[action]} 확인
        </Button>
        <Button type="button" variant="outline" onClick={() => cancel()}>
          취소
        </Button>
      </div>
    </form>
  );
}

function reviewActions(row: Row, options: Record<string, string>) {
  const available: Action[] = row.candidate || row.is_private ? [] : ['refresh'];
  if (Object.keys(options).length) available.push('lock_classification');
  if (row.locked_code) available.push('unlock_classification');
  if (row.can_undo_classification && !row.locked_code) available.push('undo_classification');
  if (row.candidate) available.push('publish', 'reject');
  if (row.data) available.push('edit');
  available.push(row.hidden ? 'show' : 'hide');
  const previous = [
    ...new Set(row.history.map((h) => h.revision).filter((v) => v > 0 && v < row.revision)),
  ];
  if (previous.length) available.push('restore');
  const allowed = new Set(row.allowed_actions);
  const permitted = available.filter(
    (key) => allowed.has(key) && (row.status !== 'pending' || key === 'hide' || key === 'show'),
  );
  return { previous, permitted };
}

function Review({
  row,
  options,
  busy,
  apply,
}: {
  row: Row;
  options: Record<string, string>;
  busy: boolean;
  apply: (payload: Record<string, unknown>) => void;
}) {
  const [requested, setAction] = useState<Action | null>(null);
  const { previous, permitted } = reviewActions(row, options);
  const describe = (code: string | null | undefined) =>
    code ? (options[code] ?? '기타') : '미지정';
  const action = requested && permitted.includes(requested) ? requested : null;

  return (
    <section className="min-w-0 space-y-4 [overflow-wrap:anywhere]">
      <div>
        <h2 className="text-lg font-semibold">
          {row.name} {row.hidden && '· 숨김'}
        </h2>
        <p>
          {row.address}
          {!row.feature_id.startsWith('pin:') && (
            <>
              {' '}
              ·{' '}
              <Link
                className="underline"
                href={'/admin/features/' + encodeURIComponent(row.feature_id) + '/sources'}
              >
                기존 원천 보기
              </Link>
            </>
          )}
        </p>
        <p className="text-muted">
          수정 {date(row.updated_at)} · 다음 자동 조사{' '}
          {row.next_auto_at ? date(row.next_auto_at) : '없음'} (한국 시각)
        </p>
        {row.is_private && (
          <p>개인 핀은 소유자의 개별 동의가 필요해 여기서 다시 조사할 수 없습니다.</p>
        )}
        {(row.original_code !== undefined || row.effective_code !== undefined) && (
          <div className="mt-2 space-y-1 rounded-md border p-3">
            <p>원본 분류 · {describe(row.original_code)}</p>
            <p>
              적용 분류 · {describe(row.effective_code)} {row.locked_code && ' · 관리자 고정'}
            </p>
          </div>
        )}
        {row.error && <p role="alert">{row.error}</p>}
      </div>
      <Comparison row={row} />
      <div className="flex flex-wrap gap-2">
        {!permitted.length && <p>현재 가능한 작업이 없습니다.</p>}
        {permitted.map((key) => (
          <Button
            key={key}
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => setAction(key)}
          >
            {actions[key]}
          </Button>
        ))}
      </div>
      {action && (
        <ReviewForm
          key={action}
          options={options}
          action={action}
          row={row}
          busy={busy}
          apply={apply}
          previous={previous}
          cancel={() => setAction(null)}
        />
      )}
      <h3 className="font-semibold">처리 이력</h3>
      <ol className="divide-y">
        {row.history.map((h) => (
          <li className="py-2" key={h.created_at + h.action + h.revision}>
            v{h.revision} ·{' '}
            {Object.hasOwn(actions, h.action) ? actions[h.action as Action] : h.action} ·{' '}
            {date(h.created_at)}
            <p>{h.reason}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function PlaceList({
  items,
  total,
  row,
  loaded,
  offset,
  navigate,
  select,
}: {
  items: Row[];
  total: number;
  row: Row | undefined;
  loaded: boolean;
  offset: number;
  navigate: (offset: number) => void;
  select: (featureId: string) => void;
}) {
  return (
    <aside className="space-y-2">
      <div className="flex items-center justify-between">
        총 {total}곳
        <Button variant="outline" disabled={!offset} onClick={() => navigate(offset - limit)}>
          이전
        </Button>
        <Button
          variant="outline"
          disabled={offset + limit >= total}
          onClick={() => navigate(offset + limit)}
        >
          다음
        </Button>
      </div>
      {loaded && !items.length && <p>검색 결과가 없습니다.</p>}
      {items.map((item) => (
        <button
          type="button"
          className="block w-full rounded-md border p-3 text-left [overflow-wrap:anywhere] aria-pressed:border-current"
          key={item.feature_id}
          aria-pressed={item === row}
          onClick={() => select(item.feature_id)}
        >
          <strong>{item.name}</strong> · {statuses[item.status] ?? item.status}{' '}
          {item.hidden && '· 숨김'}
          <Rating row={item} />
          <span className="block text-xs text-muted">{item.address}</span>
        </button>
      ))}
    </aside>
  );
}

export default function AiPlacesPage() {
  return (
    <Suspense>
      <FromPoi />
    </Suspense>
  );
}
function FromPoi() {
  const search = useSearchParams();
  const poi = search?.get('poi') ?? '';
  return <AiPlaces key={poi} poi={poi} />;
}
function AiPlaces({ poi }: { poi: string }) {
  const client = useQueryClient();
  const [filter, setFilter] = useState({ q: '', status: '', offset: 0, poi_id: poi });
  const [id, setId] = useState('');
  const [managing, setManaging] = useState(false);
  const [completed, setCompleted] = useState(0);
  const queryKey = [endpoint, filter];
  const list = useQuery({
    queryKey,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({
        ...filter,
        offset: String(filter.offset),
        limit: String(limit),
      });
      if (!filter.poi_id) params.delete('poi_id');
      return apiClient.request(endpoint + '?' + params, { signal, schema: listSchema });
    },
  });
  const mutation = useMutation({
    mutationFn: ({ feature, payload }: { feature: string; payload: Record<string, unknown> }) =>
      apiClient.request(endpoint + '/' + encodeURIComponent(feature) + '/action', {
        method: 'POST',
        body: JSON.stringify(payload),
        schema: rowSchema,
      }),
    retry: false,
    onSuccess: async (updated) => {
      setCompleted((n) => n + 1);
      client.setQueryData<z.infer<typeof listSchema>>(
        queryKey,
        (old) =>
          old && {
            ...old,
            items: old.items.map((item) =>
              item.feature_id === updated.feature_id ? updated : item,
            ),
          },
      );
      await client.invalidateQueries({ queryKey: [endpoint] });
      await client.invalidateQueries({ queryKey: ['admin', 'pois'] });
    },
  });
  const { items, total } = list.data ?? { items: [], total: 0 };
  const row = items.find((item) => item.feature_id === id) ?? items[0];
  function navigate(offset: number) {
    mutation.reset();
    setId('');
    setFilter({ ...filter, offset });
  }
  if (managing && list.data?.can_manage_questions)
    return <QuestionManager close={() => setManaging(false)} />;
  return (
    <AdminPage
      actions={
        list.data?.can_manage_questions && (
          <Button
            variant="outline"
            aria-disabled={mutation.isPending}
            onClick={() => !mutation.isPending && setManaging(true)}
          >
            질문 관리
          </Button>
        )
      }
      title="AI 추가 정보"
      description="조사 결과는 신뢰도와 관계없이 바로 공개됩니다. 공개 후 출처를 확인하고 필요한 내용을 수정하거나 숨길 수 있습니다."
    >
      <fieldset disabled={mutation.isPending} className="min-w-0 space-y-4 text-sm">
        {filter.poi_id && (
          <Button
            variant="outline"
            onClick={() => {
              setId('');
              setFilter({ ...filter, poi_id: '' });
            }}
          >
            선택한 POI만 표시 중 · 전체 보기
          </Button>
        )}
        <form
          className="flex flex-wrap items-center gap-2"
          action={(form) => {
            const next = {
              poi_id: '',
              q: String(form.get('q')).trim(),
              status: String(form.get('status')),
              offset: 0,
            };
            mutation.reset();
            setId('');
            if (filter.q === next.q && filter.status === next.status && !filter.offset)
              void list.refetch();
            setFilter(next);
          }}
        >
          <Input
            defaultValue={filter.q}
            className="max-w-xs"
            name="q"
            aria-label="장소 검색"
            placeholder="장소명·주소"
          />
          <select
            className="rounded border p-2"
            defaultValue={filter.status}
            name="status"
            aria-label="검토 상태"
          >
            <option value="">전체 상태</option>
            {Object.entries(statuses).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          <Button type="submit">검색</Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              mutation.reset();
              void list.refetch();
            }}
          >
            목록 새로고침
          </Button>
        </form>
        {list.isFetching && <p role="status">불러오는 중…</p>}
        {list.error && (
          <p role="alert">{adminErrorText(list.error, '목록을 불러오지 못했습니다.')}</p>
        )}
        {mutation.error && (
          <p role="alert">
            {adminErrorText(mutation.error, '처리하지 못했습니다.')} 목록을 새로고침하고 최신 판을
            확인하세요.
          </p>
        )}
        {mutation.isSuccess && (
          <p role="status">
            {mutation.data.name} 처리 완료 · v{mutation.data.revision}
          </p>
        )}
        <div className="grid gap-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
          <PlaceList
            items={items}
            total={total}
            row={row}
            loaded={list.isSuccess}
            offset={filter.offset}
            navigate={navigate}
            select={(featureId) => {
              mutation.reset();
              setId(featureId);
            }}
          />
          {row && (
            <Review
              key={row.feature_id + ':' + row.revision + ':' + row.updated_at + ':' + completed}
              row={row}
              options={list.data?.classification_options ?? {}}
              busy={mutation.isPending || list.isFetching || list.isError}
              apply={(payload) => mutation.mutate({ feature: row.feature_id, payload })}
            />
          )}
        </div>
      </fieldset>
    </AdminPage>
  );
}
