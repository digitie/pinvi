'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { adminErrorText } from '@/lib/errorText';
import { AdminPage } from '@/components/admin/AdminPage';
import { NoticeAttachmentPanel } from '@/components/admin/NoticeAttachmentPanel';
import { NoticePoiEditor } from '@/components/admin/NoticePoiEditor';
import { AdminDeleteConfirm } from '@/components/admin/AdminDeleteConfirm';
import { adminApi, queryKeys } from '@pinvi/api-client';
import { apiClient } from '@/lib/admin-api';
import { pendingProps } from '@kor-travel/ui/pending';
import type { NoticePlan, NoticePlanCreate, NoticePlanUpdate } from '@pinvi/schemas';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Loader2, Save, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

const inputClass = 'mt-0.5 w-full rounded-sm border border-admin-control-line px-2 py-1 text-sm';

type PlanDraft = {
  slug: string;
  title: string;
  category: string;
  summary: string;
  source_name: string;
  destination: string;
  starts_on: string;
  ends_on: string;
  is_published: boolean;
};

const emptyDraft: PlanDraft = {
  slug: '',
  title: '',
  category: 'recommended',
  summary: '',
  source_name: '',
  destination: '',
  starts_on: '',
  ends_on: '',
  is_published: false,
};

function draftFromPlan(plan: NoticePlan): PlanDraft {
  return {
    slug: plan.slug,
    title: plan.title,
    category: plan.category,
    summary: plan.summary ?? '',
    source_name: plan.source_name ?? '',
    destination: plan.destination ?? '',
    starts_on: plan.starts_on ?? '',
    ends_on: plan.ends_on ?? '',
    is_published: plan.is_published,
  };
}

function nullable(value: string): string | null {
  const trimmed = value.trim();
  return trimmed || null;
}

function createBody(draft: PlanDraft): NoticePlanCreate {
  return {
    slug: draft.slug.trim(),
    title: draft.title.trim(),
    category: draft.category.trim() || 'recommended',
    summary: nullable(draft.summary),
    source_name: nullable(draft.source_name),
    destination: nullable(draft.destination),
    starts_on: nullable(draft.starts_on),
    ends_on: nullable(draft.ends_on),
    is_published: draft.is_published,
  };
}

function updateBody(draft: PlanDraft): NoticePlanUpdate {
  const body = createBody(draft);
  return {
    title: body.title,
    category: body.category,
    summary: body.summary,
    source_name: body.source_name,
    destination: body.destination,
    starts_on: body.starts_on,
    ends_on: body.ends_on,
    is_published: body.is_published,
  };
}

function canonicalUpdateBody(draft: PlanDraft): NoticePlanUpdate {
  return { is_published: draft.is_published };
}

export function NoticePlanEditor(...args: Parameters<typeof useNoticePlanEditorModel>) {
  const viewModel = useNoticePlanEditorModel(...args);
  if (viewModel.renderBranch === 'render0') return <NoticePlanEditorView0 />;
  if (viewModel.renderBranch === 'render1') return <NoticePlanEditorView1 viewModel={viewModel} />;
  if (viewModel.renderBranch === 'render2') return <NoticePlanEditorView2 viewModel={viewModel} />;
  return null;
}

