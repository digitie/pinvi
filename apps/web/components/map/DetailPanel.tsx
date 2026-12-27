'use client';

import { useBackDismiss } from '@kor-travel/ui/back-dismiss';
import {
  DetailSheet,
  DetailSheetBody,
  DetailSheetClose,
  DetailSheetHandle,
  DetailSheetHeader,
  DetailSheetTitle,
} from '@kor-travel/ui/detail-sheet';
import { useSheetSwipe } from '@kor-travel/ui/sheet-swipe';
import { X } from 'lucide-react';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { FeatureDetailBody } from '@/components/map/FeatureDetailModal';
import { DESKTOP_LAYOUT_QUERY, useMobileWebLayout } from '@/lib/useMobileWebLayout';
import type { DetailSteps } from '@/lib/useDetailSteps';
import type { StationTrail } from '@/lib/useStationTrail';

/** 지도 영역이 `--map-detail-left`로 왼쪽 패널 자리를 알린다. 없으면 지도 왼쪽 12px에 붙는다. */
const PLACEMENT = {
  '--kt-detail-left': 'var(--map-detail-left, 12px)',
  '--kt-detail-full': 'calc(100dvh - 4rem)',
} as CSSProperties;

/**
 * 지도 상세의 자리와 모양. 모바일은 아래에서 요약 높이로 열리고, 데스크톱은 지도 왼쪽 360px 패널이다. 지도를 막지 않는다.
 * 높이 단계·끌기·뒤로 가기·초점은 공용 `DetailSheet`가 맡는다.
 */
export function DetailPanel({
  steps,
  trail,
  onClose,
  label,
  testId,
  children,
}: {
  steps: DetailSteps;
  /** 옆 역으로 옮겨 간 길. 뒤로 가기가 앞에 보던 역으로 돌아간다. */
  trail?: StationTrail;
  onClose: () => void;
  /** 제목과 다른 낭독 이름. */
  label?: string;
  testId: string;
  children: ReactNode;
}) {
  const mobile = useMobileWebLayout();
  // 요약 높이일 때만 지도가 피한다. 전체 높이에서는 지도가 거의 보이지 않는다.
  const [sheet, setSheet] = useState<HTMLElement | null>(null);
  const swiping = useSheetSwipe({
    sheet,
    scrollSelector: '[data-slot="detail-sheet-body"]',
    enabled: mobile,
    expanded: steps.expanded,
    fullHeight: () => window.innerHeight - 64,
    onExpand: () => steps.onExpandedChange(true),
    // 목록과 같이 한 번에 닫는다. 반으로 줄이는 것은 손잡이 단추가 한다.
    onClose,
  });
  // 공용 시트도 머리글 끌기를 듣는다. 손가락으로 미는 동안에는 위의 규칙만 쓴다.
  const unlessSwiping =
    <Args extends unknown[]>(run: (...args: Args) => void) =>
    (...args: Args) => {
      if (!swiping.current) run(...args);
    };
  const avoid = mobile && !steps.expanded ? '' : undefined;
  return (
    <DetailSheet
      ref={setSheet}
      open
      contentKey={steps.contentKey}
      onClose={unlessSwiping(onClose)}
      expanded={steps.expanded}
      onExpandedChange={unlessSwiping(steps.onExpandedChange)}
      dockedQuery={DESKTOP_LAYOUT_QUERY}
      aria-label={label}
      aria-describedby={steps.subtitleId}
      data-testid={testId}
      data-map-fit-bottom={avoid}
      data-map-location-avoid={avoid}
      style={PLACEMENT}
      // 올라오는 움직임은 뺀다. 지도가 상세 위로 보이는 자리를 여는 순간에 재기 때문이다.
      className="z-panel rounded-t-md border-hairline bg-canvas text-ink shadow-overlay starting:translate-none data-[docked=true]:inset-y-3 data-[docked=true]:z-20 data-[docked=true]:rounded-md data-[docked=true]:border"
    >
      {trail?.stations.map((station, index) => (
        // 같은 역을 두 번 지날 수 있어 자리로 구분한다.
        <TrailStep key={index} onBack={trail.back} />
      ))}
      <WeatherStep steps={steps} onClose={trail?.current ? trail.back : onClose} />
      {children}
    </DetailSheet>
  );
}

/** 옆 역으로 한 번 옮긴 것이 뒤로 가기 한 번이다. */
function TrailStep({ onBack }: { onBack: () => void }) {
  useBackDismiss({ open: true, onDismiss: onBack });
  return null;
}

/** 상세 안에서 열려야 뒤로 가기가 상세보다 이 단계를 먼저 닫는다. */
function WeatherStep({ steps, onClose }: { steps: DetailSteps; onClose: () => void }) {
  useBackDismiss({ open: steps.atWeather, onDismiss: () => steps.dismissWeather(onClose) });
  return null;
}

/**
 * 이름, 날씨, 닫기 줄. `children`은 그 아래의 안내(특보·휴장 등)다. 글자를 키워 한 줄에 다 못 넣으면(머리글이 글자 크기의
 * 15배보다 좁으면) 이름을 자르지 않고 줄을 바꾸며, 노선 이름표와 날씨 버튼은 아래 줄로 내려간다.
 */
