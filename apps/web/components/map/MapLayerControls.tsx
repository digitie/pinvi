'use client';

import type { TransportDetailTarget, TransportLayersState } from '@/lib/useTransportLayers';
import { TransportLayerStatus, TransportLayerToggles } from './TransportLayerControls';

export interface MapLayerControlsProps {
  /** 교통 레이어(주유소·교통 돌발). 기능이 꺼져 있으면(`visible=false`) 그 체크박스를 그리지 않는다. */
  transport: TransportLayersState | null;
  onOpenTransportDetail: (target: TransportDetailTarget) => void;
  /** 교통 돌발 목록을 접어 둔다(여행 지도, #729). */
  collapseIncidents?: boolean;
  className?: string;
}

/**
 * 여행 지도 레이어 패널 — 주유소·교통 돌발 체크박스를 한 줄에 두고, 그 아래에 켠 레이어의 상태를 보인다
 * (소유자 결정 2026-11-16 교통 정보 합침, 2026-11-27 쓰임이 적은 경로·영역 레이어 제거). 그릴 레이어가
 * 없으면 아무것도 그리지 않는다. 탐색 지도는 이 패널 대신 검색창 아래 칩 줄(`MapFilterChips`)로 같은 토글을
 * 부른다(2026-11-29).
 *
 * `data-map-fit-panel`: 여행 지도 맞춤이 이 패널 밑에 든 핀을 피한다(돌발 목록은 transient로 뺀다).
 */
export function MapLayerControls({
  transport,
  onOpenTransportDetail,
  collapseIncidents = false,
  className = '',
}: MapLayerControlsProps) {
  if (!transport?.visible) return null;
  return (
    <section
      aria-label="지도 레이어"
      data-map-overlay=""
      data-map-fit-panel=""
      data-testid="map-layer-controls"
      className={`rounded-sm border border-hairline bg-canvas p-2 text-xs text-ink shadow-card ${className}`}
    >
      <div className="flex min-w-0 flex-wrap gap-x-3" role="group" aria-label="지도 레이어 표시">
        <TransportLayerToggles state={transport} />
      </div>
      <TransportLayerStatus
        state={transport}
        onOpenDetail={onOpenTransportDetail}
        collapseIncidents={collapseIncidents}
      />
    </section>
  );
}
