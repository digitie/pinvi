'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { adminErrorText } from '@/lib/errorText';
import { VirtualTable } from '@kor-travel/ui/virtual-table';

/* eslint-disable @next/next/no-img-element */

import { AdminPage, Section } from '@/components/admin/AdminPage';
import { ApiError, adminApi } from '@pinvi/api-client';
import { apiClient } from '@/lib/admin-api';
import {
  IMAGE_UPLOAD_CONTENT_TYPES,
  allowedUploadMessage,
  contentTypeFromFile,
  isAllowedUploadContentType,
  putToPresigned,
} from '@pinvi/domain';
import type {
  AdminAuditEntry,
  AdminAvatarSettings,
  AdminUserDetail,
  AdminUserSessionRecord,
} from '@pinvi/schemas';
import {
  Eraser,
  ImageIcon,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  RotateCcw,
  Trash2,
  Upload,
  UserX,
} from 'lucide-react';
import Link from 'next/link';
import { redirect, useParams, useRouter } from 'next/navigation';
import { type ChangeEvent, useEffect, useRef, useState } from 'react';
// T-356: 이 화면의 두 모달을 admin 공통 Radix 프리미티브로 수렴했다.
//  - 사유를 입력받는 운영 액션(이메일 원본 보기/강제 인증/비활성화) → `Dialog`
//    (수제 `fixed inset-0` scrim + role 없는 패널이었다 — 이제 role/포커스/Escape는 공통 Radix).
//  - 되돌릴 수 없는 확인(아바타 삭제·삭제 대기·즉시 익명화) → KTM 규약대로 `AlertDialog`.
//    사용자 표면 `components/ui/ConfirmDialog`(이전 전용 훅)를 대체한다.
import { AdminTable, type AdminTableColumn } from '@/components/admin/AdminTable';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from '@/components/admin/ui/alert-dialog';
import { Button } from '@/components/admin/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/admin/ui/dialog';
import { FormTextArea } from '@/components/forms/FormTextArea';
import { pendingProps } from '@kor-travel/ui/pending';
import { codeLabel } from '@/lib/admin/code-label';

type ActionKind = 'force-verify' | 'disable' | 'reveal-email';
type LifecycleActionKind =
  'resend-verify' | 'force-password-reset' | 'revoke-all' | 'reactivate' | 'delete' | 'anonymize';

const LIFECYCLE_REASON_ID = 'admin-user-lifecycle-reason';

type DestructiveKind = 'avatar' | 'session' | 'revoke-all' | 'delete' | 'anonymize';

const DESTRUCTIVE_COPY: Record<
  DestructiveKind,
  { title: string; description: string; confirm: string }
> = {
  avatar: {
    title: '이 사용자의 아바타 이미지를 삭제할까요?',
    description: '삭제하면 되돌릴 수 없습니다.',
    confirm: '아바타 삭제',
  },
  session: {
    title: '이 기기를 강제로 로그아웃할까요?',
    description: '그 기기에서 바로 로그아웃됩니다. 되돌릴 수 없고 사용자가 다시 로그인해야 합니다.',
    confirm: '강제 로그아웃',
  },
  'revoke-all': {
    title: '이 사용자를 모든 기기에서 로그아웃할까요?',
    description:
      '모든 기기에서 바로 로그아웃됩니다. 되돌릴 수 없고 사용자가 다시 로그인해야 합니다.',
    confirm: '전체 로그아웃',
  },
  delete: {
    title: '이 사용자를 삭제 대기 상태로 전환할까요?',
    description: '삭제 대기로 전환되며 보존 정책에 따라 처리됩니다.',
    confirm: '삭제 대기로 전환',
  },
  anonymize: {
    title: '이 사용자의 계정을 즉시 익명화할까요?',
    description: '즉시 실행되며 되돌릴 수 없습니다.',
    confirm: '즉시 익명화',
  },
};

function formatBytes(value: number | null | undefined) {
  if (!value) {
    return '크기 기록 없음';
  }
  if (value < 1024 * 1024) {
    return `${Math.round(value / 1024)} KB`;
  }
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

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
    key: 'target_pii_fields',
    header: '개인정보',
    cell: (row) => row.target_pii_fields?.join(', ') ?? '—',
  },
  {
    key: 'occurred_at',
    header: '시각',
    cell: (row) => (
      <span className="text-muted">{new Date(row.occurred_at).toLocaleString('ko-KR')}</span>
    ),
  },
];

export default function AdminUserDetailPage(
  ...args: Parameters<typeof useAdminUserDetailPageModel>
) {
  const viewModel = useAdminUserDetailPageModel(...args);
  if (viewModel.renderBranch === 'render0')
    return <AdminUserDetailPageView0 viewModel={viewModel} />;
  if (viewModel.renderBranch === 'render1') return <AdminUserDetailPageView1 />;
  if (viewModel.renderBranch === 'render2')
    return <AdminUserDetailPageView2 viewModel={viewModel} />;
  return null;
}

