'use client';
// T-356 배선 단계 — 이 화면의 **"일정 / 비용" 수제 `<dl>`**과 **Snapshot 수제 `<pre>`**를
// KTM admin idiom으로 갈아끼웠다.
// (KTM `src/components/detail-list.tsx` / `src/components/json-viewer.tsx` 이식본 소비처)
//
// 원문(= 전환 전 pinvi 코드)에서 바꾼 부분과 이유:
//  1) "일정 / 비용"의 `<dl className="grid grid-cols-1 gap-3 text-sm md:grid-cols-2">` +
//     `<dt className="text-xs text-muted">` 6쌍 → `DetailList columns={2}`.
//     라벨 문구(도착/출발/예산/실사용/마커/URL)와 값 계산식은 한 글자도 바꾸지 않았다.
//     `uppercase tracking-wide`는 DetailList가 쓰지 않는다 — KTM 규율상 한글 라벨에 uppercase/
//     letter-spacing을 주지 않는다(대문자 변환이 한글에 무의미하고 자간만 벌어진다).
//     URL은 `break-all`이 DetailList dd의 기본값이라 따로 클래스를 얹지 않았다.
//  2) "기본 정보" `<dl>`(`data-testid="admin-poi-info"`)은 **바꾸지 않았다** — `<dd>` 안에
//     연결 상태 `<select>` + 저장 버튼이 들어 있는 상호작용 셀이고, e2e가 그 testid로
//     마스킹 이메일까지 검사한다. 가장 안전한 한 곳만 바꾸라는 지시에 따라 손대지 않았다.
//  3) Snapshot `<pre className="max-h-80 … bg-surface-soft">` → `JsonViewer maxHeight="lg"`.
//     `data-testid="admin-poi-snapshot"`은 JsonViewer가 받는 prop이 아니라서 **감싸는 `<div>`로
//     옮겼다** — e2e는 `getByTestId('admin-poi-snapshot')).toContainText('beach')`라 자손 텍스트를
//     보므로 계약은 유지된다. `max-h-80`(20rem)은 JsonViewer 3단 스케일(sm 10rem / md 18rem /
//     lg 32rem)에 없어 잘리지 않는 쪽인 `lg`로 올렸다(런타임 값으로 `max-h-[…]` 조립 금지).
//
// 보존한 것(계약): 모든 `data-testid`, 라벨/값 문구, `formatDateTime`·`formatAmount`의 `—` 글리프,
// Section 제목과 순서.

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { adminErrorText } from '@/lib/errorText';
import { AdminPage, Section } from '@/components/admin/AdminPage';
import { AdminTable, type AdminTableColumn } from '@/components/admin/AdminTable';
import { Button } from '@/components/admin/ui/button';
import { ApiError, adminApi } from '@pinvi/api-client';
import { apiClient } from '@/lib/admin-api';
import type {
  AdminAuditEntry,
  AdminOperationImpact,
  AdminOperationResult,
  AdminPoiDetail,
  AdminTripSummary,
} from '@pinvi/schemas';
import { Copy, MoveRight, Search, Trash2, X } from 'lucide-react';
import Link from 'next/link';
import { redirect, useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
// KTM `src/components/ui/dialog.tsx` 프리미티브로 수렴(T-356) — 손수 만든 scrim +
// `role="dialog"`/`aria-modal`을 공통 Radix가 대신한다(Escape·focus trap·scroll lock 포함).
import { DetailList } from '@/components/admin/detail-list';
import { JsonViewer } from '@/components/admin/json-viewer';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/admin/ui/dialog';
import { FormTextArea } from '@/components/forms/FormTextArea';

const formatDateTime = (value: string | null) =>
  value ? new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) : '—';

const formatAmount = (value: string | null, currency: string) =>
  value === null ? '—' : `${value} ${currency}`;

const isBroken = (poi: AdminPoiDetail) => Boolean(poi.feature_link_broken_at);

type PoiOperationMode = 'poi_copy' | 'poi_move' | 'poi_delete';

const POI_OPERATION_LABELS: Record<PoiOperationMode, string> = {
  poi_copy: 'POI 복사',
  poi_move: 'POI 이동',
  poi_delete: 'POI 삭제',
};

