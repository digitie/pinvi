'use client';

import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ApiError } from '@pinvi/api-client';
import { z } from 'zod';
import { AdminPage } from '@/components/admin/AdminPage';
import { Button } from '@/components/admin/ui/button';
import { Input } from '@/components/admin/ui/input';
import { apiClient } from '@/lib/admin-api';
import { adminErrorText } from '@/lib/errorText';

const endpoint = '/admin/ai-places/questions';
const question = z.object({ id: z.string(), text: z.string(), hidden: z.boolean() });
const actions = {
  draft: '초안 저장',
  publish: '게시',
  defaults: '제품 기본값 복원',
  inherit: '상위 설정 따르기',
  restore: '이전 버전 복구',
};
const states = { default: '기본값', inherited: '상속', custom: '직접 수정' };
const schema = z.object({
  scope: z.string(),
  parent: z.string().nullable(),
  revision: z.number(),
  defaults_version: z.string(),
  catalog: z.array(
    z.object({
      code: z.string(),
      label: z.string(),
      depth: z.number(),
      state: z.enum(['default', 'inherited', 'custom']),
    }),
  ),
  questions: z.array(question),
  defaults: z.array(question),
  inherited: z.array(question),
  history: z.array(
    z.object({
      action: z.enum(['draft', 'publish', 'defaults', 'inherit', 'restore']),
      revision: z.number(),
      actor: z.string(),
      reason: z.string(),
      created_at: z.string(),
      questions: z.array(question),
      defaults_version: z.string(),
    }),
  ),
});
const previewSchema = z.object({
  questions: z.array(question),
  affected: z.number(),
  prompt: z.string(),
});
type Question = z.infer<typeof question>;
type Library = z.infer<typeof schema>;
type Change = {
  revision: number;
  action: keyof typeof actions;
  reason: string;
  questions?: Question[];
  restore_revision?: number;
};
function Summary({ items }: { items: Question[] }) {
  return (
    <ol className="list-decimal space-y-1 pl-5">
      {items.map((q) => (
        <li key={q.id}>{q.hidden ? <s>숨김 · {q.text}</s> : q.text}</li>
      ))}
    </ol>
  );
}

function CategoryPicker({ data, choose }: { data: Library; choose: (scope: string) => void }) {
  const { scope } = data;
  const common = scope === 'common';
  const [filter, setFilter] = useState('');
  const filtered = data.catalog.filter((c) => (c.code + ' ' + c.label).includes(filter.trim()));
  return (
    <aside className="space-y-2">
      <Button
        className="w-full"
        variant={common ? 'default' : 'outline'}
        onClick={() => choose('common')}
      >
        범용 질문 · 전체 {data.catalog.length}개 분류
      </Button>
      <Input
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        aria-label="분류 검색"
        placeholder="분류명 또는 코드"
      />
      <p className="text-xs text-muted">Common 분류 {filtered.length}개 · 미지정은 미분류로 조사</p>
      <div className="max-h-60 overflow-y-auto rounded-md border lg:max-h-[65vh]">
        {!filtered.length && <p className="p-3">일치하는 분류가 없습니다.</p>}
        {filtered.map((c) => (
          <button
            key={c.code}
            type="button"
            aria-pressed={scope === c.code}
            title={c.label}
            onClick={() => choose(c.code)}
            className="block w-full border-b px-3 py-2 text-left last:border-0 hover:bg-surface-soft aria-pressed:bg-surface-soft aria-pressed:font-bold"
          >
            <span className={['', '', 'pl-3', 'pl-6', 'pl-9'][c.depth]}>
              {c.label.split(' > ').at(-1)}
            </span>
            <span className="block text-right text-xs text-muted">
              {c.code} · {states[c.state]}
            </span>
          </button>
        ))}
      </div>
    </aside>
  );
}

