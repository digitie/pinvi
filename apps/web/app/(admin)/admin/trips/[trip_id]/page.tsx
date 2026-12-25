'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { adminErrorText } from '@/lib/errorText';
import { BasemapPicker, useMapBasemap, type BasemapLayer } from '@kor-travel/ui/map-engine';
import { AdminPage, Section } from '@/components/admin/AdminPage';
import { AdminTable, type AdminTableColumn } from '@/components/admin/AdminTable';
import { Button } from '@/components/admin/ui/button';
import { ApiError, adminApi } from '@pinvi/api-client';
import { apiClient } from '@/lib/admin-api';
import { resolveMarkerStyle } from '@pinvi/domain';
import type {
  AdminAuditEntry,
  AdminOperationImpact,
  AdminOperationResult,
  AdminTripCompanionSummary,
  AdminTripDaySummary,
  AdminTripDetail,
  AdminTripPoiSummary,
  AdminTripShareLinkSummary,
  AdminTripSummary,
  AttachmentLibraryItem,
  TripStatus,
} from '@pinvi/schemas';
import { Copy, Download, ExternalLink, MapPin, MoveRight, Search, Trash2, X } from 'lucide-react';
import Link from 'next/link';
import { redirect, useParams, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type ComponentProps } from 'react';
// KTM `src/components/ui/dialog.tsx` 프리미티브로 수렴(T-356) — 이 페이지의 세 모달이 손으로
// 들고 있던 scrim/`role="dialog"`/`aria-modal`을 공통 Radix가 대신한다.
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/admin/ui/dialog';
import { FormTextArea } from '@/components/forms/FormTextArea';
import {
  MakiMarker,
  MapLoadingSkeleton,
  Popup,
  VWorldMap,
} from '@/components/map/vworldPrimitives';
import { codeLabel } from '@/lib/admin/code-label';

const STATUSES: { value: TripStatus; label: string }[] = [
  { value: 'draft', label: '초안' },
  { value: 'planned', label: '계획' },
  { value: 'in_progress', label: '진행' },
  { value: 'completed', label: '완료' },
  { value: 'archived', label: '보관' },
];

type TripOperationMode =
  'trip_copy' | 'trip_move' | 'trip_delete' | 'day_copy' | 'day_move' | 'day_delete';

const TRIP_OPERATION_LABELS: Record<TripOperationMode, string> = {
  trip_copy: '여행 복사',
  trip_move: '여행 소유자 이전',
  trip_delete: '여행 삭제',
  day_copy: '날짜 복사',
  day_move: '날짜 이동',
  day_delete: '날짜 삭제',
};

const OPERATION_MODES: { value: TripOperationMode; label: string }[] = [
  { value: 'trip_copy', label: TRIP_OPERATION_LABELS.trip_copy },
  { value: 'trip_move', label: TRIP_OPERATION_LABELS.trip_move },
  { value: 'trip_delete', label: TRIP_OPERATION_LABELS.trip_delete },
  { value: 'day_copy', label: TRIP_OPERATION_LABELS.day_copy },
  { value: 'day_move', label: TRIP_OPERATION_LABELS.day_move },
  { value: 'day_delete', label: TRIP_OPERATION_LABELS.day_delete },
];

const formatDate = (value: string | null) =>
  value ? new Date(value).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' }) : '—';

const formatDateTime = (value: string | null) =>
  value ? new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) : '—';

const formatTime = (value: string | null) =>
  value
    ? new Date(value).toLocaleTimeString('ko-KR', {
        timeZone: 'Asia/Seoul',
        ...{ hour: '2-digit', minute: '2-digit' },
      })
    : '—';

const formatAmount = (value: string | null, currency: string) =>
  value === null ? '—' : `${value} ${currency}`;

const formatBytes = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

const formatAffected = (affected: Record<string, number>) =>
  Object.entries(affected)
    .map(([key, value]) => `${key} ${value}`)
    .join(' / ');

const attachmentScopeLabel: Record<AttachmentLibraryItem['target_scope'], string> = {
  trip: '여행',
  day: '날짜',
  poi: 'POI',
  curated_plan: '추천 계획',
  curated_poi: '추천 POI',
};

const formatDayLabel = (dayIndex: number, date: string | null, title: string | null) => {
  const prefix = `${dayIndex}일차`;
  const parts = [date ? formatDate(date) : null, title].filter(Boolean);
  return parts.length > 0 ? `${prefix} · ${parts.join(' · ')}` : prefix;
};

const companionColumns: AdminTableColumn<AdminTripCompanionSummary>[] = [
  {
    key: 'user',
    header: '사용자',
    cell: (row) =>
      row.user_id ? (
        <Link href={`/admin/users/${row.user_id}`} className="text-primary underline">
          {row.invited_email_masked ?? row.user_id}
        </Link>
      ) : (
        <span className="inline-flex items-center rounded-sm bg-surface-soft px-2 py-1 text-xs text-muted">
          미가입 초대
        </span>
      ),
  },
  {
    key: 'invited_email_masked',
    header: '초대 이메일',
    cell: (row) => <span className="font-mono text-xs">{row.invited_email_masked ?? '—'}</span>,
  },
  {
    key: 'invited_nickname',
    header: '닉네임',
    cell: (row) => row.invited_nickname ?? '—',
  },
  {
    key: 'role',
    header: '역할',
    cell: (row) => row.role,
  },
  {
    key: 'joined_at',
    header: '가입',
    sortable: true,
    sortValue: (row) => (row.joined_at ? new Date(row.joined_at).getTime() : 0),
    cell: (row) => formatDateTime(row.joined_at),
  },
  {
    key: 'invited_at',
    header: '초대',
    sortable: true,
    sortValue: (row) => new Date(row.invited_at).getTime(),
    cell: (row) => formatDateTime(row.invited_at),
  },
];

