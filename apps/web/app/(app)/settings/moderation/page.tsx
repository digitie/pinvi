'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { publicErrorText } from '@/lib/errorText';
import { SettingsList, SettingsSection } from '@/components/app/SettingsSurface';
import { FormField } from '@/components/forms/FormField';
import { FormSelect } from '@/components/forms/FormSelect';
import { FormTextArea } from '@/components/forms/FormTextArea';
import { buttonClassName } from '@/components/ui/button-styles';
import { apiClient } from '@/lib/api';
import { pendingProps } from '@kor-travel/ui/pending';
import { userApi } from '@pinvi/api-client';
import type {
  ContentReportReasonCode,
  ContentReportRecord,
  ContentReportTargetType,
} from '@pinvi/schemas';
import { Gavel, Loader2, RefreshCw, RotateCcw, Send } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';

const TARGET_OPTIONS: { value: ContentReportTargetType; label: string }[] = [
  { value: 'trip', label: '여행' },
  { value: 'comment', label: '댓글' },
  { value: 'attachment', label: '첨부' },
  { value: 'share_link', label: '공유 링크' },
];

const REASON_OPTIONS: { value: ContentReportReasonCode; label: string }[] = [
  { value: 'spam', label: '스팸' },
  { value: 'harassment', label: '괴롭힘' },
  { value: 'privacy', label: '개인정보' },
  { value: 'illegal', label: '불법 콘텐츠' },
  { value: 'safety', label: '안전 위험' },
  { value: 'other', label: '기타' },
];

const TARGET_LABEL = Object.fromEntries(
  TARGET_OPTIONS.map(({ value, label }) => [value, label]),
) as Record<ContentReportTargetType, string>;

const REASON_LABEL = Object.fromEntries(
  REASON_OPTIONS.map(({ value, label }) => [value, label]),
) as Record<ContentReportReasonCode, string>;

const STATUS_LABEL: Record<ContentReportRecord['status'], string> = {
  received: '접수',
  reviewing: '검토 중',
  hidden: '숨김',
  taken_down: '내림',
  rejected: '반려',
  appealed: '이의 제기',
  restored: '복구',
};

const APPEALABLE = new Set(['hidden', 'taken_down', 'rejected']);

/**
 * 증빙 정보 — 서버 스키마(`evidence`)는 자유형 record라 프런트가 계약을 정한다.
 * 일반 사용자에게 JSON 문법을 요구하지 않고 선택 입력 3개로 받아 조립한다(T-316).
 */
const EVIDENCE_FIELDS: Record<string, { value: string; label: string }[]> = {
  trip: [
    { value: 'title', label: '제목' },
    { value: 'description', label: '설명' },
    { value: 'memo', label: '메모' },
  ],
  comment: [{ value: 'body', label: '댓글 본문' }],
  attachment: [
    { value: 'filename', label: '파일명' },
    { value: 'description', label: '설명' },
  ],
  share_link: [{ value: 'link', label: '공유 링크' }],
};

export function buildReportEvidence(input: {
  field: string;
  url: string;
  note: string;
}): Record<string, unknown> {
  return {
    source: 'user_report',
    ...(input.field ? { field: input.field } : {}),
    ...(input.url.trim() ? { url: input.url.trim() } : {}),
    ...(input.note.trim() ? { note: input.note.trim() } : {}),
  };
}

function formatDateTime(value: string | null | undefined) {
  return value ? new Date(value).toLocaleString('ko-KR') : '-';
}

export default function ModerationSettingsPage(
  ...args: Parameters<typeof useModerationSettingsPageModel>
) {
  const viewModel = useModerationSettingsPageModel(...args);
  if (viewModel.renderBranch === 'render0')
    return <ModerationSettingsPageView0 viewModel={viewModel} />;
  return null;
}