function useNoticePlanEditorModel({ planId }: { planId?: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const isNew = !planId;
  const [draft, setDraft] = useState<PlanDraft>(emptyDraft);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const planQuery = useQuery({
    queryKey: planId ? queryKeys.admin.noticePlan(planId) : ['admin', 'notice-plan', 'new'],
    queryFn: () => adminApi(apiClient).getNoticePlan(planId!),
    enabled: Boolean(planId),
  });

  const plan = planQuery.data ?? null;
  const isCanonicalPlan = plan?.source_system === 'kor-travel-map';

  // plan 데이터가 (재)로드되면 draft를 서버 값으로 리셋한다 — effect 대신 렌더 중 조정
  // (react-hooks/set-state-in-effect가 막는 effect 내부 동기 setState를 피한다).
  const [prevPlan, setPrevPlan] = useState<NoticePlan | null>(null);
  if (plan && plan !== prevPlan) {
    setPrevPlan(plan);
    setDraft(draftFromPlan(plan));
  }

  const invalidate = async (nextPlanId?: string) => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.admin.noticePlansAll() });
    if (nextPlanId ?? planId) {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.admin.noticePlan(nextPlanId ?? planId!),
      });
    }
  };

  const saveMutation = useMutation({
    mutationFn: () =>
      isNew
        ? adminApi(apiClient).createNoticePlan(createBody(draft))
        : adminApi(apiClient).updateNoticePlan(
            planId!,
            isCanonicalPlan ? canonicalUpdateBody(draft) : updateBody(draft),
            plan?.version,
          ),
    onSuccess: async (saved) => {
      setError(null);
      setMessage('추천 여행을 저장했습니다.');
      await invalidate(saved.notice_plan_id);
      if (isNew) {
        router.replace(`/admin/notice-plans/${saved.notice_plan_id}`);
      }
    },
    onError: (err) => setError(adminErrorText(err, '추천 여행을 저장하지 못했습니다.')),
  });

  const deleteMutation = useMutation({
    mutationFn: () => adminApi(apiClient).deleteNoticePlan(planId!, plan?.version),
    onSuccess: async () => {
      await invalidate();
      router.replace('/admin/notice-plans');
    },
    onError: (err) => setError(adminErrorText(err, '추천 여행을 삭제하지 못했습니다.')),
    onSettled: () => setConfirmDelete(false),
  });

  const update = (patch: Partial<PlanDraft>) => setDraft((prev) => ({ ...prev, ...patch }));

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage(null);
    setError(null);
    saveMutation.mutate();
  };

  const reload = async () => {
    if (!planId) return;
    await invalidate(planId);
  };

  const busy = saveMutation.isPending || deleteMutation.isPending;

  if (!isNew && planQuery.isLoading) {
    return { renderBranch: 'render0' as const };
  }

  if (!isNew && planQuery.isError) {
    return { renderBranch: 'render1' as const, planQuery };
  }

  return {
    renderBranch: 'render2' as const,
    busy,
    confirmDelete,
    setConfirmDelete,
    deleteMutation,
    draft,
    error,
    isCanonicalPlan,
    isNew,
    message,
    plan,
    reload,
    saveMutation,
    submit,
    update,
  };
}
function NoticePlanEditorView0() {
  return (
    <AdminPage title="추천 여행 편집">
      <div className="flex min-h-40 items-center justify-center text-sm text-muted">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
        불러오는 중…
      </div>
    </AdminPage>
  );
}

type NoticePlanEditorView1Model = Extract<
  ReturnType<typeof useNoticePlanEditorModel>,
  { renderBranch: 'render1' }
>;
function NoticePlanEditorView1({ viewModel }: { viewModel: NoticePlanEditorView1Model }) {
  const { planQuery } = viewModel;
  return (
    <AdminPage title="추천 여행 편집">
      <p role="alert" className="rounded-sm bg-error-bg px-3 py-2 text-sm text-error-text">
        <ErrorText>{adminErrorText(planQuery.error, '추천 여행을 불러오지 못했습니다.')}</ErrorText>
      </p>
    </AdminPage>
  );
}

type NoticePlanEditorView2Model = Extract<
  ReturnType<typeof useNoticePlanEditorModel>,
  { renderBranch: 'render2' }
>;
function NoticePlanEditorView2({ viewModel }: { viewModel: NoticePlanEditorView2Model }) {
  const { confirmDelete, deleteMutation, error, isNew, message, plan, reload, setConfirmDelete } =
    viewModel;
  return (
    <AdminPage
      title={isNew ? '추천 여행 생성' : '추천 여행 편집'}
      description="직접 쓴 추천 여행과 kor-travel-map에서 가져온 추천 여행을 편집합니다."
      actions={
        <Link
          href="/admin/notice-plans"
          className="inline-flex h-9 items-center gap-1 rounded-sm border border-hairline px-3 text-sm font-semibold"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          목록
        </Link>
      }
    >
      {message && (
        <p className="rounded-sm bg-success-bg px-3 py-2 text-sm text-success-text">{message}</p>
      )}
      {error && (
        <p role="alert" className="rounded-sm bg-error-bg px-3 py-2 text-sm text-error-text">
          <ErrorText>{error}</ErrorText>
        </p>
      )}

      <NoticePlanEditorSection2_0 viewModel={viewModel} />

      {plan && (
        <>
          <NoticePoiEditor plan={plan} onReload={reload} />
          <NoticeAttachmentPanel planId={plan.notice_plan_id} title="추천 여행 첨부" />
          <AdminDeleteConfirm
            open={confirmDelete}
            title="이 추천 여행을 삭제할까요?"
            description={`${plan.title} · 안의 장소와 첨부도 함께 사라지며 되돌릴 수 없습니다. 이미 복사해 간 여행은 그대로 남습니다.`}
            confirmLabel="추천 여행 삭제"
            busy={deleteMutation.isPending}
            onConfirm={() => deleteMutation.mutate()}
            onCancel={() => setConfirmDelete(false)}
            testId="admin-notice-plan-delete"
          />
        </>
      )}
    </AdminPage>
  );
}

