'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { publicErrorText } from '@/lib/errorText';
import {
  AddPlaceToTripDialog,
  type AddablePlace,
} from '@/components/notice-plans/AddPlaceToTripDialog';
import { NoticePlanCopyDialog } from '@/components/notice-plans/NoticePlanCopyDialog';
import { NoticePlanHighlights } from '@/components/notice-plans/NoticePlanHighlights';
import { buttonClassName } from '@/components/ui/button-styles';
import { knownChoice, useQueryChoice, useQueryText } from '@/lib/useQueryChoice';
import { apiClient } from '@/lib/api';
import { pendingProps } from '@kor-travel/ui/pending';
import { noticePlanApi } from '@pinvi/api-client';
import { noticePlanFilters as CATEGORY_FILTERS, filterNoticePlans } from '@pinvi/domain';
import type { NoticePlan } from '@pinvi/schemas';
import { ChevronDown, CopyPlus, Loader2, MapPin, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

const displayFormatter1 = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});

/* Hallmark · genre: modern-minimal · macrostructure: Workbench(app) · design-system: DESIGN.md
 * state: 로딩=카드 skeleton · 빈 상태=분류별 문구 + 회복 행동 · filter: role=group + aria-pressed + 44px(/trips와 동일 계약)
 */

type CategoryFilter = (typeof CATEGORY_FILTERS)[number]['value'];

function formatDate(value: string | null): string {
  if (!value) {
    return '미정';
  }
  return displayFormatter1.format(new Date(value));
}

export function NoticePlanShelf(...args: Parameters<typeof useNoticePlanShelfModel>) {
  const viewModel = useNoticePlanShelfModel(...args);
  if (viewModel.renderBranch === 'render0') return <NoticePlanShelfView0 viewModel={viewModel} />;
  return null;
}

function useNoticePlanShelfModel() {
  const [plans, setPlans] = useState<NoticePlan[]>([]);
  const [categoryQuery, setCategory] = useQueryChoice('category', 'all');
  const category: CategoryFilter = knownChoice(categoryQuery, CATEGORY_FILTERS, 'all');
  const [loading, setLoading] = useState(true);
  const [copyPlan, setCopyPlan] = useState<NoticePlan | null>(null);
  // 카드별 '축제·큐레이션' 펼침 — 펼칠 때만 Map을 조회한다(목록은 가볍게 유지).
  const [expandedPlanIds, setExpandedPlanIds] = useState<ReadonlySet<string>>(() => new Set());
  const [addPlace, setAddPlace] = useState<AddablePlace | null>(null);
  const toggleHighlights = useCallback((planId: string) => {
    setExpandedPlanIds((current) => {
      const next = new Set(current);
      if (next.has(planId)) next.delete(planId);
      else next.add(planId);
      return next;
    });
  }, []);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // 필터가 바뀐 순간을 렌더 중에 잡아 loading/error를 그 자리에서 리셋한다
  // (react-hooks/set-state-in-effect: effect 안 동기 setState 금지 — 공식 "Adjusting state
  // when a prop changes" 패턴). 마운트 경로는 loading 초기값이 이미 true라 별도 처리가 없다.
  const [prevCategory, setPrevCategory] = useState(category);
  if (category !== prevCategory) {
    setPrevCategory(category);
    setLoading(true);
    setError(null);
  }

  const activeCategory = category === 'all' ? undefined : category;
  const [search, setSearch] = useQueryText('q');
  const visiblePlans = filterNoticePlans(plans, search);

  const requestSequence = useRef(0);
  const loadPlans = useCallback(async () => {
    const request = ++requestSequence.current;
    try {
      const items = await noticePlanApi(apiClient).list({
        category: activeCategory,
        limit: 30,
      });
      if (request !== requestSequence.current) return;
      setPlans(items);
    } catch (err) {
      if (request !== requestSequence.current) return;
      setError(publicErrorText(err, '추천 여행을 불러오지 못했습니다.'));
    } finally {
      setLoading((current) => (request === requestSequence.current ? false : current));
    }
  }, [activeCategory]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void loadPlans();
    });
    return () => {
      active = false;
      requestSequence.current += 1;
    };
  }, [loadPlans]);

  return {
    renderBranch: 'render0' as const,
    addPlace,
    category,
    copyPlan,
    expandedPlanIds,
    error,
    loadPlans,
    loading,
    message,
    setAddPlace,
    setCategory,
    setCopyPlan,
    setError,
    setLoading,
    setMessage,
    toggleHighlights,
    search,
    setSearch,
    visiblePlans,
  };
}

