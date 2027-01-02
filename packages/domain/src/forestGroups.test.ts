import { describe, expect, it } from 'vitest';
import { exploreSelectionAtZoom } from './exploreCategories';
import {
  forestChipLabel,
  forestGroupIds,
  forestGroupsAtZoom,
  forestZoomInText,
} from './forestGroups';

describe('숲·산 묶음', () => {
  it('아는 이름만 정한 순서로 고른다', () => {
    expect(forestGroupIds(['view', '모르는 것', 'trail'])).toEqual(['trail', 'view']);
  });

  it('넓은 화면에서는 수가 많은 묶음을 묻지 않는다', () => {
    const all = ['trail', 'forest', 'park', 'view', 'facility'];
    expect(forestGroupsAtZoom(all, 7)).toEqual(['park']);
    expect(forestGroupsAtZoom(all, 10)).toEqual(['trail', 'forest', 'park', 'view']);
    expect(forestGroupsAtZoom(all, 13)).toEqual(all);
  });

  it('고른 것이 모두 숨을 때만 확대하라고 알린다', () => {
    expect(forestZoomInText(['trail'], 9)).toBe('지도를 확대하면 고른 숲·산 장소가 보입니다');
    expect(forestZoomInText(['trail', 'park'], 9)).toBeNull();
    expect(forestZoomInText([], 9)).toBeNull();
  });

  it('단추에는 숨었는지, 일부만 보이는지를 적는다', () => {
    expect(forestChipLabel(['trail'], 9, true)).toBe('숲·산 · 확대');
    expect(forestChipLabel(['trail'], 10, true)).toBe('숲·산 · 일부');
    expect(forestChipLabel(['trail'], 10, false)).toBe('숲·산');
    expect(forestChipLabel([], null, true)).toBe('숲·산');
  });

  it('숲·산만 고르면 장소 전체로 넓히지 않는다', () => {
    const only = { kinds: [], categoryGroups: [], forestGroups: ['trail'] };
    expect(exploreSelectionAtZoom(only, 9)).toBeNull();
    expect(exploreSelectionAtZoom(only, 12)).toEqual({
      categoryGroups: [],
      forestGroups: ['trail'],
      excludeCategoryGroups: [],
      unclusteredCategoryGroups: [],
      restAreaClusters: false,
    });
  });

  it('휴게소와 함께 고른 묶음은 휴게소만의 묶음이 아니다', () => {
    const mixed = { kinds: [], categoryGroups: ['06040100'], forestGroups: ['park'] };
    expect(exploreSelectionAtZoom(mixed, 8)?.restAreaClusters).toBe(false);
  });
});