const POI_OPERATION_MODES: { value: PoiOperationMode; label: string }[] = [
  { value: 'poi_copy', label: POI_OPERATION_LABELS.poi_copy },
  { value: 'poi_move', label: POI_OPERATION_LABELS.poi_move },
  { value: 'poi_delete', label: POI_OPERATION_LABELS.poi_delete },
];

const formatAffected = (affected: Record<string, number>) =>
  Object.entries(affected)
    .map(([key, value]) => `${key} ${value}`)
    .join(' / ');

const auditColumns: AdminTableColumn<AdminAuditEntry>[] = [
  {
    key: 'action',
    header: '액션',
    cell: (row) => <span className="font-mono text-xs">{row.action}</span>,
  },
  {
    key: 'access_reason',
    header: '사유',
    cell: (row) => row.access_reason ?? '—',
  },
  {
    key: 'occurred_at',
    header: '시각',
    cell: (row) => formatDateTime(row.occurred_at),
  },
];

/** 창의 실행 단추. 삭제는 위험 색과 "삭제"로 보인다. */
function OperationConfirmButton({
  deleting,
  disabled,
  acting,
  onConfirm,
}: {
  deleting: boolean;
  disabled: boolean;
  acting: boolean;
  onConfirm: () => void;
}) {
  return (
    <Button
      type="button"
      variant={deleting ? 'destructive-solid' : 'default'}
      disabled={disabled}
      loading={acting}
      onClick={onConfirm}
      data-testid="admin-poi-operation-confirm"
    >
      {acting ? (deleting ? '삭제 중…' : '처리 중…') : deleting ? '삭제' : '실행'}
    </Button>
  );
}

