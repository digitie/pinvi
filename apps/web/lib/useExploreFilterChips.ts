'use client';

import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';

import {
  exploreZoomInText,
  forestChipLabel,
  forestZoomInText,
  isUnclusteredCategory,
  type ForestGroup,
} from '@pinvi/domain';

import { readRecommendations, saveRecommendations } from '@/lib/mapRecommendations';
import {
  ALL_EXPLORE_FILTER,
  EMPTY_EXPLORE_FILTER,
  recommendationIds,
  type Recommendation,
  exploreFilterQuery,
  exploreFilterQueryKey,
  exploreGroupLabels,
  sameExploreFilter,
  selectForestGroups,
  toggleExploreGroup,
  toggleExploreKind,
  type ExploreCategoryGroup,
  type ExploreFilterQuery,
  type ExploreFilterState,
  type ExploreKindFilter,
} from '@/lib/exploreKindFilters';
import { publicFixedErrorText } from '@/lib/errorText';

/** 보이는 안내가 떠 있는 시간. 지도를 움직이거나 칩을 바꾸면 더 일찍 내린다. */
export const CHIP_HINT_VISIBLE_MS = 4_500;
/** '전체'의 실효 쿼리 — 서버 기본. */
export const ALL_EXPLORE_QUERY = exploreFilterQuery(ALL_EXPLORE_FILTER);

/** 칩 줄 아래 상태 줄 — 잠깐 뜨는 안내(보인다)와 장소 칩 토글 알림(낭독기만). */
export interface ChipStatus {
  text: string;
  /** 문구 노드를 다시 붙여 같은 문구도 다시 낭독되게 한다. */
  seq: number;
  visible: boolean;
}

/**
 * 지도 분류 칩(`MapFilterChips`)의 상태 — 탐색 지도와 여행 지도가 같이 쓴다(`docs/architecture/explore-map-category-chips.md`).
 *
 * 상태는 일반 분류 또는 별도 추천 원천 선택이고 조회는 그 실효 쿼리(`queryRef`)로 한다. 조회 콜백은 안정 참조라 최신 쿼리를 ref로 읽는다 —
 * 칩을 누른 이벤트 핸들러가 ref를 먼저 갱신하고, 토글 함수가 **바뀐 실효 쿼리**를 돌려주면 호출자가 곧바로 다시 조회한다.
 * 변화 감지는 상태로, 요청은 쿼리로 한다 — 칩 모양만 바뀌고 쿼리가 같으면(예: kind 4개 → '전체') `null`을 돌려준다.
 *
 * 상태 줄(`chipStatus`): 칩이 바뀌면 모두 내리고, 장소 칩을 켜고 끌 때 고른 분류가 있으면 그 변화를 낭독기에 알린다.
 * 장소가 켜진 채 분류 칩을 누르면(죽은 탭) 보이는 안내를 내고, 그 안내는 잠시 뒤 스스로 내려간다. 역·공항 칩을 켰는데 지금
 * 확대(`mapZoom`)에서 보이지 않을 때와 지도 화면의 한 번짜리 안내(`showHint`)도 같은 방식이다.
 */