function useAdminUserDetailPageModel() {
  const router = useRouter();
  const params = useParams<{ user_id: string }>();
  const userId = params.user_id;
  const [user, setUser] = useState<AdminUserDetail | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [actionDialog, setActionDialog] = useState<ActionKind | null>(null);
  const [reason, setReason] = useState('');
  const [acting, setActing] = useState(false);
  const [avatarSrc, setAvatarSrc] = useState<string | null>(null);
  const [avatarAction, setAvatarAction] = useState<'upload' | 'delete' | 'settings' | null>(null);
  const [avatarReason, setAvatarReason] = useState('');
  const [avatarSettings, setAvatarSettings] = useState<AdminAvatarSettings | null>(null);
  const [avatarMaxBytes, setAvatarMaxBytes] = useState('');
  const [settingsReason, setSettingsReason] = useState('');
  const [quotaDraft, setQuotaDraft] = useState({
    attachment_max_upload_bytes_override: '',
    trip_attachment_quota_bytes_override: '',
    user_attachment_quota_bytes_override: '',
  });
  const [quotaReason, setQuotaReason] = useState('');
  const [quotaBusy, setQuotaBusy] = useState(false);
  const [sessions, setSessions] = useState<AdminUserSessionRecord[]>([]);
  const [lifecycleReason, setLifecycleReason] = useState('');
  const [lifecycleBusy, setLifecycleBusy] = useState<LifecycleActionKind | null>(null);
  const [pendingDestructive, setPendingDestructive] = useState<{
    kind: DestructiveKind;
    reason: string;
    sessionId?: string;
  } | null>(null);
  const destructiveTriggerRef = useRef<HTMLElement | null>(null);
  // 파괴적 확인의 기본 포커스는 '취소'(안전한 쪽) — 전환 전 ConfirmDialog와 같은 계약.
  const destructiveCancelRef = useRef<HTMLButtonElement | null>(null);
  const [sessionBusy, setSessionBusy] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const api = adminApi(apiClient);
    const load = async () => {
      try {
        const [nextUser, nextSettings, nextSessions] = await Promise.all([
          api.getUser(userId),
          api.getAvatarSettings(),
          api.listUserSessions(userId),
        ]);
        if (cancelled) return;
        setUser(nextUser);
        setSessions(nextSessions.items);
        setQuotaDraft({
          attachment_max_upload_bytes_override: nextUser.file_quota
            .attachment_max_upload_bytes_override
            ? String(nextUser.file_quota.attachment_max_upload_bytes_override)
            : '',
          trip_attachment_quota_bytes_override: nextUser.file_quota
            .trip_attachment_quota_bytes_override
            ? String(nextUser.file_quota.trip_attachment_quota_bytes_override)
            : '',
          user_attachment_quota_bytes_override: nextUser.file_quota
            .user_attachment_quota_bytes_override
            ? String(nextUser.file_quota.user_attachment_quota_bytes_override)
            : '',
        });
        setAvatarSettings(nextSettings);
        setAvatarMaxBytes(String(nextSettings.avatar_max_upload_bytes));
        if (!nextUser.has_avatar) {
          setAvatarSrc(null);
          return;
        }
        try {
          const avatar = await api.getUserAvatarDownloadUrl(userId);
          if (!cancelled) setAvatarSrc(avatar.public_url ?? avatar.download_url);
        } catch {
          if (!cancelled) setAvatarSrc(null);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) {
          setMissing(true);
          return;
        }
        setError(adminErrorText(err, '조회 실패'));
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [userId, router]);

  const onAction = async () => {
    if (!actionDialog || reason.trim().length < 1) return;
    setActing(true);
    try {
      const api = adminApi(apiClient);
      const accessReason = reason.trim();
      const updated =
        actionDialog === 'reveal-email'
          ? await api.revealUserPii(userId, { access_reason: accessReason })
          : actionDialog === 'force-verify'
            ? await api.forceVerify(userId, { access_reason: accessReason })
            : await api.disableUser(userId, { access_reason: accessReason });
      setUser(updated);
      setActionDialog(null);
      setReason('');
    } catch (err) {
      setError(adminErrorText(err, '액션 실패'));
    } finally {
      setActing(false);
    }
  };

  const refreshAvatarUrl = async (nextUser: AdminUserDetail) => {
    if (!nextUser.has_avatar) {
      setAvatarSrc(null);
      return;
    }
    try {
      const avatar = await adminApi(apiClient).getUserAvatarDownloadUrl(userId);
      setAvatarSrc(avatar.public_url ?? avatar.download_url);
    } catch {
      setAvatarSrc(null);
    }
  };

  const onAvatarFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    if (!file) return;
    const accessReason = avatarReason.trim();
    if (accessReason.length < 1) {
      setError('아바타 변경 사유가 필요합니다.');
      return;
    }
    const contentType = contentTypeFromFile(file);
    if (!isAllowedUploadContentType(contentType, IMAGE_UPLOAD_CONTENT_TYPES)) {
      setError(allowedUploadMessage(IMAGE_UPLOAD_CONTENT_TYPES));
      return;
    }
    setAvatarAction('upload');
    setError(null);
    setMessage(null);
    try {
      const api = adminApi(apiClient);
      const upload = await api.createUserAvatarUploadUrl(userId, {
        filename: file.name,
        content_type: contentType,
        content_length: file.size,
      });
      await putToPresigned(upload, file);
      const updated = await api.updateUserAvatar(userId, {
        bucket: upload.bucket,
        storage_key: upload.storage_key,
        content_type: contentType,
        byte_size: file.size,
        public_url: upload.public_url ?? null,
        access_reason: accessReason,
      });
      setUser(updated);
      setAvatarReason('');
      setMessage('아바타를 저장했습니다.');
      await refreshAvatarUrl(updated);
    } catch (err) {
      setError(adminErrorText(err, '아바타를 저장하지 못했습니다.'));
    } finally {
      setAvatarAction(null);
    }
  };

  // 파괴적 액션은 공용 확인 다이얼로그로 확인한다(DESIGN.md 확인 정책, native confirm 금지).
  // 사유는 이미 폼에서 받았으므로 재수집하지 않고 확인 본문에 그대로 보여 준다.
  const requestDeleteAvatar = (trigger: HTMLElement | null) => {
    const accessReason = avatarReason.trim();
    if (accessReason.length < 1) {
      setError('아바타 삭제 사유가 필요합니다.');
      return;
    }
    destructiveTriggerRef.current = trigger;
    setError(null);
    setPendingDestructive({ kind: 'avatar', reason: accessReason });
  };

  const onDeleteAvatar = async () => {
    const accessReason = avatarReason.trim();
    setAvatarAction('delete');
    setError(null);
    setMessage(null);
    try {
      const updated = await adminApi(apiClient).deleteUserAvatar(userId, {
        access_reason: accessReason,
      });
      setUser(updated);
      setAvatarReason('');
      setMessage('아바타를 삭제했습니다.');
      await refreshAvatarUrl(updated);
    } catch (err) {
      setError(adminErrorText(err, '아바타를 삭제하지 못했습니다.'));
    } finally {
      setAvatarAction(null);
      setPendingDestructive(null);
    }
  };

  const onSaveAvatarSettings = async () => {
    const nextBytes = Number(avatarMaxBytes);
    const accessReason = settingsReason.trim();
    if (!Number.isInteger(nextBytes) || nextBytes < 1) {
      setError('아바타 최대 크기는 1 이상의 정수여야 합니다.');
      return;
    }
    if (accessReason.length < 1) {
      setError('아바타 설정 변경 사유가 필요합니다.');
      return;
    }
    setAvatarAction('settings');
    setError(null);
    setMessage(null);
    try {
      const updated = await adminApi(apiClient).updateAvatarSettings({
        avatar_max_upload_bytes: nextBytes,
        access_reason: accessReason,
      });
      setAvatarSettings(updated);
      setAvatarMaxBytes(String(updated.avatar_max_upload_bytes));
      setSettingsReason('');
      setMessage('아바타 설정을 저장했습니다.');
    } catch (err) {
      setError(adminErrorText(err, '아바타 설정을 저장하지 못했습니다.'));
    } finally {
      setAvatarAction(null);
    }
  };

  const parseNullableBytes = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed) || parsed < 1) {
      throw new Error('용량 예외는 비워두거나 1 이상의 정수여야 합니다.');
    }
    return parsed;
  };

  const onSaveQuota = async () => {
    const accessReason = quotaReason.trim();
    if (accessReason.length < 1) {
      setError('파일 용량 예외를 바꾸는 사유가 필요합니다.');
      return;
    }
    setQuotaBusy(true);
    setError(null);
    setMessage(null);
    try {
      const updated = await adminApi(apiClient).updateUserFileQuota(userId, {
        attachment_max_upload_bytes_override: parseNullableBytes(
          quotaDraft.attachment_max_upload_bytes_override,
        ),
        trip_attachment_quota_bytes_override: parseNullableBytes(
          quotaDraft.trip_attachment_quota_bytes_override,
        ),
        user_attachment_quota_bytes_override: parseNullableBytes(
          quotaDraft.user_attachment_quota_bytes_override,
        ),
        access_reason: accessReason,
      });
      setUser(updated);
      setQuotaReason('');
      setMessage('파일 용량 예외를 저장했습니다.');
    } catch (err) {
      setError(adminErrorText(err, err instanceof Error ? err.message : '저장하지 못했습니다.'));
    } finally {
      setQuotaBusy(false);
    }
  };

  const refreshSessions = async () => {
    const nextSessions = await adminApi(apiClient).listUserSessions(userId);
    setSessions(nextSessions.items);
  };

  // 전체 로그아웃·삭제·익명화는 되돌릴 수 없으므로 확인 다이얼로그를 거친 뒤에만 실행된다.
  const requestLifecycleAction = (kind: LifecycleActionKind, trigger: HTMLElement | null) => {
    const accessReason = lifecycleReason.trim();
    if (accessReason.length < 1) {
      setError('계정 조치 사유가 필요합니다.');
      return;
    }
    if (kind !== 'revoke-all' && kind !== 'delete' && kind !== 'anonymize') {
      void onLifecycleAction(kind);
      return;
    }
    destructiveTriggerRef.current = trigger;
    setError(null);
    setPendingDestructive({ kind, reason: accessReason });
  };

  const onLifecycleAction = async (kind: LifecycleActionKind) => {
    const accessReason = lifecycleReason.trim();
    if (accessReason.length < 1) {
      setError('계정 조치 사유가 필요합니다.');
      return;
    }
    setLifecycleBusy(kind);
    setError(null);
    setMessage(null);
    try {
      const api = adminApi(apiClient);
      const updated =
        kind === 'resend-verify'
          ? await api.resendUserVerification(userId, { access_reason: accessReason })
          : kind === 'force-password-reset'
            ? await api.forcePasswordReset(userId, { access_reason: accessReason })
            : kind === 'revoke-all'
              ? await api.revokeAllUserSessions(userId, { access_reason: accessReason })
              : kind === 'reactivate'
                ? await api.reactivateUser(userId, { access_reason: accessReason })
                : kind === 'delete'
                  ? await api.scheduleUserDelete(userId, {
                      access_reason: accessReason,
                      confirm: 'DELETE',
                    })
                  : await api.anonymizeUser(userId, {
                      access_reason: accessReason,
                      confirm: 'ANONYMIZE',
                    });
      setUser(updated);
      setLifecycleReason('');
      await refreshSessions();
      destructiveTriggerRef.current = document.getElementById(LIFECYCLE_REASON_ID);
      setMessage('계정 조치를 처리했습니다.');
    } catch (err) {
      setError(adminErrorText(err, '계정 조치를 처리하지 못했습니다.'));
    } finally {
      setLifecycleBusy(null);
      // 요청이 끝난 뒤 닫는다(busy 표시·포커스 복원 유지).
      setPendingDestructive(null);
    }
  };

  const requestRevokeSession = (sessionId: string, trigger: HTMLElement | null) => {
    destructiveTriggerRef.current = trigger;
    setError(null);
    setPendingDestructive({
      kind: 'session',
      reason: lifecycleReason.trim(),
      sessionId,
    });
  };

  const onRevokeSession = async (sessionId: string) => {
    const accessReason = lifecycleReason.trim();
    if (accessReason.length < 1) {
      setError('세션 강제 로그아웃 사유가 필요합니다.');
      return;
    }
    setSessionBusy(sessionId);
    setError(null);
    setMessage(null);
    try {
      const updated = await adminApi(apiClient).revokeUserSession(userId, sessionId, {
        access_reason: accessReason,
      });
      setUser(updated);
      await refreshSessions();
      // 끝난 줄의 단추는 꺼지므로 초점은 사유 칸으로 돌려준다.
      destructiveTriggerRef.current = document.getElementById(LIFECYCLE_REASON_ID);
      setMessage('세션을 강제 로그아웃했습니다.');
    } catch (err) {
      setError(adminErrorText(err, '세션을 강제 로그아웃하지 못했습니다.'));
    } finally {
      setSessionBusy(null);
      setPendingDestructive(null);
    }
  };

  if (missing) redirect('/admin/users');

  if (error && !user) {
    return { renderBranch: 'render0' as const, error };
  }

  if (!user) {
    return { renderBranch: 'render1' as const };
  }

  const blockedAuthStatus = ['disabled', 'pending_delete', 'deleted'].includes(user.status);
  const activeSessionCount = sessions.filter((session) => session.is_active).length;

  return {
    renderBranch: 'render2' as const,
    acting,
    actionDialog,
    activeSessionCount,
    avatarAction,
    avatarMaxBytes,
    avatarReason,
    avatarSettings,
    avatarSrc,
    blockedAuthStatus,
    destructiveCancelRef,
    destructiveTriggerRef,
    error,
    lifecycleBusy,
    lifecycleReason,
    message,
    onAction,
    onAvatarFile,
    onDeleteAvatar,
    onLifecycleAction,
    onRevokeSession,
    requestRevokeSession,
    onSaveAvatarSettings,
    onSaveQuota,
    pendingDestructive,
    quotaBusy,
    quotaDraft,
    quotaReason,
    reason,
    requestDeleteAvatar,
    requestLifecycleAction,
    sessionBusy,
    sessions,
    setActionDialog,
    setAvatarMaxBytes,
    setAvatarReason,
    setLifecycleReason,
    setPendingDestructive,
    setQuotaDraft,
    setQuotaReason,
    setReason,
    setSettingsReason,
    settingsReason,
    user,
  };
}

