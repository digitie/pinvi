'use client';

import { FeatureDetailModal } from '@/components/map/FeatureDetailModal';
import {
  RECOMMENDATIONS,
  recommendationIds,
  type Recommendation,
  CATEGORY_GROUP_INCLUDED_DESCRIPTION,
  EXPLORE_CATEGORY_GROUPS,
  EXPLORE_KIND_FILTERS,
  TRANSPORT_CHIP_COLOR,
  isCategoryGroupIncluded,
  markerTextClass,
  type ExploreCategoryGroup,
  type ExploreFilterState,
  type ExploreKindFilter,
} from '@/lib/exploreKindFilters';
import { useScrollCue } from '@/lib/useScrollCue';
import type { ChipStatus } from '@/lib/useExploreFilterChips';
import type { TransportLayersState } from '@/lib/useTransportLayers';
import { TRANSPORT_LAYER_META } from '@pinvi/domain';
import type { TransportLayer } from '@pinvi/schemas';
import { Check, Compass, Fuel, LayoutGrid, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useId, useRef, useState, type CSSProperties } from 'react';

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
  ariaLabel,
  pressed,
  onToggle,
  testId,
  included = false,
  describedBy,
}: {
  icon: LucideIcon | undefined;
  /** 아이콘 색 팔레트 키(kind 대표색). 없으면 본문색. */
  color: string | undefined;
  label: string;
  /** 보이는 라벨보다 자세한 접근 이름(보이는 라벨로 시작해야 한다). 없으면 라벨이 이름이다. */
  ariaLabel?: string | undefined;
  pressed: boolean;
  onToggle: () => void;
  testId: string;
  /**
   * "장소에 포함" 상태(분류 칩, 장소가 켜져 있을 때) — 토글할 수 없다(`aria-disabled`). 눌림(`aria-pressed`)과 모양은
   * 그대로 두어 장소를 끄면 무엇이 돌아오는지 보이고, 안 눌린 칩은 포함 채움(`surface-strong`)을 쓴다. 누르면 부모가
   * 보이는 안내를 낸다(죽은 탭) — 그래서 `disabled`가 아니라 `aria-disabled`다(포커스·클릭이 남는다).
   */
  included?: boolean;
  describedBy?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={ariaLabel}
      aria-disabled={included ? true : undefined}
      aria-describedby={included ? describedBy : undefined}
      onClick={onToggle}
      data-testid={testId}
      data-included={included ? 'true' : undefined}
      className={`focus-ring inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold whitespace-nowrap shadow-card transition-colors duration-100 ease-pinvi ${
        pressed
          ? 'border-ink bg-ink text-canvas'
          : included
            ? 'border-hairline bg-surface-strong text-ink'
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
      {included && (
        // 포함 표시(체크). 상태 자체는 aria-disabled·설명이 전한다.
        <Check
          className="-mr-1 size-4 shrink-0"
          aria-hidden="true"
          data-testid="map-chip-included"
        />
      )}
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
  onMobilitySearch?: () => void;
  shelters?: import('@/lib/mobility').Shelters;
  /** 고른 kind·분류·추천, 또는 '전체'(`all`). */
  filters: ExploreFilterState;
  onToggleKind: (kind: ExploreKindFilter) => void;
  /** 분류 칩. 장소가 켜져 있으면 상태를 바꾸지 않고 부모가 안내를 낸다(죽은 탭). */
  onToggleGroup: (group: ExploreCategoryGroup) => void;
  /** '전체'를 켬 — 종류·분류·추천 선택을 푼다. */
  onSelectAll: () => void;
  /** 장소 선택을 모두 품 — 눌린 '전체'를 다시 누르거나, 졸음쉼터·교통만 볼 때. */
  onSelectNone: () => void;
  savedRecommendations?: readonly Recommendation[];
  onRecommendations?: (ids: readonly Recommendation[]) => void;
  /** 교통 레이어(주유소·교통 돌발). 기능이 꺼져 있으면(`visible=false`) 그 칩을 그리지 않는다. */
  transport: TransportLayersState | null;
  /**
   * '전체'·kind·분류 칩을 그린다(기본). 장소 레이어를 그리지 않는 지도(여행 지도 `showFeatures=false`)는 끄고 교통
   * 칩만 둔다 — 거를 마커가 없는 칩은 눌러도 아무 일이 없다.
   */
  categories?: boolean;
  className?: string;
}

/**
 * 탐색 지도 검색창 아래 분류 칩 줄 — '전체'·장소 분류(kind)·교통 레이어를 둥근 토글 칩으로 한 줄에 둔다(소유자
 * 요청 2026-11-29 "상부 검색창과 분류 선택 ux"). 모바일에서는 화면 양 끝까지 닿아 가로로 스크롤되고, 잘린 끝은
 * 흐려지며 화면 밖에 눌린 칩이 있으면 그쪽 끝에 점을 찍는다. 칩은 모두 버튼이라 Tab으로 차례로 닿고, 포커스가 간
 * 칩은 브라우저가 보이게 스크롤한다(`scroll-padding`으로 포커스 링이 끝에서 잘리지 않는다).
 *
 * 순서: [전체][장소] ⎸ [관광지][음식점][카페][숙박][역][공항][휴게소] ⎸ [축제·행사][공지] ⎸ [주유소][교통 돌발] — 13개.
 * 고른 칩 중 하나라도 맞으면 보인다(OR, `docs/architecture/explore-map-category-chips.md`).
 *
 * - '전체' 칩: 처음 눌려 있다. 다른 칩을 켜면 풀리고, 누르면 나머지 선택을 모두 푼다. 눌린 채 다시 누르거나 마지막 칩을 끄면
 *   아무것도 고르지 않은 상태가 되어 장소를 그리지 않는다.
 * - kind 칩: 고른 kind를 보인다. in-bounds `kinds`를 바꾼다 — 묶음(서버 클러스터)까지 같은 술어로 다시 센다.
 * - 분류 칩(장소 세부 분류, 중첩 `role="group"`): 장소 중 그 분류를 보인다. 장소가 켜져 있으면 "장소에 포함" 상태다.
 * - 레이어 칩: 교통 레이어 토글(`TransportLayersState.toggle`)을 부른다. '전체'에서 켜면 교통만 보인다.
 *
 * 칩 상태는 URL에 싣지 않는다(의도) — 탐색 지도는 화면 범위도 URL에 없고, 새로 열면 늘 '전체'에서 시작한다.
 *
 * `data-map-overlay`: 선택 popup이 이 줄(실제로 칩이 있는 상자)을 덮지 않게 지도를 민다(popupClearance).
 */
export function MapFilterChips({
  shelters,
  onMobilitySearch,
  filters,
  onToggleKind: toggleKind,
  onToggleGroup: toggleGroup,
  onSelectAll,
  onSelectNone,
  savedRecommendations,
  onRecommendations,
  transport,
  categories = true,
  className = '',
}: MapFilterChipsProps) {
  const onToggleKind: MapFilterChipsProps['onToggleKind'] = (value) => {
    if (shelters?.active) shelters.toggle();
    toggleKind(value);
  };
  const onToggleGroup: MapFilterChipsProps['onToggleGroup'] = (value) => {
    if (shelters?.active) shelters.toggle();
    toggleGroup(value);
  };
  const showTransport = transport?.visible === true;
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const dragHandlers = useChipDrag();
  const cue = useScrollCue(scrollerRef);
  const includedDescriptionId = useId();
  const included = isCategoryGroupIncluded(filters);
  const kindChip = (item: (typeof EXPLORE_KIND_FILTERS)[number]) => (
    <FilterChip
      key={item.kind}
      icon={item.icon}
      color={item.color}
      label={item.label}
      pressed={filters.kinds.has(item.kind)}
      onToggle={() => onToggleKind(item.kind)}
      testId={`map-kind-chip-${item.kind}`}
    />
  );
  return (
    // 모바일: 스택 여백(8px)만큼 바깥으로 당겨 화면 끝까지 닿는다. 데스크톱: 내용 폭만큼(그림자 여백 4px).
    <div
      className={`pointer-events-none relative -mx-2 sm:mx-[-0.25rem] sm:w-fit sm:max-w-[calc(100%+0.5rem)] ${className}`}
    >
      <div
        ref={scrollerRef}
        {...dragHandlers}
        className="pointer-events-auto -my-1 flex touch-pan-x select-none scroll-px-2 gap-2 overflow-x-auto overscroll-x-contain px-2 py-1 [scrollbar-width:none] sm:scroll-px-1 sm:px-1"
        style={edgeMask(cue.start, cue.end)}
        data-map-overlay=""
        data-testid="map-filter-chips"
        data-scroll-start={cue.start ? 'true' : 'false'}
        data-scroll-end={cue.end ? 'true' : 'false'}
      >
        {categories && (
          <>
            <div className="flex gap-2" role="group" aria-label="장소 분류">
              <FilterChip
                icon={LayoutGrid}
                color={undefined}
                label="전체"
                pressed={filters.all === true}
                onToggle={() => {
                  if (filters.all) {
                    onSelectNone();
                    return;
                  }
                  if (shelters?.active) shelters.toggle();
                  if (showTransport) transport.enabled.forEach((layer) => transport.toggle(layer));
                  onSelectAll();
                }}
                testId="map-kind-chip-all"
              />
              {onRecommendations && (
                <RecommendationPicker
                  filters={filters}
                  savedRecommendations={savedRecommendations}
                  onRecommendations={onRecommendations}
                  shelters={shelters}
                />
              )}
              {kindChip(EXPLORE_KIND_FILTERS[0])}
              {/* 장소의 자식 — 구분선과 들여쓰기로 부모·자식 관계를 보인다. */}
              <div
                className="flex gap-2 border-x border-hairline px-2"
                role="group"
                aria-label="장소 세부 분류"
                data-testid="map-category-group-chips"
              >
                {EXPLORE_CATEGORY_GROUPS.map((group) => (
                  <FilterChip
                    key={group.code}
                    icon={group.icon}
                    color={group.color}
                    label={group.label}
                    ariaLabel={'ariaLabel' in group ? group.ariaLabel : undefined}
                    pressed={filters.groups.has(group.code)}
                    onToggle={() => onToggleGroup(group.code)}
                    testId={`map-group-chip-${group.code}`}
                    included={included}
                    describedBy={includedDescriptionId}
                  />
                ))}
              </div>
              {EXPLORE_KIND_FILTERS.slice(1).map(kindChip)}
            </div>
            <span id={includedDescriptionId} hidden>
              {CATEGORY_GROUP_INCLUDED_DESCRIPTION}
            </span>
          </>
        )}
        {showTransport && (
          <div className="flex gap-2" role="group" aria-label="지도 레이어 표시">
            {shelters && (
              <FilterChip
                icon={undefined}
                color={undefined}
                label="졸음쉼터"
                pressed={shelters.active}
                onToggle={() => {
                  if (!shelters.active) onSelectNone();
                  shelters.toggle();
                }}
                testId="shelter-layer"
              />
            )}
            {shelters && onMobilitySearch && (
              <button
                type="button"
                className="focus-ring min-h-11 shrink-0 whitespace-nowrap rounded-full border border-hairline bg-canvas px-4 text-sm font-semibold text-ink"
                onClick={onMobilitySearch}
              >
                주차·충전 검색
              </button>
            )}
            {TRANSPORT_LAYER_META.map((meta) => (
              <FilterChip
                key={meta.layer}
                icon={TRANSPORT_ICON[meta.layer]}
                color={TRANSPORT_CHIP_COLOR[meta.layer]}
                label={meta.label}
                pressed={transport.enabled.has(meta.layer)}
                onToggle={() => {
                  if (filters.all) onSelectNone();
                  transport.toggle(meta.layer);
                }}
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

/**
 * 칩 상태 줄(`docs/architecture/explore-map-category-chips.md` §2.2) — 영역은 늘 두고 문구 노드만 `seq`로 다시 붙여 같은
 * 문구도 다시 낭독되게 한다. 죽은 탭 안내는 보이고, 장소 칩 토글 알림은 낭독기만 읽는다.
 */
export function MapChipStatusLine({
  status,
  className = '',
}: {
  status: ChipStatus | null;
  className?: string;
}) {
  return (
    <div role="status" className="flex flex-col" data-testid="map-chip-status">
      {status && (
        <p
          key={status.seq}
          className={
            status.visible
              ? `pointer-events-auto mt-2 self-start rounded-sm bg-surface-soft px-2 py-1 text-xs text-body shadow-card ${className}`
              : 'sr-only'
          }
          data-map-overlay={status.visible ? '' : undefined}
          data-testid="map-chip-status-text"
          data-visible={status.visible ? 'true' : 'false'}
          data-seq={status.seq}
        >
          {status.text}
        </p>
      )}
    </div>
  );
}

/** 고른 역·공항이 지금 확대에서 보이지 않을 때의 안내(`exploreZoomInText`). 영역은 늘 두어 바뀐 문구가 낭독된다. */
export function MapZoomInNotice({
  text,
  className = '',
}: {
  text: string | null;
  className?: string;
}) {
  return (
    <div role="status" className="flex flex-col" data-testid="map-zoom-in-notice">
      {text && (
        <p
          data-map-overlay=""
          className={`pointer-events-auto mt-2 self-start rounded-sm bg-surface-soft px-2 py-1 text-xs text-body shadow-card ${className}`}
        >
          {text}
        </p>
      )}
    </div>
  );
}

export function MapLimitNotice({ sources = 0, count = 0 }: { sources?: number; count?: number }) {
  const hasCount = sources > 0 && count > 0;
  if (!hasCount) return null;
  return (
    <p
      data-map-overlay
      role="status"
      data-testid="map-result-summary"
      className="mt-2 self-start rounded-sm bg-surface-soft px-2 py-1 text-xs text-body shadow-card max-sm:mr-12"
    >
      추천 {sources}종 · {count.toLocaleString('ko-KR')}건 표시
    </p>
  );
}

function useChipDrag(): React.DOMAttributes<HTMLDivElement> {
  const drag = useRef<{ id: number; x: number; left: number; moved: boolean } | null>(null);
  return {
    onPointerDown: (event) => {
      drag.current = null;
      // 터치는 브라우저의 관성 스크롤과 탭 판정에 맡긴다.
      if (
        !event.isPrimary ||
        event.button !== 0 ||
        event.pointerType === 'touch' ||
        !event.currentTarget.contains(event.target as Node)
      )
        return;
      drag.current = {
        id: event.pointerId,
        x: event.clientX,
        left: event.currentTarget.scrollLeft,
        moved: false,
      };
    },
    onPointerMove: (event) => {
      const start = drag.current;
      if (!start || start.id !== event.pointerId || !(event.buttons & 1)) return;
      const delta = start.x - event.clientX;
      if (!start.moved && Math.abs(delta) < 6) return;
      if (!start.moved) event.currentTarget.setPointerCapture(start.id);
      start.moved = true;
      event.currentTarget.scrollLeft = start.left + delta;
    },
    onPointerCancel: () => {
      drag.current = null;
    },
    onClickCapture: (event) => {
      if (drag.current?.moved && event.detail > 0) {
        event.preventDefault();
        event.stopPropagation();
      }
      drag.current = null;
    },
    onKeyDownCapture: (event) => {
      if (event.key === 'Enter' || event.key === ' ') drag.current = null;
    },
  };
}

function RecommendationPicker({
  filters,
  savedRecommendations,
  onRecommendations,
  shelters,
}: {
  filters: ExploreFilterState;
  savedRecommendations: MapFilterChipsProps['savedRecommendations'];
  onRecommendations: NonNullable<MapFilterChipsProps['onRecommendations']>;
  shelters: MapFilterChipsProps['shelters'];
}) {
  const [draft, setDraft] = useState<readonly Recommendation[] | null>(null);
  return (
    <>
      <FilterChip
        icon={Compass}
        color={undefined}
        label={
          filters.recommendations?.length
            ? '추천여행지 ' + filters.recommendations.length
            : '추천여행지'
        }
        pressed={!!filters.recommendations?.length}
        testId="map-recommendations"
        onToggle={() => setDraft(filters.recommendations ?? savedRecommendations ?? [])}
      />
      {draft && (
        <FeatureDetailModal
          open
          title="추천여행지"
          onClose={() => setDraft(null)}
          testId="map-recommendation-picker"
        >
          <p className="text-sm text-muted">
            여러 항목을 함께 고르고 음식점 등으로 좁혀 보세요. 공개된 장소만 표시됩니다. 전체로
            돌아가도 선택은 계정에 남습니다.
          </p>
          <div className="my-3 divide-y divide-hairline">
            {RECOMMENDATIONS.map(({ id, label, description }) => (
              <label key={id} className="flex cursor-pointer items-center gap-3 py-4">
                <input
                  type="checkbox"
                  className="size-5 accent-primary"
                  checked={draft.includes(id)}
                  onChange={() =>
                    setDraft(draft.includes(id) ? draft.filter((k) => k !== id) : [...draft, id])
                  }
                />
                <span className="text-base font-semibold text-ink">
                  {label}
                  <span className="mt-1 block text-sm font-normal text-muted">{description}</span>
                </span>
              </label>
            ))}
          </div>
          <div className="flex gap-3">
            <button
              type="button"
              className="focus-ring min-h-11 px-3 text-sm"
              onClick={() => setDraft([])}
            >
              초기화
            </button>
            <button
              type="button"
              className="focus-ring min-h-11 flex-1 rounded-lg bg-primary font-semibold text-on-primary"
              onClick={() => {
                if (shelters?.active) shelters.toggle();
                onRecommendations(recommendationIds(draft));
                setDraft(null);
              }}
            >
              {draft.length ? '지도에 적용' : '선택 지우기'}
            </button>
          </div>
        </FeatureDetailModal>
      )}
    </>
  );
}