function NoticePlanEditorSection2_0({ viewModel }: { viewModel: NoticePlanEditorView2Model }) {
  const {
    busy,
    setConfirmDelete,
    draft,
    isCanonicalPlan,
    isNew,
    plan,
    saveMutation,
    submit,
    update,
  } = viewModel;
  return (
    <form onSubmit={submit} className="space-y-4 rounded-sm border border-hairline bg-canvas p-4">
      {isCanonicalPlan && (
        <p className="rounded-sm bg-surface-soft px-3 py-2 text-sm text-muted">
          Map에서 가져온 필드는 새로 가져올 때만 바뀝니다. 여기에서는 공개 상태만 바꿀 수 있습니다.
        </p>
      )}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <label className="block text-xs text-muted">
          주소 이름(slug)
          <input
            value={draft.slug}
            onChange={(event) => update({ slug: event.target.value })}
            className={inputClass}
            disabled={!isNew || isCanonicalPlan}
            data-testid="admin-notice-slug"
          />
        </label>
        <label className="block text-xs text-muted">
          분류
          <input
            value={draft.category}
            onChange={(event) => update({ category: event.target.value })}
            className={inputClass}
            disabled={isCanonicalPlan}
            data-testid="admin-notice-category"
          />
        </label>
        <label className="block text-xs text-muted md:col-span-2">
          제목
          <input
            value={draft.title}
            onChange={(event) => update({ title: event.target.value })}
            className={inputClass}
            disabled={isCanonicalPlan}
            data-testid="admin-notice-title"
          />
        </label>
        <label className="block text-xs text-muted md:col-span-2">
          요약
          <textarea
            value={draft.summary}
            onChange={(event) => update({ summary: event.target.value })}
            className={`${inputClass} min-h-20`}
            disabled={isCanonicalPlan}
            data-testid="admin-notice-summary"
          />
        </label>
        <label className="block text-xs text-muted">
          출처
          <input
            value={draft.source_name}
            onChange={(event) => update({ source_name: event.target.value })}
            className={inputClass}
            disabled={isCanonicalPlan}
          />
        </label>
        <label className="block text-xs text-muted">
          목적지
          <input
            value={draft.destination}
            onChange={(event) => update({ destination: event.target.value })}
            className={inputClass}
            disabled={isCanonicalPlan}
            data-testid="admin-notice-destination"
          />
        </label>
        <label className="block text-xs text-muted">
          시작일
          <input
            type="date"
            value={draft.starts_on}
            onChange={(event) => update({ starts_on: event.target.value })}
            className={inputClass}
            disabled={isCanonicalPlan}
          />
        </label>
        <label className="block text-xs text-muted">
          종료일
          <input
            type="date"
            value={draft.ends_on}
            onChange={(event) => update({ ends_on: event.target.value })}
            className={inputClass}
            disabled={isCanonicalPlan}
          />
        </label>
        <label className="flex items-center gap-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={draft.is_published}
            onChange={(event) => update({ is_published: event.target.checked })}
            data-testid="admin-notice-published"
          />
          공개
        </label>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={!saveMutation.isPending && busy}
          {...pendingProps(saveMutation.isPending)}
          className="inline-flex h-9 items-center gap-1 rounded-sm bg-ink px-3 text-sm font-semibold text-canvas disabled:opacity-50 aria-disabled:cursor-wait"
          data-testid="admin-notice-save"
        >
          {saveMutation.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="h-4 w-4" aria-hidden="true" />
          )}
          저장
        </button>
        {!isNew && !isCanonicalPlan && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmDelete(true)}
            className="inline-flex h-9 items-center gap-1 rounded-sm border border-hairline px-3 text-sm font-semibold text-error-text disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            삭제
          </button>
        )}
        {plan && <span className="self-center text-xs text-muted">버전 {plan.version}</span>}
      </div>
    </form>
  );
}
