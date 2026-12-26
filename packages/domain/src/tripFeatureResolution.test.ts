import { describe, expect, it } from 'vitest';
import {
  closedPlaceNotice,
  featureResolutionNotice,
  isPlannedFeature,
  plannedFeatureIds,
} from './tripFeatureResolution';

describe('featureResolutionNotice', () => {
  it.each([
    ['not_linked', null],
    ['found', null],
    ['retired', '종료된 장소 정보'],
    ['suppressed', '비공개 장소 정보'],
    ['missing', '장소 정보 사용 불가'],
    ['unverified', '저장된 정보 · 최신 상태 확인 실패'],
  ] as const)('%s 상태의 안내를 반환한다', (state, expected) => {
    expect(featureResolutionNotice(state)).toBe(expected);
  });
});

describe('closedPlaceNotice', () => {
  it('종료된 것을 확인한 날과 함께 마지막 정보라고 알린다', () => {
    expect(closedPlaceNotice('2027-01-01')).toBe(
      '종료된 장소입니다. 2027.01.01 확인. 아래는 마지막으로 받은 정보입니다.',
    );
    expect(closedPlaceNotice(undefined)).toBeNull();
  });
});

describe('plannedFeatureIds', () => {
  it('저장된 번호와 같은 곳의 다른 번호를 함께 담고, 칸이 없는 옛 응답도 받는다', () => {
    const ids = plannedFeatureIds([
      { pois: [{ feature_id: 'saved', same_feature_ids: ['shown', 'other'] }] },
      { pois: [{ feature_id: 'old-api' }, { feature_id: null, same_feature_ids: ['stray'] }] },
    ]);
    expect([...ids]).toEqual(['saved', 'shown', 'other', 'old-api']);
  });
});

describe('isPlannedFeature', () => {
  const planned = new Set(['saved']);
  it.each([
    [{ feature_id: 'saved' }, true],
    [{ feature_id: 'shown', same_feature_ids: ['other', 'saved'] }, true],
    [{ feature_id: 'shown', same_feature_ids: ['other'] }, false],
    [{ feature_id: 'shown' }, false],
  ])('%j → %s', (feature, expected) => {
    expect(isPlannedFeature(planned, feature)).toBe(expected);
    expect(isPlannedFeature(undefined, feature)).toBe(false);
  });
});
