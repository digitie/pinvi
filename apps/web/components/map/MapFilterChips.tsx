'use client';

import {
  EXPLORE_KIND_FILTERS,
  TRANSPORT_CHIP_COLOR,
  markerTextClass,
  type ExploreKindFilter,
} from '@/lib/exploreKindFilters';
import { useScrollCue } from '@/lib/useScrollCue';
import type { TransportLayersState } from '@/lib/useTransportLayers';
import { TRANSPORT_LAYER_META } from '@pinvi/domain';
import type { TransportLayer } from '@pinvi/schemas';
import { Fuel, LayoutGrid, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useRef, type CSSProperties } from 'react';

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
  /** 아이콘 색 팔레트 키(kind 대표색). 없으면 본문색. */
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
        // 아이콘은 늘 팔레트 색이다. 눌린(ink 채움) 칩에서는 흰 원 위에 올려 흰 칩일 때와 같은 대비를 지킨다 —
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

/** 잘린 끝의 흐림(스크롤 단서). 마스크는 알파만 쓰므로 색 토큰이 아니다. */
function edgeMask(start: boolean, end: boolean): CSSProperties | undefined {
  if (!start && !end) return undefined;
  const fade = '1.5rem';
  const image = `linear-gradient(to right, ${start ? `transparent, black ${fade}` : 'black'}, ${
    end ? `black calc(100% - ${fade}), transparent` : 'black'
  })`;
  return { maskImage: image, WebkitMaskImage: image };
}

export interface MapFilterChipsProps {
  /** 고른 kind. 비어 있으면 전체(서버 기본 kind)를 보이고 '전체' 칩이 눌린다. */
  kinds: ReadonlySet<ExploreKindFilter>;
  onToggleKind: (kind: ExploreKindFilter) => void;
  /** '전체' 칩 — 분류 선택을 모두 푼다. */
  onClearKinds: () => void;
  /** 교통 레이어(주유소·교통 돌발). 기능이 꺼져 있으면(`visible=false`) 그 칩을 그리지 않는다. */
  transport: TransportLayersState | null;
  className?: string;
}

/**
 * 탐색 지도 검색창 아래 분류 칩 줄 — '전체'·장소 분류(kind)·교통 레이어를 둥근 토글 칩으로 한 줄에 둔다(소유자
 * 요청 2026-11-29 "상부 검색창과 분류 선택 ux"). 모바일에서는 화면 양 끝까지 닿아 가로로 스크롤되고, 잘린 끝은
 * 흐려지며 화면 밖에 눌린 칩이 있으면 그쪽 끝에 점을 찍는다. 칩은 모두 버튼이라 Tab으로 차례로 닿고, 포커스가 간
 * 칩은 브라우저가 보이게 스크롤한다(`scroll-padding`으로 포커스 링이 끝에서 잘리지 않는다).
 *
 * - '전체' 칩: 분류를 하나도 고르지 않은 상태(= 전체)를 눈과 낭독기에 드러낸다(aria-pressed). 누르면 분류를 푼다.
 * - 분류 칩: 고른 kind만 보이는 필터(여러 개 고를 수 있고, 다 끄거나 다 켜면 전체). in-bounds 조회의 `kinds`를
 *   바꾼다 — 묶음(서버 클러스터)까지 같은 기준으로 다시 센다.
 * - 레이어 칩: 기존 교통 레이어 토글(`TransportLayersState.toggle`)을 그대로 부른다.
 *
 * 칩 상태는 URL에 싣지 않는다(의도) — 탐색 지도는 화면 범위도 URL에 없고, 새로 열면 늘 '전체'에서 시작한다.
 *
 * `data-map-overlay`: 선택 popup이 이 줄(실제로 칩이 있는 상자)을 덮지 않게 지도를 민다(popupClearance).
 */
export function MapFilterChips({
  kinds,
  onToggleKind,
  onClearKinds,
  transport,
  className = '',
}: MapFilterChipsProps) {
  const showTransport = transport?.visible === true;
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const cue = useScrollCue(scrollerRef);
  return (
    // 모바일: 스택 여백(8px)만큼 바깥으로 당겨 화면 끝까지 닿는다. 데스크톱: 내용 폭만큼(그림자 여백 4px).
    <div
      className={`pointer-events-none relative -mx-2 sm:mx-[-0.25rem] sm:w-fit sm:max-w-[calc(100%+0.5rem)] ${className}`}
    >
      <div
        ref={scrollerRef}
        className="pointer-events-auto -my-1 flex snap-x scroll-px-2 gap-2 overflow-x-auto overscroll-x-contain px-2 py-1 [scrollbar-width:none] sm:scroll-px-1 sm:px-1"
        style={edgeMask(cue.start, cue.end)}
        data-map-overlay=""
        data-testid="map-filter-chips"
        data-scroll-start={cue.start ? 'true' : 'false'}
        data-scroll-end={cue.end ? 'true' : 'false'}
      >
        <div className="flex gap-2" role="group" aria-label="장소 분류">
          <FilterChip
            icon={LayoutGrid}
            color={undefined}
            label="전체"
            pressed={kinds.size === 0}
            onToggle={onClearKinds}
            testId="map-kind-chip-all"
          />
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
      {/* 화면 밖에 눌린 칩이 있다는 단서(그쪽 끝의 점). 칩 자체는 Tab·스크롤로 닿는다. */}
      {cue.pressedStart && (
        <span
          aria-hidden="true"
          className="absolute top-1/2 left-1 size-2 -translate-y-1/2 rounded-full bg-ink ring-2 ring-canvas"
          data-testid="map-filter-chips-hidden-pressed-start"
        />
      )}
      {cue.pressedEnd && (
        <span
          aria-hidden="true"
          className="absolute top-1/2 right-1 size-2 -translate-y-1/2 rounded-full bg-ink ring-2 ring-canvas"
          data-testid="map-filter-chips-hidden-pressed-end"
        />
      )}
    </div>
  );
}