function QuestionScope({ data }: { data: Library }) {
  const { scope } = data;
  const common = scope === 'common';
  const selected = data.catalog.find((c) => c.code === scope);
  return (
    <>
      <div>
        <h2 className="text-lg font-semibold">
          {selected ? selected.label + ' · ' + scope : '범용 질문'}
        </h2>
        <p className="mt-1 text-muted">
          {common
            ? '미분류를 포함한 모든 장소에 적용합니다. 기본 방문 질문과 자유 조사 문구를 따로 수정할 수 있습니다.'
            : '범용 질문에 아래 질문을 더합니다. 상위 질문을 수정하면 이 분류에서만 덮어씁니다.'}
        </p>
        <p>
          질문당 240자, 상속 포함 24개, 표시 문구 총 1,600자까지입니다. 개인정보는 입력하지 마세요.
        </p>
      </div>
      {data.parent && (
        <p>
          상위 설정을 따르면 이 분류의 추가 질문이 사라집니다. 제품 기본값 또는 이전 버전을 복원하면
          해당 문구가 고정됩니다.
        </p>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        <details className="rounded-md border p-3" open>
          <summary className="mb-2 cursor-pointer font-medium">현재 적용 중</summary>
          <Summary items={data.questions} />
        </details>
        <div className="space-y-2">
          {data.parent && (
            <details className="rounded-md border p-3" open>
              <summary className="mb-2 cursor-pointer font-medium">
                상위 질문 · {data.parent}
              </summary>
              <Summary items={data.inherited} />
            </details>
          )}
          <details className="rounded-md border p-3">
            <summary className="mb-2 cursor-pointer font-medium">제품 기본 질문</summary>
            <Summary items={data.defaults} />
          </details>
        </div>
      </div>
    </>
  );
}

function QuestionList({
  data,
  items,
  change,
}: {
  data: Library;
  items: Question[];
  change: (items: Question[]) => void;
}) {
  function move(i: number, step: number) {
    const next = [...items];
    const [item] = next.splice(i, 1);
    if (item) next.splice(i + step, 0, item);
    change(next);
  }
  return (
    <>
      <h3 className="font-semibold">질문 편집 · {items.filter((q) => !q.hidden).length}개 표시</h3>
      {items.map((q, i) => {
        const parent = data.inherited.find((p) => p.id === q.id);
        const original = data.defaults.find((p) => p.id === q.id);
        const same = (base?: Question) => base?.text === q.text && base.hidden === q.hidden;
        const state = same(parent) ? '상속' : same(original) ? '기본값' : '직접 수정';
        function update(fields: Partial<Question>) {
          change(items.map((item) => (item.id === q.id ? { ...item, ...fields } : item)));
        }
        return (
          <div key={q.id} className="space-y-2 rounded-md border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label id={'question-label-' + q.id} htmlFor={'question-' + q.id}>
                {i + 1}. {q.id === 'tips' ? '알아두면 좋은 점 · 자유 조사' : state}
              </label>
              <div className="flex items-center gap-3">
                <label>
                  <input
                    type="checkbox"
                    checked={q.hidden}
                    onChange={(e) => update({ hidden: e.target.checked })}
                  />{' '}
                  숨김
                </label>
                <button
                  type="button"
                  disabled={!i}
                  className="p-1 underline disabled:opacity-40"
                  aria-label={i + 1 + '번 질문 위로'}
                  onClick={() => move(i, -1)}
                >
                  위로
                </button>
                <button
                  type="button"
                  disabled={i === items.length - 1}
                  className="p-1 underline disabled:opacity-40"
                  aria-label={i + 1 + '번 질문 아래로'}
                  onClick={() => move(i, 1)}
                >
                  아래로
                </button>
              </div>
            </div>
            <textarea
              aria-labelledby={'question-label-' + q.id}
              id={'question-' + q.id}
              rows={2}
              maxLength={240}
              value={q.text}
              className="block w-full rounded border bg-transparent p-2"
              onChange={(e) => update({ text: e.target.value.replace(/[\r\n\t]+/g, ' ') })}
            />
            {!data.questions.some((item) => item.id === q.id) && (
              <button
                type="button"
                className="underline"
                onClick={() => change(items.filter((item) => item.id !== q.id))}
              >
                추가 취소
              </button>
            )}
          </div>
        );
      })}
    </>
  );
}

function QuestionHistory({
  data,
  change,
  restore,
}: {
  data: Library;
  change: (items: Question[]) => void;
  restore: (revision: number) => void;
}) {
  return (
    <details className="rounded-md border p-3">
      <summary className="cursor-pointer font-semibold">
        초안과 게시 이력 · {data.history.length}건
      </summary>
      <ol className="divide-y">
        {data.history.map((h) => (
          <li key={h.revision} className="space-y-2 py-3">
            <p>
              v{h.revision} · {actions[h.action]} · {h.actor} ·{' '}
              {new Date(h.created_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}
            </p>
            <p>
              {h.reason} · 기본값 {h.defaults_version}
            </p>
            <Summary items={h.questions} />
            {h.action === 'draft' ? (
              <Button
                variant="outline"
                onClick={() => {
                  const ids = new Set(h.questions.map((q) => q.id));
                  change([...h.questions, ...data.questions.filter((q) => !ids.has(q.id))]);
                }}
              >
                v{h.revision} 초안 불러오기
              </Button>
            ) : (
              <Button variant="outline" onClick={() => restore(h.revision)}>
                v{h.revision} 이전 버전 복구
              </Button>
            )}
          </li>
        ))}
      </ol>
    </details>
  );
}

function QuestionPreview({
  data,
  preview,
  proposed,
  disabled,
  confirm,
}: {
  data: Library;
  preview?: z.infer<typeof previewSchema>;
  proposed?: Change;
  disabled: boolean;
  confirm: (change: Change) => void;
}) {
  const common = data.scope === 'common';
  const [place, setPlace] = useState('예시 방문지');
  const [day, setDay] = useState('');
  if (!preview || !proposed) return null;
  return (
    <div className="space-y-3 rounded-md border p-4">
      <h3 className="font-semibold">
        {actions[proposed.action]} {proposed.restore_revision && 'v' + proposed.restore_revision} ·
        게시 전 비교
      </h3>
      <p>
        {common ? '전체 분류 중' : '선택한 분류 외 하위'} {preview.affected}개 분류의 질문이
        바뀝니다. 다음 조사부터 적용하며 기존 결과는 유지합니다.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <h4 className="font-medium">현재</h4>
          <Summary items={data.questions} />
        </div>
        <div>
          <h4 className="font-medium">변경 후</h4>
          <Summary items={preview.questions} />
        </div>
      </div>
      <details>
        <summary className="cursor-pointer">조사 질문과 화면 예시 · 외부 호출 없음</summary>
        <div className="my-2 flex flex-wrap gap-2">
          <Input aria-label="예시 장소" value={place} onChange={(e) => setPlace(e.target.value)} />
          <Input
            aria-label="예시 방문일"
            type="date"
            value={day}
            onChange={(e) => setDay(e.target.value)}
          />
        </div>
        <p>조사 요청에 포함될 질문</p>
        <pre className="my-2 max-h-60 overflow-auto whitespace-pre-wrap rounded border p-2 text-xs">
          {preview.prompt}
        </pre>
        <p>고정 예시 · 실제 조사 결과와 다를 수 있습니다.</p>
        <div className="my-2 rounded border p-3">
          <strong>
            {place} · {day || '방문일 미지정'}
          </strong>
          <p>알아두면 좋은 점</p>주말에는 동문으로 입장하세요.
        </div>
        <pre className="whitespace-pre-wrap text-xs">
          {JSON.stringify(
            {
              category: 'general',
              classification: null,
              tips: [{ text: '주말에는 동문으로 입장하세요.', source_ids: ['s1'] }],
            },
            null,
            2,
          )}
        </pre>
      </details>
      <Button disabled={disabled} onClick={() => confirm(proposed)}>
        {actions[proposed.action]} 확인
      </Button>
    </div>
  );
}

function Editor({
  data,
  onSaved,
  onReload,
  navigate,
}: {
  data: Library;
  onSaved: (message: string) => Promise<void>;
  onReload: (items: Question[], reason: string) => Promise<void>;
  navigate: (scope: string | null) => void;
}) {
  const [items, setItems] = useState(data.questions);
  const [reason, setReason] = useState('');
  const [discard, setDiscard] = useState<{ target: string | null } | null>(null);
  const scope = data.scope;
  const url = endpoint + '/' + scope;
  const preview = useMutation({
    retry: false,
    mutationFn: (change: Change) =>
      apiClient.request(url + '/preview', {
        method: 'POST',
        body: JSON.stringify(change),
        schema: previewSchema,
      }),
  });
  const save = useMutation({
    retry: false,
    mutationFn: (change: Change) =>
      apiClient.request(url, {
        method: 'POST',
        body: JSON.stringify(change),
        schema: z.object({ revision: z.number() }),
      }),
    onSuccess: async (result, change) =>
      onSaved(actions[change.action] + ' 완료 · v' + result.revision),
  });
  const busy = save.isPending || preview.isPending;
  const invalid =
    items.some((q) => !q.text.trim()) ||
    items.filter((q) => !q.hidden).reduce((n, q) => n + q.text.length, 0) > 1600;
  const error = preview.error ?? save.error;
  const conflict = error instanceof ApiError && error.status === 409;
  const edited = JSON.stringify(items) !== JSON.stringify(data.questions);
  const proposed = preview.variables;
  function choose(target: string | null) {
    if (target === scope) return;
    if (edited || reason.trim()) setDiscard({ target });
    else navigate(target);
  }
  function change(next: Question[]) {
    preview.reset();
    save.reset();
    setItems(next);
  }
  function check(action: Change['action'], restore_revision?: number) {
    save.reset();
    preview.mutate({
      action,
      revision: data.revision,
      reason: reason.trim() || '미리보기',
      questions: action === 'publish' ? items : undefined,
      restore_revision,
    });
  }
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-4 text-sm [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" onClick={() => choose(null)}>
          장소 목록
        </Button>
        <span>
          질문 관리 · v{data.revision} · 제품 기본값 {data.defaults_version}
        </span>
      </div>
      {discard && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md border p-3">
          저장하지 않은 변경을 버리고 이동할까요?
          <Button variant="outline" onClick={() => setDiscard(null)}>
            계속 편집
          </Button>
          <Button onClick={() => navigate(discard.target)}>버리고 이동</Button>
        </div>
      )}
      <div className="grid gap-5 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <CategoryPicker data={data} choose={choose} />
        <section className="min-w-0 space-y-4">
          <QuestionScope data={data} />
          <QuestionList data={data} items={items} change={change} />
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={items.length >= 24}
              onClick={() =>
                change([
                  ...items,
                  {
                    id: 'custom_' + crypto.randomUUID().replaceAll('-', ''),
                    text: '',
                    hidden: false,
                  },
                ])
              }
            >
              질문 추가
            </Button>
            {data.parent && (
              <Button variant="outline" onClick={() => check('inherit')}>
                상위 설정 따르기
              </Button>
            )}
            <Button variant="outline" onClick={() => check('defaults')}>
              제품 기본값 복원
            </Button>
          </div>
          <QuestionHistory
            data={data}
            change={change}
            restore={(revision) => check('restore', revision)}
          />
          <Input
            aria-label="변경 사유"
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="변경 사유 (초안 저장·게시 시 필수)"
          />
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={invalid || !reason.trim()}
              onClick={() => {
                preview.reset();
                save.mutate({
                  revision: data.revision,
                  action: 'draft',
                  questions: items,
                  reason: reason.trim(),
                });
              }}
            >
              초안 저장
            </Button>
            <Button disabled={invalid} onClick={() => check('publish')}>
              변경 비교 및 미리보기
            </Button>
          </div>
          {invalid && <p role="alert">빈 질문이 있거나 표시 문구가 1,600자를 넘습니다.</p>}
          {busy && <p role="status">처리 중…</p>}
          {error && (
            <div role="alert" className="space-y-2">
              <p>{adminErrorText(error, '질문을 처리하지 못했습니다.')}</p>
              {conflict && (
                <>
                  <p>
                    다른 편집이 저장되었습니다. 최신 판을 불러오면 지금 입력한 문구와 비교할 수
                    있습니다.
                  </p>
                  <Button variant="outline" onClick={() => void onReload(items, reason)}>
                    최신 판 다시 불러오기
                  </Button>
                </>
              )}
            </div>
          )}
          <QuestionPreview
            data={data}
            preview={preview.data}
            proposed={proposed}
            disabled={!reason.trim() || conflict}
            confirm={(change) => save.mutate({ ...change, reason: reason.trim() })}
          />
        </section>
      </div>
    </fieldset>
  );
}

export function QuestionManager({ close }: { close: () => void }) {
  const [scope, setScope] = useState('common');
  const [conflicting, setConflicting] = useState<{ items: Question[]; reason: string } | null>(
    null,
  );
  const [message, setMessage] = useState('');
  const library = useQuery({
    queryKey: [endpoint, scope],
    queryFn: ({ signal }) => apiClient.request(endpoint + '?scope=' + scope, { schema, signal }),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: 0,
  });
  return (
    <AdminPage title="AI 장소 · 질문 관리">
      {message && <p role="status">{message}</p>}
      {library.isPending && <p role="status">질문을 불러오는 중…</p>}
      {library.error && (
        <div role="alert">
          <p>{adminErrorText(library.error, '질문을 불러오지 못했습니다.')}</p>
          <Button onClick={close}>장소 목록</Button>
          <Button variant="outline" onClick={() => void library.refetch()}>
            다시 시도
          </Button>
        </div>
      )}
      {conflicting && (
        <div className="rounded-md border p-3 text-sm">
          <h3 className="font-semibold">충돌 전 입력 · {conflicting.reason}</h3>
          <Summary items={conflicting.items} />
          <p>아래 최신 판에서 다시 편집한 뒤 변경 내용을 확인하세요.</p>
        </div>
      )}
      {library.data && (
        <Editor
          key={scope + ':' + library.data.revision}
          data={library.data}
          navigate={(target) => {
            setConflicting(null);
            setMessage('');
            if (target) setScope(target);
            else close();
          }}
          onSaved={async (notice) => {
            setConflicting(null);
            setMessage(notice);
            await library.refetch();
          }}
          onReload={async (items, reason) => {
            setConflicting({ items, reason });
            setMessage('');
            await library.refetch();
          }}
        />
      )}
    </AdminPage>
  );
}