function useModerationSettingsPageModel() {
  const [reports, setReports] = useState<ContentReportRecord[] | null>(null);
  const [targetType, setTargetType] = useState<ContentReportTargetType>('trip');
  const [targetId, setTargetId] = useState('');
  const [reasonCode, setReasonCode] = useState<ContentReportReasonCode>('privacy');
  const [reasonText, setReasonText] = useState('');
  const [evidenceField, setEvidenceField] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [evidenceNote, setEvidenceNote] = useState('');
  const [appealReportId, setAppealReportId] = useState<string | null>(null);
  const [appealReason, setAppealReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [appealing, setAppealing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await userApi(apiClient).listContentReports(100);
      setReports(result.items);
      setLoadError(null);
    } catch (err) {
      setLoadError(publicErrorText(err, '신고 목록을 불러오지 못했습니다.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const run = async () => {
      await load();
    };
    void run();
  }, [load]);

  const onCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      const created = await userApi(apiClient).createContentReport({
        target_type: targetType,
        target_id: targetId.trim(),
        reason_code: reasonCode,
        reason_text: reasonText.trim(),
        evidence: buildReportEvidence({
          field: evidenceField,
          url: evidenceUrl,
          note: evidenceNote,
        }),
      });
      setNotice(`${created.report_id} 신고를 접수했습니다.`);
      setTargetId('');
      setReasonText('');
      setEvidenceField('');
      setEvidenceUrl('');
      setEvidenceNote('');
      setLoading(true);
      await load();
    } catch (err) {
      setError(publicErrorText(err, err instanceof Error ? err.message : '신고 실패'));
    } finally {
      setSaving(false);
    }
  };

  const onAppeal = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!appealReportId) return;
    setAppealing(true);
    setNotice(null);
    setError(null);
    try {
      const appealed = await userApi(apiClient).appealContentReport(appealReportId, {
        appeal_reason: appealReason.trim(),
      });
      setNotice(`${appealed.report_id} 신고에 이의제기를 제출했습니다.`);
      setAppealReportId(null);
      setAppealReason('');
      setLoading(true);
      await load();
    } catch (err) {
      setError(publicErrorText(err, '이의제기 실패'));
    } finally {
      setAppealing(false);
    }
  };

  return {
    renderBranch: 'render0' as const,
    appealReason,
    appealReportId,
    appealing,
    error,
    evidenceField,
    evidenceNote,
    evidenceUrl,
    load,
    loadError,
    loading,
    notice,
    onAppeal,
    onCreate,
    reasonCode,
    reasonText,
    reports,
    saving,
    setAppealReason,
    setAppealReportId,
    setEvidenceField,
    setEvidenceNote,
    setEvidenceUrl,
    setLoading,
    setReasonCode,
    setReasonText,
    setTargetId,
    setTargetType,
    targetId,
    targetType,
  };
}

type ModerationSettingsPageView0Model = Extract<
  ReturnType<typeof useModerationSettingsPageModel>,
  { renderBranch: 'render0' }
>;
function ModerationSettingsPageView0({
  viewModel,
}: {
  viewModel: ModerationSettingsPageView0Model;
}) {
  const {
    appealReportId,
    error,
    load,
    loadError,
    loading,
    notice,
    reports,
    setAppealReason,
    setAppealReportId,
    setLoading,
  } = viewModel;
  return (
    <div className="space-y-6">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-ink">
          <Gavel className="h-6 w-6 text-primary" aria-hidden="true" />
          신고/이의제기
        </h1>
      </header>

      {notice && (
        <p className="rounded-sm bg-success-bg px-3 py-2 text-sm text-success-text">{notice}</p>
      )}
      {error && (
        <p role="alert" className="rounded-sm bg-error-bg p-3 text-sm text-error-text">
          <ErrorText>{error}</ErrorText>
        </p>
      )}

      <SettingsSection title="새 신고">
        <ModerationSettingsPageSection0_0 viewModel={viewModel} />
      </SettingsSection>

      {appealReportId && (
        <SettingsSection title="이의제기">
          <ModerationSettingsPageSection0_1 viewModel={viewModel} />
        </SettingsSection>
      )}

      <SettingsSection title="신고 목록">
        <div className="mb-3 flex justify-end">
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void load();
            }}
            {...pendingProps(loading)}
            className="inline-flex min-h-11 items-center gap-2 rounded-sm border border-hairline px-3 text-sm font-semibold text-ink hover:bg-surface-soft disabled:opacity-50 aria-disabled:cursor-wait"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            )}
            새로고침
          </button>
        </div>
        <SettingsList
          items={reports}
          loadError={loadError}
          onRetry={load}
          loading={loading}
          aria-label="신고 목록"
          rowKey={(row) => row.report_id}
          rowTestId={(row) => `settings-moderation-row-${row.report_id}`}
          empty="접수한 신고가 없습니다."
          renderRow={(row) => (
            <>
              <p className="font-mono text-sm text-ink">{row.target_id}</p>
              <p className="mt-1 text-sm text-muted">
                {TARGET_LABEL[row.target_type]} · {REASON_LABEL[row.reason_code]} ·{' '}
                {STATUS_LABEL[row.status]} · 접수 {formatDateTime(row.created_at)}
              </p>
              {(row.resolution_summary ?? row.appeal_summary) && (
                <p className="mt-1 text-sm text-body">
                  {row.resolution_summary ?? row.appeal_summary}
                </p>
              )}
            </>
          )}
          renderActions={(row) =>
            APPEALABLE.has(row.status) ? (
              <button
                type="button"
                title="이의제기"
                aria-label={`${row.report_id} 신고 이의제기`}
                onClick={() => {
                  setAppealReportId(row.report_id);
                  setAppealReason(row.appeal_summary ?? '');
                }}
                className="focus-ring inline-flex size-11 items-center justify-center rounded-sm text-ink hover:bg-surface-soft"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null
          }
        />
      </SettingsSection>
    </div>
  );
}