const dayColumns: AdminTableColumn<AdminTripDaySummary>[] = [
  {
    key: 'day_index',
    header: '일차',
    sortable: true,
    sortValue: (row) => row.day_index,
    cell: (row) => `${row.day_index}일차`,
  },
  {
    key: 'date',
    header: '날짜',
    sortable: true,
    sortValue: (row) => (row.date ? new Date(row.date).getTime() : 0),
    cell: (row) => formatDate(row.date),
  },
  {
    key: 'title',
    header: '제목',
    cell: (row) => row.title ?? '—',
  },
  {
    key: 'poi_count',
    header: 'POI',
    sortable: true,
    sortValue: (row) => row.poi_count,
    cell: (row) => row.poi_count,
  },
  {
    key: 'note',
    header: '메모',
    cell: (row) => row.note ?? '—',
  },
];

const poiColumns: AdminTableColumn<AdminTripPoiSummary>[] = [
  {
    key: 'day',
    header: '날짜',
    sortable: true,
    sortValue: (row) => row.day_index,
    cell: (row) => formatDayLabel(row.day_index, row.day_date, row.day_title),
  },
  {
    key: 'feature_label',
    header: 'POI',
    cell: (row) => (
      <span className="inline-flex items-center gap-2">
        <MapPin className="h-4 w-4 text-muted" aria-hidden="true" />
        <span>{row.feature_label ?? row.feature_id ?? 'Feature 없는 POI'}</span>
      </span>
    ),
  },
  {
    key: 'planned_arrival_at',
    header: '도착/출발',
    sortable: true,
    sortValue: (row) =>
      row.planned_arrival_at ? new Date(row.planned_arrival_at).getTime() : row.day_index,
    cell: (row) =>
      `${formatTime(row.planned_arrival_at)} / ${formatTime(row.planned_departure_at)}`,
  },
  {
    key: 'sort_order',
    header: '순서',
    cell: (row) => <span className="font-mono text-xs">{row.sort_order}</span>,
  },
  {
    key: 'feature_link_broken_at',
    header: '연결',
    cell: (row) => (row.feature_link_broken_at ? '끊김' : row.feature_id ? '정상' : '없음'),
  },
];

const shareLinkColumns: AdminTableColumn<AdminTripShareLinkSummary>[] = [
  {
    key: 'share_id',
    header: '공유 ID',
    cell: (row) => <span className="font-mono text-xs">{row.share_id}</span>,
  },
  {
    key: 'visibility',
    header: '권한',
    cell: (row) => codeLabel(row.visibility),
  },
  {
    key: 'expires_at',
    header: '만료',
    cell: (row) => formatDateTime(row.expires_at),
  },
  {
    key: 'revoked_at',
    header: '폐기',
    cell: (row) => formatDateTime(row.revoked_at),
  },
  {
    key: 'last_used_at',
    header: '마지막 사용',
    cell: (row) => formatDateTime(row.last_used_at),
  },
];

const attachmentColumns: AdminTableColumn<AttachmentLibraryItem>[] = [
  {
    key: 'file',
    header: '파일',
    cell: (row) => (
      <span>
        <span className="block font-semibold text-ink">{row.original_filename}</span>
        <span className="block text-xs text-muted">
          {row.content_type} · {formatBytes(row.byte_size)}
        </span>
      </span>
    ),
  },
  {
    key: 'scope',
    header: '대상',
    cell: (row) => (
      <span>
        <span className="block">{attachmentScopeLabel[row.target_scope]}</span>
        <span className="block text-xs text-muted">
          {row.trip_day_index ? `${row.trip_day_index}일차` : (row.poi_label ?? '—')}
        </span>
      </span>
    ),
  },
  {
    key: 'uploaded_by',
    header: '업로더',
    cell: (row) => (
      <Link href={`/admin/users/${row.uploaded_by_user_id}`} className="text-primary underline">
        {row.uploaded_by_email_masked ?? row.uploaded_by_user_id}
      </Link>
    ),
  },
  {
    key: 'download',
    header: '',
    cell: (row) => (
      <button
        type="button"
        onClick={async () => {
          const res = await adminApi(apiClient).fileDownloadUrl(row.attachment_id);
          window.open(res.download_url, '_blank', 'noopener,noreferrer');
        }}
        aria-label="다운로드"
        className="rounded-sm p-2 text-muted hover:bg-surface-soft hover:text-ink"
      >
        <Download className="h-4 w-4" aria-hidden="true" />
      </button>
    ),
  },
];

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

/** 이름 창이 핀(높이 73px)을 덮지 않게 한다. 위에 자리가 모자라면 지도가 창을 핀 아래에 놓는다. */
const POI_POPUP_OFFSET = {
  bottom: [0, -72],
  'bottom-left': [0, -72],
  'bottom-right': [0, -72],
  center: [0, 0],
  left: [0, 0],
  right: [0, 0],
  top: [0, 0],
  'top-left': [0, 0],
  'top-right': [0, 0],
} satisfies ComponentProps<typeof Popup>['offset'];

