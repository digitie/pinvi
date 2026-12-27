'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { publicErrorText } from '@/lib/errorText';
import { useBackDismiss } from '@kor-travel/ui/back-dismiss';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { LoadFailure } from '@/components/app/LoadFailure';
import { apiClient } from '@/lib/api';
import { ListShownContext } from '@/lib/listShown';
import { useMobileWebLayout } from '@/lib/useMobileWebLayout';
import { pendingProps } from '@kor-travel/ui/pending';
import { storageApi, tripApi } from '@pinvi/api-client';
import {
  allowedUploadMessage,
  buildAttachmentCreate,
  contentTypeFromFile,
  isAllowedUploadFile,
  putToPresigned,
} from '@pinvi/domain';
import type { TripAttachmentResponse } from '@pinvi/schemas';
import {
  ChevronDown,
  ChevronRight,
  Download,
  Loader2,
  Paperclip,
  Trash2,
  Upload,
} from 'lucide-react';
import { type ReactNode, use, useCallback, useEffect, useId, useRef, useState } from 'react';
import { PendingIcon } from '@/components/PendingIcon';

const ATTACHMENT_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,video/mp4,application/pdf';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export interface TripAttachmentsProps {
  tripId: string;
  dayIndex?: number;
  poiId?: string;
  title?: string;
  compact?: boolean;
  readOnly?: boolean;
  /** 여행 응답에 온 파일 수. 있으면 목록은 펼칠 때만 받는다. */
  knownCount?: number | null;
  /** 파일 수를 모를 때 펼치기 전에 목록을 받을지. 기본 true. */
  eager?: boolean;
  /** 파일을 올리거나 지운 뒤. */
  onChanged?: () => void;
}

export function TripAttachments(...args: Parameters<typeof useTripAttachmentsModel>) {
  const viewModel = useTripAttachmentsModel(...args);
  if (viewModel.renderBranch === 'render0') return <TripAttachmentsView0 viewModel={viewModel} />;
  return null;
}

export interface TripAttachmentsDisclosureProps extends Omit<TripAttachmentsProps, 'compact'> {
  /**
   * 열기 버튼(`trigger`)과 펼친 파일 영역(`panel`, 닫혀 있으면 null)을 호출부가 따로 배치한다 — 일자는
   * 날짜 편집 아이콘 옆에 버튼을, 날짜 바로 아래에 목록을 둔다(2026-11-16 소유자 요청 12).
   */
  children: (parts: {
    trigger: ReactNode;
    panel: ReactNode;
    count: number;
    toggle: () => void;
  }) => ReactNode;
}

/** 버튼(파일 수 + `>`)과 펼침 영역을 나눠 배치하는 첨부. 목록·업로드 상태는 하나다. */
export function TripAttachmentsDisclosure({ children, ...props }: TripAttachmentsDisclosureProps) {
  const viewModel = useTripAttachmentsModel({ ...props, compact: true });
  const mobile = useMobileWebLayout();
  const listShown = use(ListShownContext);
  // 펼친 파일 목록도 뒤로 가기로 먼저 접는다.
  useBackDismiss({
    open: mobile && listShown && viewModel.listOpen,
    onDismiss: () => viewModel.setListOpen(false),
  });
  return (
    <>
      {children({
        trigger: <TripAttachmentsTrigger viewModel={viewModel} />,
        panel: viewModel.listOpen ? <TripAttachmentsPanel viewModel={viewModel} /> : null,
        count: viewModel.count,
        toggle: () => viewModel.setListOpen((open) => !open),
      })}
    </>
  );
}