type AdminUserDetailPageView0Model = Extract<
  ReturnType<typeof useAdminUserDetailPageModel>,
  { renderBranch: 'render0' }
>;
function AdminUserDetailPageView0({ viewModel }: { viewModel: AdminUserDetailPageView0Model }) {
  const { error } = viewModel;
  return (
    <AdminPage title="사용자 상세">
      <p className="rounded-sm bg-error-bg p-3 text-sm text-error-text">
        <ErrorText>{error}</ErrorText>
      </p>
    </AdminPage>
  );
}
function AdminUserDetailPageView1() {
  return (
    <AdminPage title="사용자 상세">
      <p className="text-sm text-muted">불러오는 중…</p>
    </AdminPage>
  );
}

type AdminUserDetailPageView2Model = Extract<
  ReturnType<typeof useAdminUserDetailPageModel>,
  { renderBranch: 'render2' }
>;
function AdminUserDetailPageView2({ viewModel }: { viewModel: AdminUserDetailPageView2Model }) {
  const { actionDialog, error, message, pendingDestructive, setActionDialog, user } = viewModel;
  return (
    <AdminPage
      title={user.email_revealed ? user.email : user.email_masked}
      identifier={`user_id ${user.user_id}`}
      actions={
        <Link href="/admin/users" className="rounded-sm border border-hairline px-3 py-2 text-sm">
          목록으로
        </Link>
      }
    >
      {message && (
        <p className="rounded-sm bg-success-bg px-3 py-2 text-sm text-success-text">{message}</p>
      )}
      {error && (
        <p
          className="rounded-sm bg-error-bg px-3 py-2 text-sm text-error-text"
          data-testid="admin-user-error"
        >
          <ErrorText>{error}</ErrorText>
        </p>
      )}

      <AdminUserDetailPageSection2_0 viewModel={viewModel} />

      <AdminUserDetailPageSection2_2 viewModel={viewModel} />

      <AdminUserDetailPageSection2_3 viewModel={viewModel} />

      <AdminUserDetailPageSection2_4 viewModel={viewModel} />

      <Section title="조치(관리자 역할만)">
        <div className="flex gap-2">
          <button
            type="button"
            disabled={!!user.email_verified_at}
            onClick={() => setActionDialog('force-verify')}
            className="rounded-sm border border-primary px-3 py-2 text-sm text-primary disabled:opacity-50"
            data-testid="admin-user-force-verify"
          >
            인증 처리
          </button>
          <button
            type="button"
            disabled={user.status === 'disabled'}
            onClick={() => setActionDialog('disable')}
            className="rounded-sm border border-error-text px-3 py-2 text-sm text-error-text disabled:opacity-50"
            data-testid="admin-user-disable"
          >
            사용 중지
          </button>
        </div>
      </Section>

      <Section title="최근 감사 기록">
        <div data-testid="admin-user-audit-list">
          <AdminTable
            received
            columns={auditColumns}
            rows={user.recent_audit}
            rowKey={(row) => String(row.log_id)}
            empty="기록이 없습니다."
          />
        </div>
      </Section>

      {actionDialog && <AdminUserDetailPageSection2_5 viewModel={viewModel} />}
      {/* 되돌릴 수 없는 확인 — KTM 규약대로 AlertDialog(role=alertdialog). scrim 클릭 닫기는
          공통 Radix가 alertdialog에서 강제로 끈다. 조건부 마운트라 닫힘 중 제목/라벨이 비지 않는다. */}
      {pendingDestructive != null && <AdminUserDetailPageSection2_6 viewModel={viewModel} />}
    </AdminPage>
  );
}

