'use client';

import { scrollBehavior } from '@/lib/detailSection';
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
import { MAP_BUTTON_CLASS } from '@/components/map/MapStyleControl';
import { useScrollCue } from '@/lib/useScrollCue';
import type { ChipStatus } from '@/lib/useExploreFilterChips';
import type { TransportLayersState } from '@/lib/useTransportLayers';
import {
  DEFAULT_FOREST_GROUPS,
  FOREST_GROUPS,
  forestGroupIds,
  TRANSPORT_LAYER_META,
  type ForestGroup,
} from '@pinvi/domain';
import type { TransportLayer } from '@pinvi/schemas';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Fuel,
  LayoutGrid,
  TreePine,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { useId, useRef, useState, type CSSProperties } from 'react';

const TRANSPORT_ICON: Record<TransportLayer, LucideIcon | undefined> = {
  fuel_station: Fuel,
  highway_incident: TriangleAlert,
  rest_area: undefined,
  airport: undefined,
};

/** 칩 하나는 누르는 자리 48px 안에 높이 36px의 알약을 그린다(DESIGN.md). 초점 링은 보이는 알약에 붙인다. */
const CHIP_BUTTON_CLASS =
  'group flex min-h-12 shrink-0 items-center rounded-full outline-hidden aria-disabled:cursor-default';
const CHIP_PILL_CLASS =
  'inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold whitespace-nowrap shadow-card transition-[color,background-color,outline-color] duration-100 ease-pinvi group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-focus';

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
      className={CHIP_BUTTON_CLASS}
    >
      <span
        className={`${CHIP_PILL_CLASS} ${
          pressed
            ? 'bg-ink text-canvas'
            : included
              ? 'bg-surface-strong text-ink'
              : 'bg-canvas text-ink group-hover:bg-surface-soft'
        }`}
        data-testid="map-chip-pill"
      >
        {Icon && (
          // 아이콘은 팔레트 색이다. 눌린(ink 채움) 칩에서는 글자와 같은 흰색으로 바꿔 대비를 지킨다(2026-12-31 시안).
          // 상태는 색이 아니라 채움과 aria-pressed로 구분한다.
          <span
            className={`flex shrink-0 items-center justify-center ${
              pressed ? 'text-canvas' : markerTextClass(color)
            }`}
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
      </span>
    </button>
  );
}

/** 잘린 끝의 흐림(스크롤 단서). 마스크는 알파만 쓰므로 색 토큰이 아니다. */
function edgeMask(start: boolean, end: boolean, arrows: boolean): CSSProperties | undefined {
  if (!start && !end) return undefined;
  // 넘기는 단추가 있으면 그 단추(48px) 밑에 칩이 비치지 않게 더 넓게 흐린다.
  const fade = arrows ? '72px' : '1.5rem';
  const image = `linear-gradient(to right, ${start ? `transparent, black ${fade}` : 'black'}, ${
    end ? `black calc(100% - ${fade}), transparent` : 'black'
  })`;
  return { maskImage: image, WebkitMaskImage: image };
}

/**
 * 키보드 초점이 간 칩을 흐려지는 끝과 넘기는 단추 밖으로 옮긴다. 브라우저는 칩이 상자 안에 보이기만 하면
 * `scroll-padding` 밑에 있어도 옮기지 않는다. 마우스로 누른 칩은 누르는 동안 움직이지 않게 둔다.
 */
function clearFocusedChip({ currentTarget: line, target }: React.FocusEvent<HTMLDivElement>) {
  if (!target.matches(':focus-visible')) return;
  const pad = parseFloat(getComputedStyle(line).scrollPaddingLeft) || 0;
  const chip = target.getBoundingClientRect();
  const box = line.getBoundingClientRect();
  const before = chip.left - (box.left + pad);
  const after = chip.right - (box.right - pad);
  if (before < 0) line.scrollLeft += before;
  else if (after > 0) line.scrollLeft += Math.min(after, before);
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
  /** 숲·산에서 고른 묶음을 적용함. 생략하면 그 칩이 없다. */
  onForestGroups?: (ids: readonly ForestGroup[]) => void;
  /** 단추의 이름(`forestChipLabel`). */
  forestLabel?: string;
  /** 교통 레이어(주유소·교통 돌발). 기능이 꺼져 있으면(`visible=false`) 그 칩을 그리지 않는다. */
  transport: TransportLayersState | null;
  /** 교통 칩을 눌렀을 때. 생략하면 `transport.toggle`만 부른다. */
  onToggleLayer?: (layer: TransportLayer) => void;
  /**
   * '전체'·kind·분류 칩을 그린다(기본). 장소 레이어를 그리지 않는 지도(여행 지도 `showFeatures=false`)는 끄고 교통
   * 칩만 둔다 — 거를 마커가 없는 칩은 눌러도 아무 일이 없다.
   */
  categories?: boolean;
  /** 잘린 쪽 끝에 옆으로 넘기는 단추를 둔다(데스크톱). 손가락으로 미는 화면에는 두지 않는다. */
  arrows?: boolean;
  className?: string;
}

