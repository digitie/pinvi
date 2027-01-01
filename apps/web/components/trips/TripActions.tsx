'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { publicErrorText } from '@/lib/errorText';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { aiBackfillNotice } from '@pinvi/domain';
import {
  CircleUserRound,
  Copy,
  Download,
  Loader2,
  LogOut,
  Pencil,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { poiApi, tripApi } from '@pinvi/api-client';
import { OverflowMenu } from '@/components/trips/OverflowMenu';
import { TripExportDialog } from '@/components/trips/TripExportButton';
import { TripProfileContent, type TripProfile } from '@/components/trips/TripProfileMenu';
import { overflowMenuItemClass } from '@/components/trips/overflowMenuItemClass';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { dialogEntriesGone, goBackTo } from '@/lib/goBackTo';
import { leaveUnsaved } from '@/components/ui/useDiscardGuard';
import { apiClient } from '@/lib/api';
import { buildTripExport, type TripExportModel } from '@/lib/tripExport';
import type { TripView } from '@pinvi/schemas';
import { pendingProps } from '@kor-travel/ui/pending';

export interface TripActionsProps {
  tripId: string;
  isOwner: boolean;
  canLeave: boolean;
  canEdit: boolean;
  /** 삭제 확인 창에 보이는 이름. */
  title?: string | null;
  /**
   * 편집·복사·삭제는 "⋯" 메뉴 하나로 묶는다(2026-12-12 소유자 요청 — 자주 쓰지 않는 동작은
   * 한 단계 안으로). 메뉴의 "여행 편집"이 이 콜백을 부른다.
   */
  menuOnEdit: () => void;
  /** 있으면 메뉴에 "내보내기"를 넣는다(휴대전화). 데스크톱은 따로 단추가 있다. */
  exportView?: Pick<TripView, 'trip' | 'days'>;
  /** 있으면 메뉴에 "프로필"을 넣는다(휴대전화 — 앱 상단이 없는 화면). */
  profile?: { user: TripProfile | null };
  /** 메뉴가 닫혀 있을 때 오류를 보일 자리. 머리글 줄에 끼면 제목과 단추가 밀린다. */
  noticeSlot?: HTMLElement | null;
}

export function TripActions({
  tripId,
  title,
  menuOnEdit,
  canEdit,
  isOwner,
  canLeave,
  exportView,
  profile,
  noticeSlot,
}: TripActionsProps) {
  const router = useRouter();
  const [busy, setBusy] = useState<'copy' | 'delete' | null>(null);
  const [confirming, setConfirming] = useState<'delete' | 'leave' | null>(null);
  const [exporting, setExporting] = useState<TripExportModel | null>(null);
  const [view, setView] = useState<'menu' | 'profile' | 'back'>('menu');
  const [menuOpen, setMenuOpen] = useState(false);
  const leaving = confirming === 'leave';
  const [error, setError] = useState<string | null>(null);

  const [batch, setBatch] = useState<ReturnType<typeof aiBackfillNotice> | null>(null);
  const [checking, setChecking] = useState(false);
  async function enrich(maximum?: number) {
    setChecking(true);
    setError(null);
    try {
      const result = await poiApi(apiClient).aiBackfill(tripId, maximum);
      setBatch(aiBackfillNotice(result.count, maximum !== undefined));
    } catch (err) {
      setError(publicErrorText(err, '장소 보강 요청을 확인하지 못했습니다.'));
      setBatch(null);
    } finally {
      setChecking(false);
    }
  }

  const copy = async () => {
    setBusy('copy');
    setError(null);
    try {
      const res = await tripApi(apiClient).copy(tripId);
      router.push(`/trips/${res.trip.trip_id}`);
    } catch (err) {
      setError(publicErrorText(err, '복사에 실패했습니다.'));
      setBusy(null);
    }
  };

  const remove = async () => {
    if (leaving ? !canLeave : !isOwner) return;
    setBusy('delete');
    setError(null);
    try {
      if (leaving) {
        await tripApi(apiClient).leaveTrip(tripId);
      } else {
        await tripApi(apiClient).delete(tripId);
      }
      // 없어진 여행이 기록에 남지 않게 목록에서 왔으면 그 자리로 돌아가고, 아니면 여행이 있던 자리를 바꾼다.
      if (goBackTo('/trips')) return;
      setConfirming(null);
      await dialogEntriesGone();
      router.replace('/trips');
    } catch (err) {
      setError(
        publicErrorText(err, leaving ? '여행에서 나가지 못했습니다.' : '삭제에 실패했습니다.'),
      );
      setBusy(null);
    }
  };

  const member = isOwner || canLeave;
  if (!member && !exportView && !profile) return null;

  const errorNotice = error && (
    <p role="alert" className="m-1 rounded-sm bg-error-bg px-2 py-1 text-xs text-error-text">
      <ErrorText>{error}</ErrorText>
    </p>
  );

  return (
    <>
      <OverflowMenu
        label="여행 메뉴"
        testId="trip-actions-menu"
        onStepBack={view === 'profile' ? () => setView('back') : null}
        // 메뉴를 닫으면 지난 오류를 지운다.
        onOpenChange={(open) => {
          setMenuOpen(open);
          // 닫는 동안에는 보던 화면을 그대로 둔다.
          if (open) setView('menu');
          if (!open && busy === null) setError(null);
        }}
      >
        {({ close, closeThen }) =>
          view === 'profile' && profile ? (
            <TripProfileContent
              user={profile.user}
              onNavigate={close}
              onBack={() => setView('back')}
            />
          ) : (
            <TripActionsList
              canEdit={canEdit}
              isOwner={isOwner}
              member={member}
              busy={busy}
              checking={checking}
              onEnrich={() => closeThen(() => void enrich())}
              onEdit={() => closeThen(menuOnEdit)}
              onExport={
                exportView && (() => closeThen(() => setExporting(buildTripExport(exportView))))
              }
              onCopy={() => leaveUnsaved(() => void copy())}
              onProfile={profile && (() => setView('profile'))}
              focusProfile={view === 'back'}
              onRemove={() => closeThen(() => setConfirming(isOwner ? 'delete' : 'leave'))}
            >
              {!confirming && errorNotice}
            </TripActionsList>
          )
        }
      </OverflowMenu>
      {exportView && <TripExportDialog model={exporting} onClose={() => setExporting(null)} />}
      {isOwner && (
        <BatchNotice
          batch={batch}
          checking={checking}
          close={() => setBatch(null)}
          enrich={enrich}
        />
      )}
      {/* 메뉴가 열려 있으면 메뉴 안에, 확인 창이 열려 있으면 그 안에 보인다. */}
      {!menuOpen && !confirming && <ActionNotice slot={noticeSlot}>{errorNotice}</ActionNotice>}
      <RemoveTripDialog
        open={leaving ? canLeave : confirming === 'delete' && isOwner}
        leaving={leaving}
        title={title}
        busy={busy === 'delete'}
        onConfirm={() => void remove()}
        onCancel={() => {
          setConfirming(null);
          setError(null);
        }}
      >
        {errorNotice || undefined}
      </RemoveTripDialog>
    </>
  );
}

/** 자리가 정해져 있으면 그리로 옮겨 그린다. 자리가 아직 없으면(null) 그리지 않는다. */
function ActionNotice({
  slot,
  children,
}: {
  slot: HTMLElement | null | undefined;
  children: ReactNode;
}) {
  if (slot === undefined) return children;
  return slot && createPortal(children, slot);
}

function RemoveTripDialog({
  open,
  leaving,
  title,
  busy,
  onConfirm,
  onCancel,
  children,
}: {
  open: boolean;
  leaving: boolean;
  title: TripActionsProps['title'];
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children: ReactNode;
}) {
  return (
    <ConfirmDialog
      open={open}
      tone="danger"
      title={leaving ? '이 여행에서 나갈까요?' : '이 여행을 삭제할까요?'}
      description={
        leaving
          ? '동행 목록에서 빠지고 여행에 접근할 수 없게 됩니다. 다시 참여하려면 새 초대가 필요합니다.'
          : `${title ? `${title} · ` : ''}30일 동안 휴지통에 남고, 그 안에 되살릴 수 있습니다.`
      }
      confirmLabel={leaving ? '여행 나가기' : '여행 삭제'}
      busy={busy}
      onConfirm={onConfirm}
      onCancel={onCancel}
      testId={leaving ? 'trip-leave' : 'trip-delete'}
    >
      {children}
    </ConfirmDialog>
  );
}

function TripActionsList({
  canEdit,
  isOwner,
  member,
  busy,
  checking,
  onEnrich,
  onEdit,
  onExport,
  onCopy,
  onProfile,
  focusProfile,
  onRemove,
  children,
}: {
  canEdit: boolean;
  isOwner: boolean;
  member: boolean;
  busy: 'copy' | 'delete' | null;
  checking: boolean;
  onEnrich: () => void;
  onEdit: () => void;
  onExport?: () => void;
  onCopy: () => void;
  onProfile?: () => void;
  /** 프로필에서 돌아왔다 — 들어갔던 항목에 초점을 돌린다. */
  focusProfile: boolean;
  onRemove: () => void;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col" data-testid="trip-actions">
      {isOwner && (
        <button
          type="button"
          className={overflowMenuItemClass()}
          disabled={checking}
          onClick={onEnrich}
        >
          <Sparkles className="size-4" aria-hidden="true" />
          장소 AI 일괄 보강
        </button>
      )}
      {canEdit && (
        <button
          type="button"
          onClick={onEdit}
          className={overflowMenuItemClass()}
          data-testid="trip-edit"
        >
          <Pencil className="h-4 w-4" aria-hidden="true" />
          여행 편집
        </button>
      )}
      {onExport && (
        <button
          type="button"
          onClick={onExport}
          className={overflowMenuItemClass()}
          data-testid="trip-export-open"
        >
          <Download className="size-4" aria-hidden="true" />
          내보내기
        </button>
      )}
      {member && (
        <button
          type="button"
          onClick={busy === null ? onCopy : undefined}
          {...pendingProps(busy === 'copy')}
          aria-disabled={busy !== null || undefined}
          className={overflowMenuItemClass()}
        >
          {busy === 'copy' ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Copy className="h-4 w-4" aria-hidden="true" />
          )}
          여행 복사
        </button>
      )}
      {onProfile && (
        <button
          type="button"
          autoFocus={focusProfile}
          onClick={onProfile}
          className={overflowMenuItemClass()}
          data-testid="trip-actions-profile"
        >
          <CircleUserRound className="size-4" aria-hidden="true" />
          프로필
        </button>
      )}
      {member && (
        <button
          type="button"
          onClick={busy === null ? onRemove : undefined}
          aria-disabled={busy !== null || undefined}
          className={overflowMenuItemClass(true)}
        >
          {isOwner ? (
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          ) : (
            <LogOut className="h-4 w-4" aria-hidden="true" />
          )}
          {isOwner ? '여행 삭제' : '여행 나가기'}
        </button>
      )}
      {children}
    </div>
  );
}

function BatchNotice({
  batch,
  checking,
  close,
  enrich,
}: {
  batch: ReturnType<typeof aiBackfillNotice> | null;
  checking: boolean;
  close: () => void;
  enrich: (n: number) => Promise<void>;
}) {
  if (!batch) return null;
  const { message, maximum } = batch;
  return (
    <ConfirmDialog
      open
      title="장소 AI 일괄 보강"
      description={
        <>
          {maximum === null
            ? message
            : `보강 대상 ${maximum}곳을 확인합니다. 중복을 제외하고 실패 시 1회 재시도까지 최대 ${maximum * 2}회의 유료 검색이 발생합니다.`}
          <br />월 2,000회 한도입니다. 일반 장소는 메모와 카테고리를 활용합니다. 개인 핀은 메모를
          제외하며 작성자가 장소 상세에서 동의 후 개별 보강할 수 있습니다.
        </>
      }
      confirmLabel={maximum === null ? '확인' : '보강 시작'}
      busy={checking}
      onCancel={close}
      onConfirm={() => (maximum === null ? close() : void enrich(maximum))}
    />
  );
}