function AdminUserDetailPageSection2_0({
  viewModel,
}: {
  viewModel: AdminUserDetailPageView2Model;
}) {
  const { setActionDialog, user } = viewModel;
  return (
    <Section title="기본 정보">
      <dl className="grid grid-cols-1 gap-3 text-sm md:grid-cols-2" data-testid="admin-user-info">
        <div>
          <dt className="text-xs text-muted">이메일</dt>
          <dd className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-ink" data-testid="admin-user-email">
              {user.email}
            </span>
            {user.email_revealed ? (
              <span className="rounded-sm bg-surface-soft px-2 py-1 text-xs text-muted">원본</span>
            ) : (
              <button
                type="button"
                onClick={() => setActionDialog('reveal-email')}
                className="rounded-sm border border-hairline px-2 py-1 text-xs"
                data-testid="admin-user-reveal-email"
              >
                원본 보기
              </button>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">이메일 상태</dt>
          <dd>{codeLabel(user.email_status)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">상태</dt>
          <dd>{codeLabel(user.status)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">역할</dt>
          <dd>{user.roles.map(codeLabel).join(', ')}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">활성 여부</dt>
          <dd>{user.is_active ? 'Y' : 'N'}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">이메일 인증</dt>
          <dd>{user.email_verified_at ?? '미인증'}</dd>
        </div>
      </dl>
    </Section>
  );
}

function AdminUserDetailPageSection2_2({
  viewModel,
}: {
  viewModel: AdminUserDetailPageView2Model;
}) {
  return (
    <Section title="계정 관리">
      <div className="space-y-4" data-testid="admin-user-lifecycle-section">
        <AdminUserDetailPageSection2_2Part0 viewModel={viewModel} />

        <AdminUserDetailPageSection2_2Part1 viewModel={viewModel} />
      </div>
    </Section>
  );
}

function AdminUserDetailPageSection2_3({
  viewModel,
}: {
  viewModel: AdminUserDetailPageView2Model;
}) {
  const {
    avatarAction,
    avatarMaxBytes,
    avatarReason,
    avatarSettings,
    avatarSrc,
    onAvatarFile,
    onSaveAvatarSettings,
    requestDeleteAvatar,
    setAvatarMaxBytes,
    setAvatarReason,
    setSettingsReason,
    settingsReason,
    user,
  } = viewModel;
  return (
    <Section title="아바타">
      <div className="space-y-5" data-testid="admin-user-avatar-section">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-center gap-3">
            {avatarSrc ? (
              <img
                src={avatarSrc}
                alt=""
                className="h-16 w-16 rounded-full border border-hairline object-cover"
                data-testid="admin-user-avatar-image"
              />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-full border border-hairline bg-surface-soft text-muted">
                <ImageIcon className="h-6 w-6" aria-hidden="true" />
              </div>
            )}
            <div className="space-y-1">
              <p className="text-sm font-semibold text-ink">
                {user.has_avatar ? '등록됨' : '등록된 이미지 없음'}
              </p>
              <p className="text-xs text-muted" data-testid="admin-user-avatar-meta">
                {user.has_avatar
                  ? `${user.avatar_content_type ?? 'image'} · ${formatBytes(user.avatar_byte_size)}`
                  : 'RustFS 아바타 없음'}
              </p>
              {avatarSettings && (
                <p className="text-xs text-muted">
                  전역 제한 {formatBytes(avatarSettings.avatar_max_upload_bytes)}
                </p>
              )}
            </div>
          </div>

          <div className="w-full space-y-3 lg:max-w-md">
            <FormTextArea
              id="admin-user-avatar-reason"
              label="변경 사유"
              hint="아바타 교체/삭제 사유는 감사 로그에 기록됩니다."
              value={avatarReason}
              onChange={(e) => setAvatarReason(e.target.value)}
              rows={2}
              maxLength={500}
              data-testid="admin-user-avatar-reason"
            />
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-sm bg-cta hover:bg-cta-hover px-3 py-2 text-sm font-semibold text-on-primary">
                {avatarAction === 'upload' ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="h-4 w-4" aria-hidden="true" />
                )}
                {user.has_avatar ? '교체' : '업로드'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="sr-only"
                  disabled={avatarAction !== null}
                  onChange={onAvatarFile}
                  data-testid="admin-user-avatar-input"
                />
              </label>
              <button
                type="button"
                disabled={
                  !(avatarAction === 'delete') && (!user.has_avatar || avatarAction !== null)
                }
                {...pendingProps(avatarAction === 'delete')}
                onClick={(event) => requestDeleteAvatar(event.currentTarget)}
                className="inline-flex items-center gap-2 rounded-sm border border-error-text px-3 py-2 text-sm font-semibold text-error-text disabled:opacity-50 aria-disabled:cursor-wait"
                data-testid="admin-user-avatar-delete"
              >
                {avatarAction === 'delete' ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                )}
                삭제
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-hairline pt-4 md:grid-cols-[minmax(0,220px)_minmax(0,1fr)_auto] md:items-end">
          <label className="space-y-1 text-sm">
            <span className="text-xs text-muted">최대 크기(bytes)</span>
            <input
              type="number"
              min={1}
              max={104857600}
              value={avatarMaxBytes}
              onChange={(e) => setAvatarMaxBytes(e.target.value)}
              className="w-full rounded-sm border border-admin-control-line px-3 py-2"
              data-testid="admin-avatar-settings-max-bytes"
            />
          </label>
          <FormTextArea
            id="admin-avatar-settings-reason"
            label="설정 변경 사유"
            value={settingsReason}
            onChange={(e) => setSettingsReason(e.target.value)}
            rows={2}
            maxLength={500}
            data-testid="admin-avatar-settings-reason"
          />
          <button
            type="button"
            disabled={!(avatarAction === 'settings') && avatarAction !== null}
            {...pendingProps(avatarAction === 'settings')}
            onClick={onSaveAvatarSettings}
            className="inline-flex items-center justify-center gap-2 rounded-sm bg-cta hover:bg-cta-hover px-3 py-2 text-sm font-semibold text-on-primary disabled:opacity-50 aria-disabled:cursor-wait"
            data-testid="admin-avatar-settings-save"
          >
            {avatarAction === 'settings' && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            )}
            저장
          </button>
        </div>
      </div>
    </Section>
  );
}

function AdminUserDetailPageSection2_4({
  viewModel,
}: {
  viewModel: AdminUserDetailPageView2Model;
}) {
  const { onSaveQuota, quotaBusy, quotaDraft, quotaReason, setQuotaDraft, setQuotaReason, user } =
    viewModel;
  return (
    <Section title="파일 용량 예외">
      <div className="grid gap-3 lg:grid-cols-4" data-testid="admin-user-file-quota">
        {(
          [
            [
              'attachment_max_upload_bytes_override',
              'effective_attachment_max_upload_bytes',
              '개별 파일',
            ],
            [
              'trip_attachment_quota_bytes_override',
              'effective_trip_attachment_quota_bytes',
              '계획 총량',
            ],
            [
              'user_attachment_quota_bytes_override',
              'effective_user_attachment_quota_bytes',
              '사용자 총량',
            ],
          ] as const
        ).map(([key, effectiveKey, label]) => (
          <label key={key} className="text-sm">
            <span className="mb-1 block text-xs font-semibold text-muted">{label}</span>
            <input
              value={quotaDraft[key]}
              onChange={(e) => setQuotaDraft((prev) => ({ ...prev, [key]: e.target.value }))}
              inputMode="numeric"
              placeholder="전역값 사용"
              className="h-10 w-full rounded-sm border border-admin-control-line px-3"
              data-testid={`admin-user-file-quota-${key}`}
            />
            <span className="mt-1 block text-xs text-muted">
              개별값 {user.file_quota[key] ? formatBytes(user.file_quota[key]) : '전역값'} · 적용{' '}
              {formatBytes(user.file_quota[effectiveKey])}
            </span>
          </label>
        ))}
        <div className="space-y-2">
          <FormTextArea
            id="admin-user-file-quota-reason"
            label="사유"
            value={quotaReason}
            onChange={(e) => setQuotaReason(e.target.value)}
            rows={2}
            maxLength={500}
            data-testid="admin-user-file-quota-reason"
          />
          <button
            type="button"
            disabled={!quotaBusy && quotaReason.trim().length < 1}
            {...pendingProps(quotaBusy)}
            onClick={onSaveQuota}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-sm bg-cta hover:bg-cta-hover px-3 text-sm font-semibold text-on-primary disabled:opacity-50 aria-disabled:cursor-wait"
            data-testid="admin-user-file-quota-save"
          >
            {quotaBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            저장
          </button>
        </div>
      </div>
    </Section>
  );
}

function AdminUserDetailPageSection2_5({
  viewModel,
}: {
  viewModel: AdminUserDetailPageView2Model;
}) {
  const { acting, actionDialog, onAction, reason, setActionDialog, setReason } = viewModel;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        // Escape·scrim도 취소 버튼과 같은 정리 경로를 탄다(사유 입력값을 남기지 않는다).
        if (!open) {
          setActionDialog(null);
          setReason('');
        }
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {actionDialog === 'reveal-email'
              ? '이메일 원본을 볼까요?'
              : actionDialog === 'force-verify'
                ? '이 이메일을 인증된 것으로 바꿀까요?'
                : '이 사용자를 비활성화할까요?'}
          </DialogTitle>
        </DialogHeader>
        <div className="p-4">
          <FormTextArea
            id="admin-user-action-reason"
            label="사유"
            hint="사유는 감사 로그에 기록됩니다. (최소 1자, 최대 500자)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            maxLength={500}
            data-testid="admin-user-action-reason"
          />
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setActionDialog(null);
              setReason('');
            }}
          >
            취소
          </Button>
          <Button
            type="button"
            disabled={reason.trim().length < 1}
            loading={acting}
            onClick={onAction}
            data-testid="admin-user-action-confirm"
          >
            {acting
              ? '처리 중…'
              : actionDialog === 'reveal-email'
                ? '원본 보기'
                : actionDialog === 'force-verify'
                  ? '인증 처리'
                  : '비활성화'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AdminUserDetailPageSection2_6({
  viewModel,
}: {
  viewModel: AdminUserDetailPageView2Model;
}) {
  const {
    avatarAction,
    destructiveCancelRef,
    destructiveTriggerRef,
    lifecycleBusy,
    onDeleteAvatar,
    onLifecycleAction,
    pendingDestructive,
    setPendingDestructive,
    onRevokeSession,
    sessionBusy,
  } = viewModel;
  if (pendingDestructive == null) return null;
  const copy = DESTRUCTIVE_COPY[pendingDestructive.kind];
  const busy = lifecycleBusy !== null || avatarAction !== null || sessionBusy !== null;
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) setPendingDestructive(null);
      }}
    >
      <AlertDialogContent
        data-testid="admin-user-destructive-confirm"
        initialFocus={destructiveCancelRef}
        finalFocus={destructiveTriggerRef}
      >
        <AlertDialogTitle>{copy.title}</AlertDialogTitle>
        <AlertDialogDescription>{copy.description}</AlertDialogDescription>
        {/* 사유를 재수집하지 않는다 — 폼에서 이미 받은 값을 그대로 보여 준다(이중 입력 방지). */}
        <p className="mt-4 rounded-sm bg-surface-soft px-3 py-2 text-sm text-body">
          사유: {pendingDestructive.reason}
        </p>
        <AlertDialogFooter>
          <Button
            ref={destructiveCancelRef}
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => setPendingDestructive(null)}
            data-testid="admin-user-destructive-confirm-cancel"
          >
            취소
          </Button>
          {/* design.md §CTA voice: destructive fill은 confirm dialog 안에서만 쓴다. */}
          <Button
            type="button"
            variant="destructive-solid"
            loading={busy}
            onClick={() => {
              const target = pendingDestructive;
              if (target.kind === 'avatar') void onDeleteAvatar();
              else if (target.kind === 'session') void onRevokeSession(target.sessionId ?? '');
              else void onLifecycleAction(target.kind);
            }}
            data-testid="admin-user-destructive-confirm-confirm"
          >
            {copy.confirm}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function AdminUserDetailPageSection2_2Part0({
  viewModel,
}: {
  viewModel: AdminUserDetailPageView2Model;
}) {
  const { lifecycleReason, setLifecycleReason, lifecycleBusy, requestLifecycleAction } = viewModel;
  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
      <FormTextArea
        id={LIFECYCLE_REASON_ID}
        label="계정 조치 사유"
        value={lifecycleReason}
        onChange={(e) => setLifecycleReason(e.target.value)}
        rows={2}
        maxLength={500}
        data-testid="admin-user-lifecycle-reason"
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={
            !(lifecycleBusy === 'resend-verify') &&
            lifecycleActionDisabled('resend-verify', viewModel)
          }
          {...pendingProps(lifecycleBusy === 'resend-verify')}
          onClick={(event) => requestLifecycleAction('resend-verify', event.currentTarget)}
          className="inline-flex h-10 items-center gap-2 rounded-sm border border-primary px-3 text-sm font-semibold text-primary disabled:opacity-50 aria-disabled:cursor-wait"
          data-testid="admin-user-resend-verify"
        >
          {lifecycleBusy === 'resend-verify' ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Mail className="h-4 w-4" aria-hidden="true" />
          )}
          인증 재발송
        </button>
        <button
          type="button"
          disabled={
            !(lifecycleBusy === 'force-password-reset') &&
            lifecycleActionDisabled('force-password-reset', viewModel)
          }
          {...pendingProps(lifecycleBusy === 'force-password-reset')}
          onClick={(event) => requestLifecycleAction('force-password-reset', event.currentTarget)}
          className="inline-flex h-10 items-center gap-2 rounded-sm border border-primary px-3 text-sm font-semibold text-primary disabled:opacity-50 aria-disabled:cursor-wait"
          data-testid="admin-user-force-password-reset"
        >
          {lifecycleBusy === 'force-password-reset' ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <KeyRound className="h-4 w-4" aria-hidden="true" />
          )}
          비밀번호 재설정
        </button>
        <button
          type="button"
          disabled={
            !(lifecycleBusy === 'revoke-all') && lifecycleActionDisabled('revoke-all', viewModel)
          }
          {...pendingProps(lifecycleBusy === 'revoke-all')}
          onClick={(event) => requestLifecycleAction('revoke-all', event.currentTarget)}
          className="inline-flex h-10 items-center gap-2 rounded-sm border border-hairline px-3 text-sm font-semibold text-ink disabled:opacity-50 aria-disabled:cursor-wait"
          data-testid="admin-user-revoke-all-sessions"
        >
          {lifecycleBusy === 'revoke-all' ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <LogOut className="h-4 w-4" aria-hidden="true" />
          )}
          전체 로그아웃
        </button>
        <button
          type="button"
          disabled={
            !(lifecycleBusy === 'reactivate') && lifecycleActionDisabled('reactivate', viewModel)
          }
          {...pendingProps(lifecycleBusy === 'reactivate')}
          onClick={(event) => requestLifecycleAction('reactivate', event.currentTarget)}
          className="inline-flex h-10 items-center gap-2 rounded-sm border border-success-text px-3 text-sm font-semibold text-success-text disabled:opacity-50 aria-disabled:cursor-wait"
          data-testid="admin-user-reactivate"
        >
          {lifecycleBusy === 'reactivate' ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          )}
          재활성화
        </button>
        <button
          type="button"
          disabled={!(lifecycleBusy === 'delete') && lifecycleActionDisabled('delete', viewModel)}
          {...pendingProps(lifecycleBusy === 'delete')}
          onClick={(event) => requestLifecycleAction('delete', event.currentTarget)}
          className="inline-flex h-10 items-center gap-2 rounded-sm border border-error-text px-3 text-sm font-semibold text-error-text disabled:opacity-50 aria-disabled:cursor-wait"
          data-testid="admin-user-schedule-delete"
        >
          {lifecycleBusy === 'delete' ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <UserX className="h-4 w-4" aria-hidden="true" />
          )}
          삭제 대기
        </button>
        <button
          type="button"
          disabled={
            !(lifecycleBusy === 'anonymize') && lifecycleActionDisabled('anonymize', viewModel)
          }
          {...pendingProps(lifecycleBusy === 'anonymize')}
          onClick={(event) => requestLifecycleAction('anonymize', event.currentTarget)}
          className="inline-flex h-10 items-center gap-2 rounded-sm bg-error-text px-3 text-sm font-semibold text-on-primary disabled:opacity-50 aria-disabled:cursor-wait"
          data-testid="admin-user-anonymize"
        >
          {lifecycleBusy === 'anonymize' ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Eraser className="h-4 w-4" aria-hidden="true" />
          )}
          익명화
        </button>
      </div>
    </div>
  );
}