type NoticePlanShelfView0Model = Extract<
  ReturnType<typeof useNoticePlanShelfModel>,
  { renderBranch: 'render0' }
>;
function NoticePlanShelfView0({ viewModel }: { viewModel: NoticePlanShelfView0Model }) {
  const {
    addPlace,
    category,
    copyPlan,
    error,
    loadPlans,
    loading,
    message,
    setAddPlace,
    setCategory,
    setCopyPlan,
    setError,
    setLoading,
    setMessage,
    search,
    setSearch,
    visiblePlans,
  } = viewModel;
  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 border-b border-hairline pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink md:text-3xl">추천 여행</h1>
          <p className="mt-2 text-sm text-muted">
            공공 공지·행사에서 만든 일정을 내 여행으로 복사해 쓸 수 있어요.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            setError(null);
            void loadPlans();
          }}
          className="inline-flex min-h-12 w-fit items-center gap-2 rounded-full bg-surface-strong px-3 text-sm font-semibold text-ink hover:bg-hairline"
          {...pendingProps(loading)}
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          )}
          새로고침
        </button>
      </header>

      {message && (
        <p className="rounded-sm bg-success-bg px-3 py-2 text-sm text-success-text">{message}</p>
      )}
      {error && (
        <p
          className="rounded-sm bg-error-bg px-3 py-2 text-sm text-error-text"
          role="alert"
          data-testid="notice-plans-error"
        >
          <ErrorText>{error}</ErrorText>
        </p>
      )}

      <input
        type="search"
        aria-label="추천 여행 검색"
        placeholder="여행명, 목적지, 소개 또는 출처 검색"
        className="min-h-12 w-full rounded-sm border border-hairline bg-canvas px-3 text-ink"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {/* 패널을 바꾸는 탭이 아니라 같은 목록을 거르는 토글 — role=group + aria-pressed, 터치 타깃 44px(TripDashboard와 동일 계약). */}
      <div className="flex flex-wrap gap-2" role="group" aria-label="추천 여행 필터">
        {CATEGORY_FILTERS.map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={() => setCategory(item.value)}
            className={
              category === item.value
                ? 'focus-ring inline-flex min-h-12 items-center rounded-sm bg-ink px-4 text-sm font-semibold text-canvas'
                : 'focus-ring inline-flex min-h-12 items-center rounded-full bg-surface-strong px-4 text-sm font-semibold text-ink hover:bg-hairline'
            }
            aria-pressed={category === item.value}
          >
            {item.label}
          </button>
        ))}
      </div>

      {loading ? (
        // 형태가 정해진 카드 목록은 spinner 대신 skeleton(DESIGN.md 상태 UI).
        <div
          className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3"
          aria-busy="true"
          aria-live="polite"
        >
          <span className="sr-only">추천 여행을 불러오는 중…</span>
          {[0, 1, 2].map((card) => (
            <div
              key={card}
              className="animate-pulse rounded-sm border border-hairline bg-canvas p-4"
            >
              <div className="h-5 w-3/5 rounded-sm bg-surface-strong" />
              <div className="mt-3 h-3 w-2/5 rounded-sm bg-surface-soft" />
              <div className="mt-4 h-3 w-full rounded-sm bg-surface-soft" />
              <div className="mt-2 h-3 w-4/5 rounded-sm bg-surface-soft" />
              <div className="mt-5 h-12 w-full rounded-sm bg-surface-soft" />
            </div>
          ))}
        </div>
      ) : !visiblePlans.length && search.trim() ? (
        <div>
          <p>검색 결과가 없습니다.</p>
          <button
            type="button"
            className={buttonClassName({ variant: 'secondary' })}
            onClick={() => setSearch('')}
          >
            검색 초기화
          </button>
        </div>
      ) : visiblePlans.length === 0 ? (
        <NoticePlanShelfView0Part0 viewModel={viewModel} />
      ) : (
        <NoticePlanShelfView0Part1 viewModel={viewModel} />
      )}

      {copyPlan && (
        <NoticePlanCopyDialog
          plan={copyPlan}
          onClose={() => setCopyPlan(null)}
          onCopied={(result) =>
            setMessage(
              result.created_trip
                ? '추천 여행으로 새 여행을 만들었습니다.'
                : '선택한 여행에 추천 여행을 추가했습니다.',
            )
          }
          onCopyUncertain={() => {
            // 취소해도 서버가 복사를 끝냈을 수 있다 — 결과를 단정하지 않고 확인을 요청한다.
            setMessage(
              '복사 요청을 취소했습니다. 서버에 이미 접수됐을 수 있으니 여행 목록에서 확인해 주세요.',
            );
          }}
        />
      )}
      {addPlace && <AddPlaceToTripDialog place={addPlace} onClose={() => setAddPlace(null)} />}
    </div>
  );
}