function AdminPoiMapPreview({ poi }: { poi: AdminTripPoiSummary }) {
  const [layerType, setLayerType] = useState<BasemapLayer>('Base');
  const basemap = useMapBasemap({ layerType, onLayerChange: setLayerType });
  if (poi.lon == null || poi.lat == null) {
    return (
      <div
        className="flex h-64 items-center justify-center rounded-sm border border-hairline bg-surface-soft text-sm text-muted"
        data-testid="admin-trip-poi-map-empty"
      >
        좌표가 없는 POI입니다.
      </div>
    );
  }

  const center: [number, number] = [poi.lon, poi.lat];
  const title = poi.feature_label ?? poi.feature_id ?? 'POI';
  const marker = resolveMarkerStyle({
    customColor: poi.custom_marker_color,
    customIcon: poi.custom_marker_icon,
    snapshot: poi.feature_snapshot,
  });
  return (
    <div>
      <div
        className="relative h-72 overflow-hidden rounded-sm border border-hairline sm:h-64"
        data-testid="admin-trip-poi-map"
      >
        <VWorldMap
          apiKey={process.env.NEXT_PUBLIC_VWORLD_API_KEY ?? ''}
          center={center}
          zoom={15}
          {...basemap.mapProps}
          navigation
          scale={false}
          geolocate={false}
          animateCameraChanges={false}
          loadingSkeleton={<MapLoadingSkeleton />}
          className="h-full min-h-64"
          unsupportedTileFallback={{ label: 'VWorld tile' }}
        >
          <MakiMarker
            lngLat={center}
            icon={marker.icon}
            color={marker.hex}
            title={title}
            selected
            ariaLabel={title}
          />
          <Popup lngLat={center} maxWidth="240px" closeButton={false} offset={POI_POPUP_OFFSET}>
            <div className="space-y-1">
              <p className="truncate text-sm font-semibold text-ink">{title}</p>
              <p className="text-xs text-muted">
                {poi.lon.toFixed(5)}, {poi.lat.toFixed(5)}
              </p>
            </div>
          </Popup>
        </VWorldMap>
        {process.env.NEXT_PUBLIC_VWORLD_API_KEY ? (
          <BasemapPicker value={layerType} onChange={setLayerType} />
        ) : null}
        <div className="sr-only" aria-hidden="true" data-testid="admin-trip-poi-map-marker-legend">
          <span
            data-testid="admin-trip-poi-map-marker-style"
            data-poi-id={poi.attachment_id}
            data-marker-color={marker.color}
            data-marker-hex={marker.hex}
            data-marker-icon={marker.icon}
            data-marker-source={marker.source}
            data-marker-selected="true"
            data-marker-broken={poi.feature_link_broken_at ? 'true' : 'false'}
            data-marker-category={marker.category ?? ''}
            data-marker-kind={marker.kind ?? ''}
          >
            {title}
          </span>
        </div>
      </div>
      {/* 지도가 낮아 팝업과 겹치므로 중단 안내는 지도 아래에 둔다. */}
      {basemap.notice && <div className="map-basemap-notice mt-2">{basemap.notice}</div>}
    </div>
  );
}

