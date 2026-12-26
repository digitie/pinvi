'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { adminErrorText, adminFixedErrorText } from '@/lib/errorText';
import {
  StorageObjectList,
  StorageObjectName,
  storageListState,
  type StorageListState,
} from '@kor-travel/ui/storage';
import { SettingsSection } from '@kor-travel/ui/settings';
import { AdminSettingsPage } from '@/components/admin/AdminSettingsPage';
import { AdminTable, type AdminTableColumn } from '@/components/admin/AdminTable';
import { useServerSort } from '@/lib/admin/use-server-sort';
import { FilterActions, FilterBar, FilterField } from '@/components/admin/filter-bar';
import { adminApi } from '@pinvi/api-client';
import type { AdminFileStorageSettings, AttachmentLibraryItem } from '@pinvi/schemas';
import { Download, Save, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
// T-356: 필터 툴바에 이어 삭제 다이얼로그까지 admin 프리미티브로 전환했다. `AdminButton`
// 별칭은 기존 호출부를 그대로 두기 위해 유지한다(앱 공용 `Button` import는 제거됨).
import { Button as AdminButton } from '@/components/admin/ui/button';
// 사용자 표면 `components/ui/Dialog`(이전 전용 훅) → admin 공통 Radix `Dialog`.
// AlertDialog가 아니라 Dialog인 이유: 이 다이얼로그는 필수 사유를 **입력받는 폼**이고,
// 공통 Radix AlertDialog는 scrim 클릭 닫기를 강제로 끈다 — 전환 전 동작(Escape·scrim 닫기)을
// 유지하려면 Dialog여야 한다.
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/admin/ui/dialog';
import { Input } from '@/components/admin/ui/input';
import { NativeSelect } from '@/components/admin/ui/native-select';
import { NativeSelectOption } from '@/components/admin/ui/native-select-option';
import { FormTextArea } from '@/components/forms/FormTextArea';
import { apiClient } from '@/lib/admin-api';
import { pendingProps } from '@kor-travel/ui/pending';
import { PendingIcon } from '@/components/PendingIcon';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

const scopeLabel: Record<AttachmentLibraryItem['target_scope'], string> = {
  trip: '여행',
  day: '날짜',
  poi: 'POI',
  curated_plan: '추천 계획',
  curated_poi: '추천 POI',
};

const scopeOptions: { value: '' | AttachmentLibraryItem['target_scope']; label: string }[] = [
  { value: '', label: '전체' },
  { value: 'trip', label: '여행' },
  { value: 'day', label: '날짜' },
  { value: 'poi', label: 'POI' },
  { value: 'curated_plan', label: '추천 계획' },
  { value: 'curated_poi', label: '추천 POI' },
];

export default function AdminFilesPage(...args: Parameters<typeof useAdminFilesPageModel>) {
  const viewModel = useAdminFilesPageModel(...args);
  if (viewModel.renderBranch === 'render0') return <AdminFilesPageView0 viewModel={viewModel} />;
  return null;
}

function useAdminFilesPageModel() {
  const [items, setItems] = useState<AttachmentLibraryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [settings, setSettings] = useState<AdminFileStorageSettings | null>(null);
  const [settingsDraft, setSettingsDraft] = useState({
    attachment_max_upload_bytes: '',
    trip_attachment_quota_bytes: '',
    user_attachment_quota_bytes: '',
  });
  const [settingsReason, setSettingsReason] = useState('');
  const [q, setQ] = useState('');
  const [scope, setScope] = useState<'' | AttachmentLibraryItem['target_scope']>('');
  const [listState, setListState] = useState<StorageListState>('loading');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AttachmentLibraryItem | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteReasonError, setDeleteReasonError] = useState<string | null>(null);
  const latestLoadRef = useRef(0);
  const deleteTriggerRef = useRef<HTMLElement | null>(null);
  const fileSectionRef = useRef<HTMLDivElement | null>(null);
  const deleteReasonRef = useRef<HTMLTextAreaElement | null>(null);

  const sort = useServerSort('files', { key: 'created_at', order: 'desc' }, (next) => {
    void applyFilter(next);
  });

  // 정렬이나 필터를 잇달아 바꾸면 늦게 온 앞의 결과는 성공이든 실패든 버린다.
  async function loadFiles(order = sort.params) {
    const turn = ++latestLoadRef.current;
    try {
      const page = await adminApi(apiClient).listFiles({
        q: q.trim() || undefined,
        scope: scope || undefined,
        limit: 100,
        ...order,
      });
      if (turn !== latestLoadRef.current) return;
      setItems(page.items);
      setTotal(page.total);
      setListState('ready');
    } catch (err) {
      if (turn === latestLoadRef.current) setListState(storageListState(false, err ?? true));
    }
  }

  useEffect(() => {
    let cancelled = false;
    const turn = ++latestLoadRef.current;
    const admin = adminApi(apiClient);
    Promise.all([admin.listFiles({ limit: 100 }), admin.getFileSettings()])
      .then(([filePage, nextSettings]) => {
        if (cancelled) return;
        if (turn === latestLoadRef.current) {
          setListState('ready');
          setItems(filePage.items);
          setTotal(filePage.total);
        }
        setSettings(nextSettings);
        setSettingsDraft({
          attachment_max_upload_bytes: String(nextSettings.attachment_max_upload_bytes),
          trip_attachment_quota_bytes: String(nextSettings.trip_attachment_quota_bytes),
          user_attachment_quota_bytes: String(nextSettings.user_attachment_quota_bytes),
        });
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            adminFixedErrorText(
              err,
              '파일 정보와 전역 용량 정책을 불러오지 못했습니다. 페이지를 새로고침하세요.',
            ),
          );
          if (turn === latestLoadRef.current) setListState(storageListState(false, err ?? true));
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function applyFilter(order = sort.params) {
    setListState('loading');
    setError(null);
    await loadFiles(order);
  }

  const download = async (attachmentId: string) => {
    setBusyId(attachmentId);
    setError(null);
    try {
      const res = await adminApi(apiClient).fileDownloadUrl(attachmentId);
      window.open(res.download_url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(adminErrorText(err, '다운로드 링크를 만들지 못했습니다.'));
    } finally {
      setBusyId(null);
    }
  };

  // 사유를 받아야 하는 파괴적 액션 — native prompt 대신 사유 입력 Dialog(DESIGN.md 확인 정책).
  const requestRemove = (item: AttachmentLibraryItem, trigger: HTMLElement | null) => {
    deleteTriggerRef.current = trigger;
    setDeleteReason('');
    setDeleteReasonError(null);
    setError(null);
    setPendingDelete(item);
  };

  const remove = async () => {
    const target = pendingDelete;
    if (!target) return;
    const reason = deleteReason.trim();
    if (!reason) {
      setDeleteReasonError('삭제 사유를 입력하세요.');
      return;
    }
    setBusyId(target.attachment_id);
    setDeleteReasonError(null);
    setError(null);
    try {
      await adminApi(apiClient).deleteFile(target.attachment_id, { access_reason: reason });
      await loadFiles();
      // 삭제된 행의 버튼은 사라진다 — 포커스는 표 컨테이너가 받는다.
      if (!deleteTriggerRef.current?.isConnected) deleteTriggerRef.current = fileSectionRef.current;
      setPendingDelete(null);
    } catch (err) {
      // 실패하면 다이얼로그를 열어 둔 채 원인을 그 안에서 알린다(입력 보존).
      setDeleteReasonError(adminErrorText(err, '삭제하지 못했습니다.'));
    } finally {
      setBusyId(null);
    }
  };

  const saveSettings = async () => {
    setSettingsBusy(true);
    setError(null);
    try {
      const updated = await adminApi(apiClient).updateFileSettings({
        attachment_max_upload_bytes: Number(settingsDraft.attachment_max_upload_bytes),
        trip_attachment_quota_bytes: Number(settingsDraft.trip_attachment_quota_bytes),
        user_attachment_quota_bytes: Number(settingsDraft.user_attachment_quota_bytes),
        access_reason: settingsReason.trim(),
      });
      setSettings(updated);
      setSettingsReason('');
    } catch (err) {
      setError(adminErrorText(err, '설정을 저장하지 못했습니다.'));
    } finally {
      setSettingsBusy(false);
    }
  };

  const columns: AdminTableColumn<AttachmentLibraryItem>[] = [
    {
      key: 'file',
      header: '파일',
      sortable: true,
      sortKey: 'original_filename',
      cell: (row) => (
        <StorageObjectName
          kind="file"
          name={row.original_filename}
          detail={row.content_type + ' · ' + formatBytes(row.byte_size)}
        />
      ),
    },
    {
      key: 'scope',
      header: '대상',
      cell: (row) => (
        <span>
          <span className="block">{scopeLabel[row.target_scope]}</span>
          <span className="block text-xs text-muted">{row.trip_title ?? row.poi_label ?? '—'}</span>
        </span>
      ),
    },
    {
      key: 'uploader',
      header: '업로더',
      cell: (row) => row.uploaded_by_email_masked ?? row.uploaded_by_user_id,
    },
    {
      key: 'created_at',
      header: '등록',
      sortable: true,
      cell: (row) => new Date(row.created_at).toLocaleString('ko-KR'),
    },
    {
      key: 'actions',
      header: '',
      cell: (row) => (
        <span className="flex justify-end gap-1">
          <button
            type="button"
            onClick={() => void download(row.attachment_id)}
            {...pendingProps(busyId === row.attachment_id)}
            aria-label="다운로드"
            className="rounded-sm p-2 text-muted hover:bg-surface-soft hover:text-ink disabled:opacity-50 aria-disabled:cursor-wait"
          >
            <PendingIcon
              pending={busyId === row.attachment_id}
              icon={Download}
              className="h-4 w-4"
            />
          </button>
          <button
            type="button"
            onClick={(event) => requestRemove(row, event.currentTarget)}
            disabled={busyId === row.attachment_id}
            aria-label="삭제"
            className="rounded-sm p-2 text-muted hover:bg-error-bg hover:text-error-text disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </span>
      ),
    },
  ];

  return {
    renderBranch: 'render0' as const,
    applyFilter,
    busyId,
    columns,
    deleteReason,
    deleteReasonError,
    deleteReasonRef,
    deleteTriggerRef,
    error,
    fileSectionRef,
    items,
    listState,
    pendingDelete,
    q,
    remove,
    saveSettings,
    scope,
    setDeleteReason,
    setDeleteReasonError,
    setPendingDelete,
    setQ,
    setScope,
    setSettingsDraft,
    setSettingsReason,
    settings,
    settingsBusy,
    settingsDraft,
    settingsReason,
    sort,
    total,
  };
}

type AdminFilesPageView0Model = Extract<
  ReturnType<typeof useAdminFilesPageModel>,
  { renderBranch: 'render0' }
>;
function AdminFilesPageView0({ viewModel }: { viewModel: AdminFilesPageView0Model }) {
  const {
    applyFilter,
    columns,
    error,
    fileSectionRef,
    items,
    listState,
    pendingDelete,
    q,
    scope,
    setQ,
    setScope,
    sort,
    total,
  } = viewModel;
  return (
    <AdminSettingsPage section="storage" title="파일 관리" description="여행/날짜/POI 첨부 관리">
      {error && (
        <p role="alert" className="rounded-sm bg-error-bg p-3 text-sm text-error-text">
          <ErrorText>{error}</ErrorText>
        </p>
      )}

      <AdminFilesPageSection0_0 viewModel={viewModel} />

      <SettingsSection title="첨부 파일">
        <FilterBar>
          <FilterField className="w-64 max-w-full" htmlFor="admin-files-search" label="검색">
            <Input
              id="admin-files-search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="파일명, 여행명, 이메일"
              data-testid="admin-files-search"
            />
          </FilterField>
          <FilterField htmlFor="admin-files-scope" label="대상">
            <NativeSelect
              id="admin-files-scope"
              value={scope}
              onChange={(e) =>
                setScope(e.target.value as '' | AttachmentLibraryItem['target_scope'])
              }
              data-testid="admin-files-scope"
            >
              {scopeOptions.map((option) => (
                <NativeSelectOption key={option.value || 'all'} value={option.value}>
                  {option.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </FilterField>
          <FilterActions>
            <AdminButton
              variant="outline"
              onClick={() => applyFilter()}
              data-testid="admin-files-search-submit"
            >
              검색
            </AdminButton>
          </FilterActions>
          <span className="self-end text-sm text-muted">{total.toLocaleString('ko-KR')}개</span>
        </FilterBar>

        {/* 마지막 행 삭제 후에도 포커스가 돌아올 컨테이너를 유지한다. */}
        <div ref={fileSectionRef} tabIndex={-1} className="outline-hidden">
          <StorageObjectList
            rows={items}
            state={listState}
            size={{ bytes: (row) => row.byte_size, format: formatBytes }}
            empty="파일이 없습니다."
            onRetry={viewModel.settings ? () => applyFilter() : undefined}
          >
            <AdminTable
              columns={columns}
              serverSort={sort.serverSort}
              rows={items}
              rowKey={(row) => row.attachment_id}
              received
              empty="파일이 없습니다."
            />
          </StorageObjectList>
        </div>
      </SettingsSection>
      {/* 삭제 대상이 있을 때만 마운트한다 — 닫힘 트랜지션 동안 `pendingDelete`가 null이 되어
          제목/파일명이 사라지는 깜빡임을 피한다. 열림/닫힘 상태 소유자는 그대로 `pendingDelete`. */}
      {pendingDelete != null && <AdminFilesPageSection0_1 viewModel={viewModel} />}
    </AdminSettingsPage>
  );
}

function AdminFilesPageSection0_0({ viewModel }: { viewModel: AdminFilesPageView0Model }) {
  const {
    saveSettings,
    setSettingsDraft,
    setSettingsReason,
    settings,
    settingsBusy,
    settingsDraft,
    settingsReason,
  } = viewModel;
  return (
    <SettingsSection title="전역 용량 정책">
      <div className="grid gap-3 lg:grid-cols-4">
        {(
          [
            ['attachment_max_upload_bytes', '개별 파일'],
            ['trip_attachment_quota_bytes', '계획 총량'],
            ['user_attachment_quota_bytes', '사용자 총량'],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="text-sm">
            <span className="mb-1 block text-xs font-semibold text-muted">{label}</span>
            <input
              value={settingsDraft[key]}
              onChange={(e) => setSettingsDraft((prev) => ({ ...prev, [key]: e.target.value }))}
              inputMode="numeric"
              className="h-10 w-full rounded-sm border border-admin-control-line px-3"
              data-testid={`admin-file-setting-${key}`}
            />
            {settings && (
              <span className="mt-1 block text-xs text-muted">{formatBytes(settings[key])}</span>
            )}
          </label>
        ))}
        <div className="space-y-2">
          <FormTextArea
            id="admin-file-settings-reason"
            label="사유"
            value={settingsReason}
            onChange={(e) => setSettingsReason(e.target.value)}
            rows={2}
          />
          <button
            type="button"
            onClick={saveSettings}
            disabled={!settingsBusy && settingsReason.trim().length < 1}
            {...pendingProps(settingsBusy)}
            className="inline-flex h-10 items-center gap-2 rounded-sm bg-cta hover:bg-cta-hover px-3 text-sm font-semibold text-on-primary disabled:opacity-50 aria-disabled:cursor-wait"
            data-testid="admin-file-settings-save"
          >
            <PendingIcon pending={settingsBusy} icon={Save} className="h-4 w-4" />
            저장
          </button>
        </div>
      </div>
    </SettingsSection>
  );
}

function AdminFilesPageSection0_1({ viewModel }: { viewModel: AdminFilesPageView0Model }) {
  const {
    busyId,
    deleteReason,
    deleteReasonError,
    deleteReasonRef,
    deleteTriggerRef,
    pendingDelete,
    remove,
    setDeleteReason,
    setDeleteReasonError,
    setPendingDelete,
  } = viewModel;
  if (pendingDelete == null) return null;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        // 진행 중(busyId)에는 Escape/scrim으로 닫히지 않게 한다 — 전환 전 `busy` 계약 그대로.
        if (!open && busyId == null) setPendingDelete(null);
      }}
    >
      <DialogContent
        className="max-w-md"
        data-testid="admin-file-delete-dialog"
        initialFocus={deleteReasonRef}
        finalFocus={deleteTriggerRef}
      >
        <DialogHeader className="flex-row items-start justify-between gap-3">
          <div className="min-w-0">
            <DialogTitle>파일을 삭제할까요?</DialogTitle>
            <DialogDescription className="mt-1">
              {pendingDelete.original_filename}
            </DialogDescription>
          </div>
        </DialogHeader>
        <div className="p-4">
          <FormTextArea
            ref={deleteReasonRef}
            id="admin-file-delete-reason"
            label="삭제 사유"
            hint="audit log에 남습니다."
            value={deleteReason}
            onChange={(event) => {
              if (deleteReasonError) setDeleteReasonError(null);
              setDeleteReason(event.target.value);
            }}
            error={deleteReasonError ?? undefined}
            disabled={busyId != null}
            maxLength={500}
            rows={3}
            data-testid="admin-file-delete-reason"
          />
        </div>
        <DialogFooter>
          <AdminButton
            type="button"
            variant="outline"
            onClick={() => setPendingDelete(null)}
            disabled={busyId != null}
          >
            취소
          </AdminButton>
          <AdminButton
            type="button"
            variant="destructive-solid"
            onClick={() => void remove()}
            loading={busyId != null}
            data-testid="admin-file-delete-submit"
          >
            삭제
          </AdminButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