function NoticePlanShelfView0Part0({ viewModel }: { viewModel: NoticePlanShelfView0Model }) {
  const { category, setCategory } = viewModel;
  return (
    <div className="rounded-sm border border-hairline bg-canvas p-6">
      <p className="text-sm font-semibold text-ink">
        {category === 'all'
          ? '표시할 추천 여행이 없습니다.'
          : '이 분류에 해당하는 추천 여행이 없습니다.'}
      </p>
      <p className="mt-1 text-sm text-muted">
        {category === 'all'
          ? '공개된 추천 여행이 생기면 이곳에 나타납니다.'
          : '전체 분류로 돌아가면 다른 추천 여행을 볼 수 있습니다.'}
      </p>
      {category !== 'all' ? (
        <button
          type="button"
          onClick={() => setCategory('all')}
          className={buttonClassName({ variant: 'secondary', className: 'mt-4' })}
        >
          전체 보기
        </button>
      ) : null}
    </div>
  );
}

function NoticePlanShelfView0Part1({ viewModel }: { viewModel: NoticePlanShelfView0Model }) {
  const { expandedPlanIds, setAddPlace, setCopyPlan, toggleHighlights, visiblePlans } = viewModel;
  return (
    <div
      className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3"
      data-testid="notice-plan-list"
    >
      {visiblePlans.map((plan) => (
        <article
          key={plan.notice_plan_id}
          className="rounded-sm border border-hairline bg-canvas p-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate text-lg font-bold text-ink">{plan.title}</h2>
              <p className="mt-1 flex items-center gap-1 text-sm text-muted">
                <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{plan.destination ?? '목적지 미정'}</span>
              </p>
            </div>
            <span className="shrink-0 rounded-sm bg-surface-soft px-2 py-1 text-xs font-semibold text-muted">
              {plan.category}
            </span>
          </div>
          {plan.summary && <p className="mt-3 line-clamp-3 text-sm text-body">{plan.summary}</p>}
          <div className="mt-4 flex items-center justify-between gap-3 text-sm text-muted">
            <span>
              {formatDate(plan.starts_on)} - {formatDate(plan.ends_on)}
            </span>
            <span>{plan.source_name ?? '출처 미정'}</span>
          </div>
          <button
            type="button"
            onClick={() => setCopyPlan(plan)}
            className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-cta px-4 text-sm font-semibold text-on-primary hover:bg-cta-hover"
            data-testid={`notice-plan-copy-${plan.notice_plan_id}`}
          >
            <CopyPlus className="h-4 w-4" aria-hidden="true" />내 여행으로 가져오기
          </button>
          <button
            type="button"
            onClick={() => toggleHighlights(plan.notice_plan_id)}
            aria-expanded={expandedPlanIds.has(plan.notice_plan_id)}
            aria-controls={`notice-plan-highlights-panel-${plan.notice_plan_id}`}
            className="focus-ring mt-2 inline-flex min-h-12 w-full items-center justify-between gap-2 rounded-sm border border-hairline bg-canvas px-3 text-sm font-semibold text-ink hover:bg-surface-soft"
            data-testid={`notice-plan-highlights-toggle-${plan.notice_plan_id}`}
          >
            주변 축제·큐레이션
            <ChevronDown
              className={
                expandedPlanIds.has(plan.notice_plan_id)
                  ? 'h-4 w-4 rotate-180 transition-transform'
                  : 'h-4 w-4 transition-transform'
              }
              aria-hidden="true"
            />
          </button>
          {expandedPlanIds.has(plan.notice_plan_id) ? (
            <div id={`notice-plan-highlights-panel-${plan.notice_plan_id}`}>
              <NoticePlanHighlights planId={plan.notice_plan_id} onAddPlace={setAddPlace} />
            </div>
          ) : null}
        </article>
      ))}
    </div>
  );
}