export function useExploreFilterChips(mapZoom: number | null = null, forestTruncated = false) {
  const [filters, setFilters] = useState<ExploreFilterState>(ALL_EXPLORE_FILTER);
  // ref가 정본이다 — 다시 그리기 전에 칩을 연달아 눌러도 앞의 선택을 잃지 않는다.
  const filtersRef = useRef<ExploreFilterState>(ALL_EXPLORE_FILTER);
  const queryRef = useRef<ExploreFilterQuery>(ALL_EXPLORE_QUERY);
  const [chipStatus, setChipStatus] = useState<ChipStatus | null>(null);

  // 보이는 안내는 잠시 뒤 스스로 내린다. 같은 칩을 다시 누르면 `seq`가 바뀌어 다시 뜨고 시계도 다시 잰다.
  const visibleChipSeq = chipStatus?.visible ? chipStatus.seq : null;
  useEffect(() => {
    if (visibleChipSeq == null) return;
    const timer = setTimeout(
      () => setChipStatus((current) => (current?.seq === visibleChipSeq ? null : current)),
      CHIP_HINT_VISIBLE_MS,
    );
    return () => clearTimeout(timer);
  }, [visibleChipSeq]);

  const announce = useCallback((text: string, visible: boolean) => {
    setChipStatus((current) => ({ text, visible, seq: (current?.seq ?? 0) + 1 }));
  }, []);

  const showHint = useCallback((text: string) => announce(text, true), [announce]);

  /** 지도를 움직이면 보이는 안내를 내린다(낭독기 전용 알림은 남긴다). */
  const dismissChipHint = useCallback(() => {
    setChipStatus((current) => (current?.visible ? null : current));
  }, []);

  const apply = useCallback(
    (next: ExploreFilterState): ExploreFilterQuery | null => {
      const previous = filtersRef.current;
      if (sameExploreFilter(previous, next)) return null;
      filtersRef.current = next;
      setFilters(next);
      // 칩이 바뀌면 상태 줄(죽은 탭 안내·지난 장소 토글 알림)을 모두 내린다 — 낡은 "…포함됩니다"가 남지 않게.
      // 장소 토글 알림은 아래에서 새로 낸다.
      setChipStatus(null);
      // 장소를 켜고 끌 때 고른 분류가 있으면 그 변화를 알린다(눌림 모양은 그대로라 눈으로는 포함 표시만 바뀐다).
      const placeOn = next.kinds.has('place');
      const labels =
        placeOn === previous.kinds.has('place')
          ? ''
          : exploreGroupLabels(next.groups, (group) => !placeOn || group.partOfPlaces);
      if (labels) {
        announce(
          placeOn
            ? `장소를 켰습니다 — ${labels}도 장소에 포함됩니다`
            : `장소를 껐습니다 — 고른 분류(${labels})만 봅니다`,
          false,
        );
      }
      // 요청은 실효 쿼리로 한다 — 같은 쿼리면 칩만 다시 그리고 부르지 않는다.
      const query = exploreFilterQuery(next);
      if (exploreFilterQueryKey(query) === exploreFilterQueryKey(queryRef.current)) return null;
      queryRef.current = query;
      return query;
    },
    [announce],
  );

  const [savedRecommendations, setSaved] = useState<readonly Recommendation[]>([]);
  const touched = useRef(false);
  const owner = useRef<string | null>(null);
  const queue = useRef<Promise<void> | null>(null);
  const save = useCallback(
    (ids: readonly Recommendation[], active: boolean) => {
      setSaved(ids);
      const account = owner.current;
      queue.current = (queue.current ?? Promise.resolve()).then(async () => {
        try {
          if (!account || owner.current !== account) {
            announce('계정 확인 전이라 현재 지도에만 적용합니다.', true);
            return;
          }
          await saveRecommendations(ids, active, account);
        } catch (err) {
          announce(
            publicFixedErrorText(err, '계정에 저장하지 못했어요. 현재 지도에만 적용합니다.'),
            true,
          );
        }
      });
    },
    [announce],
  );

  const restoreRecommendations = useCallback(
    (ids: Recommendation[], active: boolean, account: string) => {
      owner.current = account;
      if (touched.current) return null;
      setSaved(ids);
      return active && ids.length ? apply({ ...EMPTY_EXPLORE_FILTER, recommendations: ids }) : null;
    },
    [apply],
  );

  const selectRecommendations = useCallback(
    (ids: readonly Recommendation[]) => {
      touched.current = true;
      save(ids, ids.length > 0);
      const current = filtersRef.current;
      // 지도에 적용한 추천이 없었으면 빈 선택은 저장만 한다 — 보고 있던 지도를 비우지 않는다.
      if (!ids.length && !current.recommendations?.length) return null;
      return apply({ ...EMPTY_EXPLORE_FILTER, groups: current.groups, recommendations: ids });
    },
    [apply, save],
  );
  const switchKind = useCallback(
    (next: ExploreFilterState) => {
      touched.current = true;
      const ids = filtersRef.current.recommendations;
      if (ids?.length) save(ids, false);
      return apply(next);
    },
    [save, apply],
  );
  const toggleKind = useCallback(
    (kind: ExploreKindFilter) => switchKind(toggleExploreKind(filtersRef.current, kind)),
    [switchKind],
  );
  const toggleGroup = useCallback(
    (group: ExploreCategoryGroup, revealMarkers: () => void) => {
      const current = filtersRef.current;
      const next = toggleExploreGroup(current, group);
      if (next === current) {
        // 죽은 탭 — 장소가 켜져 있어 분류는 장소에 포함된다. 보이는 안내를 내고, 다시 누르면 다시 알린다.
        announce('장소에 포함된 분류입니다 — 장소를 끄면 고른 분류만 볼 수 있습니다.', true);
        return null;
      }
      touched.current = true;
      const query = apply(next);
      // 직접 켠 분류만 한 번 펼친다. 역·공항은 묶이지 않으므로 기존 확대 안내를 유지한다.
      if (!query || !next.groups.has(group)) return query;
      if (!isUnclusteredCategory(group)) {
        revealMarkers();
        return query;
      }
      const zoomIn = mapZoom != null ? exploreZoomInText(group, mapZoom) : null;
      if (zoomIn) showHint(zoomIn);
      return query;
    },
    [announce, apply, mapZoom, showHint],
  );
  const selectForest = useCallback(
    (ids: readonly ForestGroup[]) => {
      const current = filtersRef.current;
      // 고른 것이 없던 창을 비워서 닫으면 보고 있던 지도를 비우지 않는다.
      if (!ids.length && !current.forest?.length) return null;
      const query = switchKind(selectForestGroups(current, ids));
      const zoomIn = mapZoom != null ? forestZoomInText(ids, mapZoom) : null;
      if (zoomIn) showHint(zoomIn);
      return query;
    },
    [mapZoom, showHint, switchKind],
  );
  const selectAll = useCallback(() => switchKind(ALL_EXPLORE_FILTER), [switchKind]);
  const selectNone = useCallback(() => switchKind(EMPTY_EXPLORE_FILTER), [switchKind]);

  return {
    filters,
    forestLabel: forestChipLabel(filters.forest ?? [], mapZoom, forestTruncated),
    /** 최신 실효 쿼리 — in-bounds 조회가 읽는다. */
    queryRef,
    chipStatus,
    dismissChipHint,
    /** 잠깐 떴다가 스스로 내려가는 안내. */
    showHint,
    /** 각 토글은 실효 쿼리가 바뀌었으면 그 쿼리를, 아니면 `null`을 돌려준다(호출자가 다시 조회·popup 정리). */
    toggleKind,
    toggleGroup,
    selectForest,
    selectRecommendations,
    restoreRecommendations,
    savedRecommendations,
    selectAll,
    selectNone,
  };
}

export function useRestoreRecommendations(
  restore: (ids: Recommendation[], active: boolean, account: string) => ExploreFilterQuery | null,
  onChange: (query: ExploreFilterQuery | null) => void,
  enabled = true,
) {
  const onRead = useEffectEvent(
    (data: { account_id: string; selected: string[]; active: boolean }) => {
      onChange(restore(recommendationIds(data.selected), data.active, data.account_id));
    },
  );
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    async function load() {
      try {
        const data = await readRecommendations(controller.signal);
        if (!controller.signal.aborted) onRead(data);
      } catch {
        /* 계정 설정 조회가 불가능해도 기본 지도는 쓸 수 있다. */
      }
    }
    void load();
    return () => controller.abort();
  }, [enabled]);
}