function OperationImpactPanel({ impact }: { impact: AdminOperationImpact | null }) {
  if (!impact) {
    return <p className="text-sm text-muted">영향도를 불러오는 중…</p>;
  }

  return (
    <div className="space-y-3 rounded-sm border border-hairline bg-surface-soft p-3 text-sm">
      <div>
        <p className="text-xs text-muted">영향도</p>
        <p className="mt-1 text-ink">
          {Object.entries(impact.counts)
            .map(([key, value]) => `${key} ${value}`)
            .join(' / ') || '하위 항목 없음'}
        </p>
      </div>
      {Object.entries(impact.policy_options).map(([key, options]) => (
        <div key={key}>
          <p className="font-mono text-xs text-muted">{key}</p>
          <div className="mt-1 grid gap-1">
            {options.map((option) => (
              <p
                key={`${key}-${option.value}`}
                className={option.allowed ? 'text-ink' : 'text-muted'}
              >
                {option.allowed ? '허용' : '불가'} · {option.label}
                {option.reason ? ` · ${option.reason}` : ''}
              </p>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function AdminPoiDetailPage(...args: Parameters<typeof useAdminPoiDetailPageModel>) {
  const viewModel = useAdminPoiDetailPageModel(...args);
  if (viewModel.renderBranch === 'render0')
    return <AdminPoiDetailPageView0 viewModel={viewModel} />;
  if (viewModel.renderBranch === 'render1') return <AdminPoiDetailPageView1 />;
  if (viewModel.renderBranch === 'render2')
    return <AdminPoiDetailPageView2 viewModel={viewModel} />;
  return null;
}

function useAdminPoiDetailPageModel() {
  const router = useRouter();
  const params = useParams<{ poi_id: string }>();
  const poiId = params.poi_id;
  const [poi, setPoi] = useState<AdminPoiDetail | null>(null);
  const [brokenDraft, setBrokenDraft] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [reason, setReason] = useState('');
  const [showStatusDialog, setShowStatusDialog] = useState(false);
  const [acting, setActing] = useState(false);
  const [showOperationDialog, setShowOperationDialog] = useState(false);
  const [operationMode, setOperationMode] = useState<PoiOperationMode>('poi_move');
  const [operationReason, setOperationReason] = useState('');
  const [operationError, setOperationError] = useState<string | null>(null);
  const [operationImpact, setOperationImpact] = useState<AdminOperationImpact | null>(null);
  const [operationResult, setOperationResult] = useState<AdminOperationResult | null>(null);
  const [targetTripQuery, setTargetTripQuery] = useState('');
  const [targetTrips, setTargetTrips] = useState<AdminTripSummary[]>([]);
  const [targetTripId, setTargetTripId] = useState('');
  const [targetDayIndex, setTargetDayIndex] = useState(1);
  const [includeAttachments, setIncludeAttachments] = useState(true);
  const [childPolicy, setChildPolicy] = useState<'move' | 'delete'>('move');

  useEffect(() => {
    let cancelled = false;
    adminApi(apiClient)
      .getPoi(poiId)
      .then((res) => {
        if (cancelled) return;
        setPoi(res);
        setBrokenDraft(isBroken(res));
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) {
          setMissing(true);
          return;
        }
        setError(adminErrorText(err, '조회 실패'));
      });
    return () => {
      cancelled = true;
    };
  }, [poiId, router]);

  const refreshPoi = async () => {
    const updated = await adminApi(apiClient).getPoi(poiId);
    setPoi(updated);
    setBrokenDraft(isBroken(updated));
  };

  const openOperationDialog = (mode: PoiOperationMode) => {
    setOperationMode(mode);
    setOperationReason('');
    setOperationError(null);
    setOperationImpact(null);
    setOperationResult(null);
    setTargetTripQuery('');
    setTargetTrips([]);
    setTargetTripId(poi?.trip_id ?? '');
    setTargetDayIndex(poi?.day_index ?? 1);
    setIncludeAttachments(true);
    setChildPolicy('move');
    setShowOperationDialog(true);
  };

  useEffect(() => {
    if (!showOperationDialog) return;
    let cancelled = false;
    const q = targetTripQuery.trim();
    adminApi(apiClient)
      .listTrips({ page: 1, limit: 8, q: q || undefined })
      .then((res) => {
        if (cancelled) return;
        setTargetTrips(res.items);
        if (!targetTripId && res.items[0]) {
          setTargetTripId(res.items[0].trip_id);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setOperationError(adminErrorText(err, '대상 여행 검색 실패'));
      });
    return () => {
      cancelled = true;
    };
  }, [showOperationDialog, targetTripId, targetTripQuery]);

  useEffect(() => {
    if (!showOperationDialog) return;
    let cancelled = false;
    // operationImpact는 이 effect를 트리거하는 유일한 경로인 openOperationDialog에서
    // 이미 null로 리셋된 뒤 진입한다(poiId는 이 페이지 안에서 바뀌지 않음) — 여기서
    // 다시 동기 setState할 필요가 없다.
    adminApi(apiClient)
      .getPoiOperationImpact(poiId)
      .then((impact) => {
        if (cancelled) return;
        setOperationImpact(impact);
      })
      .catch((err) => {
        if (cancelled) return;
        setOperationError(adminErrorText(err, '영향도 조회 실패'));
      });
    return () => {
      cancelled = true;
    };
  }, [poiId, showOperationDialog]);

  const onLinkStatusSave = async () => {
    if (!poi || reason.trim().length < 1) return;
    setActing(true);
    try {
      const updated = await adminApi(apiClient).updatePoiLinkStatus(poi.attachment_id, {
        broken: brokenDraft,
        access_reason: reason.trim(),
      });
      setPoi(updated);
      setBrokenDraft(isBroken(updated));
      setShowStatusDialog(false);
      setReason('');
      setError(null);
    } catch (err) {
      setError(adminErrorText(err, '연결 상태 변경 실패'));
    } finally {
      setActing(false);
    }
  };

  const onOperationSave = async () => {
    if (!poi || operationReason.trim().length < 1) return;
    const access_reason = operationReason.trim();
    setActing(true);
    setOperationError(null);
    setOperationResult(null);
    try {
      let result: AdminOperationResult;
      if (operationMode === 'poi_copy') {
        result = await adminApi(apiClient).copyPoi(poi.attachment_id, {
          target_trip_id: targetTripId,
          target_day_index: targetDayIndex,
          include_attachments: includeAttachments,
          access_reason,
        });
      } else if (operationMode === 'poi_move') {
        result = await adminApi(apiClient).movePoi(poi.attachment_id, {
          target_trip_id: targetTripId,
          target_day_index: targetDayIndex,
          attachment_policy: childPolicy,
          comment_policy: childPolicy,
          access_reason,
        });
      } else {
        result = await adminApi(apiClient).deletePoi(poi.attachment_id, {
          attachment_policy: 'delete',
          comment_policy: 'delete',
          access_reason,
        });
      }
      setOperationResult(result);
      if (operationMode === 'poi_delete') {
        setMissing(true);
        return;
      }
      await refreshPoi();
      setOperationReason('');
    } catch (err) {
      setOperationError(adminErrorText(err, '운영 작업 실패'));
    } finally {
      setActing(false);
    }
  };

  if (missing) redirect('/admin/pois');

  if (error) {
    return { renderBranch: 'render0' as const, error };
  }

  if (!poi) {
    return { renderBranch: 'render1' as const };
  }

  const currentBroken = isBroken(poi);
  const hasFeatureLink = poi.feature_id !== null;
  const featureTitle = poi.feature_label ?? poi.feature_id ?? 'Feature 없는 POI';
  const operationNeedsTarget = operationMode === 'poi_copy' || operationMode === 'poi_move';
  const operationConfirmDisabled =
    acting ||
    operationReason.trim().length < 1 ||
    (operationNeedsTarget && (!targetTripId || targetDayIndex < 1));

  return {
    renderBranch: 'render2' as const,
    acting,
    brokenDraft,
    childPolicy,
    currentBroken,
    featureTitle,
    hasFeatureLink,
    includeAttachments,
    onLinkStatusSave,
    onOperationSave,
    openOperationDialog,
    operationConfirmDisabled,
    operationError,
    operationImpact,
    operationMode,
    operationNeedsTarget,
    operationReason,
    operationResult,
    poi,
    reason,
    setBrokenDraft,
    setChildPolicy,
    setIncludeAttachments,
    setOperationError,
    setOperationMode,
    setOperationReason,
    setOperationResult,
    setReason,
    setShowOperationDialog,
    setShowStatusDialog,
    setTargetDayIndex,
    setTargetTripId,
    setTargetTripQuery,
    showOperationDialog,
    showStatusDialog,
    targetDayIndex,
    targetTripId,
    targetTripQuery,
    targetTrips,
  };
}

type AdminPoiDetailPageView0Model = Extract<
  ReturnType<typeof useAdminPoiDetailPageModel>,
  { renderBranch: 'render0' }
>;
function AdminPoiDetailPageView0({ viewModel }: { viewModel: AdminPoiDetailPageView0Model }) {
  const { error } = viewModel;
  return (
    <AdminPage title="POI 상세">
      <p className="rounded-sm bg-error-bg p-3 text-sm text-error-text">
        <ErrorText>{error}</ErrorText>
      </p>
    </AdminPage>
  );
}
function AdminPoiDetailPageView1() {
  return (
    <AdminPage title="POI 상세">
      <p className="text-sm text-muted">불러오는 중…</p>
    </AdminPage>
  );
}

type AdminPoiDetailPageView2Model = Extract<
  ReturnType<typeof useAdminPoiDetailPageModel>,
  { renderBranch: 'render2' }
>;
function AdminPoiDetailPageView2({ viewModel }: { viewModel: AdminPoiDetailPageView2Model }) {
  const {
    acting,
    childPolicy,
    featureTitle,
    includeAttachments,
    onOperationSave,
    operationConfirmDisabled,
    operationError,
    operationImpact,
    operationMode,
    operationNeedsTarget,
    operationReason,
    operationResult,
    poi,
    setChildPolicy,
    setIncludeAttachments,
    setOperationError,
    setOperationMode,
    setOperationReason,
    setOperationResult,
    setShowOperationDialog,
    setTargetDayIndex,
    setTargetTripId,
    setTargetTripQuery,
    showOperationDialog,
    showStatusDialog,
    targetDayIndex,
    targetTripId,
    targetTripQuery,
    targetTrips,
  } = viewModel;
  return (
    <AdminPage
      title={featureTitle}
      identifier={`poi_id ${poi.attachment_id}`}
      actions={
        <Link href="/admin/pois" className="rounded-sm border border-hairline px-3 py-2 text-sm">
          목록으로
        </Link>
      }
    >
      <AdminPoiDetailPageSection2_0 viewModel={viewModel} />

      <AdminPoiDetailPageSection2_1 viewModel={viewModel} />

      <Section title="일정 / 비용">
        <DetailList
          columns={2}
          items={[
            { label: '도착', value: formatDateTime(poi.planned_arrival_at) },
            { label: '출발', value: formatDateTime(poi.planned_departure_at) },
            { label: '예산', value: formatAmount(poi.budget_amount, poi.currency) },
            { label: '실사용', value: formatAmount(poi.actual_amount, poi.currency) },
            {
              label: '마커',
              value: `${poi.custom_marker_color ?? '—'} / ${poi.custom_marker_icon ?? '—'}`,
            },
            { label: 'URL', value: poi.user_url ?? '—' },
          ]}
        />
        {poi.user_note && <p className="mt-4 text-sm text-ink">{poi.user_note}</p>}
      </Section>

      <Section title="저장된 장소 정보">
        <div data-testid="admin-poi-snapshot">
          <JsonViewer maxHeight="lg" value={poi.feature_snapshot} />
        </div>
      </Section>

      <Section title="최근 감사 기록">
        <div data-testid="admin-poi-audit-list">
          <AdminTable
            received
            columns={auditColumns}
            rows={poi.recent_audit}
            rowKey={(row) => String(row.log_id)}
            empty="기록이 없습니다."
          />
        </div>
      </Section>

      {showOperationDialog && (
        // `open`은 상수 true — 열림/닫힘 상태는 계속 `showOperationDialog`가 소유한다.
        <Dialog
          // 미저장 폼 입력 보호 — Escape/바깥클릭 닫기를 막는다(전환 전 수제 모달에는
          // 그 경로가 없었다). 명시적 닫기(×/취소/제출)는 그대로 동작한다.
          open
          hasUnsavedInput
          onOpenChange={(open) => {
            if (!open) setShowOperationDialog(false);
          }}
        >
          <DialogContent className="max-w-3xl" data-testid="admin-poi-operation-dialog">
            <DialogHeader>
              <div className="min-w-0">
                <DialogTitle>{POI_OPERATION_LABELS[operationMode]}</DialogTitle>
                <p className="mt-1 font-mono text-xs text-muted">{poi.attachment_id}</p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setShowOperationDialog(false)}
                aria-label="닫기"
              >
                <X aria-hidden="true" />
              </Button>
            </DialogHeader>

            <div className="p-4">
              <div className="grid gap-4 md:grid-cols-2">
                <label className="space-y-1 text-sm">
                  <span className="block text-xs text-muted">작업</span>
                  <select
                    value={operationMode}
                    onChange={(e) => {
                      setOperationMode(e.target.value as PoiOperationMode);
                      setOperationResult(null);
                      setOperationError(null);
                    }}
                    className="w-full rounded-sm border border-admin-control-line px-3 py-2"
                    data-testid="admin-poi-operation-mode"
                  >
                    {POI_OPERATION_MODES.map((mode) => (
                      <option key={mode.value} value={mode.value}>
                        {mode.label}
                      </option>
                    ))}
                  </select>
                </label>

                {operationNeedsTarget && (
                  <label className="space-y-1 text-sm">
                    <span className="block text-xs text-muted">대상 일차</span>
                    <input
                      type="number"
                      min={1}
                      value={targetDayIndex}
                      onChange={(e) => {
                        const day = e.currentTarget.valueAsNumber;
                        if (Number.isSafeInteger(day) && day >= 1) setTargetDayIndex(day);
                      }}
                      className="w-full rounded-sm border border-admin-control-line px-3 py-2"
                      data-testid="admin-poi-operation-target-day"
                    />
                  </label>
                )}

                {operationNeedsTarget && (
                  <div className="space-y-2 md:col-span-2">
                    <label className="space-y-1 text-sm">
                      <span className="block text-xs text-muted">대상 여행 검색</span>
                      <span className="flex items-center gap-2 rounded-sm border border-hairline px-3 py-2">
                        <Search className="h-4 w-4 text-muted" aria-hidden="true" />
                        <input
                          value={targetTripQuery}
                          onChange={(e) => setTargetTripQuery(e.target.value)}
                          className="min-w-0 flex-1 bg-transparent text-sm"
                          placeholder="여행 제목 또는 소유자 검색"
                          data-testid="admin-poi-operation-target-search"
                        />
                      </span>
                    </label>
                    <label className="space-y-1 text-sm">
                      <span className="block text-xs text-muted">대상 여행</span>
                      <select
                        value={targetTripId}
                        onChange={(e) => setTargetTripId(e.target.value)}
                        className="w-full rounded-sm border border-admin-control-line px-3 py-2"
                        data-testid="admin-poi-operation-target-trip"
                      >
                        {targetTrips.map((item) => (
                          <option key={item.trip_id} value={item.trip_id}>
                            {item.title} · {item.owner_email_masked}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}

                {operationMode === 'poi_copy' && (
                  <label className="inline-flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={includeAttachments}
                      onChange={(e) => setIncludeAttachments(e.target.checked)}
                      data-testid="admin-poi-operation-include-attachments"
                    />
                    파일 포함
                  </label>
                )}

                {operationMode === 'poi_move' && (
                  <label className="space-y-1 text-sm">
                    <span className="block text-xs text-muted">파일/댓글</span>
                    <select
                      value={childPolicy}
                      onChange={(e) => setChildPolicy(e.target.value as 'move' | 'delete')}
                      className="w-full rounded-sm border border-admin-control-line px-3 py-2"
                      data-testid="admin-poi-operation-policy"
                    >
                      <option value="move">대상으로 이동</option>
                      <option value="delete">함께 삭제</option>
                    </select>
                  </label>
                )}

                <div className="md:col-span-2">
                  <FormTextArea
                    id="admin-poi-operation-reason"
                    label="사유"
                    hint="감사 로그에 기록됩니다."
                    value={operationReason}
                    onChange={(e) => setOperationReason(e.target.value)}
                    rows={3}
                    data-testid="admin-poi-operation-reason"
                  />
                </div>
              </div>

              {operationMode === 'poi_delete' && (
                <p
                  className="mt-4 rounded-sm bg-error-bg p-3 text-sm text-error-text"
                  data-testid="admin-poi-delete-notice"
                >
                  되돌릴 수 없습니다. 이 장소의 파일·댓글도 함께 삭제됩니다.
                </p>
              )}

              <div className="mt-4">
                <OperationImpactPanel impact={operationImpact} />
              </div>

              {operationError && (
                <p
                  className="mt-4 rounded-sm bg-error-bg p-3 text-sm text-error-text"
                  data-testid="admin-poi-operation-error"
                >
                  <ErrorText>{operationError}</ErrorText>
                </p>
              )}
              {operationResult && (
                <p
                  className="mt-4 rounded-sm bg-success-bg p-3 text-sm text-success-text"
                  data-testid="admin-poi-operation-result"
                >
                  {operationResult.action} 완료 · {formatAffected(operationResult.affected)}
                </p>
              )}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setShowOperationDialog(false)}>
                취소
              </Button>
              <OperationConfirmButton
                deleting={operationMode === 'poi_delete'}
                disabled={operationConfirmDisabled}
                acting={acting}
                onConfirm={onOperationSave}
              />
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {showStatusDialog && <AdminPoiDetailPageSection2_2 viewModel={viewModel} />}
    </AdminPage>
  );
}

function AdminPoiDetailPageSection2_0({ viewModel }: { viewModel: AdminPoiDetailPageView2Model }) {
  const { brokenDraft, currentBroken, hasFeatureLink, poi, setBrokenDraft, setShowStatusDialog } =
    viewModel;
  return (
    <Section title="기본 정보">
      <dl className="grid grid-cols-1 gap-3 text-sm md:grid-cols-2" data-testid="admin-poi-info">
        <div>
          <dt className="text-xs text-muted">여행</dt>
          <dd>
            <Link href={`/admin/trips/${poi.trip_id}`} className="text-primary underline">
              {poi.trip_title}
            </Link>
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">소유자</dt>
          <dd className="font-mono">{poi.owner_email_masked}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">추가자</dt>
          <dd className="font-mono">{poi.added_by_email_masked ?? poi.added_by_user_id}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">일차 / 순서</dt>
          <dd>
            {poi.day_index}일차 / {poi.sort_order}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">장소 ID</dt>
          <dd className="font-mono text-xs">{poi.feature_id ?? '—'}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">연결 상태</dt>
          <dd className="mt-1 flex flex-wrap items-center gap-2">
            {hasFeatureLink ? (
              <>
                <select
                  value={brokenDraft ? 'broken' : 'normal'}
                  onChange={(e) => setBrokenDraft(e.target.value === 'broken')}
                  className="rounded-sm border border-admin-control-line px-2 py-1 text-sm"
                  aria-label="연결 상태"
                  data-testid="admin-poi-link-status"
                >
                  <option value="normal">정상</option>
                  <option value="broken">끊김</option>
                </select>
                <button
                  type="button"
                  disabled={brokenDraft === currentBroken}
                  onClick={() => setShowStatusDialog(true)}
                  className="rounded-sm border border-primary px-3 py-1 text-sm text-primary disabled:opacity-50"
                  data-testid="admin-poi-link-status-save"
                >
                  저장
                </button>
              </>
            ) : (
              <span className="text-muted">—</span>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">끊김 시각</dt>
          <dd>{formatDateTime(poi.feature_link_broken_at)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">버전</dt>
          <dd>{poi.version}</dd>
        </div>
      </dl>
    </Section>
  );
}

function AdminPoiDetailPageSection2_1({ viewModel }: { viewModel: AdminPoiDetailPageView2Model }) {
  const { openOperationDialog } = viewModel;
  return (
    <Section title="운영 작업">
      <div className="flex flex-wrap gap-2" data-testid="admin-poi-operations">
        <button
          type="button"
          onClick={() => openOperationDialog('poi_copy')}
          className="inline-flex h-10 items-center gap-2 rounded-sm border border-hairline px-3 text-sm hover:bg-surface-soft"
          data-testid="admin-poi-copy-open"
        >
          <Copy className="h-4 w-4" aria-hidden="true" />
          POI 복사
        </button>
        <button
          type="button"
          onClick={() => openOperationDialog('poi_move')}
          className="inline-flex h-10 items-center gap-2 rounded-sm border border-hairline px-3 text-sm hover:bg-surface-soft"
          data-testid="admin-poi-move-open"
        >
          <MoveRight className="h-4 w-4" aria-hidden="true" />
          POI 이동
        </button>
        <button
          type="button"
          onClick={() => openOperationDialog('poi_delete')}
          className="inline-flex h-10 items-center gap-2 rounded-sm border border-error-text px-3 text-sm text-error-text hover:bg-error-bg"
          data-testid="admin-poi-delete-open"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          POI 삭제
        </button>
      </div>
    </Section>
  );
}

function AdminPoiDetailPageSection2_2({ viewModel }: { viewModel: AdminPoiDetailPageView2Model }) {
  const {
    acting,
    brokenDraft,
    currentBroken,
    onLinkStatusSave,
    reason,
    setReason,
    setShowStatusDialog,
  } = viewModel;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        // Escape·scrim도 취소 버튼과 같은 정리 경로를 탄다(사유 입력값을 남기지 않는다).
        if (!open) {
          setShowStatusDialog(false);
          setReason('');
        }
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>이 POI를 {brokenDraft ? '끊김' : '정상'} 상태로 바꿀까요?</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4 p-4">
          <p className="text-xs text-muted">
            {currentBroken ? '끊김' : '정상'} → {brokenDraft ? '끊김' : '정상'}
          </p>
          <FormTextArea
            id="admin-poi-action-reason"
            label="사유"
            hint="감사 로그에 기록됩니다."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            data-testid="admin-poi-action-reason"
          />
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setShowStatusDialog(false);
              setReason('');
            }}
          >
            취소
          </Button>
          <Button
            type="button"
            disabled={reason.trim().length < 1}
            loading={acting}
            onClick={onLinkStatusSave}
            data-testid="admin-poi-action-confirm"
          >
            {acting ? '바꾸는 중…' : '상태 바꾸기'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
