'use client';

import type { TransportDetailTarget, TransportLayersState } from '@/lib/useTransportLayers';
import { TransportLayerStatus } from './TransportLayerControls';

export interface MapLayerStatusCardProps {
  transport: TransportLayersState;
  onOpenTransportDetail: (target: TransportDetailTarget) => void;
  /**
   * 여행 지도 맞춤이 이 카드 밑에 든 핀을 피한다(`data-map-fit-panel`, 돌발 목록은 transient로 뺀다). 탐색 지도는
   * 맞춤이 없어 끈다.
   */
  fitPanel?: boolean;
  className?: string;
}

/**
 * 켠 교통 레이어의 상태 줄·돌발 목록 카드 — 탐색 지도와 여행 지도가 같이 쓴다. 토글은 위 칩 줄(`MapFilterChips`)이다
 * (탐색 지도 2026-11-29, 여행 지도 2026-12-01 — 옛 체크박스 패널 `MapLayerControls`를 대신한다). 켠 레이어가 없거나
 * 기능이 꺼져 있으면 그리지 않고, 지금 확대에서 보일 상태가 없으면 숨긴다.
 *
 * 돌발 목록은 늘 접혀 있다가 '교통 돌발' 줄(▾)로 편다 — 여행 지도는 맞춤이 끝난 뒤 결과가 오므로 목록이 저절로 펼쳐지면
 * 맞춤이 피한 카드 아래로 자라 핀을 덮는다(#729). 펼쳐도 지도 높이의 절반을 넘지 않고 안에서 스크롤한다.
 */
export function MapLayerStatusCard({
  transport,
  onOpenTransportDetail,
  fitPanel = false,
  className = '',
}: MapLayerStatusCardProps) {
  if (!transport.visible || transport.enabled.size === 0) return null;
  return (
    <section
      aria-label="교통 레이어 상태"
      className={`pointer-events-auto mt-2 max-h-[50dvh] overflow-y-auto rounded-md border border-hairline bg-canvas px-3 py-2 text-xs text-ink shadow-card empty:hidden ${className}`}
      data-map-overlay=""
      data-map-fit-panel={fitPanel ? '' : undefined}
      data-testid="map-layer-status"
    >
      <TransportLayerStatus
        state={transport}
        onOpenDetail={onOpenTransportDetail}
        collapseIncidents
      />
    </section>
  );
}