/**
 * 탐색 지도 검색창 아래 분류 칩 줄 — '전체'·장소 분류(kind)·교통 레이어를 둥근 토글 칩으로 한 줄에 둔다(소유자
 * 요청 2026-11-29 "상부 검색창과 분류 선택 ux"). 모바일에서는 화면 양 끝까지 닿아 가로로 스크롤되고, 잘린 끝은
 * 흐려지며 화면 밖에 눌린 칩이 있으면 그쪽 끝에 점을 찍는다. 칩은 모두 버튼이라 Tab으로 차례로 닿고, 포커스가 간
 * 칩은 브라우저가 보이게 스크롤한다(`scroll-padding`으로 포커스 링이 끝에서 잘리지 않는다).
 *
 * 순서: [전체][장소] ⎸ [관광지][음식점][카페][숙박][역][공항][여객선][휴게소][화장실] ⎸ [축제·행사][공지] ⎸ [주유소][교통 돌발] — 15개.
 * 고른 칩 중 하나라도 맞으면 보인다(OR, `docs/architecture/explore-map-category-chips.md`).
 *
 * - '전체' 칩: 처음 눌려 있다. 다른 칩을 켜면 풀리고, 누르면 나머지 선택을 모두 푼다. 눌린 채 다시 누르거나 마지막 칩을 끄면
 *   아무것도 고르지 않은 상태가 되어 장소를 그리지 않는다.
 * - kind 칩: 고른 kind를 보인다. in-bounds `kinds`를 바꾼다 — 묶음(서버 클러스터)까지 같은 술어로 다시 센다.
 * - 분류 칩(장소 세부 분류, 중첩 `role="group"`): 장소 중 그 분류를 보인다. 장소가 켜져 있으면 "장소에 포함" 상태다.
 *   화장실은 장소에 들지 않아 따로 켠다.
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
  onForestGroups,
  forestLabel,
  transport,
  onToggleLayer = transport?.toggle,
  categories = true,
  arrows = false,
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
  const page = (direction: 1 | -1) => {
    const scroller = scrollerRef.current;
    scroller?.scrollBy({
      left: direction * scroller.clientWidth * 0.7,
      behavior: scrollBehavior(),
    });
  };
  const includedDescriptionId = useId();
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
    // 모바일: 스택 여백(8px)만큼 바깥으로 당겨 화면 끝까지 닿는다. 데스크톱: 내용 폭만큼.
    <div
      className={`pointer-events-none relative -mx-2 sm:mx-[-0.25rem] sm:w-fit sm:max-w-[calc(100%+0.5rem)] ${className}`}
    >
      <div
        ref={scrollerRef}
        {...dragHandlers}
        onFocus={clearFocusedChip}
        className={`pointer-events-auto flex touch-pan-x select-none gap-2 overflow-x-auto overscroll-x-contain px-2 [scrollbar-width:none] sm:px-1 ${
          arrows ? 'scroll-px-[72px]' : 'scroll-px-2 sm:scroll-px-1'
        }`}
        style={edgeMask(cue.start, cue.end, arrows)}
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
                {onForestGroups && (
                  <ForestPicker
                    selected={filters.forest}
                    label={forestLabel}
                    onApply={(ids) => {
                      if (shelters?.active) shelters.toggle();
                      onForestGroups(ids);
                    }}
                  />
                )}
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
                    included={isCategoryGroupIncluded(filters, group.code)}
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
              <button type="button" className={CHIP_BUTTON_CLASS} onClick={onMobilitySearch}>
                <span
                  className={`${CHIP_PILL_CLASS} bg-canvas text-ink group-hover:bg-surface-soft`}
                >
                  주차·충전·뱃길 검색
                </span>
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
                  onToggleLayer?.(meta.layer);
                }}
                testId={`transport-layer-toggle-${meta.layer}`}
              />
            ))}
          </div>
        )}
      </div>
      <ChipRowCues cue={cue} arrows={arrows} page={page} />
    </div>
  );
}

function ChipRowCues({
  cue,
  arrows,
  page,
}: {
  cue: ReturnType<typeof useScrollCue>;
  arrows: boolean;
  page: (direction: 1 | -1) => void;
}) {
  return (
    <>
      {arrows && cue.start && <ChipArrow side="start" onClick={() => page(-1)} />}
      {arrows && cue.end && <ChipArrow side="end" onClick={() => page(1)} />}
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
    </>
  );
}

/** 칩 줄을 옆으로 넘기는 단추. 칩은 Tab으로 모두 닿으므로 마우스용이고 초점 순서에는 넣지 않는다. */
function ChipArrow({ side, onClick }: { side: 'start' | 'end'; onClick: () => void }) {
  const Icon = side === 'start' ? ChevronLeft : ChevronRight;
  const label = side === 'start' ? '앞 분류 보기' : '다음 분류 보기';
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      title={label}
      onClick={onClick}
      data-map-overlay=""
      data-testid={`map-chips-${side === 'start' ? 'prev' : 'next'}`}
      className={`${MAP_BUTTON_CLASS} absolute top-0 text-ink ${side === 'start' ? 'left-0' : 'right-0'}`}
    >
      <Icon className="size-5" aria-hidden="true" />
    </button>
  );
}