function AdminUserDetailPageSection2_2Part1({
  viewModel,
}: {
  viewModel: AdminUserDetailPageView2Model;
}) {
  const { sessions, sessionBusy, lifecycleReason, requestRevokeSession } = viewModel;
  return (
    <div
      className="focus-ring overflow-x-auto"
      tabIndex={0}
      role="region"
      aria-label="로그인 세션"
      data-testid="admin-user-sessions"
    >
      {sessions.length === 0 ? (
        <p className="text-sm text-muted">세션 기록이 없습니다.</p>
      ) : (
        <VirtualTable
          data={sessions}
          getRowId={(session) => String(session.session_id)}
          columns={[
            {
              id: 'column-0',
              header: () => <>상태</>,
              enableSorting: false,
              meta: { cellClassName: 'py-2 pr-3', headerClassName: 'py-2 pr-3 font-semibold' },
              cell: ({ row: { original: session } }) => (
                <>
                  {session.is_active ? '활성' : '폐기됨'}
                  {session.remember_me ? ' · 로그인 유지' : ''}
                </>
              ),
            },
            {
              id: 'column-1',
              header: () => <>생성</>,
              enableSorting: false,
              meta: {
                cellClassName: 'py-2 pr-3 text-muted',
                headerClassName: 'py-2 pr-3 font-semibold',
              },
              cell: ({ row: { original: session } }) => (
                <>{new Date(session.created_at).toLocaleString('ko-KR')}</>
              ),
            },
            {
              id: 'column-2',
              header: () => <>만료</>,
              enableSorting: false,
              meta: {
                cellClassName: 'py-2 pr-3 text-muted',
                headerClassName: 'py-2 pr-3 font-semibold',
              },
              cell: ({ row: { original: session } }) => (
                <>{new Date(session.expires_at).toLocaleString('ko-KR')}</>
              ),
            },
            {
              id: 'column-3',
              header: () => <>IP hash</>,
              enableSorting: false,
              meta: {
                cellClassName: 'py-2 pr-3 font-mono text-xs',
                headerClassName: 'py-2 pr-3 font-semibold',
              },
              cell: ({ row: { original: session } }) => (
                <>{session.ip_hash ? session.ip_hash.slice(0, 12) : '—'}</>
              ),
            },
            {
              id: 'column-4',
              header: () => <>UA</>,
              enableSorting: false,
              meta: {
                cellClassName: 'max-w-72 truncate py-2 pr-3 text-muted',
                headerClassName: 'py-2 pr-3 font-semibold',
              },
              cell: ({ row: { original: session } }) => <>{session.user_agent ?? '—'}</>,
            },
            {
              id: 'column-5',
              header: () => <>액션</>,
              enableSorting: false,
              meta: { cellClassName: 'py-2 pr-3', headerClassName: 'py-2 pr-3 font-semibold' },
              cell: ({ row: { original: session } }) => (
                <>
                  <button
                    type="button"
                    disabled={
                      !(sessionBusy === session.session_id) &&
                      (!session.is_active ||
                        sessionBusy !== null ||
                        lifecycleReason.trim().length < 1)
                    }
                    {...pendingProps(sessionBusy === session.session_id)}
                    onClick={(event) =>
                      requestRevokeSession(session.session_id, event.currentTarget)
                    }
                    className="rounded-sm border border-hairline px-2 py-1 text-xs disabled:opacity-50 aria-disabled:cursor-wait"
                    data-testid={`admin-user-session-revoke-${session.session_id}`}
                  >
                    {sessionBusy === session.session_id ? '처리 중…' : '강제 로그아웃'}
                  </button>
                </>
              ),
            },
          ]}
          stickyHeader
          manualSorting
        />
      )}
    </div>
  );
}

function lifecycleActionDisabled(
  action: LifecycleActionKind,
  model: AdminUserDetailPageView2Model,
) {
  if (model.lifecycleBusy !== null || model.lifecycleReason.trim().length < 1) return true;
  switch (action) {
    case 'resend-verify':
      return !!model.user.email_verified_at || model.blockedAuthStatus;
    case 'force-password-reset':
      return !model.user.email_verified_at || model.blockedAuthStatus;
    case 'revoke-all':
      return model.activeSessionCount < 1;
    case 'reactivate':
      return !['disabled', 'pending_delete'].includes(model.user.status);
    case 'delete':
      return ['pending_delete', 'deleted'].includes(model.user.status);
    case 'anonymize':
      return model.user.status === 'deleted';
  }
}