function AdminTripPoiDialog({ poi, onClose }: { poi: AdminTripPoiSummary; onClose: () => void }) {
  const title = poi.feature_label ?? poi.feature_id ?? 'Feature 없는 POI';
  const marker = resolveMarkerStyle({
    customColor: poi.custom_marker_color,
    customIcon: poi.custom_marker_icon,
    snapshot: poi.feature_snapshot,
  });
  return (
    // `open`은 상수 true — 열림/닫힘은 계속 호출부의 `selectedPoi`가 소유한다.
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-5xl" data-testid="admin-trip-poi-dialog">
        <DialogHeader>
          <div className="min-w-0">
            <DialogTitle>{title}</DialogTitle>
            <p className="mt-1 font-mono text-xs text-muted">{poi.attachment_id}</p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href={`/admin/pois/${poi.attachment_id}`}
              className="inline-flex h-10 items-center gap-2 rounded-sm border border-hairline px-3 text-sm text-ink hover:bg-surface-soft"
              data-testid="admin-trip-poi-detail-link"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              POI 상세
            </Link>
            {/* e2e는 `getByRole('button', { name: '닫기' })`를 strict mode로 잡는다 —
                이 화면의 '닫기' 버튼은 이 하나뿐이어야 한다. */}
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={onClose}
              aria-label="닫기"
            >
              <X aria-hidden="true" />
            </Button>
          </div>
        </DialogHeader>

        <div className="grid grid-cols-1 gap-5 p-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="space-y-4">
            <AdminPoiMapPreview poi={poi} />
            <pre
              className="max-h-72 overflow-auto rounded-sm border border-hairline bg-surface-soft p-3 text-xs"
              data-testid="admin-trip-poi-snapshot"
            >
              {JSON.stringify(poi.feature_snapshot, null, 2)}
            </pre>
          </div>
          <dl className="grid content-start gap-3 text-sm">
            <div>
              <dt className="text-xs text-muted">날짜</dt>
              <dd>{formatDayLabel(poi.day_index, poi.day_date, poi.day_title)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">주소</dt>
              <dd>{poi.address_label ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">장소 ID</dt>
              <dd className="break-all font-mono text-xs">{poi.feature_id ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">추가자</dt>
              <dd>
                <Link
                  href={`/admin/users/${poi.added_by_user_id}`}
                  className="text-primary underline"
                >
                  {poi.added_by_email_masked ?? poi.added_by_user_id}
                </Link>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">도착 / 출발</dt>
              <dd>
                {formatDateTime(poi.planned_arrival_at)} /{' '}
                {formatDateTime(poi.planned_departure_at)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">예산 / 실사용</dt>
              <dd>
                {formatAmount(poi.budget_amount, poi.currency)} /{' '}
                {formatAmount(poi.actual_amount, poi.currency)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">마커</dt>
              <dd>
                {poi.custom_marker_color ?? '—'} / {poi.custom_marker_icon ?? '—'}
              </dd>
              <dd className="mt-1 text-xs text-muted" data-testid="admin-trip-poi-resolved-marker">
                표시 {marker.color} / {marker.icon} · {marker.source}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">URL</dt>
              <dd className="break-all">{poi.user_url ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">메모</dt>
              <dd>{poi.user_note ?? '—'}</dd>
            </div>
          </dl>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** 삭제를 고른 때 되돌릴 수 있는지 알린다. */
function DeleteNotice({
  mode,
  childPolicy,
}: {
  mode: TripOperationMode;
  childPolicy: 'keep' | 'delete';
}) {
  if (mode !== 'trip_delete' && mode !== 'day_delete') return null;
  return (
    <div
      className="mt-4 space-y-1 rounded-sm bg-error-bg p-3 text-sm text-error-text"
      data-testid="admin-trip-delete-notice"
    >
      {mode === 'day_delete' ? (
        <p>되돌릴 수 없습니다. 이 날짜의 장소·파일·댓글도 함께 삭제됩니다.</p>
      ) : (
        <>
          <p>
            여행은 소유자의 휴지통으로 옮겨집니다. 소유자가 30일 안에 되살릴 수 있고, 관리
            화면에서는 되살릴 수 없습니다.
          </p>
          {childPolicy === 'delete' && (
            <p>
              함께 삭제하는 장소·파일·댓글과 공유 링크는 되돌릴 수 없습니다. 여행을 되살려도
              돌아오지 않습니다.
            </p>
          )}
        </>
      )}
    </div>
  );
}

/** 창의 실행 단추. 삭제는 위험 색과 "삭제"로 보인다. */
function OperationConfirmButton({
  mode,
  disabled,
  acting,
  onConfirm,
}: {
  mode: TripOperationMode;
  disabled: boolean;
  acting: boolean;
  onConfirm: () => void;
}) {
  const deleting = mode === 'trip_delete' || mode === 'day_delete';
  return (
    <Button
      type="button"
      variant={deleting ? 'destructive-solid' : 'default'}
      disabled={disabled}
      loading={acting}
      onClick={onConfirm}
      data-testid="admin-trip-operation-confirm"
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
      {impact.warnings.length > 0 && (
        <div className="text-xs text-muted">
          {impact.warnings.map((warning) => (
            <p key={warning}>{warning}</p>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AdminTripDetailPage(
  ...args: Parameters<typeof useAdminTripDetailPageModel>
) {
  const viewModel = useAdminTripDetailPageModel(...args);
  if (viewModel.renderBranch === 'render0')
    return <AdminTripDetailPageView0 viewModel={viewModel} />;
  if (viewModel.renderBranch === 'render1') return <AdminTripDetailPageView1 />;
  if (viewModel.renderBranch === 'render2')
    return <AdminTripDetailPageView2 viewModel={viewModel} />;
  return null;
}

function useAdminTripDetailPageModel() {
  const router = useRouter();
  const params = useParams<{ trip_id: string }>();
  const tripId = params.trip_id;
  const [trip, setTrip] = useState<AdminTripDetail | null>(null);
  const [statusDraft, setStatusDraft] = useState<TripStatus>('draft');
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [reason, setReason] = useState('');
  const [showStatusDialog, setShowStatusDialog] = useState(false);
  const [acting, setActing] = useState(false);
  const [selectedPoi, setSelectedPoi] = useState<AdminTripPoiSummary | null>(null);
  const [showOperationDialog, setShowOperationDialog] = useState(false);
  const [operationMode, setOperationMode] = useState<TripOperationMode>('day_move');
  const [operationDayIndex, setOperationDayIndex] = useState(1);
  const [operationReason, setOperationReason] = useState('');
  const [operationError, setOperationError] = useState<string | null>(null);
  const [operationImpact, setOperationImpact] = useState<AdminOperationImpact | null>(null);
  const [operationResult, setOperationResult] = useState<AdminOperationResult | null>(null);
  const [targetTripQuery, setTargetTripQuery] = useState('');
  const [targetTrips, setTargetTrips] = useState<AdminTripSummary[]>([]);
  const [targetTripId, setTargetTripId] = useState('');
  const [targetDayIndex, setTargetDayIndex] = useState(1);
  const [targetOwnerUserId, setTargetOwnerUserId] = useState('');
  const [tripDeleteChildPolicy, setTripDeleteChildPolicy] = useState<'keep' | 'delete'>('keep');
  const [childMovePolicy, setChildMovePolicy] = useState<'move' | 'delete'>('move');
  const [includePois, setIncludePois] = useState(true);
  const [includeAttachments, setIncludeAttachments] = useState(true);

  useEffect(() => {
    let cancelled = false;
    adminApi(apiClient)
      .getTrip(tripId)
      .then((res) => {
        if (cancelled) return;
        setTrip(res);
        setStatusDraft(res.status);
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
  }, [router, tripId]);

  const nextAvailableDayIndex = useMemo(() => {
    if (!trip || trip.days.length === 0) return 1;
    return Math.max(...trip.days.map((day) => day.day_index)) + 1;
  }, [trip]);

  const refreshTrip = async () => {
    const updated = await adminApi(apiClient).getTrip(tripId);
    setTrip(updated);
    setStatusDraft(updated.status);
  };

  const openOperationDialog = (mode: TripOperationMode) => {
    const firstDayIndex = trip?.days[0]?.day_index ?? 1;
    setOperationMode(mode);
    setOperationDayIndex(firstDayIndex);
    setOperationReason('');
    setOperationError(null);
    setOperationResult(null);
    setOperationImpact(null);
    setTargetTripQuery('');
    setTargetTrips(trip ? [trip] : []);
    setTargetTripId(trip?.trip_id ?? '');
    setTargetDayIndex(nextAvailableDayIndex);
    setTargetOwnerUserId('');
    setTripDeleteChildPolicy('keep');
    setChildMovePolicy('move');
    setIncludePois(true);
    setIncludeAttachments(true);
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
    // operationImpact 리셋은 이 effect를 트리거하는 모든 경로(openOperationDialog,
    // 작업/원본 날짜 select onChange)에서 이미 동기적으로 처리된다 — 여기서 다시
    // setState할 필요가 없다.
    const request = operationMode.startsWith('day_')
      ? adminApi(apiClient).getDayOperationImpact(tripId, operationDayIndex)
      : adminApi(apiClient).getTripOperationImpact(tripId);
    request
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
  }, [operationDayIndex, operationMode, showOperationDialog, tripId]);

  const onStatusSave = async () => {
    if (!trip || reason.trim().length < 1) return;
    setActing(true);
    try {
      const updated = await adminApi(apiClient).updateTripStatus(trip.trip_id, {
        status: statusDraft,
        access_reason: reason.trim(),
      });
      setTrip(updated);
      setStatusDraft(updated.status);
      setShowStatusDialog(false);
      setReason('');
      setError(null);
    } catch (err) {
      setError(adminErrorText(err, '상태 변경 실패'));
    } finally {
      setActing(false);
    }
  };

  const onOperationSave = async () => {
    if (!trip || operationReason.trim().length < 1) return;
    const access_reason = operationReason.trim();
    setActing(true);
    setOperationError(null);
    setOperationResult(null);
    try {
      let result: AdminOperationResult;
      if (operationMode === 'trip_copy') {
        result = await adminApi(apiClient).copyTrip(trip.trip_id, {
          title: `${trip.title} copy`,
          target_trip_id: targetTripId || null,
          date_shift_days: 0,
          scope: 'all',
          access_reason,
        });
      } else if (operationMode === 'trip_move') {
        result = await adminApi(apiClient).moveTrip(trip.trip_id, {
          owner_user_id: targetOwnerUserId,
          access_reason,
        });
      } else if (operationMode === 'trip_delete') {
        result = await adminApi(apiClient).deleteTrip(trip.trip_id, {
          child_policy: tripDeleteChildPolicy,
          access_reason,
        });
      } else if (operationMode === 'day_copy') {
        result = await adminApi(apiClient).copyTripDay(trip.trip_id, operationDayIndex, {
          target_trip_id: targetTripId,
          target_day_index: targetDayIndex,
          include_pois: includePois,
          include_attachments: includeAttachments,
          access_reason,
        });
      } else if (operationMode === 'day_move') {
        result = await adminApi(apiClient).moveTripDay(trip.trip_id, operationDayIndex, {
          target_trip_id: targetTripId,
          target_day_index: targetDayIndex,
          poi_policy: childMovePolicy,
          attachment_policy: childMovePolicy,
          comment_policy: childMovePolicy,
          access_reason,
        });
      } else {
        result = await adminApi(apiClient).deleteTripDay(trip.trip_id, operationDayIndex, {
          poi_policy: 'delete',
          attachment_policy: 'delete',
          comment_policy: 'delete',
          access_reason,
        });
      }
      setOperationResult(result);
      if (operationMode === 'trip_delete') {
        setMissing(true);
        return;
      }
      await refreshTrip();
      setOperationReason('');
    } catch (err) {
      setOperationError(adminErrorText(err, '운영 작업 실패'));
    } finally {
      setActing(false);
    }
  };

  if (missing) redirect('/admin/trips');

  if (error) {
    return { renderBranch: 'render0' as const, error };
  }

  if (!trip) {
    return { renderBranch: 'render1' as const };
  }

  const period =
    trip.start_date === trip.end_date
      ? formatDate(trip.start_date)
      : `${formatDate(trip.start_date)} ~ ${formatDate(trip.end_date)}`;
  const operationNeedsTargetTrip = operationMode === 'day_copy' || operationMode === 'day_move';
  const operationNeedsTargetDay = operationNeedsTargetTrip;
  const operationNeedsOwner = operationMode === 'trip_move';
  const operationConfirmDisabled =
    acting ||
    operationReason.trim().length < 1 ||
    (operationNeedsTargetTrip && !targetTripId) ||
    (operationNeedsTargetDay && targetDayIndex < 1) ||
    (operationNeedsOwner && !targetOwnerUserId);

  return {
    renderBranch: 'render2' as const,
    acting,
    childMovePolicy,
    includeAttachments,
    includePois,
    onOperationSave,
    onStatusSave,
    openOperationDialog,
    operationConfirmDisabled,
    operationDayIndex,
    operationError,
    operationImpact,
    operationMode,
    operationNeedsTargetDay,
    operationNeedsTargetTrip,
    operationReason,
    operationResult,
    period,
    reason,
    selectedPoi,
    setChildMovePolicy,
    setIncludeAttachments,
    setIncludePois,
    setOperationDayIndex,
    setOperationError,
    setOperationImpact,
    setOperationMode,
    setOperationReason,
    setOperationResult,
    setReason,
    setSelectedPoi,
    setShowOperationDialog,
    setShowStatusDialog,
    setStatusDraft,
    setTargetDayIndex,
    setTargetOwnerUserId,
    setTargetTripId,
    setTargetTripQuery,
    setTripDeleteChildPolicy,
    showOperationDialog,
    showStatusDialog,
    statusDraft,
    targetDayIndex,
    targetOwnerUserId,
    targetTripId,
    targetTripQuery,
    targetTrips,
    trip,
    tripDeleteChildPolicy,
  };
}

type AdminTripDetailPageView0Model = Extract<
  ReturnType<typeof useAdminTripDetailPageModel>,
  { renderBranch: 'render0' }
>;
function AdminTripDetailPageView0({ viewModel }: { viewModel: AdminTripDetailPageView0Model }) {
  const { error } = viewModel;
  return (
    <AdminPage title="여행 상세">
      <p className="rounded-sm bg-error-bg p-3 text-sm text-error-text">
        <ErrorText>{error}</ErrorText>
      </p>
    </AdminPage>
  );
}
function AdminTripDetailPageView1() {
  return (
    <AdminPage title="여행 상세">
      <p className="text-sm text-muted">불러오는 중…</p>
    </AdminPage>
  );
}

type AdminTripDetailPageView2Model = Extract<
  ReturnType<typeof useAdminTripDetailPageModel>,
  { renderBranch: 'render2' }
>;
function AdminTripDetailPageView2({ viewModel }: { viewModel: AdminTripDetailPageView2Model }) {
  const {
    acting,
    onOperationSave,
    operationConfirmDisabled,
    operationMode,
    selectedPoi,
    setSelectedPoi,
    setShowOperationDialog,
    showOperationDialog,
    showStatusDialog,
    trip,
  } = viewModel;
  return (
    <AdminPage
      title={trip.title}
      identifier={`trip_id ${trip.trip_id}`}
      actions={
        <Link href="/admin/trips" className="rounded-sm border border-hairline px-3 py-2 text-sm">
          목록으로
        </Link>
      }
    >
      <AdminTripDetailPageSection2_0 viewModel={viewModel} />

      <AdminTripDetailPageSection2_1 viewModel={viewModel} />

      <Section title="동반자">
        <div data-testid="admin-trip-companions">
          <AdminTable
            received
            columns={companionColumns}
            allRows
            rows={trip.companions}
            rowKey={(row) => row.companion_id}
            empty="항목이 없습니다."
          />
        </div>
      </Section>

      <Section title="상세 계획">
        <div className="space-y-4">
          <div data-testid="admin-trip-days">
            <AdminTable
              received
              columns={dayColumns}
              allRows
              rows={trip.days}
              rowKey={(row) => String(row.day_index)}
              empty="날짜가 없습니다."
              initialSort={{ columnKey: 'day_index', desc: false }}
            />
          </div>
          <div data-testid="admin-trip-pois">
            <AdminTable
              received
              columns={poiColumns}
              allRows
              rows={trip.pois}
              rowKey={(row) => row.attachment_id}
              empty="등록된 POI가 없습니다."
              onRowClick={(row) => setSelectedPoi(row)}
              rowTestId={(row) => `admin-trip-poi-row-${row.attachment_id}`}
              initialSort={{ columnKey: 'day', desc: false }}
            />
          </div>
        </div>
      </Section>

      <Section title="공유 링크">
        <div data-testid="admin-trip-share-links">
          <AdminTable
            received
            columns={shareLinkColumns}
            allRows
            rows={trip.share_links}
            rowKey={(row) => row.share_id}
            empty="항목이 없습니다."
          />
        </div>
      </Section>

      <Section title="파일">
        <div data-testid="admin-trip-files">
          <AdminTable
            received
            columns={attachmentColumns}
            allRows
            rows={trip.attachments}
            rowKey={(row) => row.attachment_id}
            empty="파일이 없습니다."
          />
        </div>
      </Section>

      <Section title="최근 감사 기록">
        <div data-testid="admin-trip-audit-list">
          <AdminTable
            received
            columns={auditColumns}
            rows={trip.recent_audit}
            rowKey={(row) => String(row.log_id)}
            empty="기록이 없습니다."
          />
        </div>
      </Section>

      {showStatusDialog && <AdminTripDetailPageSection2_2 viewModel={viewModel} />}
      {showOperationDialog && (
        <Dialog
          // 미저장 폼 입력 보호 — Escape/바깥클릭 닫기를 막는다(전환 전 수제 모달에는
          // 그 경로가 없었다). 명시적 닫기(×/취소/제출)는 그대로 동작한다.
          open
          hasUnsavedInput
          onOpenChange={(open) => {
            if (!open) setShowOperationDialog(false);
          }}
        >
          <DialogContent className="max-w-3xl" data-testid="admin-trip-operation-dialog">
            <DialogHeader>
              <div className="min-w-0">
                <DialogTitle>{TRIP_OPERATION_LABELS[operationMode]}</DialogTitle>
                <p className="mt-1 font-mono text-xs text-muted">{trip.trip_id}</p>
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

            <TripOperationPanel viewModel={viewModel} />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setShowOperationDialog(false)}>
                취소
              </Button>
              <OperationConfirmButton
                mode={operationMode}
                disabled={operationConfirmDisabled}
                acting={acting}
                onConfirm={onOperationSave}
              />
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {selectedPoi && <AdminTripPoiDialog poi={selectedPoi} onClose={() => setSelectedPoi(null)} />}
    </AdminPage>
  );
}

function AdminTripDetailPageSection2_0({
  viewModel,
}: {
  viewModel: AdminTripDetailPageView2Model;
}) {
  const { period, setShowStatusDialog, setStatusDraft, statusDraft, trip } = viewModel;
  return (
    <Section title="기본 정보">
      <dl className="grid grid-cols-1 gap-3 text-sm md:grid-cols-2" data-testid="admin-trip-info">
        <div>
          <dt className="text-xs text-muted">소유자</dt>
          <dd>
            <Link href={`/admin/users/${trip.owner_user_id}`} className="text-primary underline">
              {trip.owner_email_masked}
            </Link>
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">소유자 ID</dt>
          <dd className="font-mono text-xs">{trip.owner_user_id}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">상태</dt>
          <dd className="mt-1 flex flex-wrap items-center gap-2">
            <select
              value={statusDraft}
              onChange={(e) => setStatusDraft(e.target.value as TripStatus)}
              className="rounded-sm border border-admin-control-line px-2 py-1 text-sm"
              aria-label="여행 상태"
              data-testid="admin-trip-status-select"
            >
              {STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={statusDraft === trip.status}
              onClick={() => setShowStatusDialog(true)}
              className="rounded-sm border border-primary px-3 py-1 text-sm text-primary disabled:opacity-50"
              data-testid="admin-trip-status-save"
            >
              저장
            </button>
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">공개</dt>
          <dd>{trip.visibility}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">지역</dt>
          <dd>{trip.region_hint ?? trip.primary_region_code ?? '—'}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">기간</dt>
          <dd>{period}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">구성</dt>
          <dd>
            days {trip.day_count} / POI {trip.poi_count} / companions {trip.companion_count} /
            shares {trip.share_link_count}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">버전</dt>
          <dd>{trip.version}</dd>
        </div>
      </dl>
      {trip.description && <p className="mt-4 text-sm text-ink">{trip.description}</p>}
    </Section>
  );
}

function AdminTripDetailPageSection2_1({
  viewModel,
}: {
  viewModel: AdminTripDetailPageView2Model;
}) {
  const { openOperationDialog } = viewModel;
  return (
    <Section title="운영 작업">
      <div className="flex flex-wrap gap-2" data-testid="admin-trip-operations">
        <button
          type="button"
          onClick={() => openOperationDialog('trip_copy')}
          className="inline-flex h-10 items-center gap-2 rounded-sm border border-hairline px-3 text-sm hover:bg-surface-soft"
          data-testid="admin-trip-copy-open"
        >
          <Copy className="h-4 w-4" aria-hidden="true" />
          여행 복사
        </button>
        <button
          type="button"
          onClick={() => openOperationDialog('trip_move')}
          className="inline-flex h-10 items-center gap-2 rounded-sm border border-hairline px-3 text-sm hover:bg-surface-soft"
          data-testid="admin-trip-move-open"
        >
          <MoveRight className="h-4 w-4" aria-hidden="true" />
          소유자 이전
        </button>
        <button
          type="button"
          onClick={() => openOperationDialog('trip_delete')}
          className="inline-flex h-10 items-center gap-2 rounded-sm border border-error-text px-3 text-sm text-error-text hover:bg-error-bg"
          data-testid="admin-trip-delete-open"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          여행 삭제
        </button>
        <button
          type="button"
          onClick={() => openOperationDialog('day_copy')}
          className="inline-flex h-10 items-center gap-2 rounded-sm border border-hairline px-3 text-sm hover:bg-surface-soft"
          data-testid="admin-day-copy-open"
        >
          <Copy className="h-4 w-4" aria-hidden="true" />
          날짜 복사
        </button>
        <button
          type="button"
          onClick={() => openOperationDialog('day_move')}
          className="inline-flex h-10 items-center gap-2 rounded-sm border border-hairline px-3 text-sm hover:bg-surface-soft"
          data-testid="admin-day-move-open"
        >
          <MoveRight className="h-4 w-4" aria-hidden="true" />
          날짜 이동
        </button>
        <button
          type="button"
          onClick={() => openOperationDialog('day_delete')}
          className="inline-flex h-10 items-center gap-2 rounded-sm border border-error-text px-3 text-sm text-error-text hover:bg-error-bg"
          data-testid="admin-day-delete-open"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          날짜 삭제
        </button>
      </div>
    </Section>
  );
}

function AdminTripDetailPageSection2_2({
  viewModel,
}: {
  viewModel: AdminTripDetailPageView2Model;
}) {
  const { acting, onStatusSave, reason, setReason, setShowStatusDialog, statusDraft, trip } =
    viewModel;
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
          <DialogTitle>이 여행의 상태를 바꿀까요?</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4 p-4">
          <p className="text-xs text-muted">
            {trip.status} → {statusDraft}
          </p>
          <FormTextArea
            id="admin-trip-action-reason"
            label="사유"
            hint="감사 로그에 기록됩니다."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            data-testid="admin-trip-action-reason"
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
            onClick={onStatusSave}
            data-testid="admin-trip-action-confirm"
          >
            {acting ? '바꾸는 중…' : '상태 바꾸기'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TripOperationTarget({ viewModel }: { viewModel: AdminTripDetailPageView2Model }) {
  const {
    targetTripQuery,
    setTargetTripQuery,
    targetTripId,
    setTargetTripId,
    operationMode,
    targetTrips,
    operationNeedsTargetDay,
    targetDayIndex,
    setTargetDayIndex,
  } = viewModel;
  return (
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
            data-testid="admin-operation-target-search"
          />
        </span>
      </label>
      <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_8rem]">
        <label className="space-y-1 text-sm">
          <span className="block text-xs text-muted">대상 여행</span>
          <select
            value={targetTripId}
            onChange={(e) => setTargetTripId(e.target.value)}
            className="w-full rounded-sm border border-admin-control-line px-3 py-2"
            data-testid="admin-operation-target-trip"
          >
            {operationMode === 'trip_copy' && <option value="">새 여행 생성</option>}
            {targetTrips.map((item) => (
              <option key={item.trip_id} value={item.trip_id}>
                {item.title} · {item.owner_email_masked}
              </option>
            ))}
          </select>
        </label>
        {operationNeedsTargetDay && (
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
              data-testid="admin-operation-target-day"
            />
          </label>
        )}
      </div>
    </div>
  );
}

function TripOperationPanel({ viewModel }: { viewModel: AdminTripDetailPageView2Model }) {
  const {
    operationMode,
    setOperationMode,
    setOperationResult,
    setOperationError,
    setOperationImpact,
    operationDayIndex,
    setOperationDayIndex,
    trip,
    operationNeedsTargetTrip,
    targetOwnerUserId,
    setTargetOwnerUserId,
    tripDeleteChildPolicy,
    setTripDeleteChildPolicy,
    childMovePolicy,
    setChildMovePolicy,
    includePois,
    setIncludePois,
    includeAttachments,
    setIncludeAttachments,
    operationReason,
    setOperationReason,
    operationImpact,
    operationError,
    operationResult,
  } = viewModel;
  return (
    <div className="p-4">
      <div className="grid gap-4 md:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span className="block text-xs text-muted">작업</span>
          <select
            value={operationMode}
            onChange={(e) => {
              setOperationMode(e.target.value as TripOperationMode);
              setOperationResult(null);
              setOperationError(null);
              setOperationImpact(null);
            }}
            className="w-full rounded-sm border border-admin-control-line px-3 py-2"
            data-testid="admin-trip-operation-mode"
          >
            {OPERATION_MODES.map((mode) => (
              <option key={mode.value} value={mode.value}>
                {mode.label}
              </option>
            ))}
          </select>
        </label>

        {operationMode.startsWith('day_') && (
          <label className="space-y-1 text-sm">
            <span className="block text-xs text-muted">원본 날짜</span>
            <select
              value={operationDayIndex}
              onChange={(e) => {
                setOperationDayIndex(Number(e.target.value));
                setOperationResult(null);
                setOperationImpact(null);
              }}
              className="w-full rounded-sm border border-admin-control-line px-3 py-2"
              data-testid="admin-trip-operation-source-day"
            >
              {trip.days.map((day) => (
                <option key={day.day_index} value={day.day_index}>
                  {formatDayLabel(day.day_index, day.date, day.title)}
                </option>
              ))}
            </select>
          </label>
        )}

        {(operationMode === 'trip_copy' || operationNeedsTargetTrip) && (
          <TripOperationTarget viewModel={viewModel} />
        )}

        {operationMode === 'trip_move' && (
          <label className="space-y-1 text-sm md:col-span-2">
            <span className="block text-xs text-muted">새 소유자 ID</span>
            <input
              value={targetOwnerUserId}
              onChange={(e) => setTargetOwnerUserId(e.target.value)}
              className="w-full rounded-sm border border-admin-control-line px-3 py-2 font-mono text-sm"
              placeholder="UUID"
              data-testid="admin-operation-owner-id"
            />
          </label>
        )}

        {operationMode === 'trip_delete' && (
          <label className="space-y-1 text-sm">
            <span className="block text-xs text-muted">하위 항목</span>
            <select
              value={tripDeleteChildPolicy}
              onChange={(e) => setTripDeleteChildPolicy(e.target.value as 'keep' | 'delete')}
              className="w-full rounded-sm border border-admin-control-line px-3 py-2"
              data-testid="admin-operation-child-policy"
            >
              <option value="keep">유지</option>
              <option value="delete">함께 삭제</option>
            </select>
          </label>
        )}

        {operationMode === 'day_move' && (
          <label className="space-y-1 text-sm">
            <span className="block text-xs text-muted">하위 POI/파일/댓글</span>
            <select
              value={childMovePolicy}
              onChange={(e) => setChildMovePolicy(e.target.value as 'move' | 'delete')}
              className="w-full rounded-sm border border-admin-control-line px-3 py-2"
              data-testid="admin-operation-move-policy"
            >
              <option value="move">대상으로 이동</option>
              <option value="delete">함께 삭제</option>
            </select>
          </label>
        )}

        {operationMode === 'day_copy' && (
          <div className="grid gap-2 text-sm">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={includePois}
                onChange={(e) => setIncludePois(e.target.checked)}
                data-testid="admin-operation-include-pois"
              />
              POI 포함
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={includeAttachments}
                onChange={(e) => setIncludeAttachments(e.target.checked)}
                data-testid="admin-operation-include-attachments"
              />
              파일 포함
            </label>
          </div>
        )}

        <div className="md:col-span-2">
          <FormTextArea
            id="admin-trip-operation-reason"
            label="사유"
            hint="감사 로그에 기록됩니다."
            value={operationReason}
            onChange={(e) => setOperationReason(e.target.value)}
            rows={3}
            data-testid="admin-trip-operation-reason"
          />
        </div>
      </div>

      <DeleteNotice mode={operationMode} childPolicy={tripDeleteChildPolicy} />

      <div className="mt-4">
        <OperationImpactPanel impact={operationImpact} />
      </div>

      {operationError && (
        <p
          className="mt-4 rounded-sm bg-error-bg p-3 text-sm text-error-text"
          data-testid="admin-trip-operation-error"
        >
          <ErrorText>{operationError}</ErrorText>
        </p>
      )}
      {operationResult && (
        <p
          className="mt-4 rounded-sm bg-success-bg p-3 text-sm text-success-text"
          data-testid="admin-trip-operation-result"
        >
          {operationResult.action} 완료 · {formatAffected(operationResult.affected)}
        </p>
      )}
    </div>
  );
}