/**
 * 칩 상태 줄(`docs/architecture/explore-map-category-chips.md` §2.2) — 영역은 늘 두고 문구 노드만 `seq`로 다시 붙여 같은
 * 문구도 다시 낭독되게 한다. 잠깐 뜨는 안내는 보이고, 장소 칩 토글 알림은 낭독기만 읽는다.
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
              ? `pointer-events-auto mt-2 self-start rounded-full border border-hairline bg-canvas px-3 py-1 text-xs text-body shadow-card ${className}`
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

/** 여러 개를 골라 한 번에 적용하는 창. 추천여행지와 숲·산이 같이 쓴다. */
function PickerDialog<T extends string>({
  title,
  help,
  options,
  draft,
  unsaved,
  onDraft,
  onApply,
  onClose,
  testId,
}: {
  title: string;
  help: string;
  options: readonly { id: T; label: string; description: string }[];
  draft: readonly T[];
  unsaved: boolean;
  onDraft: (next: readonly T[]) => void;
  onApply: () => void;
  onClose: () => void;
  testId: string;
}) {
  const chosen = new Set(draft);
  return (
    <FeatureDetailModal open title={title} onClose={onClose} unsaved={unsaved} testId={testId}>
      <p className="text-sm text-muted">{help}</p>
      <div className="my-3 divide-y divide-hairline">
        {options.map(({ id, label, description }) => (
          <label key={id} className="flex cursor-pointer items-center gap-3 py-4">
            <input
              type="checkbox"
              className="checkbox"
              checked={chosen.has(id)}
              onChange={() =>
                onDraft(chosen.has(id) ? draft.filter((k) => k !== id) : [...draft, id])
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
          className="focus-ring min-h-12 rounded-full bg-surface-strong px-5 text-sm font-semibold hover:bg-hairline"
          onClick={() => onDraft([])}
        >
          초기화
        </button>
        <button
          type="button"
          className="focus-ring min-h-12 flex-1 rounded-full bg-cta font-semibold text-on-primary hover:bg-cta-hover"
          onClick={onApply}
        >
          {draft.length ? '지도에 적용' : '선택 지우기'}
        </button>
      </div>
    </FeatureDetailModal>
  );
}

function sameIds(a: readonly string[], b: readonly string[]) {
  const others = new Set(b);
  return a.length === b.length && a.every((id) => others.has(id));
}

/** 숲·산 — 다섯 묶음에서 고른다. 처음 열면 편의시설만 빼고 골라져 있다. */
function ForestPicker({
  selected = [],
  label = '숲·산',
  onApply,
}: {
  selected: readonly ForestGroup[] | undefined;
  label: string | undefined;
  onApply: (ids: readonly ForestGroup[]) => void;
}) {
  const [draft, setDraft] = useState<readonly ForestGroup[] | null>(null);
  const start = selected.length ? selected : DEFAULT_FOREST_GROUPS;
  return (
    <>
      <FilterChip
        icon={TreePine}
        color="P-05"
        label={label}
        pressed={selected.length > 0}
        testId="map-forest"
        onToggle={() => setDraft(start)}
      />
      {draft && (
        <PickerDialog
          title="숲·산"
          help="지도에 보일 종류를 고르세요."
          options={FOREST_GROUPS}
          draft={draft}
          unsaved={!sameIds(draft, start)}
          onDraft={setDraft}
          onClose={() => setDraft(null)}
          onApply={() => {
            onApply(forestGroupIds(draft));
            setDraft(null);
          }}
          testId="map-forest-picker"
        />
      )}
    </>
  );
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
  const saved = filters.recommendations ?? savedRecommendations ?? [];
  return (
    <>
      <FilterChip
        icon={Compass}
        color={undefined}
        label="추천여행지"
        pressed={!!filters.recommendations?.length}
        testId="map-recommendations"
        onToggle={() => setDraft(saved)}
      />
      {draft && (
        <PickerDialog
          title="추천여행지"
          help="여러 항목을 함께 고르고 음식점 등으로 좁혀 보세요. 공개된 장소만 표시됩니다. 전체로 돌아가도 선택은 계정에 남습니다."
          options={RECOMMENDATIONS}
          draft={draft}
          unsaved={!sameIds(draft, saved)}
          onDraft={setDraft}
          onClose={() => setDraft(null)}
          onApply={() => {
            if (shelters?.active) shelters.toggle();
            onRecommendations(recommendationIds(draft));
            setDraft(null);
          }}
          testId="map-recommendation-picker"
        />
      )}
    </>
  );
}