function useTripAttachmentsModel({
  tripId,
  dayIndex,
  poiId,
  title = '첨부',
  compact = false,
  readOnly = false,
  knownCount = null,
  eager = true,
  onChanged,
}: TripAttachmentsProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listId = useId();
  const [items, setItems] = useState<TripAttachmentResponse[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  // 목록 불러오기 오류와 사용자 동작(파일 선택·업로드·다운로드·삭제) 오류를 나눈다. 하나로 두면 늦게 끝난
  // 첫 목록 응답의 `setError(null)`이 그 사이 낸 형식 거부 안내를 지웠다(2026-11-16 live POI-023).
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<TripAttachmentResponse | null>(null);
  // 지운 파일의 단추는 사라진다. 그때 포커스를 돌려줄 자리다.
  const deleteReturnRef = useRef<HTMLElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const reload = useCallback(async () => {
    try {
      if (poiId) {
        setItems(await tripApi(apiClient).listPoiAttachments(tripId, poiId));
      } else if (dayIndex != null) {
        setItems(await tripApi(apiClient).listDayAttachments(tripId, dayIndex));
      } else {
        setItems(await tripApi(apiClient).listAttachments(tripId));
      }
      setLoadError(null);
    } catch (err) {
      setLoadError(publicErrorText(err, '첨부를 불러오지 못했습니다.'));
    } finally {
      setLoading(false);
    }
  }, [dayIndex, poiId, tripId]);

  const lazy = knownCount != null || !eager;
  const wanted = !lazy || listOpen;
  useEffect(() => {
    if (!wanted) return;
    void (async () => {
      await reload();
    })();
    // 펼친 동안 여행 응답의 파일 수가 바뀌면(다른 동행이 올림) 목록도 다시 받는다.
  }, [reload, wanted, knownCount]);

  const onPick = async (file: File) => {
    if (file.size === 0) {
      setError('빈 파일은 업로드할 수 없습니다.');
      return;
    }
    if (!isAllowedUploadFile(file)) {
      setError(allowedUploadMessage());
      return;
    }
    const contentType = contentTypeFromFile(file);
    setUploading(true);
    setError(null);
    try {
      const up = await storageApi(apiClient).createUploadUrl({
        filename: file.name,
        content_type: contentType,
        content_length: file.size,
        purpose: poiId
          ? 'poi_attachment'
          : dayIndex != null
            ? 'trip_day_attachment'
            : 'trip_attachment',
      });
      await putToPresigned(up, file);
      if (poiId) {
        await tripApi(apiClient).createPoiAttachment(
          tripId,
          poiId,
          buildAttachmentCreate(up, file),
        );
      } else if (dayIndex != null) {
        await tripApi(apiClient).createDayAttachment(
          tripId,
          dayIndex,
          buildAttachmentCreate(up, file),
        );
      } else {
        await tripApi(apiClient).createAttachment(tripId, buildAttachmentCreate(up, file));
      }
      await reload();
      setListOpen(true);
      onChanged?.();
    } catch (err) {
      setError(publicErrorText(err, err instanceof Error ? err.message : '업로드에 실패했습니다.'));
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const download = async (attachmentId: string) => {
    setBusyId(attachmentId);
    setError(null);
    try {
      const res = poiId
        ? await tripApi(apiClient).poiAttachmentDownloadUrl(tripId, poiId, attachmentId)
        : dayIndex != null
          ? await tripApi(apiClient).dayAttachmentDownloadUrl(tripId, dayIndex, attachmentId)
          : await tripApi(apiClient).attachmentDownloadUrl(tripId, attachmentId);
      window.open(res.download_url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(publicErrorText(err, '다운로드 링크를 만들지 못했습니다.'));
    } finally {
      setBusyId(null);
    }
  };

  const requestRemove = (item: TripAttachmentResponse, trigger: HTMLElement) => {
    deleteReturnRef.current = trigger;
    setPendingDelete(item);
  };

  const remove = async () => {
    if (!pendingDelete) return;
    const attachmentId = pendingDelete.attachment_id;
    setBusyId(attachmentId);
    setError(null);
    try {
      if (poiId) {
        await tripApi(apiClient).deletePoiAttachment(tripId, poiId, attachmentId);
      } else if (dayIndex != null) {
        await tripApi(apiClient).deleteDayAttachment(tripId, dayIndex, attachmentId);
      } else {
        await tripApi(apiClient).deleteAttachment(tripId, attachmentId);
      }
      deleteReturnRef.current = listRef.current;
      await reload();
      onChanged?.();
    } catch (err) {
      setError(publicErrorText(err, '삭제에 실패했습니다.'));
    } finally {
      setBusyId(null);
      setPendingDelete(null);
    }
  };

  return {
    renderBranch: 'render0' as const,
    busyId,
    readOnly,
    compact,
    deleteReturnRef,
    // 펼치기 전이거나 목록을 받지 못했으면 여행 응답의 수를 쓴다.
    count: lazy && (!listOpen || items == null) ? (knownCount ?? 0) : (items?.length ?? 0),
    download,
    error,
    inputRef,
    items,
    listId,
    listOpen,
    listRef,
    loadError,
    loading,
    onPick,
    pendingDelete,
    reload,
    remove,
    requestRemove,
    setPendingDelete,
    setListOpen,
    title,
    uploading,
  };
}

type TripAttachmentsView0Model = Extract<
  ReturnType<typeof useTripAttachmentsModel>,
  { renderBranch: 'render0' }
>;
function TripAttachmentsView0({ viewModel }: { viewModel: TripAttachmentsView0Model }) {
  return <TripAttachmentsSection0_0 viewModel={viewModel} />;
}

function TripAttachmentsSection0_0({ viewModel }: { viewModel: TripAttachmentsView0Model }) {
  const { compact, error, listOpen, loadError, reload } = viewModel;
  return (
    <section
      className={
        compact
          ? 'space-y-2 border-t border-hairline pt-2'
          : 'space-y-3 rounded-sm border border-hairline bg-canvas p-4'
      }
      aria-label="첨부"
    >
      <TripAttachmentsSection0_0Part0 viewModel={viewModel} />

      {error && (
        <p role="alert" className="rounded-sm bg-error-bg px-3 py-2 text-xs text-error-text">
          <ErrorText>{error}</ErrorText>
        </p>
      )}

      {loadError && <LoadFailure message={loadError} onRetry={reload} />}

      {listOpen && <TripAttachmentsSection0_0Part1 viewModel={viewModel} />}
    </section>
  );
}

function TripAttachmentsSection0_0Part0({ viewModel }: { viewModel: TripAttachmentsView0Model }) {
  const { compact, title, setListOpen, listOpen, listId, uploading, inputRef, onPick } = viewModel;
  return (
    <div className="flex items-center justify-between gap-2">
      <h2
        className={
          compact
            ? 'flex items-center gap-1.5 text-xs font-bold text-ink'
            : 'flex items-center gap-2 text-sm font-bold text-ink'
        }
      >
        <Paperclip
          className={compact ? 'h-3.5 w-3.5 text-primary' : 'h-4 w-4 text-primary'}
          aria-hidden="true"
        />
        {title}
      </h2>
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => setListOpen((open) => !open)}
          aria-label={`${title} 목록 ${listOpen ? '닫기' : '열기'}`}
          aria-controls={listId}
          aria-expanded={listOpen}
          title={listOpen ? '파일 목록 닫기' : '파일 목록 열기'}
          className={
            compact
              ? 'inline-flex h-7 w-7 items-center justify-center rounded-sm border border-hairline bg-canvas text-muted hover:bg-surface-soft hover:text-ink'
              : 'inline-flex size-11 items-center justify-center rounded-sm border border-hairline text-muted hover:bg-surface-soft hover:text-ink'
          }
          data-testid="trip-attachment-toggle"
        >
          {listOpen ? (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
        {!viewModel.readOnly && (
          <label
            aria-label={`${title} 올리기`}
            title="파일 올리기"
            className={
              compact
                ? 'inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-sm bg-cta text-on-primary hover:bg-cta-hover'
                : 'inline-flex size-11 cursor-pointer items-center justify-center rounded-sm bg-cta text-on-primary hover:bg-cta-hover'
            }
          >
            <PendingIcon pending={uploading} icon={Upload} className="h-4 w-4" />
            <input
              ref={inputRef}
              type="file"
              accept={ATTACHMENT_ACCEPT}
              className="sr-only"
              data-testid="attachment-input"
              disabled={uploading}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void onPick(file);
              }}
            />
          </label>
        )}
      </div>
    </div>
  );
}

function TripAttachmentsTrigger({ viewModel }: { viewModel: TripAttachmentsView0Model }) {
  const { loadError, items, listId, listOpen, loading, setListOpen, title } = viewModel;
  const count = loading || items == null ? null : items.length;
  const hint =
    loadError ?? (count == null ? '파일 불러오는 중' : count > 0 ? `파일 ${count}개` : '파일 없음');
  return (
    <button
      type="button"
      onClick={() => setListOpen((open) => !open)}
      aria-label={`${title} 목록 ${listOpen ? '닫기' : '열기'}`}
      aria-controls={listOpen ? listId : undefined}
      aria-expanded={listOpen}
      title={hint}
      // 시각은 작게(28px), 누름 영역은 WCAG 2.5.8 최소(24px) 이상을 유지한다.
      className="inline-flex h-7 min-w-7 shrink-0 items-center justify-center gap-0.5 rounded-sm px-1 text-muted hover:bg-surface-soft hover:text-ink aria-expanded:bg-ink aria-expanded:text-on-primary"
      data-testid="trip-attachment-toggle"
      data-attachment-count={count ?? undefined}
    >
      <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
      {count != null && count > 0 && (
        <span className="text-xs font-semibold tabular-nums" aria-hidden="true">
          {count}
        </span>
      )}
    </button>
  );
}

function TripAttachmentsPanel({ viewModel }: { viewModel: TripAttachmentsView0Model }) {
  const { error, inputRef, loadError, onPick, reload, title, uploading } = viewModel;
  return (
    <section
      className="space-y-2 rounded-sm border border-hairline bg-canvas p-2"
      aria-label="첨부"
      data-testid="trip-attachment-panel"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-xs font-bold text-ink">
          <Paperclip className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          {title}
        </h2>
        {!viewModel.readOnly && (
          <label
            aria-label={`${title} 올리기`}
            title="파일 올리기"
            className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-sm bg-cta text-on-primary hover:bg-cta-hover"
          >
            <PendingIcon pending={uploading} icon={Upload} className="h-4 w-4" />
            <input
              ref={inputRef}
              type="file"
              accept={ATTACHMENT_ACCEPT}
              className="sr-only"
              data-testid="attachment-input"
              disabled={uploading}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void onPick(file);
              }}
            />
          </label>
        )}
      </div>
      {error && (
        <p role="alert" className="rounded-sm bg-error-bg px-3 py-2 text-xs text-error-text">
          <ErrorText>{error}</ErrorText>
        </p>
      )}
      {loadError && <LoadFailure message={loadError} onRetry={reload} />}
      <TripAttachmentsSection0_0Part1 viewModel={viewModel} />
    </section>
  );
}

function TripAttachmentsSection0_0Part1({ viewModel }: { viewModel: TripAttachmentsView0Model }) {
  const { listId, listRef, loading, compact, items, download, busyId, requestRemove } = viewModel;
  return (
    <div id={listId} ref={listRef} tabIndex={-1} className="outline-hidden">
      {loading ? (
        <div
          className={
            compact
              ? 'flex min-h-11 items-center justify-center text-xs text-muted'
              : 'flex h-16 items-center justify-center text-sm text-muted'
          }
        >
          <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
          불러오는 중…
        </div>
      ) : items == null ? null : items.length === 0 ? (
        <p
          className={
            compact
              ? 'px-1 text-xs text-muted'
              : 'rounded-sm bg-surface-soft px-3 py-2 text-sm text-muted'
          }
        >
          파일 없음
        </p>
      ) : (
        <ul className="space-y-1" data-testid="trip-attachment-list">
          {items.map((item) => (
            <li
              key={item.attachment_id}
              className={
                compact
                  ? 'flex flex-wrap items-center justify-between gap-2 rounded-sm bg-canvas px-2 py-1.5 text-xs'
                  : 'flex flex-wrap items-center justify-between gap-2 rounded-sm border border-hairline px-3 py-2 text-sm'
              }
            >
              <span className="min-w-0">
                <span className="block truncate font-medium text-ink">
                  {item.original_filename}
                </span>
                <span className="text-xs text-muted">
                  {item.content_type} · {formatBytes(item.byte_size)}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => void download(item.attachment_id)}
                  {...pendingProps(busyId === item.attachment_id)}
                  aria-label="다운로드"
                  className="focus-ring inline-flex size-11 items-center justify-center rounded-sm text-muted hover:bg-surface-soft hover:text-ink disabled:opacity-50 aria-disabled:cursor-wait"
                >
                  <PendingIcon
                    pending={busyId === item.attachment_id}
                    icon={Download}
                    className="h-4 w-4"
                  />
                </button>
                {!viewModel.readOnly && (
                  <button
                    type="button"
                    onClick={(event) => requestRemove(item, event.currentTarget)}
                    disabled={busyId === item.attachment_id}
                    aria-label="삭제"
                    className="focus-ring inline-flex size-11 items-center justify-center rounded-sm text-muted hover:bg-error-bg hover:text-error-text disabled:opacity-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {!viewModel.readOnly && <TripAttachmentDeleteDialog viewModel={viewModel} />}
    </div>
  );
}

function TripAttachmentDeleteDialog({ viewModel }: { viewModel: TripAttachmentsView0Model }) {
  const { busyId, deleteReturnRef, pendingDelete, remove, setPendingDelete } = viewModel;
  return (
    <ConfirmDialog
      open={pendingDelete != null}
      tone="danger"
      title="이 파일을 삭제할까요?"
      description={`${pendingDelete?.original_filename ?? ''} · 삭제하면 되돌릴 수 없습니다.`}
      confirmLabel="삭제"
      busy={busyId != null}
      onConfirm={() => void remove()}
      onCancel={() => setPendingDelete(null)}
      returnFocusRef={deleteReturnRef}
      testId="trip-attachment-delete"
    />
  );
}