export function DetailPanelHeader({
  steps,
  title,
  titleMark,
  subtitle,
  action,
  closeLabel = '닫기',
  labeledClose = false,
  testId,
  children,
}: {
  steps: DetailSteps;
  title: ReactNode;
  titleMark?: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  closeLabel?: string;
  /** X 옆에 "닫기"를 적는다. 둘러보기 지도의 상세에서만 켠다. */
  labeledClose?: boolean;
  testId: string;
  children?: ReactNode;
}) {
  return (
    <>
      {/* 보이는 띠는 16px이고 누르는 자리는 가운데 44px이다. 머리글과 겹치지 않아 닫기·날씨 단추도 44px을 그대로 쓴다. */}
      <DetailSheetHandle className="relative h-4 min-h-0 shrink-0 items-end pb-1 after:absolute after:top-0 after:left-1/2 after:h-11 after:w-24 after:-translate-x-1/2">
        <span aria-hidden="true" className="h-1 w-9 rounded-full bg-border-strong" />
      </DetailSheetHandle>
      <DetailSheetHeader className="@container block px-4 pt-0 pb-3 in-data-[docked=true]:pt-4">
        <div className="flex items-start gap-2">
          <div className="flex min-w-0 flex-1 items-start gap-2 @max-[15rem]:flex-wrap">
            <div className="min-w-0 flex-1 @max-[15rem]:basis-full">
              <div className="flex min-w-0 items-center gap-2 @max-[15rem]:flex-wrap">
                <DetailSheetTitle
                  className="flex-initial text-lg font-bold text-ink @max-[15rem]:whitespace-normal"
                  data-testid={`${testId}-title`}
                >
                  {title}
                </DetailSheetTitle>
                {titleMark}
              </div>
              {subtitle ? (
                <p
                  id={steps.subtitleId}
                  className="truncate text-sm text-muted @max-[15rem]:whitespace-normal"
                  data-testid={`${testId}-subtitle`}
                >
                  {subtitle}
                </p>
              ) : null}
            </div>
            {action}
          </div>
          <DetailSheetClose
            onClick={steps.onCloseClick}
            labeled={labeledClose}
            className={
              labeledClose
                ? undefined
                : 'focus-ring -mr-2 rounded-sm text-ink hover:bg-surface-soft'
            }
            aria-label={closeLabel}
            data-testid={`${testId}-close`}
          >
            {/* 비우면 공용이 X와 글자를 그린다. */}
            {labeledClose ? undefined : <X aria-hidden="true" />}
          </DetailSheetClose>
        </div>
        {children}
      </DetailSheetHeader>
    </>
  );
}

/** 상세의 내용. 이 안에서만 스크롤한다. */
export function DetailPanelBody({
  steps,
  className,
  testId,
  children,
}: {
  steps: DetailSteps;
  className?: string;
  testId: string;
  children: ReactNode;
}) {
  return (
    <DetailSheetBody
      onScroll={(event) => steps.onBodyScroll(event.currentTarget.scrollTop)}
      className="min-w-0 max-w-full overflow-x-hidden px-4 pb-4 [overflow-wrap:anywhere]"
      data-testid={testId}
    >
      {/* 내용의 높이가 바뀌는 것을 한곳에서 본다(`followSection`). */}
      <div className={`relative -mx-4 min-w-0 overflow-x-clip px-4 ${className ?? ''}`}>{children}</div>
    </DetailSheetBody>
  );
}

interface MapDetailContentProps {
  steps: DetailSteps;
  title: string;
  titleMark?: ReactNode;
  subtitle?: ReactNode;
  headerAction?: ReactNode;
  loading?: boolean;
  error?: ReactNode;
  footer?: ReactNode;
  labeledClose?: boolean;
  testId?: string;
  children?: ReactNode;
}

/** 저장하지 않은 장소와 교통 항목의 상세. */
export function MapDetailPanel({
  onClose,
  ...props
}: MapDetailContentProps & { onClose: () => void }) {
  return (
    <DetailPanel
      steps={props.steps}
      onClose={onClose}
      testId={props.testId ?? 'feature-detail-modal'}
    >
      <MapDetailContent {...props} />
    </DetailPanel>
  );
}

/** `DetailPanel` 안의 머리글과 내용. */
export function MapDetailContent({
  steps,
  title,
  titleMark,
  subtitle,
  headerAction,
  loading,
  error,
  footer,
  labeledClose,
  testId = 'feature-detail-modal',
  children,
}: MapDetailContentProps) {
  return (
    <>
      <DetailPanelHeader
        steps={steps}
        title={title}
        titleMark={titleMark}
        subtitle={subtitle}
        action={headerAction}
        labeledClose={labeledClose}
        testId={testId}
      />
      <DetailPanelBody steps={steps} testId={`${testId}-scroll`}>
        <FeatureDetailBody testId={testId} loading={loading} error={error}>
          {children}
        </FeatureDetailBody>
        {footer != null && (
          <div
            className="mt-4 border-t border-hairline pt-3 text-xs text-muted"
            data-testid={`${testId}-footer`}
          >
            {footer}
          </div>
        )}
      </DetailPanelBody>
    </>
  );
}
