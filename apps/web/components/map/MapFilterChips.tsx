'use client';

import {
  EXPLORE_KIND_FILTERS,
  TRANSPORT_CHIP_COLOR,
  markerTextClass,
  type ExploreKindFilter,
} from '@/lib/exploreKindFilters';
import type { TransportLayersState } from '@/lib/useTransportLayers';
import { TRANSPORT_LAYER_META } from '@pinvi/domain';
import type { TransportLayer } from '@pinvi/schemas';
import { Fuel, TriangleAlert, type LucideIcon } from 'lucide-react';

const TRANSPORT_ICON: Record<TransportLayer, LucideIcon | undefined> = {
  fuel_station: Fuel,
  highway_incident: TriangleAlert,
  rest_area: undefined,
  airport: undefined,
};

function FilterChip({
  icon: Icon,
  color,
  label,
  pressed,
  onToggle,
  testId,
}: {
  icon: LucideIcon | undefined;
  /** 아이콘 색 팔레트 키 — 지도 마커와 같은 색. */
  color: string | undefined;
  label: string;
  pressed: boolean;
  onToggle: () => void;
  testId: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onToggle}
      data-testid={testId}
      className={`focus-ring inline-flex min-h-11 shrink-0 snap-start items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold whitespace-nowrap shadow-card transition-colors duration-100 ease-pinvi ${
        pressed
          ? 'border-ink bg-ink text-canvas'
          : 'border-hairline bg-canvas text-ink hover:bg-surface-soft'
      }`}
    >
      {Icon && (
        // 아이콘은 늘 마커 색이다. 눌린(ink 채움) 칩에서는 흰 원 위에 올려 흰 칩일 때와 같은 대비를 지킨다 —
        // 상태는 색이 아니라 채움·aria-pressed로 구분한다(소유자 결정 2026-11-30 B안).
        <span
          className={`-ml-1 flex size-6 shrink-0 items-center justify-center rounded-full ${
            pressed ? 'bg-canvas' : ''
          } ${markerTextClass(color)}`}
          data-testid="map-chip-icon"
          data-marker-color={color ?? ''}
        >
          <Icon className="size-4" aria-hidden="true" />
        </span>
      )}
      {label}
    </button>
  );
}

export interface MapFilterChipsProps {
  /** 고른 kind. 비어 있으면 전체(서버 기본 kind)를 보인다. */
  kinds: ReadonlySet<ExploreKindFilter>;
  onToggleKind: (kind: ExploreKindFilter) => void;
  /** 교통 레이어(주유소·교통 돌발). 기능이 꺼져 있으면(`visible=false`) 그 칩을 그리지 않는다. */
  transport: TransportLayersState | null;
  className?: string;
}

/**
 * 탐색 지도 검색창 아래 분류 칩 줄 — 장소 분류(kind)와 교통 레이어를 둥근 토글 칩으로 한 줄에 둔다(소유자 요청
 * 2026-11-29 "상부 검색창과 분류 선택 ux"). 좁은 화면에서는 가로로 스크롤되고, 칩은 모두 버튼이라 Tab으로 차례로
 * 닿으며 포커스가 간 칩은 브라우저가 보이게 스크롤한다.
 *
 * - 분류 칩: 고른 kind만 보이는 필터(여러 개 고를 수 있고, 다 끄면 전체). in-bounds 조회의 `kinds`를 바꾼다 —
 *   묶음(서버 클러스터)까지 같은 기준으로 다시 센다.
 * - 레이어 칩: 기존 교통 레이어 토글(`TransportLayersState.toggle`)을 그대로 부른다.
 */
export function MapFilterChips({
  kinds,
  onToggleKind,
  transport,
  className = '',
}: MapFilterChipsProps) {
  const showTransport = transport?.visible === true;
  return (
    // 칩 그림자가 스크롤 상자에 잘리지 않게 안쪽 여백을 두고 같은 만큼 바깥으로 당긴다.
    <div
      className={`pointer-events-auto -m-1 flex w-fit max-w-[calc(100%+0.5rem)] snap-x gap-2 overflow-x-auto overscroll-x-contain p-1 [scrollbar-width:none] ${className}`}
      data-testid="map-filter-chips"
    >
      <div className="flex gap-2" role="group" aria-label="장소 분류">
        {EXPLORE_KIND_FILTERS.map((item) => (
          <FilterChip
            key={item.kind}
            icon={item.icon}
            color={item.color}
            label={item.label}
            pressed={kinds.has(item.kind)}
            onToggle={() => onToggleKind(item.kind)}
            testId={`map-kind-chip-${item.kind}`}
          />
        ))}
      </div>
      {showTransport && (
        <div className="flex gap-2" role="group" aria-label="지도 레이어 표시">
          {TRANSPORT_LAYER_META.map((meta) => (
            <FilterChip
              key={meta.layer}
              icon={TRANSPORT_ICON[meta.layer]}
              color={TRANSPORT_CHIP_COLOR[meta.layer]}
              label={meta.label}
              pressed={transport.enabled.has(meta.layer)}
              onToggle={() => transport.toggle(meta.layer)}
              testId={`transport-layer-toggle-${meta.layer}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