function ModerationSettingsPageSection0_0({
  viewModel,
}: {
  viewModel: ModerationSettingsPageView0Model;
}) {
  const {
    evidenceField,
    evidenceNote,
    evidenceUrl,
    onCreate,
    reasonCode,
    reasonText,
    saving,
    setEvidenceField,
    setEvidenceNote,
    setEvidenceUrl,
    setReasonCode,
    setReasonText,
    setTargetId,
    setTargetType,
    targetId,
    targetType,
  } = viewModel;
  return (
    <form onSubmit={onCreate} className="grid gap-3 lg:grid-cols-[180px_minmax(0,1fr)]">
      <FormSelect
        id="settings-moderation-target-type"
        label="대상"
        value={targetType}
        onChange={(event) => {
          // 대상이 바뀌면 이전 대상의 필드가 payload에 남지 않게 초기화한다(T-316 리뷰 P2).
          setEvidenceField('');
          setTargetType(event.target.value as ContentReportTargetType);
        }}
      >
        {TARGET_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </FormSelect>
      <FormField
        id="settings-moderation-target-id"
        label="대상 ID"
        type="text"
        value={targetId}
        onChange={(event) => setTargetId(event.target.value)}
        required
      />
      <FormSelect
        id="settings-moderation-reason"
        label="사유"
        value={reasonCode}
        onChange={(event) => setReasonCode(event.target.value as ContentReportReasonCode)}
      >
        {REASON_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </FormSelect>
      <FormTextArea
        id="settings-moderation-reason-text"
        label="신고 내용"
        value={reasonText}
        onChange={(event) => setReasonText(event.target.value)}
        maxLength={2000}
        rows={4}
        required
      />
      <div className="grid gap-3 lg:col-span-2 lg:grid-cols-2">
        <FormSelect
          id="settings-moderation-evidence-field"
          label="문제가 된 부분(선택)"
          value={evidenceField}
          onChange={(event) => setEvidenceField(event.target.value)}
        >
          <option value="">선택 안 함</option>
          {(EVIDENCE_FIELDS[targetType] ?? []).map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </FormSelect>
        <FormField
          id="settings-moderation-evidence-url"
          label="관련 링크(선택)"
          type="url"
          value={evidenceUrl}
          onChange={(event) => setEvidenceUrl(event.target.value)}
        />
        <div className="lg:col-span-2">
          <FormTextArea
            id="settings-moderation-evidence-note"
            label="추가 설명(선택)"
            value={evidenceNote}
            onChange={(event) => setEvidenceNote(event.target.value)}
            maxLength={1000}
            rows={3}
          />
        </div>
      </div>
      <button
        type="submit"
        {...pendingProps(saving)}
        className={buttonClassName({ className: 'lg:col-start-2 lg:justify-self-start' })}
        data-testid="settings-moderation-submit"
      >
        {saving ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <Send className="h-4 w-4" aria-hidden="true" />
        )}
        접수
      </button>
    </form>
  );
}

function ModerationSettingsPageSection0_1({
  viewModel,
}: {
  viewModel: ModerationSettingsPageView0Model;
}) {
  const { appealReason, appealReportId, appealing, onAppeal, setAppealReason, setAppealReportId } =
    viewModel;
  return (
    <form onSubmit={onAppeal} className="grid gap-3">
      <div className="font-mono text-xs text-muted">{appealReportId}</div>
      <FormTextArea
        id="settings-moderation-appeal-reason"
        label="이의제기 사유"
        value={appealReason}
        onChange={(event) => setAppealReason(event.target.value)}
        maxLength={2000}
        rows={4}
        required
      />
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setAppealReportId(null)}
          className={buttonClassName({ variant: 'secondary' })}
        >
          취소
        </button>
        <button
          type="submit"
          {...pendingProps(appealing)}
          className={buttonClassName()}
          data-testid="settings-moderation-appeal-submit"
        >
          {appealing ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          )}
          제출
        </button>
      </div>
    </form>
  );
}
